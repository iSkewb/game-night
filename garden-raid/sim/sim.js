// Garden Raid balance sim: runs the game's own TW/PE/path/wave code (pulled out of ../index.html) with bot players.
// node garden-raid/sim/sim.js [games=200] [players=4] '{"override":"json"}'
const fs=require('fs'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const cut=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);if(i<0||j<0)throw Error('marker '+a);return src.slice(i,j)};
const code=cut('const BAL=','/* ---------- sprites')+cut('const TW=','const icon=')+cut('/* ---------- path','/* ---------- network')+cut('/* ---------- wave sim','/* ---------- drawing');
const stub='const onEv=(t,i,o,n,cr)=>{if(cr&&cr.owner>=0&&(t==="bite"||t==="coin")&&globalThis.SL)globalThis.SL[globalThis.SR]=(globalThis.SL[globalThis.SR]||0)+1};const dGnome=0,dSpr=0,dHive=0,dAnt=0,dSnail=0,dBun=0,dCarrot=0,dCoin=0,dComp=0,dFly=0,dMouse=0,dMud=0,dBeetle=0,dMole=0,dMound=0,dScare=0,dHose=0,dPepper=0,dSalt=0,dCrow=0,dQueen=0,dDillo=0,dGiant=0;let S,W,MODE="hot";const isHost=()=>true,now=()=>0,NET=null,rp=x=>x,render=()=>{};let sel;const nxt=i=>(i+1)%S.n;const liveHp=i=>Math.max(0,S.pl[i].hp+(W?W.d[i].hp:0));';
const OV=JSON.parse(process.argv[4]||'{}');
const api=new Function('OV',stub+code+`
 Object.assign(BAL,OV.BAL||{});for(const k in OV.TW||{})Object.assign(TW[k],OV.TW[k]);for(const k in OV.PE||{})Object.assign(PE[k],OV.PE[k]);
 return {MAPS,SP,BAL,TW,PE,tstat,buildable,startWave,step,endWave,get S(){return S},set S(v){S=v},get W(){return W},set W(v){W=v}}`)(OV);

