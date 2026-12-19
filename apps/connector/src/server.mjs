import http from "node:http";
import {timingSafeEqual,randomUUID} from "node:crypto";
import {pathToFileURL} from "node:url";
import {WebSocketServer,WebSocket} from "ws";
import {TikTokLiveConnection,WebcastEvent,ControlEvent} from "tiktok-live-connector";
import {normalizer,createLedger} from "./normalize.mjs";
import {createCheckout} from "./settlement.mjs";
import {createGiftRecorder} from "./supabase.mjs";
export function createServer(config,providerFactory=(channel,options)=>new TikTokLiveConnection(channel,options),checkoutFactory=createCheckout){
 const {token,apiKey,channel,origin,stripeKey,publicAppUrl}=config;
 const recordGift=createGiftRecorder({url:config.supabaseUrl,key:config.supabaseKey,enabled:config.leaderboardEnabled},config.supabaseFetch);
 if(!apiKey||!origin)throw Error("Set EULER_API_KEY and ALLOWED_ORIGIN.");
 const handles=new Map();
 const addCreator=(name,secret)=>{const handle=String(name??"").trim().replace(/^@/,"").toLowerCase();if(!/^[a-z0-9._]{2,24}$/.test(handle)||handle.endsWith(".")||typeof secret!=="string"||secret.length<32||secret.length>256)throw Error("Creator username or bridge token invalid (32–256 chars required).");handles.set(handle,secret)};
 if(config.creators&&typeof config.creators==="object"){for(const [name,secret] of Object.entries(config.creators))addCreator(name,secret)}
 else addCreator(channel,token);
 if(!handles.size)throw Error("Configure at least one creator.");
 const maxSessions=Math.max(1,Math.min(100,Number(config.maxSessions)||10));
 const allowed=new URL(origin).origin;
 const server=http.createServer((req,res)=>{if(req.url==="/health"){res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify({ok:true,service:"livemini-tiktok",rate:10}))}else{res.writeHead(404);res.end()}});
 const wss=new WebSocketServer({noServer:true,maxPayload:8192});
 server.on("upgrade",(req,socket,head)=>{if(req.url!=="/live"||req.headers.origin!==allowed){socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");socket.destroy();return}wss.handleUpgrade(req,socket,head,ws=>wss.emit("connection",ws,req))});
 const owners=new Map();
 const send=(ws,message)=>{if(ws.readyState===WebSocket.OPEN&&ws.bufferedAmount<1_000_000)ws.send(JSON.stringify(message));else if(ws.bufferedAmount>=1_000_000)ws.close(1013,"Slow receiver")};
 const auth=(given,expected)=>{if(typeof expected!=="string"||typeof given!=="string"||given.length>256)return false;const a=Buffer.from(given),b=Buffer.from(expected);return a.length===b.length&&timingSafeEqual(a,b)};
 wss.on("connection",ws=>{
  let live=null,authenticated=false,connected=false,sessionId=null,checkoutPending=false,stopped=false,handle=null;
  const ledger=createLedger();let dbQueue=Promise.resolve(),pendingWrites=0;
  const persist=event=>{if(!recordGift)return;if(pendingWrites>=500){send(ws,{type:"database_status",status:"error",message:"Gift write queue full. Some events may not be ranked."});return}pendingWrites++;dbQueue=dbQueue.then(async()=>{for(let n=0;n<3;n++){try{await recordGift(handle,event);send(ws,{type:"database_status",status:"saved",message:"Gift saved to Supabase leaderboard."});return}catch{if(n<2)await new Promise(r=>setTimeout(r,1000*(n+1)))}}send(ws,{type:"database_status",status:"error",message:"Gift not saved after retries. Check Supabase configuration."})}).finally(()=>{pendingWrites--})};
  const timer=setTimeout(()=>ws.close(1008,"Authorization timeout"),10000);timer.unref();
  const close=()=>{if(stopped)return;stopped=true;clearTimeout(timer);if(handle&&owners.get(handle)===ws)owners.delete(handle);if(live)Promise.resolve(live.disconnect()).catch(()=>{});};
  ws.on("close",close);ws.on("error",close);
  const status=(state,message)=>send(ws,{type:"status",status:state,message,channel:handle,checkoutEnabled:!!stripeKey,leaderboardEnabled:!!recordGift});
  ws.on("message",async bytes=>{
   let msg;try{msg=JSON.parse(bytes.toString())}catch{ws.close(1008,"Invalid message");return}
   if(!authenticated){
    handle=String(msg.channel??"").trim().replace(/^@/,"").toLowerCase();const creatorToken=handles.get(handle);
    if(msg.type!=="connect"||!auth(msg.token,creatorToken)){status("error","Invalid bridge token or creator username.");ws.close(1008,"Unauthorized");return}
    if(owners.has(handle)&&owners.get(handle)!==ws){status("error","Another creator studio is already connected.");ws.close(1008,"Session busy");return}
    if(owners.size>=maxSessions){status("error","Connector session limit reached.");ws.close(1013,"Session limit");return}
    authenticated=true;owners.set(handle,ws);clearTimeout(timer);sessionId=randomUUID();const normalize=normalizer({secret:config.giftIdSecret||creatorToken,channel:handle,sessionId});status("connecting","Authenticated. Connecting to TikTok LIVE…");
    try{
     live=providerFactory(handle,{apiKey,processInitialData:false,enableExtendedGiftInfo:true,fetchRoomInfoOnConnect:true});
     for(const [providerEvent,eventType] of [[WebcastEvent.CHAT,"comment"],[WebcastEvent.LIKE,"like"],[WebcastEvent.GIFT,"gift"],[WebcastEvent.FOLLOW,"follow"],[WebcastEvent.SHARE,"share"]]){
      live.on(providerEvent,raw=>{if(!connected||stopped)return;try{const event=normalize(eventType,raw);if(!event)return;if(eventType==="gift"){ledger.add(event);persist(event)}send(ws,{type:"live_event",event});if(eventType==="gift")send(ws,{type:"ledger",ledger:ledger.snapshot()})}catch{/* malformed provider packets must not crash the connector */}});
     }
     live.on(ControlEvent.ERROR,()=>{if(!stopped)status("warning","TikTok provider reported an error. Check your provider dashboard.")});
     const ended=()=>{if(stopped)return;connected=false;status("ended","TikTok LIVE ended or disconnected. Reconnect when the creator is live.");send(ws,{type:"ledger",ledger:ledger.snapshot()})};
     live.on(ControlEvent.DISCONNECTED,ended);live.on(WebcastEvent.STREAM_END,ended);
     await live.connect();if(stopped){await live.disconnect();return}connected=true;status("live","Connected to TikTok LIVE.");send(ws,{type:"ledger",ledger:ledger.snapshot()});
    }catch{if(!stopped){connected=false;status("offline","Unable to join TikTok LIVE. Check that the creator is live and the Euler key is authorized.");if(live)Promise.resolve(live.disconnect()).catch(()=>{})}}
    return;
   }
   if(msg.type==="settlement_checkout"){
    if(checkoutPending)return;checkoutPending=true;
    try{const result=await checkoutFactory({stripeKey,publicAppUrl,channel:handle,reference:msg.reference,payoutCents:msg.payoutCents,confirmed:msg.confirmed});send(ws,{type:"checkout",...result})}catch(e){send(ws,{type:"checkout_error",message:String(e.message).slice(0,240)})}finally{checkoutPending=false}return;
   }
  });
 });
 const heartbeat=setInterval(()=>{for(const ws of wss.clients){if(ws.isAlive===false){ws.terminate();continue}ws.isAlive=false;ws.ping()}},30000);heartbeat.unref();
 wss.on("connection",ws=>{ws.isAlive=true;ws.on("pong",()=>{ws.isAlive=true})});
 server.on("close",()=>{clearInterval(heartbeat);for(const ws of wss.clients)ws.terminate();wss.close()});
 return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const server=createServer({token:process.env.LIVEMINI_BRIDGE_TOKEN,apiKey:process.env.EULER_API_KEY,channel:process.env.TIKTOK_USERNAME,origin:process.env.ALLOWED_ORIGIN,stripeKey:process.env.STRIPE_SECRET_KEY,publicAppUrl:process.env.PUBLIC_APP_URL,supabaseUrl:process.env.SUPABASE_URL,supabaseKey:process.env.SUPABASE_SERVICE_ROLE_KEY,leaderboardEnabled:process.env.LEADERBOARD_ENABLED==="true",giftIdSecret:process.env.GIFT_ID_SECRET,creators:process.env.LIVEMINI_CREATORS_JSON?JSON.parse(process.env.LIVEMINI_CREATORS_JSON):undefined,maxSessions:process.env.MAX_CREATOR_SESSIONS});
 server.listen(Number(process.env.PORT||8080),"0.0.0.0",()=>console.log("LiveMini connector listening"));
}
