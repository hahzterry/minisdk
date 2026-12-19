import {makeEngine} from './sdk-runtime.js';
for (const id of ['pulse','knockout','goal']){
 const engine=makeEngine(id,()=>false);
 engine.start();
 const first=engine.state();
 const chat=id==='pulse'?'RED':id==='knockout'?'JOIN':'CHEER';
 const r=engine.event({id:'chat-1',type:'chat',username:'demo',message:chat},true);
 const gift=engine.event({id:'gift-1',type:'gift',username:'demo',count:1},true);
 engine.tick();
 console.log(id,JSON.stringify({chat:r.status,gift:gift.status,stats:engine.stats(),stateChanged:JSON.stringify(first)!==JSON.stringify(engine.state())}));
 if(gift.status!=='processed')throw Error(id+': gift not processed');
 engine.pause();engine.resume();
}
