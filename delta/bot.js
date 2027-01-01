// Computer players. They score a position by letting the river run on for up to three rounds, and pick the best move they see.
// They only use what a person could: the board, and the two season cards on show.
import { BAL, CARDS, FIRST, N, PORT, FARM, MON, row, kids, near, flow, cost, apply, season, stageVP, shipOptions, hand } from './rules.js';

const clone = s => ({ ...s, L: s.L.slice(), W: s.W.slice(), own: s.own.slice(), typ: s.typ.slice(), k: s.k.slice(), vp: s.vp.slice(), co: s.co.slice(), cnt: s.cnt.map(a => a.slice()), from: s.from.map(a => a.slice()) });

// Best shipment for a seat, quickly: a route is worth its ports, less a little for each toll.
function bestShip(s, p) {
  const ferry = s.city[p] === 'ferry', memo = new Array(N);
  const f = i => {
    if (memo[i] !== undefined) return memo[i];
    const mine = s.typ[i] === PORT && s.own[i] === p ? 1 : 0, toll = s.typ[i] === PORT && !mine && !ferry ? (s.city[s.own[i]] === 'toll' ? 2 : 1) : 0;
    let r = kids[i] ? null : { v: 0, t: 0 };
    if (kids[i]) for (const k of kids[i]) if (s.W[k]) { const q = f(k); if (q && (!r || q.v - .4 * q.t > r.v - .4 * r.t)) r = q; }
    return memo[i] = r && { v: r.v + mine, t: r.t + toll };
  };
  let b = 0;
  for (let i = FIRST; i < N; i++) if (s.typ[i] === PORT && s.own[i] === p && (s.W[i] || ferry)) { const q = f(i); if (q && q.t <= s.co[p]) b = Math.max(b, BAL.ship[Math.min(4, q.v)]); }
  return b;
}
function harvestFast(s) {
  for (let p = 0; p < s.n; p++) s.co[p] += BAL.base;
  for (let i = FIRST; i < N; i++) {
    const t = s.typ[i]; if (!t) continue; const p = s.own[i], w = s.W[i];
    if (t === PORT) s.co[p] += w * BAL.coinValue[row[i]];
    else if (t === FARM) { if (w) s.k[i] = Math.min(BAL.fertCap, s.k[i] + w); else if (s.k[i]) { s.k[i]--; s.vp[p] += BAL.farmVP; } }
    else if (w && !(w === 1 && s.city[p] === 'stilt') && !--s.k[i]) { s.typ[i] = 0; s.own[i] = -1; }
  }
}
function value(s0, me) {
  const left = BAL.rounds - s0.r, H = Math.min(3, left + 1), s = clone(s0), ship = new Array(s.n).fill(0);
  for (let h = 0; h < H; h++) {
    const d = (h < 2 && season(s0, s0.r + h)) || { n: 4, right: 0 };
    flow(s.L, d.n, d.right, s.W);
    for (let i = FIRST; i < N; i++) if (s.W[i] >= BAL.siltAt && s.L[i] < BAL.maxLevel) s.L[i]++;
    harvestFast(s);
    if (h < left) for (let q = 0; q < s.n; q++) ship[q] += .45 * bestShip(s, q);
  }
  const extra = Math.max(0, left + 1 - H), cw = left === 0 ? 1 / BAL.coinsPerVP : Math.min(.6, .25 + .08 * left);
  let mine = 0, others = 0;
  for (let q = 0; q < s.n; q++) {
    let v = s.vp[q] + ship[q] * (1 + extra / H) + (s.vp[q] - s0.vp[q]) * extra / H * .7 + Math.min(s.co[q], 12) * cw + Math.max(0, s.co[q] - 12) * .2;
    for (let i = FIRST; i < N; i++) if (s.typ[i] === MON && s.own[i] === q) v += s.k[i] * stageVP(s, i) * (left <= 2 ? 1 : .65);
    if (q === me) mine = v; else others += v;
  }
  return mine - .35 * others / (s.n - 1);
}

function* moves(s, p, c, via) {
  if (c === 'market') { yield { c }; return; }
  if (c === 'ship') { const o = shipOptions(s, p, via ? BAL.overseer : 0).sort((a, b) => (b.vp - .4 * b.cost) - (a.vp - .4 * a.cost))[0]; if (o) yield { c, route: o.route }; return; }
  let from = -1; const t = c === 'port' ? 0 : c === 'farm' ? 1 : -1;
  if (t >= 0 && s.cnt[p][t] >= (t ? BAL.farm : BAL.port).length) { // all out: move the least useful one
    let worst = 1e9;
    for (let i = FIRST; i < N; i++) if (s.own[i] === p && s.typ[i] === t + 1) { const v = t ? s.k[i] : s.W[i] * BAL.coinValue[row[i]]; if (v < worst) { worst = v; from = i; } }
  }
  for (let i = FIRST; i < N; i++) {
    if (c === 'dig' || c === 'levee') { yield { c, i, m: 1 }; yield { c, i, m: 2 }; }
    else yield from >= 0 ? { c, i, from } : { c, i };
  }
}
export function bestMove(s, p, card, noise = 1.2, rnd = Math.random) {
  const via = card === 'overseer' ? 1 : 0, cards = via ? s.rest[p].filter(c => c !== 'overseer' && c !== 'market') : [card];
  let best = null;
  for (const c of cards) for (const m of moves(s, p, c, via)) {
    const mv = via ? { ...m, via: 1 } : m, k = cost(s, p, mv);
    if (k == null || ((c === 'dig' || c === 'levee') && noise && rnd() < .5)) continue;
    const t = clone(s); apply(t, p, mv, k);
    const v = value(t, p) + (noise ? rnd() * noise : 0);
    if (!best || v > best.v) best = { mv, v };
  }
  return best;
}
// The move to make with a revealed order, or null to cash it.
export function botMove(s, p, card) {
  const b = card && bestMove(s, p, card);
  return b && b.v > value(s, p) - .5 ? b.mv : null;
}
// Three orders for the round (or fewer, leaving out `used`).
export function botPlan(s, p, used = [], count = 3) {
  const t = clone(s), plan = []; let h = hand(s, p).filter(c => !used.includes(c));
  while (plan.length < count && h.length) {
    let b = null;
    for (const c of h) { const m = bestMove(t, p, c); if (m && (!b || m.v > b.v)) b = { ...m, card: c }; }
    if (!b) { plan.push(h[0]); h = h.slice(1); continue; }
    plan.push(b.card); h = h.filter(c => c !== b.card); apply(t, p, b.mv);
  }
  return plan;
}
// One of the two free builds before round 1.
export function botSetup(s, p, c) {
  let best = null;
  for (let i = FIRST; i < N; i++) if (!s.typ[i]) { const t = clone(s); apply(t, p, { c, i }, 0); const v = value(t, p) + Math.random() * 1.2; if (!best || v > best.v) best = { i, v }; }
  return { c, i: best.i };
}
