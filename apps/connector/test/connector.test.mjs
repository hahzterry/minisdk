import {test} from "node:test";
import assert from "node:assert/strict";
import {EventEmitter,once} from "node:events";
import WebSocket from "ws";
import {normalizer,createLedger} from "../src/normalize.mjs";
import {quote,createCheckout} from "../src/settlement.mjs";
import {createGiftRecorder} from "../src/supabase.mjs";
import {createServer} from "../src/server.mjs";

const gift=(repeatEnd=1,repeatCount=5,msgId="102")=>({common:{msgId,roomId:"81"},user:{id:"private-user-123",displayId:"player_one"},giftId:"123",gift:{id:"123",type:1,diamondCount:100,name:"Rose"},repeatEnd,repeatCount,groupId:"99"});
const normalization=()=>normalizer({secret:"stable-secret",channel:"creator",sessionId:"test-session"});
test("modern v2.6 gift structure: ignore streak updates, deduplicate completion, track 10%",()=>{
 const normalize=normalization();assert.equal(normalize("gift",gift(0,1,"101")),null);
 const event=normalize("gift",gift());assert.ok(event);assert.equal(event.payload.coinValue,100);assert.equal(event.payload.repeatCount,5);assert.notEqual(event.actorId,"private-user-123");assert.equal(normalize("gift",gift(1,5,"103")),null);
 const ledger=createLedger();ledger.add(event);assert.equal(ledger.snapshot().coins,500);assert.equal(ledger.snapshot().units,5);assert.equal(ledger.snapshot().platformCoinEquivalent,50);
});
test("missing gift value does not invent coins, chat/like map to SDK schema",()=>{
 const normalize=normalization();const unknown=gift();delete unknown.gift.diamondCount;assert.equal(normalize("gift",unknown),null);
 const chat=normalize("comment",{common:{msgId:"chat",roomId:"81"},user:{id:"user",nickname:"Viewer"},content:"PULL"});assert.equal(chat.payload.text,"PULL");
 const like=normalize("like",{common:{msgId:"like",roomId:"81"},user:{id:"user"},count:12});assert.equal(like.payload.count,12);
});
test("10 percent fee uses integer USD cents, Stripe Checkout request only",async()=>{
 assert.deepEqual(quote(100000),{payoutCents:100000,feeCents:10000,creatorCents:90000,rate:10});
 assert.equal(quote(12345).feeCents,1235);
 const result=await createCheckout({stripeKey:"sk_test_fake",publicAppUrl:"https://livemini.games",channel:"creator",reference:"settlement-1",payoutCents:100000,confirmed:true},async(url,req)=>{
  assert.equal(url,"https://api.stripe.com/v1/checkout/sessions");assert.equal(req.body.get("line_items[0][price_data][unit_amount]"),"10000");assert.equal(req.body.get("mode"),"payment");assert.ok(req.headers["Idempotency-Key"]);return {ok:true,json:async()=>({url:"https://checkout.stripe.com/c/pay/mock"})}
 });
 assert.equal(result.testMode,true);assert.equal(result.feeCents,10000);
 await assert.rejects(createCheckout({stripeKey:"sk_test_fake",publicAppUrl:"https://livemini.games",channel:"creator",reference:"settlement-1",payoutCents:100000,confirmed:false}),/Confirm/);
});
test("Supabase recorder emits RPC only for canonical real final gifts",async()=>{
 const record=createGiftRecorder({url:"https://test.supabase.co",key:"sb_secret_fake",enabled:true},async(url,req)=>{
  assert.equal(url.pathname,"/rest/v1/rpc/livemini_record_gift");const body=JSON.parse(req.body);assert.equal(body.p_creator,"creator");assert.equal(body.p_gift_units,5);assert.equal(body.p_unit_coin_value,100);assert.equal(req.headers.apikey,"sb_secret_fake");return {ok:true,json:async()=>true}
 });
 const event=normalization()("gift",gift());assert.equal(await record("creator",event),true);await assert.rejects(record("creator",{...event,provider:"simulator"}),/Only completed/);
});
test("end-to-end WebSocket authentication, LIVE gift delivery, ledger, Supabase writes and checkout",async()=>{
 class FakeProvider extends EventEmitter{async connect(){return {roomId:"81"}}async disconnect(){}}
 let fake,recorded=0;const token="a".repeat(40);
 const server=createServer({token,apiKey:"fake",channel:"creator",origin:"https://livemini.games",stripeKey:"sk_test_fake",publicAppUrl:"https://livemini.games",supabaseUrl:"https://test.supabase.co",supabaseKey:"sb_secret_fake",leaderboardEnabled:true,supabaseFetch:async(url,req)=>{recorded++;assert.equal(JSON.parse(req.body).p_gift_units,5);return {ok:true,json:async()=>true}}},(channel,opts)=>{assert.equal(channel,"creator");assert.equal(opts.apiKey,"fake");return fake=new FakeProvider()},async args=>{assert.equal(args.payoutCents,100000);return {url:"https://checkout.stripe.com/c/pay/mock",feeCents:10000,testMode:true}});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const url="ws://127.0.0.1:"+server.address().port+"/live";
 const ws=new WebSocket(url,{origin:"https://livemini.games"});const msgs=[];ws.on("message",m=>msgs.push(JSON.parse(String(m))));
 const wait=async pred=>{for(let n=0;n<100;n++){const found=msgs.find(pred);if(found)return found;await new Promise(r=>setTimeout(r,10))}throw Error("Timed out: "+JSON.stringify(msgs))};
 try{
  await once(ws,"open");ws.send(JSON.stringify({type:"connect",channel:"creator",token}));await wait(m=>m.type==="status"&&m.status==="live");
  fake.emit("gift",gift(0,1,"101"));fake.emit("gift",gift());fake.emit("gift",gift(1,5,"103"));const ledger=await wait(m=>m.type==="ledger"&&m.ledger.coins===500);assert.equal(ledger.ledger.platformCoinEquivalent,50);
  await wait(m=>m.type==="database_status"&&m.status==="saved");assert.equal(recorded,1);
  assert.equal(msgs.filter(m=>m.type==="live_event"&&m.event.type==="gift").length,1);
  ws.send(JSON.stringify({type:"settlement_checkout",payoutCents:100000,reference:"settle-1",confirmed:true}));assert.equal((await wait(m=>m.type==="checkout")).feeCents,10000);
 }finally{ws.close();await once(ws,"close");await new Promise(r=>server.close(r))}
});
