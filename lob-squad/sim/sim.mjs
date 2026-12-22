// Lob Squad bot matches. node sim.mjs games players '{"volley":0,"only":["rocket"],"seed":1,"cand":40}'
import * as Wd from '../world.js';
const {WEAPONS,T,W}=Wd;
const N=+process.argv[2]||20,P=+process.argv[3]||4,OV=JSON.parse(process.argv[4]||'{}');
for(const k in OV.W||{})Object.assign(WEAPONS[k],OV.W[k]);for(const k in OV.T||{})T[k]=OV.T[k];
let sd=OV.seed||1;const R=()=>{sd=sd+0x6D2B79F5>>>0;let t=sd;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296};
const clone=G=>{const m=G.mask;G.mask=null;const C=structuredClone(G);G.mask=m;C.mask=m.slice();return C};
const DT=1/30;
function runTurn(G){const t0=G.turnNo;let n=0;while(G.phase!=='over'&&G.turnNo===t0&&n++<900)Wd.step(G,DT,null);G.ev=[]}
const hpOf=(G,pi)=>G.units.filter(u=>u.alive&&Wd.teamOf(G,u.pi)===Wd.teamOf(G,pi)).reduce((a,u)=>a+u.hp,0);
function value(G0,G1,pi){let v=0;for(const u of G0.units){if(!u.alive)continue;const w=G1.units[u.id],loss=u.hp-(w.alive?w.hp:0)+(w.alive?0:35);v+=Wd.teamOf(G0,u.pi)===Wd.teamOf(G0,pi)?-1.6*loss:loss}return v}
function cands(G,u,only){const out=[],en=G.units.filter(v=>v.alive&&Wd.teamOf(G,v.pi)!==Wd.teamOf(G,u.pi)),am=G.ammo[u.pi],ok=k=>am[k]!==0&&(!only||only.includes(k));
 const nC=OV.cand||40,shots=['rocket','ball','glue','plane','pinata','nuke'].filter(ok);
 for(let i=0;i<nC&&shots.length&&en.length;i++){const k=shots[i%shots.length],e=en[Math.floor(R()*en.length)],dir=e.x>=u.x?1:-1,el=.15+R()*1.25;out.push({k,a:dir>0?-el:-(Math.PI-el),p:.25+R()*.75})}
 if(ok('staple'))for(const e of en){const d=Math.hypot(e.x-u.x,e.y-u.y);if(d<900)out.push({k:'staple',a:Math.atan2(e.y-u.y,e.x-u.x),p:1})}
 if(ok('weight'))for(const e of en)out.push({k:'weight',a:0,p:1,tx:e.x,ty:0});
 if(ok('glove'))for(const e of en)if(Math.hypot(e.x-u.x,e.y-u.y)<34)out.push({k:'glove',a:Math.atan2(e.y-u.y,e.x-u.x),p:1});
 if(ok('fan'))for(const e of en)if(Math.hypot(e.x-u.x,e.y-u.y)<260)out.push({k:'fan',a:Math.atan2(e.y-u.y,e.x-u.x)-.3,p:1});
 return out}
function best(G,uid,only){const u=G.units[uid];let b=null,bv=0.5;
 const tryc=c=>{const C=clone(G);C.phase='aim';C.volley=false;C.active=uid;if(!Wd.fire(C,c.k,c.a,c.p,c.tx||0,c.ty||0))return;runTurn(C);const v=value(G,C,u.pi)+(c.k==='rocket'||c.k==='ball'||c.k==='staple'?0:-3);if(v>bv){bv=v;b=c}};
 for(const c of cands(G,u,only))tryc(c);
 if(b&&WEAPONS[b.k].kind==='shot'){for(let i=0;i<8;i++)tryc({...b,a:b.a+(R()-.5)*.12,p:Math.min(1,Math.max(.1,b.p+(R()-.5)*.12))})}
 if(!b){const en=G.units.filter(v=>v.alive&&v.pi!==u.pi)[0];b={k:(!only||only.includes('rocket'))?'rocket':only[0],a:en&&en.x<u.x?-2.3:-.8,p:.3+R()*.6,miss:1}}
 const sk=OV.noise??.035;return {...b,a:b.a+(R()-.5)*2*sk,p:Math.min(1,Math.max(.08,b.p+(R()-.5)*2*sk))}}
