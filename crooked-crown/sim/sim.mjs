// Crooked Crown bot sim (rules mirrored from crooked-crown/app.js). node sim.mjs games players '{"strat":["smart","one"...]}'
const N=+process.argv[2]||2000,P=+process.argv[3]||4,OV=JSON.parse(process.argv[4]||'{}');
const CARDS=8,HIT=OV.HIT??10,PER=OV.PER??2,MISS=OV.MISS??2,J=100,NH=OV.nh||8;
const suit=c=>c>=J?-1:c>>4,rank=c=>c&15,mk=(s,r)=>s*16+r;
const TW=['upside','nocrown','usurper','blind','tribute','heavy','jester','revolt','double'];
const rnd=n=>Math.floor(Math.random()*n),shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
function legal(h,tr){const lead=tr.find(p=>p.c!==J);if(!lead)return h.slice();const s=suit(lead.c),f=h.filter(c=>suit(c)===s);return f.length?h.filter(c=>c===J||suit(c)===s):h.slice()}
function winner(tr,trump,tw){const real=tr.filter(p=>p.c!==J);if(!real.length)return tr[0].id;const led=suit(real[0].c);const val=c=>{let r=rank(c);if(tw==='revolt'&&r===1)r=14;return tw==='upside'?-r:r};
 const tr2=trump>=0?real.filter(p=>suit(p.c)===trump):[];const pool=tr2.length?tr2:real.filter(p=>suit(p.c)===led);return pool.reduce((a,b)=>val(b.c)>val(a.c)?b:a).id}
const pts=(bid,got,tw)=>(bid===got?HIT+PER*got:-MISS*Math.abs(bid-got))*(tw==='double'?2:1);
// learned odds that a card takes a trick: key twist|trump?|rank
let ODDS={},CNT={};const key=(tw,c,trump)=>c===J?'J':`${tw==='upside'||tw==='revolt'||tw==='nocrown'||tw==='usurper'?tw:'n'}|${suit(c)===trump?1:0}|${rank(c)}`;
const odds=(tw,c,trump)=>{const k=key(tw,c,trump),x=CNT[k];return x&&x[1]>30?x[0]/x[1]:(c===J?0:(rank(c)/13)*(suit(c)===trump?.9:.35))};
function bidOf(st,h,tw,trump,n){if(st==='zero')return 0;if(st==='one')return 1;if(st==='avg')return Math.round(CARDS/n);
 if(tw==='blind')return Math.round(CARDS/n);let e=h.reduce((a,c)=>a+odds(tw,c,trump),0);if(st==='over')e+=1;if(tw==='heavy')e*=9/8;return Math.max(0,Math.round(e))}
function playOf(st,h,tr,trump,tw,need,n,ids,id){const L=legal(h,tr);if(st==='random')return L[rnd(L.length)];
 const wins=c=>winner(tr.concat([{id:'me',c}]),trump,tw)==='me',val=c=>{if(c===J)return -1;let r=rank(c);if(tw==='revolt'&&r===1)r=14;if(tw==='upside')r=14-r;return r+(suit(c)===trump?20:0)};
 const s=[...L].sort((a,b)=>val(a)-val(b)),last=tr.length===n-1;
 if(need>0){const w=s.filter(wins);if(w.length)return last?w[0]:w[w.length-1];return s[0]}
 const lose=s.filter(c=>!wins(c));return lose.length?lose[lose.length-1]:s[0]}
