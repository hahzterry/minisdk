export function createGiftRecorder({url,key,enabled},fetcher=fetch){
 if(!enabled)return null;
 if(!url||!key)throw Error("LEADERBOARD_ENABLED requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
 const endpoint=new URL("/rest/v1/rpc/livemini_record_gift",url);
 if(endpoint.protocol!=="https:")throw Error("Use a secure SUPABASE_URL.");
 return async function record(creator,event){
  if(event.provider!=="tiktok"||event.type!=="gift"||event.payload.streakEnd!==true)throw Error("Only completed real TikTok gifts may be recorded.");
  const p=event.payload;
  const body={p_event_id:event.externalEventId??event.eventId,p_creator:creator,p_session_id:event.sessionId,p_gift_id:p.giftId,p_gift_name:p.giftName,p_gift_units:p.repeatCount,p_unit_coin_value:p.coinValue,p_received_at:event.receivedAt};
  const headers={apikey:key,"Content-Type":"application/json"};
  // Legacy JWT service_role keys require Authorization; new sb_secret_* keys use apikey.
  if(!key.startsWith("sb_secret_"))headers.Authorization="Bearer "+key;
  const r=await fetcher(endpoint,{method:"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error("Supabase gift write failed: "+r.status);
  const result=await r.json();if(typeof result!=="boolean")throw Error("Unexpected Supabase response.");return result;
 }
}