const st={seat:Array(P).fill(0),draw:0,turns:0,time:0,use:{},dmg:{},kills:{},deaths:{},n:0,shred:0,firstHit:Array(P).fill(0)};
for(let g=0;g<N;g++){
 const players=[...Array(P)].map((_,i)=>({name:'P'+i,team:OV.teams?i%2:i}));
 const G=Wd.newGame({seed:1000+g*7+(OV.seed||1)*100003,players,teams:!!OV.teams,volley:!!OV.volley});let guard=0;
 const onlyFor=pi=>OV.onlyP&&OV.onlyP[pi]?OV.onlyP[pi]:OV.only;
 while(G.phase!=='over'&&guard++<600){G.ev=[];
  if(G.volley){if(G.phase!=='plan'){Wd.step(G,DT,null);continue}
   G.time+=12;G.vu.forEach((id,pi)=>{if(id>=0&&G.units[id].alive){const c=best(G,id,(onlyFor(pi)||Object.keys(WEAPONS)).filter(k=>!WEAPONS[k].tool));Wd.setPlan(G,pi,{k:c.k,a:c.a,p:c.p,tx:c.tx||0,ty:c.ty||0})}});
   const t0=G.turnNo;let n=0;while(G.phase!=='over'&&G.turnNo===t0&&n++<3000){Wd.step(G,DT,null);for(const e of G.ev)if(e.t==='die')st.deaths[e.how]=(st.deaths[e.how]||0)+1;G.ev=[]}continue}
  if(G.phase!=='aim'){Wd.step(G,DT,null);continue}
  const u=G.units[G.active],c=best(G,G.active,onlyFor(u.pi));G.time+=10;const h0=G.units.map(v=>v.alive?v.hp:0),k0=G.stats[u.pi].kills;
  if(!Wd.fire(G,c.k,c.a,c.p,c.tx||0,c.ty||0)){Wd.fire(G,'rocket',c.a,c.p)}
  const t0=G.turnNo;let n=0;while(G.phase!=='over'&&G.turnNo===t0&&n++<900){Wd.step(G,DT,null);for(const e of G.ev)if(e.t==='die')st.deaths[e.how]=(st.deaths[e.how]||0)+1;G.ev=[]}
  let d=0;G.units.forEach(v=>{if(v.pi!==u.pi)d+=h0[v.id]-(v.alive?v.hp:0)});st.use[c.k]=(st.use[c.k]||0)+1;st.dmg[c.k]=(st.dmg[c.k]||0)+d;st.kills[c.k]=(st.kills[c.k]||0)+G.stats[u.pi].kills-k0}
 st.n++;st.turns+=G.turnNo;st.time+=G.time;if(G.shredY<Wd.H-40)st.shred++;
 if(G.phase==='over'&&G.winner!=null){if(OV.teams)st.seat[G.winner]++;else st.seat[G.winner]++}else st.draw++;
}
const pc=(a,b)=>Math.round(100*a/b);
console.log(`${st.n} games ${P}p ${OV.volley?'volley':'turns'}${OV.teams?' teams':''}: win % by seat ${st.seat.slice(0,OV.teams?2:P).map(x=>pc(x,st.n)).join(' ')} draws/unfinished ${pc(st.draw,st.n)}% | avg turns ${(st.turns/st.n).toFixed(1)} avg minutes ${(st.time/st.n/60).toFixed(1)} shredder reached ${pc(st.shred,st.n)}%`);
console.log('deaths',JSON.stringify(st.deaths));
console.log(Object.keys(st.use).sort((a,b)=>st.use[b]-st.use[a]).map(k=>`${k}: used ${st.use[k]}, dmg/use ${(st.dmg[k]/st.use[k]).toFixed(1)}, kills/use ${(st.kills[k]/st.use[k]).toFixed(2)}`).join('\n'));
