// Delta rules: the board, the river, orders and scoring. No DOM here, so the page, the computer players and the sim share it.
// Hexes are numbered row by row: 0 is the Spring, 1 and 2 are the Gorge, then rows of 3 to 8.

// ---------- numbers to tune ----------
export const BAL = {
  rounds: 8, coins: 6, base: 1, market: 3, cash: 1,
  port: [0, 2, 3, 4], farm: [0, 2, 3], move: 3, stage: [2, 3, 4], stagesTotal: 9,
  near: 1, far: 4, second: 2, overseer: 2,
  coinValue: [0, 0, 0, 1, 1, 1, 2, 2, 2], // what a port earns per water, by row
  fertCap: 3, farmVP: 3, ship: [0, 1, 3, 4, 5], toll: 1, siltAt: 2, maxLevel: 9,
  monRiver: 7, monDry: 2, monWet: 1, coinsPerVP: 5,
};
export const START = [0, 0, 0, 2, 1, 2, 3, 2, 2, 3, 2, 3, 1, 3, 2, 3, 2, 3, 3, 2, 3, 2, 3, 2, 1, 2, 3, 2, 3, 2, 3, 2, 2, 3, 2, 3];
export const SEASONS = [ // [name, streams, ties go right]
  ['Low water', 3, 0], ['Late rains', 3, 1], ['Dry spring', 3, 0],
  ['Steady river', 4, 1], ['Green water', 4, 0], ['Warm winds', 4, 1], ['Long rains', 4, 0], ['Slow thaw', 4, 1], ['High cloud', 4, 0],
  ['Snowmelt', 5, 1], ['Storm season', 5, 0], ['Great flood', 5, 1]];
export const CARDS = ['dig', 'levee', 'port', 'farm', 'monument', 'ship', 'market', 'overseer'];
export const CITIES = ['dredge', 'mill', 'stilt', 'toll', 'ferry', 'court'];
export const PORT = 1, FARM = 2, MON = 3;

// ---------- the board ----------
export const ROWS = 8, N = 36, FIRST = 3; // hexes 0-2 are bedrock
export const row = [], col = [], kids = [], near = [];
const ID = (r, c) => r * (r - 1) / 2 + c;
for (let r = 1; r <= ROWS; r++) for (let c = 0; c < r; c++) { const i = ID(r, c); row[i] = r; col[i] = c; }
for (let i = 0; i < N; i++) {
  const r = row[i], c = col[i], add = (x, y) => (x >= 1 && x <= ROWS && y >= 0 && y < x ? [ID(x, y)] : []);
  kids[i] = r < ROWS ? [ID(r + 1, c), ID(r + 1, c + 1)] : null;
  near[i] = [...add(r, c - 1), ...add(r, c + 1), ...add(r - 1, c - 1), ...add(r - 1, c), ...add(r + 1, c), ...add(r + 1, c + 1)];
}

// ---------- the river ----------
export function flow(L, streams, right, W = new Array(N)) {
  W.fill(0);
  for (let k = 0; k < streams; k++) for (let h = 0; kids[h];) {
    const [a, b] = kids[h], x = L[a] + W[a], y = L[b] + W[b];
    h = x < y ? a : y < x ? b : right ? b : a; W[h]++;
  }
  return W;
}
// The same river, with the route of every stream (for drawing it).
export function flowPaths(L, streams, right) {
  const W = new Array(N).fill(0), paths = [];
  for (let k = 0; k < streams; k++) {
    const p = [0];
    for (let h = 0; kids[h];) { const [a, b] = kids[h], x = L[a] + W[a], y = L[b] + W[b]; h = x < y ? a : y < x ? b : right ? b : a; W[h]++; p.push(h); }
    paths.push(p);
  }
  return { W, paths };
}
export const silts = W => { const out = []; for (let i = FIRST; i < N; i++) if (W[i] >= BAL.siltAt) out.push(i); return out; };