const rnd=(()=>{let x=OV.seed||12345;return()=>((x=Math.imul(x^x>>>15,2246822507)^Math.imul(x^x>>>13,3266489909),(x^=x>>>16)>>>0)/4294967296)})();
// cells ranked by how much path is within 2.3 tiles (a reasonable player places near bends); rebuilt for each map
let CELLS=[],TRAPC=[];const MCACHE={};
function setMap(k){
 if(MCACHE[k]){[CELLS,TRAPC]=MCACHE[k];return}
 const WP=api.MAPS[k].wp,pts=[];CELLS=[];TRAPC=[];
 for(let i=1;i<WP.length;i++){const[a,b]=WP[i-1],[c,d]=WP[i],n=Math.round(Math.hypot(c-a,d-b)*5);for(let q=0;q<n;q++)pts.push([a+(c-a)*q/n+.5,b+(d-b)*q/n+.5])}
 const cov=([c,r])=>pts.filter(([x,y])=>Math.hypot(x-c-.5,y-r-.5)<2.3).length;
 for(let r=0;r<=10;r++)for(let c=0;c<8;c++){if(api.buildable(c,r))CELLS.push([c,r]);else if(r>0)TRAPC.push([c,r])}
 CELLS.sort((a,b)=>cov(b)-cov(a));MCACHE[k]=[CELLS,TRAPC];
}
const NEW=process.argv[5]!=='old'; // 'old' = only the original 3 defenders / 3 pests
// Bot strategies: share of spend on sends, payload choice, pest mix
const BOTS={
 turtle:{send:0,   pay:'raid',comp:1},
 eco:{send:.3,pay:'mix',comp:2},
 raider:{send:.5,  pay:'raid',comp:0},
 smuggler:{send:.5,pay:'smug',comp:0},
 balanced:{send:.3,pay:'mix',comp:0},
 rusher:{send:.8,  pay:'raid',comp:0},
};
function botBuild(p,b,round){
 const TW=api.TW,PE=api.PE;
 if(p.out)b={...b,send:1,pay:'raid'}; // knocked out: nothing to defend, steal carrots to regrow
 let budget=p.coins,sendB=Math.floor(budget*b.send),defB=budget-sendB;
 // defend: upgrade or place, cheapest-useful first
 const kinds=b.kinds||['gnome','hive','spr']; // default bots only ever placed these 3 (old %3 indexing); set b.kinds to test others
 if(NEW&&round<=5&&p.tw.filter(t=>t.t==='comp').length<b.comp&&defB>=60){const f=CELLS.slice().reverse().find(([c,r])=>!p.tw.some(t=>t.c===c&&t.r===r));p.tw.push({t:'comp',c:f[0],r:f[1],lvl:1,spent:60});defB-=60;p.coins-=60}
 // traps: repair (upgrade) worn ones first, then place new ones on path tiles covered by the most of our defenders
 if(NEW&&b.repair!==0)for(const t of p.tw){const st=api.tstat(t);if(st.snaps&&st.snaps-(t.used||0)<=3&&t.lvl<3&&defB>=TW[t.t].cost*t.lvl){const c=TW[t.t].cost*t.lvl;defB-=c;p.coins-=c;t.spent+=c;t.lvl++;t.used=0;if(t.lvl===3)t.sp=rnd()<.5?'a':'b'}}
 if(NEW&&round%(b.trapEvery||3)===0){const tk=b.traps||['mouse','mud','salt'],k=tk[Math.floor(rnd()*tk.length)];
  const def=p.tw.filter(t=>!TW[t.t].trap),sc=([c,r])=>def.filter(t=>Math.hypot(t.c-c,t.r-r)<=2.5).length+rnd()*.5;
  const f=TRAPC.filter(([c,r])=>!p.tw.some(t=>t.c===c&&t.r===r)).sort((a,z)=>sc(z)-sc(a))[0];
  if(f&&defB>=TW[k].cost){p.tw.push({t:k,c:f[0],r:f[1],lvl:1,spent:TW[k].cost});defB-=TW[k].cost;p.coins-=TW[k].cost}}
 for(let g=0;g<40&&defB>=40;g++){
  const up=p.tw.filter(t=>t.lvl<3&&!api.TW[t.t].trap).sort((a,c)=>a.lvl-c.lvl)[0];
  const free=(TW[kinds[p.tw.length%kinds.length]].trap?TRAPC:CELLS).find(([c,r])=>!p.tw.some(t=>t.c===c&&t.r===r));
  const k=kinds[p.tw.length%kinds.length];
  if(free&&(p.tw.length<6||!up||rnd()<.4)&&defB>=TW[k].cost){p.tw.push({t:k,c:free[0],r:free[1],lvl:1,spent:TW[k].cost});defB-=TW[k].cost;p.coins-=TW[k].cost}
  else if(up&&defB>=TW[up.t].cost*up.lvl){const c=TW[up.t].cost*up.lvl;defB-=c;p.coins-=c;up.spent+=c;up.lvl++;if(up.lvl===3)up.sp=rnd()<.5?'a':'b'}
  else break;
 }
 const ks=b.pests||(NEW?['ant','bun','snail','beetle','mole','crow','queen','dillo','giant']:['ant','bun','snail']);
 for(let g=0;g<40;g++){const k=ks[Math.floor(rnd()*ks.length)];if(PE[k].from&&round<PE[k].from)continue;if(PE[k].cost>sendB||PE[k].cost>p.coins)break;
  sendB-=PE[k].cost;p.coins-=PE[k].cost;p.inc+=PE[k].inc;p.sends.push({k,pay:b.pay==='mix'?(rnd()<.5?'raid':'smug'):b.pay})}
}
const BALv=api.BAL;
function game(names){
 const n=names.length,mk=Object.keys(api.MAPS),map=OV.map||mk[Math.floor(rnd()*mk.length)]; // OV.map: play one map only
 api.S={n,map,len:OV.len??15,round:1,phase:'build',cur:0,pl:names.map(nm=>({name:nm,hp:BALv.hp,coins:BALv.coins,inc:BALv.inc,tw:[],sends:[],out:false}))};setMap(map);
 const hist=[];
 while(api.S.phase!=='end'&&api.S.round<300){
  if(OV.debugR&&api.S.round%20===0)console.log("round",api.S.round,api.S.pl.map(p=>p.hp+(p.out?"x":"")).join(" "));
  const S=api.S;S.pl.forEach((p,i)=>botBuild(p,BOTS[names[i]],S.round));
  api.startWave();const W=api.W;if(OV.sendStats){globalThis.SR=S.round;globalThis.SL=globalThis.SL||{};globalThis.SS=globalThis.SS||{};globalThis.SS[S.round]=(globalThis.SS[S.round]||0)+W.maps.reduce((a,m)=>a+m.q.filter(c=>c.owner>=0).length,0)}let k=0;while(api.W&&k<1e5){api.step(1/30);k++}
  if(OV.debug)console.log('r'+S.round,S.pl.map((p,i)=>p.hp+'hp '+p.coins+'c tw'+p.tw.length+' snd'+p.sends.length+' bit'+W.d[i].bitten).join(' | '));
  hist.push({leak:W.d.map(d=>d.bitten),stolen:W.d.map(d=>d.stolen),coins:api.S.pl.map(p=>p.coins)});
  api.S.phase=api.S.phase==='sum'?'build':api.S.phase;
 }
 const S=api.S,score=i=>(S.pl[i].out?-1:S.pl[i].hp)*1e6+S.pl[i].coins;
 const win=[...Array(n).keys()].sort((a,b)=>score(b)-score(a))[0];
 return{win,map,back:S.pl.filter(p=>p.back).length,bwin:S.pl[win].back?1:0,rounds:S.round-1,hp:S.pl.map(p=>p.hp),out:S.pl.map(p=>p.out),hist};
}
Object.assign(BOTS,OV.BOTS||{});
if(OV.sendStats)process.on('exit',()=>{const o=[];for(const r in globalThis.SS)o.push('r'+r+' '+globalThis.SS[r]+' sent, '+Math.round(100*(globalThis.SL[r]||0)/globalThis.SS[r])+'% got through');console.log(o.join('\n'))});
if(OV.vs){ // challenger league: each test bot plays G games in one random seat against NP-1 copies of the field bot
 const G=+process.argv[2]||200,NP=+process.argv[3]||4,out=[];
 for(const tb of OV.vs.test){let w=0,rs=0,hp=0,ohp=0;for(let g=0;g<G;g++){const seat=g%NP,names=[...Array(NP)].map((_,i)=>i===seat?tb:OV.vs.field);const r=game(names);if(r.win===seat)w++;rs+=r.rounds;hp+=r.hp[seat];ohp+=(r.hp.reduce((x,y)=>x+y,0)-r.hp[seat])/(NP-1)}
  out.push(tb.padEnd(12)+' '+(w/G*NP*100).toFixed(0)+'%  avg rounds '+(rs/G).toFixed(1)+'  end carrots '+(hp/G).toFixed(1)+' vs field '+(ohp/G).toFixed(1))}
 console.log(out.join('\n'));process.exit(0)}
