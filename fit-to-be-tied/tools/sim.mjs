import {newWorld,hostStep,hostAct,BEAT,swellAt} from '../src/world.js';import {newPlayer,stepPlayer,heal,revive} from '../src/player.js';import {makeBot} from '../src/bot.js';
const N=+process.argv[2]||1,G=+process.argv[3]||10,mx=+process.argv[4]||3,skill=+process.argv[5]||1;let win=0,ts=[],why={},phT=[];
for(let g=0;g<G;g++){const w=newWorld(N,mx>3),dead=new Set(),P={},B={};for(let i=0;i<N;i++){P['p'+i]=newPlayer(300+i*120,mx);B['p'+i]=makeBot(skill)}let t=0,ph=1,marks=[],hurts=0;const dt=1/60;
 while(!w.end&&t<600){t+=dt;const b=t/BEAT;w.dmg=Object.values(P).reduce((a,p)=>a+p.d,0);hostStep(w,b,P);if(w.ph!==ph){ph=w.ph;marks.push(t|0)}
  for(const u in P){const p=P[u];const c={w,b,t,dead,uid:u,pals:Object.entries(P).filter(([k])=>k!==u).map(([id,q])=>({id,x:q.x,y:q.y,ko:q.ko})),act:m=>{if(m.a==='rev')revive(P[m.to],c);else if(hostAct(w,b,u,m)&&m.a==='tie')Object.values(P).forEach(q=>!q.ko&&heal(q))},emit:(n,o)=>{if(n==='hurt'){why[o.k]=(why[o.k]||0)+1;hurts++}}};if(b>4)stepPlayer(p,B[u](p,c,dt),dt,c)}}
 if(w.end==='win')win++;ts.push([w.end,t|0,'hp'+(w.hp|0)+'/'+w.max,'knots'+w.knots,'ph@'+marks,'hurt'+hurts,'acc'+(P.p0.hits/P.p0.punches).toFixed(2)].join(' '))}
console.log(ts.slice(0,8).join('\n'));console.log('wins',win,'/',G,why);