// ---------- a game ----------
// Players are seat numbers. s is plain JSON.
export function newGame(n, cities, rnd = Math.random) {
  const deck = SEASONS.map((_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const f = flowPaths(START, 4, 0), each = v => Array.from({ length: n }, (_, p) => v(p));
  return {
    n, L: START.slice(), W: f.W, paths: f.paths, own: new Array(N).fill(-1), typ: new Array(N).fill(0), k: new Array(N).fill(0),
    vp: each(() => 0), co: each(p => BAL.coins + (cities?.[p] === 'toll' ? 3 : 0)), cnt: each(() => [0, 0, 0]),
    city: each(p => cities?.[p] || ''), rest: each(() => []), r: 1, start: 0, deck: deck.slice(0, BAL.rounds),
    from: each(() => [0, 0, 0]), // VP so far from ships, farms, monuments
  };
}
export const season = (s, r = s.r) => { const d = SEASONS[s.deck[r - 1]]; return d ? { name: d[0], n: d[1], right: d[2] } : null; };
export const isNear = (s, p, i) => s.own[i] === p || near[i].some(j => s.own[j] === p);
export const hand = (s, p) => CARDS.filter(c => !s.rest[p].includes(c));
export const turnOrder = s => [...Array(s.n).keys()].sort((a, b) => s.vp[b] - s.vp[a] || (a - s.start + s.n) % s.n - (b - s.start + s.n) % s.n);
export const setupOrder = (n, start = 0) => { const a = Array.from({ length: n }, (_, j) => (start + j) % n); return [...a.map(p => [p, 'port']), ...a.reverse().map(p => [p, 'farm'])]; };

const tollOf = (s, o) => (s.city[o] === 'toll' ? 2 : BAL.toll);
// A route is a list of hexes from one of your ports to the coast. Returns { ports, vp, pay: { rival: coins }, cost } or null.
export function routeInfo(s, p, route) {
  if (!Array.isArray(route) || !route.length) return null;
  const a = route[0];
  if (s.typ[a] !== PORT || s.own[a] !== p || (!s.W[a] && s.city[p] !== 'ferry')) return null;
  if (row[route[route.length - 1]] !== ROWS) return null;
  let ports = 0, cost = 0; const pay = {};
  for (let j = 0; j < route.length; j++) {
    const i = route[j];
    if (j && (!kids[route[j - 1]]?.includes(i) || !s.W[i])) return null;
    if (s.typ[i] !== PORT) continue;
    if (s.own[i] === p) ports++;
    else if (s.city[p] !== 'ferry') { const t = tollOf(s, s.own[i]); pay[s.own[i]] = (pay[s.own[i]] || 0) + t; cost += t; }
  }
  return { ports, vp: BAL.ship[Math.min(ports, 4)], pay, cost };
}
// The shipping deals worth offering, best first.
export function shipOptions(s, p, extra = 0) {
  const seen = new Map();
  const walk = path => {
    const i = path[path.length - 1];
    if (!kids[i]) { const f = routeInfo(s, p, path); if (f && f.cost + extra <= s.co[p]) { const key = path[0] + '|' + f.vp + '|' + JSON.stringify(f.pay); if (!seen.has(key)) seen.set(key, { route: path, ...f }); } return; }
    kids[i].forEach(j => { if (s.W[j]) walk([...path, j]); });
  };
  for (let i = FIRST; i < N; i++) if (s.typ[i] === PORT && s.own[i] === p && (s.W[i] || s.city[p] === 'ferry')) walk([i]);
  // leave out any deal another one beats: at least as many VP, and no rival paid more
  const all = [...seen.values()].sort((a, b) => b.vp - a.vp || a.cost - b.cost), keep = [];
  all.forEach(o => { if (!keep.some(k => k.vp >= o.vp && Object.entries(k.pay).every(([q, t]) => t <= (o.pay[q] || 0)))) keep.push(o); });
  return keep;
}

// What a move costs, or null if it isn't allowed. A move is { c: card, i: hex, m: 1|2 levels, from: hex moved, route, via: 1 when the Overseer does it }.
export function cost(s, p, mv) {
  const { c, i, from } = mv; let v = null;
  const hex = Number.isInteger(i) && i >= FIRST && i < N;
  if (c === 'market') v = mv.via ? null : 0;
  else if (c === 'ship') { const f = routeInfo(s, p, mv.route); v = f ? f.cost : null; }
  else if (!hex) v = null;
  else if (c === 'dig' || c === 'levee') {
    const m = mv.m === 2 ? 2 : 1, to = s.L[i] + (c === 'dig' ? -m : m);
    if (to >= 0 && to <= BAL.maxLevel) v = (isNear(s, p, i) ? (s.city[p] === 'dredge' ? 0 : BAL.near) : BAL.far) + (m - 1) * BAL.second;
  } else if (c === 'port' || c === 'farm') {
    const t = c === 'port' ? 0 : 1, have = s.cnt[p][t], tab = t ? BAL.farm : BAL.port, full = have >= tab.length;
    if (!s.typ[i] && (!full || (s.typ[from] === t + 1 && s.own[from] === p))) v = t && s.city[p] === 'mill' ? 1 : full ? BAL.move : tab[have];
  } else if (c === 'monument' && s.cnt[p][2] < BAL.stagesTotal) {
    if (!s.typ[i] && !s.W[i]) v = BAL.stage[0];
    else if (s.typ[i] === MON && s.own[i] === p && s.k[i] < BAL.stage.length) v = BAL.stage[s.k[i]];
  }
  if (v == null) return null;
  if (mv.via) { if (!s.rest[p].includes(c) || c === 'overseer') return null; v += BAL.overseer; }
  return v <= s.co[p] ? v : null;
}
// Do a move whose cost has been checked. `free` is used for the two setup builds.
export function apply(s, p, mv, c = cost(s, p, mv)) {
  const { i } = mv;
  if (mv.c === 'ship') {
    const f = routeInfo(s, p, mv.route);
    s.co[p] -= c; s.vp[p] += f.vp; s.from[p][0] += f.vp;
    Object.entries(f.pay).forEach(([o, t]) => { s.co[o] += t; });
    return f;
  }
  s.co[p] -= c;
  if (mv.c === 'dig') s.L[i] -= mv.m === 2 ? 2 : 1;
  else if (mv.c === 'levee') s.L[i] += mv.m === 2 ? 2 : 1;
  else if (mv.c === 'market') s.co[p] += BAL.market;
  else if (mv.c === 'monument') { s.k[i] = s.typ[i] ? s.k[i] + 1 : 1; s.own[i] = p; s.typ[i] = MON; s.cnt[p][2]++; }
  else {
    const t = mv.c === 'port' ? 0 : 1, tab = t ? BAL.farm : BAL.port;
    if (s.cnt[p][t] >= tab.length) { s.typ[mv.from] = 0; s.own[mv.from] = -1; s.k[mv.from] = 0; } else s.cnt[p][t]++;
    s.own[i] = p; s.typ[i] = t + 1; s.k[i] = t ? Math.min(BAL.fertCap, s.W[i]) : 0;
  }
  return null;
}

// Coins, farms and monuments. Returns what happened, hex by hex: { i, p, t, coins | vp | fert | lost }.
export function harvest(s) {
  const ev = [];
  for (let p = 0; p < s.n; p++) s.co[p] += BAL.base;
  for (let i = FIRST; i < N; i++) {
    const t = s.typ[i], p = s.own[i], w = s.W[i]; if (!t) continue;
    if (t === PORT) { const v = w * BAL.coinValue[row[i]]; if (v) { s.co[p] += v; ev.push({ i, p, t, coins: v }); } }
    else if (t === FARM) {
      if (w) { const b = s.k[i]; s.k[i] = Math.min(BAL.fertCap, b + w); if (s.k[i] > b) ev.push({ i, p, t, fert: s.k[i] - b }); }
      else if (s.k[i]) { s.k[i]--; s.vp[p] += BAL.farmVP; s.from[p][1] += BAL.farmVP; ev.push({ i, p, t, vp: BAL.farmVP }); }
    } else if (w && !(s.city[p] === 'stilt' && w === 1)) { s.k[i]--; ev.push({ i, p, t, lost: 1 }); if (!s.k[i]) { s.typ[i] = 0; s.own[i] = -1; } }
  }
  return ev;
}
// Steps 3 to 6 of a round. played = the orders each seat used this round.
export function endRound(s, played) {
  const before = { L: s.L.slice(), W: s.W.slice(), paths: s.paths, k: s.k.slice(), typ: s.typ.slice(), own: s.own.slice(), vp: s.vp.slice(), co: s.co.slice() };
  const d = season(s), f = flowPaths(s.L, d.n, d.right);
  s.W = f.W; s.paths = f.paths;
  const up = silts(s.W).filter(i => s.L[i] < BAL.maxLevel); up.forEach(i => { s.L[i]++; });
  const ev = harvest(s);
  // Played orders rest next round, and last round's come back. The Night Court keeps its slot I order.
  s.rest = played.map((o, p) => o.filter((c, j) => c && !(j === 0 && s.city[p] === 'court')));
  s.start = (s.start + 1) % s.n; s.r++;
  return { before, up, ev };
}
export const stageVP = (s, i) => (s.W[i] ? BAL.monWet : near[i].some(j => s.W[j]) ? BAL.monRiver : BAL.monDry);
export function finalScore(s) {
  return s.vp.map((v, p) => {
    let mon = 0, stages = 0;
    for (let i = FIRST; i < N; i++) if (s.typ[i] === MON && s.own[i] === p) { mon += s.k[i] * stageVP(s, i); stages += s.k[i]; }
    const coins = Math.floor(s.co[p] / BAL.coinsPerVP);
    return { p, ship: s.from[p][0], farm: s.from[p][1], mon, coins, total: v + mon + coins, stages, purse: s.co[p] };
  });
}
export const ranking = f => f.slice().sort((a, b) => b.total - a.total || b.stages - a.stages || b.purse - a.purse);