const STR=OV.strat||Array(P).fill('smart');
const R={hit:{},n:{},p:{},seat:Array(P).fill(0),strat:{},stratN:{},sc:[],lead4:0,games:0,pickerGain:0,spread:0,winSc:0,ties:0};
function game(learn){const ids=[...Array(P).keys()],order=OV.strat?shuffle(ids):ids,st=i=>STR[i];let scores=Array(P).fill(0),pool=shuffle(TW),lead4=null;
 for(let h=0;h<NH;h++){let tw='plain';if(h>0){tw=pool[rnd(Math.min(2,pool.length))];pool=pool.filter(x=>x!==tw)}
  const ns=P>=5?5:4,deck=shuffle(Array.from({length:ns*13},(_,i)=>mk(Math.floor(i/13),i%13+1)));const hands=order.map(()=>{const x=deck.splice(0,CARDS);if(tw==='jester')x[rnd(x.length)]=J;return x});
  let trump=tw==='nocrown'?-1:suit(deck[0]);const bids=order.map((id,k)=>Math.min(tw==='heavy'?9:8,bidOf(st(id),hands[k],tw,trump,P)));
  if(tw==='tribute'){const give=hands.map((x,k)=>{const s=[...x].sort((a,b)=>odds(tw,a,trump)-odds(tw,b,trump));const e=x.reduce((a,c)=>a+odds(tw,c,trump),0);return e>bids[k]?s.slice(-2):s.slice(0,2)});
   give.forEach((g,k)=>{hands[k]=hands[k].filter(c=>!g.includes(c))});give.forEach((g,k)=>hands[(k+1)%P].push(...g))}
  const got=Array(P).fill(0);let turn=h%P;const start=hands.map(x=>x.slice()),took=hands.map(()=>new Set());
  for(let t=0;t<CARDS;t++){const tr=[];for(let q=0;q<P;q++){const k=(turn+q)%P,c=playOf(st(order[k]),hands[k],tr,trump,tw,bids[k]-got[k],P);hands[k].splice(hands[k].indexOf(c),1);tr.push({id:k,c});
    if(tw==='usurper'&&t===4&&c!==J&&!tr.us){trump=suit(c);tr.us=1}}
   const w=winner(tr,trump,tw);got[w]+=tw==='heavy'&&t===CARDS-1?2:1;took[w].add(tr.find(p=>p.id===w).c);turn=w}
  if(learn)start.forEach((x,k)=>x.forEach(c=>{const kk=key(tw,c,tw==='usurper'?-9:trump);(CNT[kk]=CNT[kk]||[0,0])[1]++;if(took[k].has(c))CNT[kk][0]++}));
  order.forEach((id,k)=>{const p=pts(bids[k],got[k],tw);scores[k]+=p;if(!learn&&st(id)==='smart'){R.n[tw]=(R.n[tw]||0)+1;R.hit[tw]=(R.hit[tw]||0)+(bids[k]===got[k]);R.p[tw]=(R.p[tw]||0)+p}});
  if(h===3)lead4=scores.indexOf(Math.max(...scores))}
 if(learn)return;const mx=Math.max(...scores),ws=scores.map((s,k)=>s===mx?k:-1).filter(k=>k>=0),w=ws[rnd(ws.length)];R.games++;R.seat[w]++;if(ws.length>1)R.ties++;if(lead4===w)R.lead4++;
 const so=[...scores].sort((a,b)=>b-a);R.spread+=so[0]-so[P-1];R.winSc+=so[0];R.sc.push(...scores);order.forEach((id,k)=>{const s=st(id);R.stratN[s]=(R.stratN[s]||0)+1;if(k===w)R.strat[s]=(R.strat[s]||0)+1})}
for(let pass=0;pass<3;pass++){const C2={};for(let g=0;g<4000;g++)game(true);}
for(let g=0;g<N;g++)game(false);
const pc=(a,b)=>Math.round(100*a/b);
console.log(`${N} games ${P}p ${NH} hands: seat (lead order) win % ${R.seat.map(x=>pc(x,N)).join(' ')} | winner avg ${(R.winSc/N).toFixed(0)}, first-last gap ${(R.spread/N).toFixed(0)}, ties ${pc(R.ties,N)}%, leader after hand 4 wins ${pc(R.lead4,N)}%`);
console.log('smart bots by twist: '+['plain',...TW].map(t=>`${t} hit ${pc(R.hit[t],R.n[t])}% avg ${(R.p[t]/R.n[t]).toFixed(1)}`).join(', '));
if(OV.strat)console.log('strategy win %: '+Object.keys(R.stratN).map(s=>`${s} ${pc(R.strat[s]||0,R.stratN[s])}`).join(', '));
