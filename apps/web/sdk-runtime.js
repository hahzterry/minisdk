import { createTugOfWar } from '@games/starter';
import { createBonkBowl } from '@games/bonk-bowl';
import { giftGoal } from '@overlays/gift-goal';
import { GameSession } from '@platform/game-runtime';
import { EventGateway } from '@platform/event-gateway';
import { settingDefaults, LiveEventSchema } from '@platform/event-contracts';

const games = {
  pulse: () => createTugOfWar(),
  knockout: () => createBonkBowl(),
  goal: () => giftGoal.create({...settingDefaults(giftGoal.manifest.settings ?? {fields:[]}), goals:'1', goal1Target:100, goal1Reward:'Community milestone', afterLast:'stay',title:'Hype Meter'}),
};
export function makeEngine(id, blocked) {
  if (!games[id]) return null;
  const game = games[id]();
  const sessionId = 'preview-' + Math.random().toString(36).slice(2);
  const clock = Date.now;
  let gateway;
  const session = new GameSession({sessionId,game,seed:Math.floor(Math.random()*2147483647),clock,decorateEffect:e=>gateway?.decorate(e)??e});
  gateway = new EventGateway({session,game,clock,isBlocked:actorId=>blocked(actorId)});
  return {
    start(){if(session.status==='lobby') session.start();else if(session.status==='paused')session.resume();},
    pause(){session.pause();}, resume(){session.resume();}, next(){session.nextRound();}, tick(){session.tick();},
    state(){return session.publicState;},
    event(e,sim){
      if(e.canonical){
        const parsed=LiveEventSchema.safeParse({...e.canonical,sessionId});
        if(parsed.success)return gateway.ingest(parsed.data);
        return {status:'rejected',reason:'invalid_schema'};
      }
      const eventId=String(e.id??crypto.randomUUID()).slice(0,128);
      const type=e.type==='chat'?'comment':e.type;
      let payload;
      if(type==='comment')payload={text:String(e.message??'').slice(0,100)};
      else if(type==='like')payload={count:Math.max(1,Math.min(100,Number(e.count)||1))};
      else if(type==='gift'){
        if(!sim)return {status:'rejected',reason:'Send a canonical gift event with its real gift payload'};
        payload={giftId:'preview-small',giftName:'Preview gift',coinValue:10,repeatCount:Math.max(1,Math.min(100,Number(e.count)||1)),streakEnd:true};
      }else return {status:'ignored'};
      return gateway.ingest({schemaVersion:1,eventId,sessionId,provider:sim?'simulator':'web',type,actorId:String(e.username??'viewer').toLowerCase().slice(0,128),receivedAt:new Date().toISOString(),payload});
    },
    stats(){return gateway.stats();}
  }
}
