import {createHmac} from "node:crypto";
import {LiveEventSchema,GiftPayloadSchema,sanitizeDisplayName} from "@platform/event-contracts";
const id=v=>v===undefined||v===null||v===""||String(v)==="0"?null:String(v);
const int=(v,min,max)=>v!==undefined&&v!==null&&v!==""&&typeof v!=="boolean"&&Number.isInteger(Number(v))&&Number(v)>=min&&Number(v)<=max?Number(v):null;
const yes=v=>v===true||v===1||v==="1"||v==="true";
const digest=(secret,...s)=>createHmac("sha256",secret).update(JSON.stringify(s)).digest("hex").slice(0,40);
export function normalizer({secret,channel,sessionId,limit=50000}){
 const seen=new Set();
 return (type,raw)=>{
  if(!raw||typeof raw!=="object")return null;
  const uid=id(raw.user?.id)||id(raw.user?.userId)||id(raw.userId)||id(raw.user?.displayId)||id(raw.uniqueId);
  if(!uid)return null;
  const actorId=digest(secret,channel,uid);
  const room=id(raw.common?.roomId)||id(raw.roomId)||channel;
  const msgId=id(raw.common?.msgId)||id(raw.msgId)||id(raw.messageId);
  let stable=msgId,payload;
  if(type==="gift"){
   const details=raw.giftDetails??raw.gift??{},extended=raw.extendedGiftInfo??{};
   const giftId=id(raw.giftId)||id(details.id)||id(details.gift_id)||id(extended.id);
   const giftType=int(details.type??details.giftType??raw.giftType??extended.type??details.gift_type,0,100);
   const streak=giftType===1||yes(details.combo);
   if(streak&&!yes(raw.repeatEnd??details.repeat_end))return null;
   const group=id(raw.groupId)||id(raw.giftGroupId);
   // A completed streak is one provider event, regardless of interim repeat updates.
   stable=streak&&group?"streak:"+uid+":"+giftId+":"+group:msgId||id(raw.orderId);
   const coinValue=int(extended.diamondCount??extended.diamond_count??details.diamondCount??details.diamond_count??raw.diamondCount,0,10000000);
   const count=int(raw.repeatCount??details.repeat_count??1,1,99999);
   if(!giftId||coinValue===null||count===null||!stable)return null;
   const name=String(extended.name??details.name??raw.giftName??"Gift").trim().slice(0,40)||"Gift";
   const checked=GiftPayloadSchema.safeParse({giftId:giftId.slice(0,128),giftName:name,coinValue,repeatCount:count,streakEnd:true});
   if(!checked.success)return null;
   payload=checked.data;
  }else if(type==="comment"){const text=String(raw.content??raw.comment??raw.text??"").trim().slice(0,100);if(!text)return null;payload={text}}
  else if(type==="like"){const count=int(raw.count??raw.likeCount,1,1000000);if(count===null)return null;payload={count}}
  else if(type==="follow"||type==="share"){payload={}}
  else return null;
  if(!stable)return null;
  const externalEventId=digest(secret,channel,room,type,stable);
  if(seen.has(externalEventId))return null;
  const parsed=LiveEventSchema.safeParse({schemaVersion:1,eventId:externalEventId,externalEventId,sessionId,provider:"tiktok",type,actorId,actor:{actorId,provider:"tiktok",displayName:sanitizeDisplayName(String(raw.user?.displayId??raw.user?.nickname??raw.uniqueId??"Viewer"),actorId)},receivedAt:new Date().toISOString(),payload});
  if(!parsed.success)return null;
  seen.add(externalEventId);if(seen.size>limit)seen.delete(seen.values().next().value);
  return parsed.data;
 };
}
export function newLedger(){return {units:0,coins:0,events:0,senders:0,platformRate:10,platformCoinEquivalent:0,creatorCoinEquivalent:0,topGifts:[],recent:[]}}
export function createLedger(){
 const ledger=newLedger(),actors=new Set(),gifts=new Map();
 return {
  add(event){if(event.type!=="gift"||!event.payload.streakEnd)return;
   const p=event.payload,total=p.coinValue*p.repeatCount;ledger.units+=p.repeatCount;ledger.coins+=total;ledger.events++;if(actors.size<50000)actors.add(event.actorId);ledger.senders=actors.size;
   ledger.platformCoinEquivalent=ledger.coins/10;ledger.creatorCoinEquivalent=ledger.coins-ledger.platformCoinEquivalent;
   const row=gifts.get(p.giftId)||{name:p.giftName,units:0,coins:0};row.units+=p.repeatCount;row.coins+=total;gifts.set(p.giftId,row);
   ledger.topGifts=[...gifts.values()].sort((a,b)=>b.coins-a.coins).slice(0,8);
   ledger.recent.unshift({name:p.giftName,units:p.repeatCount,coins:total,time:event.receivedAt});ledger.recent=ledger.recent.slice(0,30);
  },snapshot(){return structuredClone(ledger)}
 }
}
