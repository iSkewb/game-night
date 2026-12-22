import * as L from '../logic.js';
const {N,ROUNDS,DIE_A,DIE_B,GOALS,PTS}=L;const G=+process.argv[2]||200;
const rnd=n=>Math.floor(Math.random()*n);
function bestPlace(city,board,p,goal){let b=null;const A0=L.analyze(city,board);
 for(let c=0;c<N*N;c++){if(board[c])continue;for(const r of L.legalRots(city,board,c,p)){board[c]={p,r};const A=L.analyze(city,board);let v=A.pts.base+.45*(A.open?.length||0)+(A.big?A.big.cells.size*.15:0)+Math.random()*.2;
   if(goal){const [h,n]=L.goalProgress(goal,city,board,A);v+=7*h/n;if((goal==='sm'||goal==='pm')&&h===0){ // pull toward the two landmarks
      const ms=Object.keys(city.marks).filter(k=>(goal==='sm'?['stadium','market']:['park','museum']).includes(city.marks[k])).map(Number);const [rr,cc]=L.rc(c);v+=.25*ms.reduce((a,m)=>{const[mr,mc]=L.rc(m);return a-Math.min(4,Math.abs(mr-rr)+Math.abs(mc-cc))},0)}}
   if(goal==='five'||goal==='sides'||goal==='across'){v+=A.nets.reduce((x,n)=>x+n.terms.size*n.terms.size,0)*.8+A.nets.reduce((x,n)=>x+n.cells.size,0)*.1;const[rr,cc]=L.rc(c);v-=.35*(Math.abs(rr-3)+Math.abs(cc-3))}
   if(goal==='center'){const[rr,cc]=L.rc(c);v-=.9*Math.max(0,Math.max(Math.abs(rr-3),Math.abs(cc-3))-1)}
   delete board[c];if(!b||v>b.v)b={v,c,r}}}
 return b}
const st={};GOALS.forEach(g=>st[g.id]={n:0,done:0,round:0,base:0,free:0,freeN:0});let plainBase=0,plainN=0,rounds=Array(ROUNDS).fill(0),unused=0,dice=0,comp={station:0,mark:0,line:0,dead:0};
for(let g=0;g<G;g++){const city=L.makeCity(1+g*13);const bots=[null,...city.goals].map(goal=>({goal,board:{},doneAt:{}}));
 for(let r=0;r<ROUNDS;r++){const roll=[DIE_A[rnd(6)],DIE_A[rnd(6)],DIE_A[rnd(6)],DIE_B[rnd(6)]];
  for(const b of bots){let left=roll.slice();while(left.length){let best=null;left.forEach((p,i)=>{const x=bestPlace(city,b.board,p,b.goal);if(x&&(!best||x.v>best.v))best={...x,p,i}});if(!best)break;b.board[best.c]={p:best.p,r:best.r};left.splice(best.i,1)}
   unused+=left.length;dice+=4;for(const id of city.goals)if(b.doneAt[id]==null&&L.goalMet(id,city,b.board))b.doneAt[id]=r+1}
  // roadworks rounds 1..6: block a random empty legal square next to the target's track
  if(r<ROUNDS-1&&!process.env.NORW)bots.forEach((b,i)=>{const t=bots[(i+1)%bots.length].board,cs=[];for(let c=0;c<N*N;c++)if(L.roadworksOk(city,t,c)&&[0,1,2,3].some(s=>{const n=L.nb(c,s);return n>=0&&t[n]&&L.hasTrack(t[n].p)}))cs.push(c);if(cs.length)t[cs[rnd(cs.length)]]={p:'rb',r:0}})}
 for(const b of bots){const A=L.analyze(city,b.board);{const k=b.goal||'plain',D=(globalThis.DS=globalThis.DS||{}),d=D[k]=D[k]||{t:[0,0,0,0,0,0,0,0,0],s:[0,0,0,0,0],c:[0,0,0,0,0,0,0,0,0,0]};d.t[Math.min(8,Math.max(0,...A.nets.map(n=>n.terms.size)))]++;d.s[Math.max(0,...A.nets.map(n=>new Set([...n.terms].map(k=>city.terms[k].side)).size))]++;let h=0;for(let r=2;r<=4;r++)for(let c=2;c<=4;c++)if(b.board[r*N+c]&&L.hasTrack(b.board[r*N+c].p))h++;d.c[h]++}if(!b.goal){plainBase+=A.pts.base;plainN++;for(const k in comp)comp[k]+=A.pts[k];for(const id of city.goals){st[id].freeN++;if(b.doneAt[id]!=null)st[id].free++}}
  else{const s=st[b.goal];s.n++;s.base+=A.pts.base;if(b.doneAt[b.goal]!=null){s.done++;s.round+=b.doneAt[b.goal]}}}}
console.log(`${G} cities. Plain bot (ignores goals): base score ${(plainBase/plainN).toFixed(1)} = stations ${(comp.station/plainN).toFixed(1)} + landmarks ${(comp.mark/plainN).toFixed(1)} + line ${(comp.line/plainN).toFixed(1)} + dead ends ${(comp.dead/plainN).toFixed(1)}; dice unused ${(100*unused/dice).toFixed(0)}%`);
for(const g of GOALS){const s=st[g.id];console.log(g.n.padEnd(18),`chaser finishes ${Math.round(100*s.done/s.n)}% (avg round ${(s.round/Math.max(1,s.done)).toFixed(1)}), chaser base ${(s.base/s.n).toFixed(1)}, done by a bot that ignores it ${Math.round(100*s.free/s.freeN)}%`)}

for(const k of ['plain','five','sides','center']){const d=globalThis.DS[k];if(d)console.log(k,'| stations in biggest net 0..8:',d.t.join(' '),'| sides 0..4:',d.s.join(' '),'| centre squares 0..9:',d.c.join(' '))}
