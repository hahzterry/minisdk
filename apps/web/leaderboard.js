import {createClient} from "@supabase/supabase-js";
const $=id=>document.getElementById(id);
const url=import.meta.env.VITE_SUPABASE_URL, key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY||import.meta.env.VITE_SUPABASE_ANON_KEY;
const number=n=>Number(n||0).toLocaleString("en-US");
let client,timeout,channel,subscribed=false,request=0;
function status(text,live=false){$("rankStatus").textContent=text;$("rankDot").classList.toggle("live",live)}
function placeholder(text){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=5;td.textContent=text;tr.append(td);$("rankRows").replaceChildren(tr)}
async function refresh(){
 if(!client)return;const req=++request;
 const metric=["gift_coins","gift_units","gift_events"].includes($("rankMetric").value)?$("rankMetric").value:"gift_coins";
 try{const {data,error}=await client.from("livemini_creator_leaderboard").select("creator,gift_coins,gift_units,gift_events,updated_at").order(metric,{ascending:false}).order("creator",{ascending:true}).limit(50);if(req!==request)return;if(error)throw error;
 $("rankRows").replaceChildren();
 if(!data?.length)placeholder("No real gift activity has been saved yet.");
 else for(const [i,row] of data.entries()){
  const tr=document.createElement("tr");for(const [j,value] of [String(i+1),"@"+row.creator,number(row.gift_coins),number(row.gift_units),number(row.gift_events)].entries()){const td=document.createElement("td");td.textContent=value;tr.append(td)}$("rankRows").append(tr);
 }
 status(subscribed?"LIVE • Supabase Realtime":"Synced • Supabase",subscribed);
 }catch{if(req!==request)return;status("Leaderboard unavailable");placeholder("Check your Supabase migration, public read policy and frontend keys.")}
}
function schedule(){clearTimeout(timeout);timeout=setTimeout(refresh,250)}
export function initLeaderboard(){
 $("rankMetric").onchange=refresh;
 if(!url||!key){status("Supabase not configured");placeholder("Once your Supabase URL and publishable key are set, real creator rankings will appear here.");return}
 if(key.startsWith("sb_secret_")||key.startsWith("service_role")){status("Use a public publishable key");return}
 try{client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});status("Loading creator rankings…");refresh();
 channel=client.channel("livemini-creator-ranks").on("postgres_changes",{event:"*",schema:"public",table:"livemini_creator_leaderboard"},schedule).subscribe(s=>{subscribed=s==="SUBSCRIBED";schedule()});
 setInterval(refresh,30000);
 }catch{status("Check Supabase settings");placeholder("Supabase configuration is invalid.")}
}