const G=+process.argv[2]||200,NP=+process.argv[3]||4,mix=OV.mix||Object.keys(BOTS);const seatW=Array(NP).fill(0);
const wins={},seats={},len=[],outs=[],alive=[];mix.forEach(b=>{wins[b]=0;seats[b]=0});
let backs=0,bwins=0;
for(let g=0;g<G;g++){
 const names=[...Array(NP)].map(()=>mix[Math.floor(rnd()*mix.length)]);
 const r=game(names);names.forEach(b=>seats[b]++);wins[names[r.win]]++;seatW[r.win]++;len.push(r.rounds);
 outs.push(r.out.filter(Boolean).length);
 backs+=r.back;bwins+=r.bwin;
}
const avg=a=>(a.reduce((x,y)=>x+y,0)/a.length).toFixed(1);
console.log(`players ${NP}, games ${G}, avg rounds ${avg(len)}, games ending early ${len.filter(x=>x<(OV.len||15)).length}, avg eliminated ${avg(outs)}, regrown ${backs}, wins after regrowing ${bwins}`);
if(OV.len===0){const s=[...len].sort((a,b)=>a-b);console.log('endless rounds: median',s[s.length>>1],'p90',s[Math.floor(s.length*.9)],'max',s[s.length-1])}
console.log('win rate by seat (% of fair share):',seatW.map(w=>(w/G*NP*100).toFixed(0)).join(' '));
for(const b of mix)console.log(b.padEnd(9),'win rate',(wins[b]/seats[b]*NP*100).toFixed(0)+'% of fair share','(seats',seats[b]+')');
// solo neutral-only check: how many carrots does a pure defender lose to wild pests alone?
api.S={n:2,map:OV.map||'zig',len:OV.len??15,round:1,phase:'build',pl:['turtle','turtle'].map(nm=>({hp:BALv.hp,coins:BALv.coins,inc:BALv.inc,tw:[],sends:[],out:false}))};
setMap(OV.map||'zig');const lost=[];while(api.S.phase!=='end'&&api.S.round<300){api.S.pl.forEach(p=>botBuild(p,BOTS.turtle,api.S.round));api.startWave();const w=api.W;while(api.W)api.step(1/30);lost.push(w.d[0].bitten);if(api.S.phase==='sum')api.S.phase='build'}
console.log('turtle vs turtle, carrots lost to wild pests per round:',lost.join(' '),'| final coins',api.S.pl[0].coins,'towers',api.S.pl[0].tw.length);
