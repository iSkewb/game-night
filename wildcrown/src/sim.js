// The whole game world. Every computer runs this same code on the same orders and gets the same result (lockstep),
// so only orders travel over the network. Rules for this file: no Math.random, no Date, no sin/cos/pow/hypot.
import { TPS, UNITS, BLDS, TECHS, FACTIONS, DECREES, GATHER, CARRY, START, SITE_GOLD, DEC_COST, DEC_MORE, RESTOCK, MONUMENT_SECS, MAPS, RES } from './data.js';
import { makeMap, rng, TREE, GOLD, STONE, BERRY, FISH } from './map.js';
import { think } from './ai.js';

const RK = { [TREE]: 'w', [GOLD]: 'g', [STONE]: 's', [BERRY]: 'f', [FISH]: 'f' };
const cls = (u, s) => { if (s[s.length - 1] === '!') s = s.slice(0, -1); return u.k === s || u.cls.includes(s); };
const SEL = {
  all: () => true, mil: u => !u.cls.includes('vil') && !u.cls.includes('fish') && u.k !== 'walker', melee: u => u.atk > 0 && !u.rng && !u.cls.includes('sie') && u.k !== 'walker' && u.k !== 'boom',
  shoot: u => !!u.p && !u.cls.includes('sie'),
};
const sel = (u, s) => SEL[s] ? SEL[s](u) : cls(u, s);
export const isMil = k => !UNITS[k].cls.includes('vil') && !UNITS[k].cls.includes('fish');
const isSea = k => !!UNITS[k].sea;

/* ---------- setup ---------- */
export function newGame(cfg) {
  // cfg: seed, map, mins, pop, players:[{name,fac,color,team,bot}]
  const M = makeMap(cfg.seed, cfg.players.length, MAPS[cfg.map]), n = M.n, N = n * n;
  const S = { t: 0, cfg, n, M, blk: new Int32Array(N), gate: new Int8Array(N), res: M.res, amt: M.amt, ents: new Map(), units: [], blds: [], proj: [], fxq: [], P: [], sites: M.sites, mk: { f: 100, w: 100, s: 130 },
    nid: 1, gid: 1, gp: new Map(), R: rng(cfg.seed ^ 0x5bd1e995), over: null, on: null, resv: 0, budget: 0, sea: MAPS[cfg.map].sea || 0 };
  for (let i = 0; i < N; i++) S.blk[i] = M.ter[i] === 1 ? -1 : M.res[i] ? -2 : 0; // -1 water, -2 trees and mines, above 0 a building
  pathInit(S);
  cfg.players.forEach((c, i) => {
    const F = FACTIONS[c.fac], s = M.starts[i], p = { i, name: c.name, fac: c.fac, F, color: c.color, team: c.team, bot: c.bot || null, level: c.bot || 'normal', res: { ...START }, age: 1, tech: {}, busy: {}, dec: [], offer: null, offerAt: 0,
      pop: 0, cap: 0, popMax: (cfg.pop || 120) + (F.popMax || 0), cd: {}, dead: false, timers: {}, stat: { kill: 0, lost: 0, razed: 0, got: 0, made: 0 }, ai: null, st: {}, bst: {}, eco: {}, home: { x: s.x, y: s.y } };
    if (F.start) for (const r in F.start) p.res[r] += F.start[r];
    S.P.push(p); restat(S, p);
    const b = addB(S, i, 'hall', s.x - 2, s.y - 2, true); p.hall = b.id; addB(S, i, 'castle', s.cx - 2, s.cy - 2, true);
    for (let k = 0; k < 6 + (F.vils || 0); k++) addU(S, i, 'vil', s.x + (k % 3 - 1) * .9 - s.dx * 3.2, s.y + (k > 2 ? .8 : -.4) - s.dy * 3.2);
    addU(S, i, 'scout', s.x - s.dx * 5, s.y - s.dy * 5);
    if (wild(S) !== 'buy') offer(S, p, 1);
  });
  return S;
}
const wild = S => S.cfg.wild || 'pick';
export function restat(S, p) {
  const F = p.F, fx = [], eco = { fish: 0, farm: 0, f: 0, w: 0, g: 0, s: 0, carry: 0, build: 0, train: 0, itrain: 0, vtrain: 0, bank: 0, fee: 0, heal: 0, conv: 0, bregen: 0, plunder: 0 };
  const addE = e => { for (const k in e) eco[k] += e[k]; };
  fx.push(...F.fx); addE(F.eco);
  for (const t in p.tech) { const T = TECHS[t]; if (T.fx) fx.push(...T.fx); if (T.eco) addE(T.eco); }
  for (const d of p.dec) if (DECREES[d].fx) fx.push(...DECREES[d].fx);
  const has = d => p.dec.includes(d);
  if (has('mob') || has('walk')) eco.vtrain += .3;
  if (has('quick')) eco.build += 2; if (has('nets2')) eco.fish += .4;
  if (has('haste')) { for (const k of ['farm', 'f', 'w', 'g', 's', 'build', 'train']) eco[k] += .25; }
  if (p.level === 'brutal' && p.bot) for (const k of ['farm', 'f', 'w', 'g', 's']) eco[k] += .3;
  if (p.level === 'easy' && p.bot) for (const k of ['farm', 'f', 'w', 'g', 's']) eco[k] -= .25;
  p.eco = eco; const old = p.st, oldB = p.bst; p.st = {}; p.bst = {};
  const run = (s, test) => { for (const m of ['add', 'mul']) for (const [q, st, how, v] of fx) if (how === m && test(q)) { if (st in s && st !== 'bld') { s[st] = how === 'add' ? s[st] + v : s[st] * v; } else if (how === 'add') s.bon[st] = (s.bon[st] || 0) + v; } };
  for (const k in UNITS) { const u = UNITS[k], s = { hp: u.hp, atk: u.atk, ma: u.ma, pa: u.pa, rng: u.rng, rate: u.rate, spd: u.spd, bon: { ...u.bon }, area: u.area || 0, r: u.r };
    run(s, q => k === 'walker' ? q === 'bld' : q !== 'bld' && q !== 'tow' && sel(u, q));
    if (has('haste')) { s.spd *= 1.25; s.rate /= 1.25; }
    if (has('cannons') && SEL.shoot(u)) { s.area = Math.max(s.area, 1); s.boom = 1; }
    if (has('cows') && (k === 'cata' || k === 'treb')) s.area *= 1.7;
    if (has('pegasus') && u.cls.includes('cav')) s.fly = 1;
    if (has('tiny') && isMil(k) && !u.cls.includes('wild')) s.pop = u.pop * .5;
    s.scale = has('giants') ? 1.4 : has('tiny') && isMil(k) ? .62 : 1; s.r = u.r * (s.scale > 1 ? 1.2 : s.scale < 1 ? .72 : 1);
    if (u.fly || u.over) s.fly = 1;
    s.hp = Math.round(s.hp); p.st[k] = s; }
  for (const k in BLDS) { const b = BLDS[k], s = { hp: b.hp, atk: b.atk || 0, rng: b.rng || 0, rate: b.rate || 0, ma: b.ma, pa: b.pa, arrows: b.arrows || 0, bon: { ...b.bon } };
    if (!s.atk && !b.wall && has('angry')) { s.atk = 8; s.rng = 6.5; s.rate = 2; s.arrows = 1; }
    if (k === 'house' && has('haunt')) { s.atk = Math.max(s.atk, 9); s.rng = Math.max(s.rng, 6); s.rate = 1.8; s.arrows = Math.max(1, s.arrows + (has('angry') ? 1 : 0)); }
    const tow = s.atk > 0; run(s, q => q === 'bld' || (q === 'tow' && tow)); s.hp = Math.round(s.hp); p.bst[k] = s; }
  for (const e of S.units) if (e.o === p.i && old[e.k]) { const d = p.st[e.k].hp - old[e.k].hp; if (d) e.hp = Math.max(1, e.hp + d); }
  for (const e of S.blds) if (e.o === p.i && oldB[e.k]) { const d = p.bst[e.k].hp / oldB[e.k].hp; if (d !== 1) e.hp *= d; }
}
export function unitCost(p, k) { const u = UNITS[k], c = { ...u.cost }, D = p.F.discU; let m = 1; if (D) for (const q in D) if (cls(u, q)) m = D[q]; if (k === 'vil' && p.F.discV) m = p.F.discV; if (p.dec.includes('tiny') && isMil(k) && !u.cls.includes('wild')) m *= .8; for (const r in c) c[r] = Math.round(c[r] * m); return c; }
export function techCost(p, k) { const c = TECHS[k].cost, m = p.F.techs; if (!m || k === 'age2' || k === 'age3') return c; const o = {}; for (const r in c) o[r] = Math.round(c[r] * m); return o; }
export function bldCost(p, k) { const c = { ...BLDS[k].cost }, m = ((p.F.disc && p.F.disc[k]) || 1) * (p.dec.includes('quick') ? .8 : 1); if (m !== 1) for (const r in c) c[r] = Math.max(1, Math.round(c[r] * m)); return c; }
export const canPay = (p, c) => { for (const r in c) if (p.res[r] < c[r]) return false; return true; };
const pay = (p, c, m = 1) => { for (const r in c) p.res[r] -= c[r] * m; };
export const uname = (p, k) => (p.F.names && p.F.names[k]) || ((UNITS[k] && UNITS[k].up && techLevel(p, k)) ? UNITS[k].up[techLevel(p, k) - 1] : (UNITS[k] || BLDS[k]).n);
export function techLevel(p, k) { let l = 0; for (const t in p.tech) { const T = TECHS[t]; if (T.up === k || (T.up === 'siege' && ['ram', 'cata', 'balli'].includes(k))) l++; } return Math.min(l, UNITS[k].up ? UNITS[k].up.length : 0); }
const count = (S, p, k) => { let c = 0; for (const b of S.blds) if (b.o === p.i && b.k === k && b.done) c++; return c; };
// Why something is not available yet: '' means it is.
export function lockB(S, p, k) { const b = BLDS[k]; if (k === 'bazaar' && wild(S) === 'pick') return 'no'; if (p.age < b.age) return 'age' + b.age; if (b.need && !b.need.split('|').some(x => count(S, p, x))) return 'need:' + b.need.split('|')[0]; return ''; }
export function lockU(S, p, k) { const u = UNITS[k]; if (p.age < u.age) return 'age' + u.age; if (u.need && !p.tech[u.need]) return 'tech:' + u.need; if (u.dec && !p.dec.includes(u.dec)) return 'no'; if ((u.cls.includes('uu') && p.F.uu !== k) || (u.cls.includes('us') && p.F.us !== k)) return 'no'; return ''; }
export function lockT(S, p, k) { const t = TECHS[k]; if (t.fac && t.fac !== p.fac) return 'no'; if (p.tech[k]) return 'done'; if (p.busy[k]) return 'busy'; if (k === 'age2' && p.age !== 1) return p.age > 1 ? 'done' : 'no'; if (k === 'age3') { if (p.age > 2) return 'done'; if (p.age < 2) return 'age2'; } else if (p.age < t.age) return 'age' + t.age; if (t.req && !p.tech[t.req]) return 'tech:' + t.req; if (k === 'age2' && ageNeed(S, p) < 2) return 'two'; if (k === 'age3' && ageNeed(S, p) < 2) return 'two'; return ''; }
export function ageNeed(S, p) { const s = new Set(); for (const b of S.blds) if (b.o === p.i && b.done && BLDS[b.k].age === p.age && !BLDS[b.k].wall && b.k !== 'house' && b.k !== 'farm' && b.k !== 'hall') s.add(b.k); return s.size; }
const ally = (S, a, b) => S.P[a].team === S.P[b].team;
const ev = (S, e) => { if (S.on) S.on(e); };

/* ---------- things in the world ---------- */
export function addU(S, o, k, x, y, x2) {
  x = Math.max(.6, Math.min(S.n - .6, x)); y = Math.max(.6, Math.min(S.n - .6, y));
  const p = S.P[o], st = p.st[k], u = { id: S.nid++, o, k, u: 1, x, y, px: x, py: y, fx: 0, fy: 1, hp: st.hp, ord: null, q: [], path: null, pi: 0, pd: null, rp: 0, cd: 0, at: -99, act: 0, ca: 0, cr: '', post: null, stuck: 0, lx: x, ly: y, slow: 0, fz: 0, die: 0, run: 0, born: S.t, ...x2 };
  if (!st.fly) { const c = free(S, x, y, isSea(k) ? SEA : p.team); if (c) { u.x = u.px = u.lx = c[0]; u.y = u.py = u.ly = c[1]; } }
  S.units.push(u); S.ents.set(u.id, u); p.pop += popOf(p, k); ev(S, { e: 'born', u }); return u;
}
export const popOf = (p, k) => p.st[k].pop ?? UNITS[k].pop;
function free(S, x, y, team) { // nearest open spot
  const n = S.n, cx = Math.floor(x), cy = Math.floor(y); if (cx >= 0 && cy >= 0 && cx < n && cy < n && pass(S, cy * n + cx, team)) return null;
  for (let r = 1; r < (team === SEA ? 60 : 14); r++) { let best = null, bd = 1e9; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.abs(i) !== r && Math.abs(j) !== r) continue; const X = cx + i, Y = cy + j; if (X < 0 || Y < 0 || X >= n || Y >= n || !pass(S, Y * n + X, team)) continue; const d = (X + .5 - x) * (X + .5 - x) + (Y + .5 - y) * (Y + .5 - y); if (d < bd) { bd = d; best = [X + .5, Y + .5]; } } if (best) return best; }
  return null;
}
// Where something can go is one number. 0 to 5: a team on foot (its own gates open). 100 and up: the same team, with boats
// for crossing water. SEA: ships, which stay on the water.
const SEA = -2, BOATS = 100, WET = 2.4;
const pass = (S, c, team) => { const v = S.blk[c]; return team === SEA ? v === -1 : v === 0 || (team >= BOATS ? v === -1 || S.gate[c] === team - BOATS + 1 : S.gate[c] === team + 1); };
const cellOf = (S, u) => Math.floor(u.y) * S.n + Math.floor(u.x);
export const afloat = (S, u) => !isSea(u.k) && S.blk[cellOf(S, u)] === -1 && !S.P[u.o].st[u.k].fly && !S.P[u.o].wade; // a land unit in a small boat: slower, soft, cannot fight
const dom = (S, u) => { const p = S.P[u.o]; return isSea(u.k) ? SEA : p.sail || S.blk[cellOf(S, u)] === -1 ? p.team + BOATS : p.team; };
const canHit = (S, u, st, t) => t.b || isSea(u.k) || st.fly || st.rng > 0 || S.P[u.o].wade || S.blk[cellOf(S, t)] !== -1; // nobody swims out to stab a ship
export function canPlace(S, p, k, x, y) {
  const s = BLDS[k].size, n = S.n; if (x < 1 || y < 1 || x + s > n - 1 || y + s > n - 1) return false;
  if (k === 'dock') { // on a shore: some of it over water, one side open to boats and one to builders
    let w = 0, a = 0, b = 0; for (let j = -1; j <= s; j++) for (let i = -1; i <= s; i++) { const c = (y + j) * n + x + i, v = S.blk[c], q = j < 0 || i < 0 || j === s || i === s; if (q) { if (v === -1) a++; else if (v === 0) b++; } else { if ((v !== 0 && v !== -1) || S.res[c] || S.farm?.has(c)) return false; if (v === -1) w++; } }
    if (w < 2 || w > 8 || a < 3 || b < 2) return false; for (const q of S.sites) if (x < q.x + 1.5 && x + s > q.x - 1.5 && y < q.y + 1.5 && y + s > q.y - 1.5) return false; return true; }
  for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const c = (y + j) * n + x + i, v = S.blk[c]; if (v !== 0 || S.farm?.has(c)) { if (k === 'gate' && v > 0) { const w = S.ents.get(v); if (w && w.o === p.i && BLDS[w.k].wall && !BLDS[w.k].gate) continue; } return false; } }
  for (const q of S.sites) if (x < q.x + 1.5 && x + s > q.x - 1.5 && y < q.y + 1.5 && y + s > q.y - 1.5) return false;
  return true;
}
export function addB(S, o, k, x, y, done) {
  const p = S.P[o], B = BLDS[k], st = p.bst[k], b = { id: S.nid++, o, k, b: 1, x, y, s: B.size, cx: x + B.size / 2, cy: y + B.size / 2, hp: done ? st.hp : Math.max(1, st.hp * .05), prog: done ? 1 : 0, done: false, q: [], rally: null, cd: 0, tm: 0, worker: 0, nb: 0, born: S.t };
  S.blds.push(b); S.ents.set(b.id, b); S.farm ||= new Set();
  for (let j = 0; j < b.s; j++) for (let i = 0; i < b.s; i++) { const c = (y + j) * S.n + x + i; if (B.flat) S.farm.add(c); else S.blk[c] = b.id; if (B.gate) S.gate[c] = p.team + 1; }
  if (!B.flat) for (const u of S.units) if (u.x > x - .1 && u.y > y - .1 && u.x < x + b.s + .1 && u.y < y + b.s + .1 && !S.P[u.o].st[u.k].fly) { const c = free(S, u.x, u.y, isSea(u.k) ? SEA : S.P[u.o].team); if (c) { u.x = c[0]; u.y = c[1]; u.path = null; } }
  if (done) finish(S, b); ev(S, { e: 'place', b }); return b;
}
function finish(S, b) { const p = S.P[b.o]; b.done = true; if (b.k === 'dock') p.sail = 1; if (b.k === 'bazaar') stock(S, p); b.prog = 1; b.doneAt = S.t; p.cap += BLDS[b.k].pop || 0; if (b.k === 'hall' && p.F.popStart && !p.gotStart) { p.gotStart = 1; p.cap += p.F.popStart; } if (S.t) ev(S, { e: 'built', b }); if (b.k === 'monument') { b.tm = S.t + MONUMENT_SECS * TPS; ev(S, { e: 'monument', b }); } }
function removeB(S, b) {
  const p = S.P[b.o]; for (let j = 0; j < b.s; j++) for (let i = 0; i < b.s; i++) { const c = (b.y + j) * S.n + b.x + i; if (S.blk[c] === b.id) S.blk[c] = S.M.ter[c] === 1 ? -1 : 0; S.gate[c] = 0; if (BLDS[b.k].flat) S.farm.delete(c); }
  if (b.done) p.cap -= BLDS[b.k].pop || 0; for (const q of b.q) if (q.t) { delete p.busy[q.k]; pay(p, techCost(p, q.k), -1); } else pay(p, q.c, -1);
  b.gone = 1; S.ents.delete(b.id);
}

/* ---------- pathfinding ---------- */
let G, FROM, STAMP, CLOSED, stampN = 0, HN, HF, hl = 0;
function pathInit(S) { const N = S.n * S.n; if (!G || G.length < N) { G = new Float32Array(N); FROM = new Int32Array(N); STAMP = new Int32Array(N); CLOSED = new Int32Array(N); HN = new Int32Array(N * 4); HF = new Float32Array(N * 4); stampN = 0; } }
function push(c, f) { let i = hl++; while (i > 0) { const q = (i - 1) >> 1; if (HF[q] <= f) break; HF[i] = HF[q]; HN[i] = HN[q]; i = q; } HF[i] = f; HN[i] = c; }
function popMin() { const r = HN[0], c = HN[--hl], f = HF[hl]; let i = 0; for (;;) { let q = 2 * i + 1; if (q >= hl) break; if (q + 1 < hl && HF[q + 1] < HF[q]) q++; if (HF[q] >= f) break; HF[i] = HF[q]; HN[i] = HN[q]; i = q; } HF[i] = f; HN[i] = c; return r; }
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
function findPath(S, team, sx, sy, x0, y0, x1, y1) { // to anywhere in the rectangle of cells x0..x1, y0..y1
  const n = S.n, st = Math.floor(sy) * n + Math.floor(sx); stampN++; hl = 0;
  const H = (x, y) => { const dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0, dy = y < y0 ? y0 - y : y > y1 ? y - y1 : 0; return (dx > dy ? dx + dy * .414 : dy + dx * .414) * 1.08; };
  G[st] = 0; FROM[st] = -1; STAMP[st] = stampN; let best = st, bh = H(st % n, (st / n) | 0); push(st, bh); let cnt = 0;
  const boats = team >= BOATS, lim = boats ? 9000 : 5200;
  while (hl && cnt < lim) {
    const c = popMin(); if (CLOSED[c] === stampN) continue; CLOSED[c] = stampN; cnt++; const cx = c % n, cy = (c / n) | 0, h = H(cx, cy); if (h < bh) { bh = h; best = c; if (h === 0) break; }
    for (let d = 0; d < 8; d++) { const x = cx + DX[d], y = cy + DY[d]; if (x < 0 || y < 0 || x >= n || y >= n) continue; const q = y * n + x; if (CLOSED[q] === stampN || !pass(S, q, team)) continue;
      if (d > 3 && (!pass(S, cy * n + x, team) || !pass(S, y * n + cx, team))) continue; const g = G[c] + (d > 3 ? 1.414 : 1) * (boats && S.blk[q] === -1 ? WET : 1) + (team === SEA && (S.blk[q - 1] !== -1 || S.blk[q + 1] !== -1 || S.blk[q - n] !== -1 || S.blk[q + n] !== -1) ? .8 : 0); if (STAMP[q] !== stampN || g < G[q]) { STAMP[q] = stampN; G[q] = g; FROM[q] = c; push(q, g + H(x, y)); } }
  }
  S.budget -= cnt; const raw = []; for (let c = best; c !== -1 && raw.length < 9000; c = FROM[c]) raw.push(c); raw.reverse();
  const out = []; let ax = sx, ay = sy, i = 1; // straighten
  while (i < raw.length) { let j = i, lim = Math.min(raw.length - 1, i + 22); for (let k = lim; k > i; k = k - (k - i > 6 ? 3 : 1)) if (sees(S, ax, ay, raw[k] % n + .5, ((raw[k] / n) | 0) + .5, team)) { j = k; break; } ax = raw[j] % n + .5; ay = ((raw[j] / n) | 0) + .5; out.push(ax, ay); i = j + 1; }
  out.ok = bh === 0; return out;
}
function sees(S, x0, y0, x1, y1, team) { // can you walk it in a straight line?
  const dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy); if (L > 26) return false; if (L < .01) return true; const wd = team === SEA ? .6 : .22, m = Math.ceil(L / .3), n = S.n, ox = -dy / L * wd, oy = dx / L * wd, boats = team >= BOATS, w0 = boats && S.blk[Math.floor(y0) * n + Math.floor(x0)] === -1;
  for (let k = 1; k <= m; k++) { const t = k / m, x = x0 + dx * t, y = y0 + dy * t; if (!pass(S, Math.floor(y + oy) * n + Math.floor(x + ox), team) || !pass(S, Math.floor(y - oy) * n + Math.floor(x - ox), team)) return false; if (boats && (S.blk[Math.floor(y) * n + Math.floor(x)] === -1) !== w0) return false; } return true;
}
// Walk towards a point (or the edge of a rectangle of cells). True once within tol.
function nav(S, u, st, x, y, tol, rect) {
  const dx = x - u.x, dy = y - u.y, d2 = dx * dx + dy * dy; if (!rect && d2 <= tol * tol) return true; const team = dom(S, u);
  if (st.fly) { step(S, u, st, x, y, true); return false; }
  const moved = !u.pd || Math.abs(u.pd[0] - x) + Math.abs(u.pd[1] - y) > (rect ? .1 : .6 + Math.sqrt(d2) * .12);
  if ((!u.path || moved) && S.t >= u.rp) {
    if (S.budget <= 0) return false; u.rp = S.t + 6; u.pd = [x, y]; u.pi = 0;
    if (rect) u.path = findPath(S, team, u.x, u.y, rect[0], rect[1], rect[2], rect[3]);
    else if (sees(S, u.x, u.y, x, y, team)) { u.path = [x, y]; u.path.ok = true; }
    else { const g = u.ord && u.ord.gid, w = g && S.gp.get(g); let got = null;
      if (w) for (let i = w.length - 2; i >= 0; i -= 2) if (sees(S, u.x, u.y, w[i], w[i + 1], team)) { got = w.slice(i); break; }
      if (!got) { got = findPath(S, team, u.x, u.y, Math.floor(x), Math.floor(y), Math.floor(x), Math.floor(y)); if (g && got.ok) { S.gp.set(g, got.slice()); if (S.gp.size > 80) S.gp.delete(S.gp.keys().next().value); } }
      const L = got.length, qx = L > 2 ? got[L - 4] : u.x, qy = L > 2 ? got[L - 3] : u.y; if (L && sees(S, qx, qy, x, y, team)) { got[L - 2] = x; got[L - 1] = y; } u.path = got; }
  }
  if (!u.path) return false;
  if (u.pi >= u.path.length) { if (S.t >= u.rp + 8) { u.path = null; u.stuck++; } return false; }
  let wx = u.path[u.pi], wy = u.path[u.pi + 1]; const last = u.pi + 2 >= u.path.length, a = wx - u.x, b = wy - u.y; if (a * a + b * b < (last ? .02 : .16)) { u.pi += 2; if (u.pi >= u.path.length) return false; wx = u.path[u.pi]; wy = u.path[u.pi + 1]; }
  step(S, u, st, wx, wy, false);
  if ((S.t + u.id) % 12 === 0) { const mx = u.x - u.lx, my = u.y - u.ly; if (mx * mx + my * my < .03) { u.stuck++; u.path = null; u.rp = S.t + 2; } else if (u.stuck) u.stuck--; u.lx = u.x; u.ly = u.y; }
  return false;
}
function step(S, u, st, x, y, fly) {
  const dx = x - u.x, dy = y - u.y, d = Math.sqrt(dx * dx + dy * dy); if (d < 1e-6) return; let v = st.spd / TPS; if (u.slow > S.t) v *= .6; if (!fly && afloat(S, u)) v *= .75; if (u.ord && u.ord.gs && u.ord.gs < st.spd) v *= u.ord.gs / st.spd; if (v > d) v = d;
  u.fx = dx / d; u.fy = dy / d; u.act = 1; u.run++; tryMove(S, u, u.fx * v, u.fy * v, fly);
}
function tryMove(S, u, dx, dy, fly) {
  const n = S.n, team = dom(S, u); let x = u.x + dx, y = u.y + dy; if (x < .5) x = .5; if (y < .5) y = .5; if (x > n - .5) x = n - .5; if (y > n - .5) y = n - .5; if (fly) { u.x = x; u.y = y; return; }
  const c0 = Math.floor(u.y) * n + Math.floor(u.x), c = Math.floor(y) * n + Math.floor(x); if (c === c0 || pass(S, c, team) || !pass(S, c0, team)) { u.x = x; u.y = y; return; }
  if (pass(S, Math.floor(u.y) * n + Math.floor(x), team)) u.x = x; else if (pass(S, Math.floor(y) * n + Math.floor(u.x), team)) u.y = y;
}

/* ---------- who is near ---------- */
const HC = 3; let hash = [], hw = 0;
function rehash(S) { hw = Math.ceil(S.n / HC); const N = hw * hw; if (hash.length !== N) hash = Array.from({ length: N }, () => []); else for (let i = 0; i < N; i++) if (hash[i].length) hash[i].length = 0; for (const u of S.units) hash[Math.floor(u.y / HC) * hw + Math.floor(u.x / HC)].push(u); }
export function around(S, x, y, r, f) { const a = Math.max(0, Math.floor((x - r) / HC)), b = Math.min(hw - 1, Math.floor((x + r) / HC)), c = Math.max(0, Math.floor((y - r) / HC)), d = Math.min(hw - 1, Math.floor((y + r) / HC)), r2 = r * r; for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const L = hash[j * hw + i]; for (let k = 0; k < L.length; k++) { const u = L[k]; if (u.gone) continue; const q = (u.x - x) * (u.x - x) + (u.y - y) * (u.y - y); if (q <= r2) f(u, q); } } }
export const bdist = (b, x, y) => { const dx = x < b.x ? b.x - x : x > b.x + b.s ? x - b.x - b.s : 0, dy = y < b.y ? b.y - y : y > b.y + b.s ? y - b.y - b.s : 0; return Math.sqrt(dx * dx + dy * dy); };
const touch = (b, u) => { const x = Math.floor(u.x), y = Math.floor(u.y); return x >= b.x - 1 && y >= b.y - 1 && x <= b.x + b.s && y <= b.y + b.s; };
const gap = (S, u, t) => t.b ? bdist(t, u.x, u.y) : Math.sqrt((u.x - t.x) * (u.x - t.x) + (u.y - t.y) * (u.y - t.y)) - S.P[t.o].st[t.k].r;
function separate(S) {
  const U = S.units; for (let i = 0; i < U.length; i++) { const u = U[i]; if (u.gone || (S.t + u.id) % 2) continue; const ru = S.P[u.o].st[u.k], soft = u.act === 3 || ((u.k === 'vil' || u.k === 'fisher') && u.ord && u.ord.t !== 'move'); let px = 0, py = 0;
    around(S, u.x, u.y, ru.r + .8, (v, q) => { if (v === u) return; const rv = S.P[v.o].st[v.k], R = (ru.r + rv.r) * .92; if (!ru.fly !== !rv.fly) return; if (q >= R * R) return; if (soft && v.k === u.k) return; const d = Math.sqrt(q); if (d < .001) { px += (u.id & 1) ? .05 : -.05; py += (u.id & 2) ? .05 : -.05; return; } const w = (R - d) * (rv.r / (ru.r + rv.r)) * .7; px += (u.x - v.x) / d * w; py += (u.y - v.y) / d * w; });
    if (px || py) { const L = Math.sqrt(px * px + py * py), m = .22; if (L > m) { px *= m / L; py *= m / L; } tryMove(S, u, px, py, ru.fly); } }
}

/* ---------- fighting ---------- */
function dmgOf(S, o, k, b, t, mul) {
  const A = b ? S.P[o].bst[k] : S.P[o].st[k], T = t.b ? S.P[t.o].bst[t.k] : S.P[t.o].st[t.k], sh = b || UNITS[k].p, c = t.b ? null : UNITS[t.k].cls;
  let d = Math.max(1, A.atk - (!b && UNITS[k].pierce ? 0 : sh ? T.pa : T.ma)); if (t.b) d += A.bon.bld || 0; else for (const q of c) if (A.bon[q]) d += A.bon[q]; if (!t.b && afloat(S, t)) d *= 1.5; return d * (mul || 1);
}
function hurt(S, t, d, o, k) {
  if (t.gone || t.hp <= 0) return; t.hp -= d; t.hitAt = S.t; t.hitBy = o; const p = S.P[t.o]; if (S.t - (p.alarm || -999) > 80) { p.alarm = S.t; ev(S, { e: 'alarm', p: t.o, x: t.b ? t.cx : t.x, y: t.b ? t.cy : t.y, b: !!t.b }); }
  if (o >= 0 && !t.b && (!t.ord || t.ord.t === 'guard') && !t.tgt && t.k !== 'vil') t.wake = 1;
  if (t.hp <= 0) kill(S, t, o, k);
}
function kill(S, t, o, k) {
  if (t.gone) return; const p = S.P[t.o], q = o >= 0 && o !== t.o ? S.P[o] : null; ev(S, { e: t.b ? 'raze' : 'die', x: t.b ? t.cx : t.x, y: t.b ? t.cy : t.y, t, by: o });
  if (t.b) { const was = t.done; removeB(S, t); p.stat.lost++; if (was && o >= 0 && p.dec.includes('traps') && !BLDS[t.k].wall && t.k !== 'farm') S.fxq.push({ t: S.t + 3, k: 'trap', o: p.i, x: t.cx, y: t.cy }); if (q) { q.stat.razed++; if (was && q.eco.plunder && !BLDS[t.k].wall && t.k !== 'farm') { q.res.g += 60; ev(S, { e: 'coin', p: q.i, x: t.cx, y: t.cy, a: 60 }); } } return; }
  t.gone = 1; S.ents.delete(t.id); if (!t.npop) p.pop -= popOf(p, t.k); if (!t.temp) p.stat.lost++;
  const wild = UNITS[t.k].cls.includes('wild');
  if (t.k === 'cluck') p.timers.cluck = S.t + 120 * TPS; if (t.k === 'kraken') p.timers.kraken = S.t + 120 * TPS; if (t.k === 'dragon') p.timers.dragon = S.t + 120 * TPS; if (t.k === 'colossus') p.timers.colossus = S.t + 150 * TPS;
  if (t.temp) return;
  if (q) { if (ally(S, q.i, p.i)) return; q.stat.kill++; const pay1 = UNITS[k] && UNITS[k].bounty; if (pay1) { q.res.g += pay1; ev(S, { e: 'coin', p: q.i, x: t.x, y: t.y, a: pay1 }); }
    if (q.dec.includes('grave')) { const c = UNITS[t.k].cost; let g = 0; for (const r in c) { q.res[r] += c[r] * .32; g += c[r] * .32; } if (g) ev(S, { e: 'coin', p: q.i, x: t.x, y: t.y, a: Math.round(g) }); }
    if (!wild && q.dec.includes('turncoat') && S.R() < .28) { S.fxq.push({ t: S.t + 5, k: 'spawn', o: q.i, u: t.k, x: t.x, y: t.y }); return; } }
  const ship = isSea(t.k); if (ship && !wild && isMil(t.k) && p.dec.includes('ghost')) S.fxq.push({ t: S.t + 10, k: 'spawn', o: p.i, u: t.k, x: t.x, y: t.y, temp: 45 });
  if (!wild && !ship && isMil(t.k) && p.dec.includes('undead') && S.R() < .55) S.fxq.push({ t: S.t + 10, k: 'spawn', o: p.i, u: 'skel', x: t.x, y: t.y, temp: 45 });
  if (p.dec.includes('plague')) { ev(S, { e: 'plague', x: t.x, y: t.y }); around(S, t.x, t.y, 2.1, v => { if (!ally(S, v.o, p.i)) hurt(S, v, 11, p.i, 'plague'); }); }
}
function splash(S, o, k, x, y, r, b, main, mul) {
  const hit = []; around(S, x, y, r + .4, v => { if (!ally(S, v.o, o) && v !== main) hit.push(v); }); for (const v of hit) hurt(S, v, dmgOf(S, o, k, b, v, mul), o, k);
  for (const v of S.blds) if (!v.gone && v !== main && !ally(S, v.o, o) && bdist(v, x, y) < r * .6) hurt(S, v, dmgOf(S, o, k, b, v, mul), o, k);
}
function strike(S, u, st, t) { // a unit lands or launches one blow
  const D = UNITS[u.k], p = S.P[u.o]; u.at = S.t; u.act = 2; let rate = st.rate; if (D.rage || (p.dec.includes('rage') && !D.cls.includes('sie') && u.k !== 'vil')) rate *= .45 + .55 * Math.max(0, u.hp / st.hp); u.cd = S.t + Math.max(3, Math.round(rate * TPS)); const tx = t.b ? t.cx : t.x, ty = t.b ? t.cy : t.y, dx = tx - u.x, dy = ty - u.y, d = Math.sqrt(dx * dx + dy * dy) || 1; u.fx = dx / d; u.fy = dy / d;
  if (D.boom) { ev(S, { e: 'boom', x: u.x, y: u.y, r: st.area }); splash(S, u.o, u.k, u.x, u.y, st.area, false, null); if (t.b) { /* the sheep is touching it */ hurt(S, t, dmgOf(S, u.o, u.k, false, t) * .6, u.o, u.k); } u.temp = 1; kill(S, u, -1); return; }
  if (st.rng > 0) { launch(S, u.o, u.k, false, u.x, u.y, t, D.shot || 'arrow', st.area, st.boom); return; }
  let m = dmgOf(S, u.o, u.k, false, t); if (D.charge && u.run > 16) { m += D.charge; ev(S, { e: 'charge', x: tx, y: ty }); } u.run = 0;
  if (D.stun && !t.b) t.slow = S.t + 25;
  if (p.dec.includes('vamp') && !D.cls.includes('sie')) { u.hp = Math.min(st.hp, u.hp + m * .4 * (t.b ? .3 : 1)); }
  ev(S, { e: 'hit', x: tx, y: ty, k: u.k, t }); if (st.area) splash(S, u.o, u.k, tx, ty, st.area, false, t, .6); hurt(S, t, m, u.o, u.k); if (t.b && S.P[t.o].dec.includes('thorns') && !D.over) hurt(S, u, 7, t.o, 'thorns');
}
const SPEED = { arrow: 13, jav: 11, bolt: 15, rock: 7.5, ball: 15, bullet: 28, flame: 9, ghost: 9, disc: 11, rocket: 13, hive: 8, cow: 7.5, slam: 20 };
export const LOB = k => k === 'rock' || k === 'ball' || k === 'cow';
function launch(S, o, k, b, x, y, t, kind, area, boom, hops, mul) {
  if (kind === 'rock' && S.P[o].dec.includes('cows')) kind = 'cow'; const tx = t.b ? t.cx : t.x, ty = t.b ? t.cy : t.y, dx = tx - x, dy = ty - y, d = Math.sqrt(dx * dx + dy * dy), T = Math.max(1, Math.round(d / SPEED[kind] * TPS));
  const pr = { o, k, b, x, y, tx, ty, t0: S.t, t1: S.t + T, id: t.id, kind, area: area || 0, boom: boom || 0, hops: (hops ?? (!b && UNITS[k].p && S.P[o].dec.includes('chain') ? 2 : 0)) + (hops == null && !b && UNITS[k].hops || 0), mul: mul || 1 }; S.proj.push(pr); ev(S, { e: 'shoot', pr });
}
function land(S, pr) {
  const t = S.ents.get(pr.id), at = t && !t.gone; let x = pr.tx, y = pr.ty; const lob = LOB(pr.kind);
  if (at && !lob) { x = t.b ? t.cx : t.x; y = t.b ? t.cy : t.y; }
  if (lob || pr.boom) ev(S, { e: lob ? 'thud' : 'pop', x, y, r: pr.area });
  if (pr.kind === 'cow') { ev(S, { e: 'plague', x, y }); around(S, x, y, 3, v => { if (!ally(S, v.o, pr.o)) { v.vt = S.t + 60; v.vo = pr.o; } }); } if (lob) { splash(S, pr.o, pr.k, x, y, pr.area, pr.b, at && t.b ? t : null, 1); if (at && t.b) hurt(S, t, dmgOf(S, pr.o, pr.k, pr.b, t), pr.o, pr.k); return; }
  if (pr.area) splash(S, pr.o, pr.k, x, y, pr.area, pr.b, at ? t : null, pr.kind === 'flame' ? .7 : .5);
  if (!at) return; if (!pr.boom) ev(S, { e: 'hit', x, y, k: pr.k, t, pr: 1 }); hurt(S, t, dmgOf(S, pr.o, pr.k, pr.b, t, pr.mul), pr.o, pr.k); if (!pr.b && !t.b && !t.gone) { const D = UNITS[pr.k]; if (D.venom) { t.vt = S.t + 60; t.vo = pr.o; } if (D.stun) t.slow = S.t + 25; }
  if (pr.hops > 0) { let bst = null, bd = 1e9; around(S, x, y, 3.4, (v, q) => { if (v.id !== pr.id && !ally(S, v.o, pr.o) && q < bd) { bd = q; bst = v; } }); if (bst) { ev(S, { e: 'arc', x, y, x2: bst.x, y2: bst.y }); launch(S, pr.o, pr.k, false, x, y, bst, pr.kind === 'disc' ? 'disc' : 'arrow', 0, 0, pr.hops - 1, pr.mul * .6); } }
}
function look(S, u, st, r) { // best thing to attack within r
  const D = UNITS[u.k]; let best = null, bs = 1e9; const ram = u.k === 'ram', skip = u.skT > S.t ? u.skip : 0; if (afloat(S, u)) return null;
  if (!ram && !(u.frz > S.t)) around(S, u.x, u.y, r, (v, q) => { if (ally(S, v.o, u.o) || v.id === skip || !canHit(S, u, st, v)) return; let s = Math.sqrt(q); if (D.min && s < D.min) return; if (isSea(u.k) && !isSea(v.k) && s > st.rng + 1) return; if (v.k === 'vil' || v.k === 'priest') s += 1; const c = UNITS[v.k].cls; for (const x of c) if (st.bon[x] > 4) { s -= 2; break; } if (s < bs) { bs = s; best = v; } });
  if (!best || D.cls.includes('sie') || D.cls.includes('gun') || u.k === 'colossus') for (const b of S.blds) { if (b.gone || b.id === skip || ally(S, b.o, u.o)) continue; const B = BLDS[b.k]; let s = bdist(b, u.x, u.y); if (s > r) continue; if (isSea(u.k) && s > st.rng + 1.5 && b.k !== 'dock') continue; if (D.min && s < D.min) continue; s += B.wall ? 9 : B.flat ? 6 : B.atk ? 1 : 3; if (ram || u.k === 'colossus') s -= 4; if (s < bs) { bs = s; best = b; } }
  return best;
}
// Chase and hit a target. Returns false when it is gone.
function fight(S, u, st, t, hold) {
  if (!t || t.gone || t.hp <= 0 || !canHit(S, u, st, t)) return false; const D = UNITS[u.k], wet = afloat(S, u), g = gap(S, u, t), R = st.rng > 0 ? st.rng : st.r + (t.b ? .45 : .3);
  if (D.min && g < D.min - .6 && !wet) { if (hold) return false; if (!t.b) { const dx = u.x - t.x, dy = u.y - t.y, d = Math.sqrt(dx * dx + dy * dy) || 1; step(S, u, st, u.x + dx / d * 2, u.y + dy / d * 2, st.fly); return true; } }
  if (!wet && (g <= R || (t.b && touch(t, u)))) { if (S.t >= u.cd) strike(S, u, st, t); else { u.act = u.act === 2 || S.t - u.at < 8 ? 2 : 0; const tx = t.b ? t.cx : t.x, ty = t.b ? t.cy : t.y, dx = tx - u.x, dy = ty - u.y, d = Math.sqrt(dx * dx + dy * dy) || 1; u.fx = dx / d; u.fy = dy / d; } u.path = null; u.stuck = 0; return true; }
  if (hold) return false;
  if (t.b) nav(S, u, st, t.cx, t.cy, 0, [t.x - 1, t.y - 1, t.x + t.s, t.y + t.s]); else nav(S, u, st, t.x, t.y, .2);
  if (D.mob && !wet && S.t >= u.cd && g <= R + 1) { const o = look(S, u, st, R); if (o) { const fx = u.fx, fy = u.fy; strike(S, u, st, o); u.fx = fx; u.fy = fy; } }
  if (u.stuck > 3) { u.stuck = 0; const w = wet || D.sea ? null : wallNear(S, u); if (w && w !== t) { u.tgt = w.id; u.block = 1; } else { u.skip = t.id; u.skT = S.t + 80; return false; } }
  return true;
}
function wallNear(S, u) { let b = null, d = 3.2; for (const w of S.blds) if (!w.gone && !ally(S, w.o, u.o) && !BLDS[w.k].flat) { const q = bdist(w, u.x, u.y); if (q < d) { d = q; b = w; } } return b; }

/* ---------- unit orders ---------- */
function next(u) { u.ord = u.q.length ? u.q.shift() : null; u.path = null; u.stuck = 0; u.tgt = 0; u.block = 0; if (!u.ord) u.post = [u.x, u.y]; }
function tickU(S, u) {
  const p = S.P[u.o], st = p.st[u.k], D = UNITS[u.k]; u.px = u.x; u.py = u.y; if (u.gone) return; if (u.temp && u.temp > 1 && S.t >= u.temp) { kill(S, u, -1); return; }
  if (u.vt > S.t && (S.t + u.id) % 10 === 0) { hurt(S, u, 1.6, u.vo, 'venom'); if (u.gone) return; } if (u.fz > S.t) { u.act = 0; return; } u.act = 0; if (D.regen && S.t % 10 === 0) u.hp = Math.min(st.hp, u.hp + D.regen);
  if (D.mend && (S.t + u.id) % 10 === 0) around(S, u.x, u.y, 5, v => { if (v !== u && isSea(v.k) && ally(S, v.o, u.o)) v.hp = Math.min(S.P[v.o].st[v.k].hp, v.hp + D.mend); });
  let o = u.ord; const scan = (S.t + u.id) % 5 === 0;
  if (!o) {
    if (u.k === 'vil') { if (!p.dec.includes('mob') || !scan) return; const t = look(S, u, st, 4); if (t && !t.b) u.ord = { t: 'att', id: t.id, soft: 1 }; return; }
    if (u.k === 'fisher') return; if (u.k === 'priest') { priest(S, u, st); return; }
    if (u.tgt) { const t = S.ents.get(u.tgt); if (!fight(S, u, st, t, u.hold) || (u.post && !u.hold && (u.x - u.post[0]) * (u.x - u.post[0]) + (u.y - u.post[1]) * (u.y - u.post[1]) > 170)) { u.tgt = 0; u.back = 1; } return; }
    if (scan || u.wake) { u.wake = 0; if (D.atk) { const t = look(S, u, st, u.hold ? Math.max(st.rng, 1.4) : Math.max(6.5, st.rng + 1.5)); if (t && !(u.k === 'boom' && t.b && false)) { u.tgt = t.id; return; } } }
    if (u.back && u.post) { if (nav(S, u, st, u.post[0], u.post[1], 1) || u.stuck > 2) u.back = 0; }
    return;
  }
  switch (o.t) {
    case 'move': if (nav(S, u, st, o.x, o.y, .3) || (u.stuck > 1 && near(u, o, 3.5)) || u.stuck > 6) next(u); else if (D.mob && S.t >= u.cd && scan) { const t = look(S, u, st, st.rng); if (t) { const fx = u.fx, fy = u.fy; strike(S, u, st, t); u.act = 1; u.fx = fx; u.fy = fy; } } break;
    case 'amove': {
      if (u.k === 'priest') { if (!priest(S, u, st, true) && (nav(S, u, st, o.x, o.y, 1) || u.stuck > 4)) next(u); break; }
      if (u.tgt) { const t = S.ents.get(u.tgt); if (fight(S, u, st, t)) { if (scan && !u.block && t && (t.b || (S.t + u.id) % 15 === 0)) { const v = look(S, u, st, Math.max(6, st.rng)); if (v) u.tgt = v.id; } break; } u.tgt = 0; u.block = 0; u.path = null; }
      if (scan) { const t = D.atk ? look(S, u, st, Math.max(7, st.rng + 1)) : null; if (t) { u.tgt = t.id; u.path = null; break; } }
      if (nav(S, u, st, o.x, o.y, .5) || (u.stuck > 1 && near(u, o, 5))) next(u); else if (u.stuck > 3) { const w = wallNear(S, u); u.stuck = 0; if (w) { u.tgt = w.id; u.block = 1; } else if (++o.tries > 3 || !(o.tries >= 0) && (o.tries = 1) > 3) next(u); }
      break; }
    case 'att': { const t = S.ents.get(o.id); if (u.k === 'priest') { if (!t || ally(S, t.o, u.o)) { next(u); break; } convert(S, u, st, t); break; } if (u.block && u.tgt) { const w = S.ents.get(u.tgt); if (fight(S, u, st, w)) break; u.block = 0; u.tgt = 0; } if (!fight(S, u, st, t, false) && !u.block) { next(u); if (!u.ord) { const v = D.atk && u.k !== 'vil' ? look(S, u, st, 7) : null; if (v) u.tgt = v.id; } } break; }
    case 'gather': gather(S, u, st, p, o); break;
    case 'farm': farm(S, u, st, p, o); break;
    case 'ret': if (drop(S, u, st, p)) next(u); break;
    case 'build': build(S, u, st, p, o); break;
    case 'settle': if (nav(S, u, st, o.x + 2, o.y + 2, .4)) { const f = u.hp / st.hp; if (canPlace(S, p, 'hall', o.x, o.y)) { u.gone = 1; S.ents.delete(u.id); const b = addB(S, u.o, 'hall', o.x, o.y, true); b.hp = Math.max(1, p.bst.hall.hp * f); ev(S, { e: 'settle', b, u }); } else next(u); } break;
  }
}
const near = (u, o, r) => (u.x - o.x) * (u.x - o.x) + (u.y - o.y) * (u.y - o.y) < r * r;
function face(u, x, y) { const dx = x - u.x, dy = y - u.y, d = Math.sqrt(dx * dx + dy * dy) || 1; u.fx = dx / d; u.fy = dy / d; }
function drop(S, u, st, p) { // carry it home
  if (u.ca <= 0) return true; let b = u.db && S.ents.get(u.db); const ok = b => b && !b.gone && b.done && ally(S, b.o, u.o) && b.o === u.o && (BLDS[b.k].drop || '').includes(u.cr) && (b.k === 'dock' || u.k !== 'fisher');
  if (!ok(b)) { b = null; let d = 1e9; for (const x of S.blds) if (ok(x)) { const q = bdist(x, u.x, u.y); if (q < d) { d = q; b = x; } } if (!b) { u.act = 0; return false; } u.db = b.id; u.path = null; }
  if (touch(b, u)) { const a = u.ca; p.res[u.cr] += a; p.stat.got += a; if (u.cr === 'w' && p.dec.includes('money')) p.res.g += a * .75; if (u.k === 'fisher' && p.dec.includes('nets2')) p.res.g += a * .5; u.ca = 0; u.db = 0; u.path = null; u.stuck = 0; ev(S, { e: 'drop', p: u.o, r: u.cr, a, x: u.x, y: u.y }); return true; }
  nav(S, u, st, b.cx, b.cy, 0, [b.x - 1, b.y - 1, b.x + b.s, b.y + b.s]); if (u.stuck > 5) { u.stuck = 0; u.db = 0; } return false;
}
const maxCarry = (p, u) => Math.round(CARRY * (1 + p.eco.carry) * (u.k === 'fisher' ? 1.6 : 1));
function gather(S, u, st, p, o) {
  if (o.home) { if (!drop(S, u, st, p)) return; o.home = 0; }
  const n = S.n; if (!S.res[o.c]) { const c = findRes(S, o.r, o.c % n, (o.c / n) | 0, o.r === FISH ? 16 : 9, u); if (c < 0) { if (u.ca > 0) { u.q.unshift({ t: 'ret' }); } next(u); return; } o.c = c; u.path = null; }
  const x = o.c % n, y = (o.c / n) | 0, k = RK[o.r]; if (u.cr !== k) { if (u.ca > 0 && u.cr) { u.ca = 0; } u.cr = k; }
    if (Math.abs(Math.floor(u.x) - x) <= 1 && Math.abs(Math.floor(u.y) - y) <= 1) { u.path = null; u.stuck = 0; face(u, x + .5, y + .5); u.act = 3; const r = GATHER[o.r === BERRY ? 'berry' : o.r === FISH ? 'fish' : k] * (1 + p.eco[k] + (o.r === FISH ? p.eco.fish : 0)) / TPS, a = Math.min(r, S.amt[o.c]); u.ca += a; S.amt[o.c] -= a; if (S.amt[o.c] <= 1e-9) { S.res[o.c] = 0; S.amt[o.c] = 0; S.blk[o.c] = o.r === FISH ? -1 : 0; ev(S, { e: 'gone', c: o.c }); } if (u.ca >= maxCarry(p, u)) { o.home = 1; u.db = 0; } return; }
  nav(S, u, st, x + .5, y + .5, 0, [x - 1, y - 1, x + 1, y + 1]); if (u.stuck > 2 || (u.path && !u.path.ok && u.pi >= u.path.length)) { u.stuck = 0; o.bad = (o.bad || 0) + 1; const c = findRes(S, o.r, Math.floor(u.x), Math.floor(u.y), 12, u, o.c); if (c < 0 || o.bad > 5) next(u); else { o.c = c; u.path = null; } }
}
export function findRes(S, r, x, y, R, u, not) { // nearest one with an open side
  const n = S.n, op = r === FISH ? -1 : 0; let best = -1, bd = 1e9; for (let j = Math.max(0, y - R); j <= Math.min(n - 1, y + R); j++) for (let i = Math.max(0, x - R); i <= Math.min(n - 1, x + R); i++) { const c = j * n + i; if (S.res[c] !== r || c === not) continue; let d = (i - x) * (i - x) + (j - y) * (j - y); if (u) d += ((i + .5 - u.x) * (i + .5 - u.x) + (j + .5 - u.y) * (j + .5 - u.y)) * .3; if (d >= bd) continue; if ((i > 0 && S.blk[c - 1] === op) || (i < n - 1 && S.blk[c + 1] === op) || (j > 0 && S.blk[c - n] === op) || (j < n - 1 && S.blk[c + n] === op)) { bd = d; best = c; } } return best;
}
function farm(S, u, st, p, o) {
  const b = S.ents.get(o.id); if (!b || b.gone) { next(u); return; } if (!b.done) { u.q.unshift({ t: 'farm', id: b.id }); u.ord = { t: 'build', id: b.id }; return; }
  if (b.worker && b.worker !== u.id) { const w = S.ents.get(b.worker); if (w && w.ord && w.ord.t === 'farm' && w.ord.id === b.id) { const f = freeFarm(S, u); if (f) { o.id = f.id; f.worker = u.id; } else next(u); return; } } b.worker = u.id;
  if (o.home) { if (!drop(S, u, st, p)) return; o.home = 0; } if (u.cr !== 'f') { u.ca = 0; u.cr = 'f'; }
  const a = ((S.t / 60 | 0) + b.id) % 4, x = b.x + (a === 0 || a === 3 ? .8 : 2.2), y = b.y + (a < 2 ? .8 : 2.2); if (u.x > b.x - .1 && u.y > b.y - .1 && u.x < b.x + 3.1 && u.y < b.y + 3.1) { if ((u.x - x) * (u.x - x) + (u.y - y) * (u.y - y) > .5) step(S, u, { ...st, spd: st.spd * .4 }, x, y, false); u.act = 3; u.ca += GATHER.farm * (1 + p.eco.farm + p.eco.f) / TPS; if (u.ca >= maxCarry(p, u)) { o.home = 1; u.db = 0; } return; }
  nav(S, u, st, b.cx, b.cy, .5); if (u.stuck > 6) next(u);
}
export function freeFarm(S, u) { let best = null, bd = 400; for (const f of S.blds) if (f.k === 'farm' && f.o === u.o && f.done && !f.gone) { const w = f.worker && S.ents.get(f.worker); if (w && w.ord && w.ord.t === 'farm' && w.ord.id === f.id) continue; const d = (f.cx - u.x) * (f.cx - u.x) + (f.cy - u.y) * (f.cy - u.y); if (d < bd) { bd = d; best = f; } } return best; }
function build(S, u, st, p, o) {
  const b = S.ents.get(o.id); if (!b || b.gone) { after(S, u, null); return; } const B = BLDS[b.k], mx = S.P[b.o].bst[b.k].hp;
  if (b.done && b.hp >= mx) { after(S, u, b); return; }
  if (touch(b, u)) { u.path = null; u.stuck = 0; face(u, b.cx, b.cy); u.act = 3; const m = 1 / (1 + (b.nbl || 0) * .35), v = (1 + p.eco.build) / (B.time * TPS) * m; b.nb++;
    if (!b.done) { b.prog += v; b.hp = Math.min(mx, b.hp + mx * v * .95); if (b.prog >= 1) { b.hp = Math.min(mx, b.hp + 2); finish(S, b); } }
    else { const c = mx * v * .7; b.hp = Math.min(mx, b.hp + c); const q = v * .3; for (const r in B.cost) p.res[r] = Math.max(0, p.res[r] - B.cost[r] * q); } return; }
  nav(S, u, st, b.cx, b.cy, 0, B.flat ? [b.x, b.y, b.x + b.s - 1, b.y + b.s - 1] : [b.x - 1, b.y - 1, b.x + b.s, b.y + b.s]); if (u.stuck > 8) next(u);
}
function after(S, u, b) { // what a builder does next without being told
  if (u.q.length) { next(u); return; } let f = null, bd = 14 * 14; for (const x of S.blds) if (x.o === u.o && !x.done && !x.gone) { const d = (x.cx - u.x) * (x.cx - u.x) + (x.cy - u.y) * (x.cy - u.y); if (d < bd) { bd = d; f = x; } } if (f) { u.ord = { t: 'build', id: f.id }; u.path = null; u.stuck = 0; return; }
  next(u); if (!b) return; const x = Math.floor(b.cx), y = Math.floor(b.cy), n = S.n; if (b.k === 'farm') { const w = b.worker && S.ents.get(b.worker); if (!w || !w.ord || w.ord.id !== b.id) { u.ord = { t: 'farm', id: b.id }; b.worker = u.id; } else { const g = freeFarm(S, u); if (g) { u.ord = { t: 'farm', id: g.id }; g.worker = u.id; } } return; }
  const tr = b.k === 'wood' ? [TREE] : b.k === 'mine' ? [GOLD, STONE] : b.k === 'granary' ? [BERRY] : []; let best = -1, bk = 0, bdd = 1e9; for (const r of tr) { const c = findRes(S, r, x, y, 8, u); if (c >= 0) { const d = (c % n - x) * (c % n - x) + (((c / n) | 0) - y) * (((c / n) | 0) - y); if (d < bdd) { bdd = d; best = c; bk = r; } } } if (best >= 0) u.ord = { t: 'gather', c: best, r: bk };
}
function priest(S, u, st, moving) {
  if (u.k !== 'priest') return false; if (S.t % 5 === u.id % 5 || !u.heal) { let b = null, bd = 1e9; around(S, u.x, u.y, moving ? 6 : 8, (v, q) => { if (v === u || !ally(S, v.o, u.o)) return; const m = S.P[v.o].st[v.k].hp; if (v.hp >= m - .5 || UNITS[v.k].cls.includes('sie') || isSea(v.k) || v.k === 'walker') return; const s = v.hp / m * 10 + Math.sqrt(q); if (s < bd) { bd = s; b = v; } }); u.heal = b ? b.id : 0; }
  const t = u.heal && S.ents.get(u.heal); if (!t || t.gone) return false; if (gap(S, u, t) <= 4.5) { face(u, t.x, t.y); u.act = 4; const m = S.P[t.o].st[t.k].hp; t.hp = Math.min(m, t.hp + 3.2 * (1 + S.P[u.o].eco.heal) / TPS); if (t.hp >= m) u.heal = 0; if ((S.t + u.id) % 10 === 0) ev(S, { e: 'heal', x: t.x, y: t.y }); return true; } nav(S, u, st, t.x, t.y, 3); return true;
}
function convert(S, u, st, t) {
  if (t.b || UNITS[t.k].cls.includes('wild') || UNITS[t.k].cls.includes('priest') || isSea(t.k)) { next(u); return; } if (u.faith > S.t) { if (gap(S, u, t) > st.rng) nav(S, u, st, t.x, t.y, st.rng); return; }
  if (gap(S, u, t) > st.rng) { u.ch = 0; nav(S, u, st, t.x, t.y, 1); if (u.stuck > 6) next(u); return; } face(u, t.x, t.y); u.act = 4; u.ch = (u.ch || 0) + (1 + S.P[u.o].eco.conv); if ((S.t + u.id) % 8 === 0) ev(S, { e: 'chant', x: u.x, y: u.y, x2: t.x, y2: t.y });
  if (u.ch > 65) { u.ch = 0; u.faith = S.t + 220; swap(S, t, u.o); next(u); } }
function swap(S, t, to) { // change sides
  { const p = S.P[t.o], q = S.P[to]; const f = t.hp / p.st[t.k].hp; ev(S, { e: 'conv', x: t.x, y: t.y, o: to, from: t.o }); t.gone = 1; S.ents.delete(t.id); if (!t.npop) p.pop -= popOf(p, t.k); p.stat.lost++; q.stat.kill++; const v = addU(S, to, t.k, t.x, t.y); v.hp = Math.max(1, q.st[t.k].hp * f); return v; }
}

/* ---------- buildings ---------- */
function tickB(S, b) {
  const p = S.P[b.o], st = p.bst[b.k], B = BLDS[b.k]; b.nbl = Math.max(0, b.nb - 1); b.nb = 0; if (b.gone || !b.done) return;
  if (p.eco.bregen && S.t % 10 === 0 && b.hp < st.hp && S.t - (b.hitAt || -99) > 50) b.hp = Math.min(st.hp, b.hp + p.eco.bregen);
  if (b.k === 'dock' && S.t % 10 === 0) around(S, b.cx, b.cy, 6, v => { if (isSea(v.k) && ally(S, v.o, b.o) && S.t - (v.hitAt || -99) > 40) v.hp = Math.min(S.P[v.o].st[v.k].hp, v.hp + 4); });
  if (st.atk && S.t >= b.cd && !(b.fz > S.t)) { let t = null, bd = 1e9; const R = st.rng + b.s / 2; around(S, b.cx, b.cy, R, (v, q) => { if (!ally(S, v.o, b.o)) { const s = q + (v.k === 'ram' ? 60 : 0); if (s < bd) { bd = s; t = v; } } }); if (t) { b.cd = S.t + Math.round(st.rate * TPS); const seen = [t]; if (st.arrows > 1) around(S, b.cx, b.cy, R, v => { if (seen.length < st.arrows && v !== t && !ally(S, v.o, b.o)) seen.push(v); }); for (let i = 0; i < st.arrows; i++) { const v = seen[i % seen.length]; launch(S, b.o, b.k, true, b.cx + (i % 2 ? .4 : -.4) * (i ? 1 : 0), b.cy, v, b.k === 'house' ? 'ghost' : 'arrow', 0, 0); } } else b.cd = S.t + 4; }
  const q = b.q[0]; if (!q) return; if (b.fz > S.t) return;
  if (!q.t) { const u = UNITS[q.k]; if (q.left <= 0 || !q.on) { if (p.pop + popOf(p, q.k) > Math.min(p.cap, p.popMax)) { b.wait = 1; return; } q.on = 1; } b.wait = 0; let v = 1; if (isMil(q.k)) v += p.eco.train; else v += p.eco.vtrain + (p.dec.includes('haste') ? .25 : 0); if (u.cls.includes('inf')) v += p.eco.itrain; q.left -= v / TPS; if (q.left <= 0) { b.q.shift(); spawn(S, p, b, q.k); } }
  else { q.left -= (1 + (p.dec.includes('haste') ? .25 : 0) + (b.k === 'hall' ? p.eco.vtrain : 0)) / TPS; if (q.left <= 0) { b.q.shift(); delete p.busy[q.k]; learn(S, p, q.k, b); } }
}
function spawn(S, p, b, k) {
  const one = () => { const r = b.rally, dx = r ? r.x - b.cx : p.home.x === b.cx ? 0 : b.cx - S.n / 2 > 0 ? -1 : 1, dy = r ? r.y - b.cy : 1, d = Math.max(Math.abs(dx), Math.abs(dy)) || 1, u = addU(S, p.i, k, b.cx + dx / d * (b.s / 2 + .5), b.cy + dy / d * (b.s / 2 + .5)); u.post = [u.x, u.y]; p.stat.made++;
    if (r) { if (r.id || r.c != null) smart(S, [u], r); else groupMove(S, [u], isMil(k) ? 'amove' : 'move', r.x, r.y); } return u; };
  one(); if (UNITS[k].pair) one(); if (isMil(k) && p.dec.includes('twins') && S.R() < .3) { const u = one(); ev(S, { e: 'twin', x: u.x, y: u.y, p: p.i }); } ev(S, { e: 'ready', p: p.i, k });
}
function learn(S, p, k, b) {
  p.tech[k] = S.t; if (k === 'age2' || k === 'age3') { p.age = k === 'age2' ? 2 : 3; p['age' + p.age] = S.t; if (wild(S) !== 'buy') offer(S, p, p.age); if (p.shop) stock(S, p); ev(S, { e: 'age', p: p.i, a: p.age }); } else ev(S, { e: 'tech', p: p.i, k }); restat(S, p);
}
const okDec = (S, d) => !DECREES[d].sea || S.sea > 0; // sea decrees only turn up on sea maps
function offer(S, p, age) { const all = Object.keys(DECREES).filter(d => DECREES[d].age === age && !p.dec.includes(d) && okDec(S, d)), out = []; while (out.length < 3) { const d = all.splice(S.R.int(all.length), 1)[0]; out.push(d); } p.offer = out; p.offerAt = S.t; ev(S, { e: 'offer', p: p.i }); }
// The Wild Bazaar: three decrees on the shelf for each age you have reached.
function stock(S, p, fresh) { p.shop ||= []; for (let a = 1; a <= p.age; a++) for (let i = 0; i < 3; i++) { const j = (a - 1) * 3 + i; if (p.shop[j] && !fresh) continue; const all = Object.keys(DECREES).filter(d => DECREES[d].age === a && !p.dec.includes(d) && !p.shop.includes(d) && okDec(S, d)); p.shop[j] = all.length ? all[S.R.int(all.length)] : null; } }
export function decCost(p, d) { const c = { ...DEC_COST[DECREES[d].age] }; for (const r in c) c[r] = Math.round(c[r] * (1 + DEC_MORE * p.dec.length) / 5) * 5; return c; }
function decree(S, p, d, bought) {
  p.dec.push(d); if (!bought) p.offer = null; if (p.offer && p.offer.includes(d)) { const age = DECREES[d].age, all = Object.keys(DECREES).filter(x => DECREES[x].age === age && !p.dec.includes(x) && !p.offer.includes(x) && okDec(S, x)); p.offer = p.offer.map(x => x === d ? all[S.R.int(all.length)] : x); } restat(S, p); ev(S, { e: 'decree', p: p.i, d }); const h = anyHall(S, p), x = h ? h.cx ?? h.x : p.home.x, y = h ? (h.b ? h.cy + 3 : h.y) : p.home.y;
  if (d === 'bears') { addU(S, p.i, 'bear', x, y); addU(S, p.i, 'bear', x + 1, y); addU(S, p.i, 'bear', x - 1, y); } if (d === 'boom') p.timers.boom = S.t + 100; if (d === 'dragon') p.timers.dragon = S.t + 30; if (d === 'cluck') p.timers.cluck = S.t + 20; if (d === 'kraken') p.timers.kraken = S.t + 30; if (d === 'wade') { p.wade = p.sail = 1; for (const u of S.units) if (u.o === p.i) u.path = null; } if (d === 'lotto') p.timers.lotto = S.t + 50; if (d === 'colossus') p.timers.colossus = S.t + 30; if (DECREES[d].pow) p.cd[d] = S.t + 50; if (d === 'pegasus') for (const u of S.units) if (u.o === p.i) u.path = null;
}
const anyHall = (S, p) => S.blds.find(b => b.o === p.i && b.k === 'hall' && b.done && !b.gone) || S.units.find(u => u.o === p.i && u.k === 'walker' && !u.gone) || S.blds.find(b => b.o === p.i && b.done && !b.gone && !BLDS[b.k].wall);

/* ---------- orders from players ---------- */
export function smart(S, us, r, add) { // right-click: do the obvious thing
  const t = r.id ? S.ents.get(r.id) : null, n = S.n;
  for (const u of us) {
    const vil = u.k === 'vil', p = S.P[u.o]; let o = null;
    if (t) { if (!ally(S, t.o, u.o)) o = canHit(S, u, p.st[u.k], t) && UNITS[u.k].atk + (u.k === 'priest' ? 1 : 0) ? { t: 'att', id: t.id } : null; else if (u.k === 'fisher' && t.k === 'dock' && t.done) o = u.ca > 0 ? { t: 'ret' } : null; else if (vil && t.b) { if (t.o !== u.o) o = null; else if (!t.done || (t.hp < p.bst[t.k].hp - 1 && t.k !== 'farm')) o = { t: 'build', id: t.id }; else if (t.k === 'farm') { o = { t: 'farm', id: t.id }; const w = t.worker && S.ents.get(t.worker); if (w && w !== u && w.ord && w.ord.t === 'farm' && w.ord.id === t.id) { const f = freeFarm(S, u); if (f) { o.id = f.id; f.worker = u.id; } else o = null; } else t.worker = u.id; } else if (u.ca > 0 && (BLDS[t.k].drop || '').includes(u.cr)) o = { t: 'ret' }; } if (!o) o = { t: 'move', x: t.b ? t.cx : t.x, y: t.b ? t.cy : t.y }; }
    else if (r.c != null) { const k = S.res[r.c]; if (k && (k === FISH ? u.k === 'fisher' : vil)) { const w = us.length > 1 ? findRes(S, k, r.c % n, (r.c / n) | 0, 5, u) : r.c; o = { t: 'gather', c: w >= 0 ? w : r.c, r: k }; } else o = { t: 'move', x: r.c % n + .5, y: ((r.c / n) | 0) + .5 }; }
    if (o) give(u, o, add);
  }
}
function give(u, o, add) { u.hold = 0; if (add && u.ord) { if (u.q.length < 20) u.q.push(o); return; } u.q.length = 0; u.ord = o; u.path = null; u.pd = null; u.rp = 0; u.stuck = 0; u.tgt = 0; u.block = 0; u.back = 0; u.ch = 0; }
const FRONT = u => { const c = UNITS[u.k].cls; return c.includes('sie') ? 3 : c.includes('priest') ? 4 : UNITS[u.k].rng ? 2 : c.includes('cav') ? 0 : 1; };
function groupMove(S, us, t, x, y, add) {
  const sh = us.filter(u => isSea(u.k)); if (sh.length && sh.length < us.length) { groupMove(S, sh, t, x, y, add); us = us.filter(u => !isSea(u.k)); }
  const gid = S.gid++; let cx = 0, cy = 0; for (const u of us) { cx += u.x; cy += u.y; } cx /= us.length; cy /= us.length; let dx = x - cx, dy = y - cy; const d = Math.sqrt(dx * dx + dy * dy); if (d < .5) { dx = 0; dy = 1; } else { dx /= d; dy /= d; }
  let gs = 99; for (const u of us) { const c = UNITS[u.k].cls; if (!c.includes('sie') && u.k !== 'vil' && u.k !== 'boom') gs = Math.min(gs, S.P[u.o].st[u.k].spd); }
  const L = us.slice().sort((a, b) => FRONT(a) - FRONT(b) || a.id - b.id), W = Math.max(1, Math.ceil(Math.sqrt(L.length * 2.2))), n = S.n, q = S.P[us[0].o], team = sh.length ? SEA : (q.sail || afloat(S, us[0])) && S.blk[Math.floor(y) * n + Math.floor(x)] === -1 ? q.team + BOATS : q.team;
  L.forEach((u, i) => { const row = Math.floor(i / W), inRow = Math.min(W, L.length - row * W), sp = Math.max(.72, S.P[u.o].st[u.k].r * (sh.length ? 2.3 : 1.9)), a = (i % W - (inRow - 1) / 2) * sp, b = -row * sp * 1.05 + (L.length / W - 1) * sp * .5; let X = x - dy * a + dx * b, Y = y + dx * a + dy * b; if (L.length === 1) { X = x; Y = y; } X = Math.min(n - 1, Math.max(1, X)); Y = Math.min(n - 1, Math.max(1, Y)); if (!pass(S, Math.floor(Y) * n + Math.floor(X), team) && !S.P[u.o].st[u.k].fly) { const c = free(S, X, Y, team); if (c) { X = c[0]; Y = c[1]; } }
    give(u, { t, x: X, y: Y, gid, gs: L.length > 1 && d > 8 && u.k !== 'vil' ? gs : 0 }, add); });
}
export function exec(S, pi, c) {
  const p = S.P[pi]; if (!p || p.dead || S.over || !Array.isArray(c)) return; const num = v => typeof v === 'number' && v === v && Math.abs(v) < 1e7;
  const mine = ids => (Array.isArray(ids) ? ids : []).slice(0, 300).map(i => S.ents.get(i)).filter(u => u && u.u && u.o === pi && !u.gone), bl = i => { const b = S.ents.get(i); return b && b.b && b.o === pi && !b.gone ? b : null; };
  switch (c[0]) {
    case 'm': case 'am': { const us = mine(c[1]); if (us.length && num(c[2]) && num(c[3])) groupMove(S, us, c[0] === 'm' ? 'move' : 'amove', c[2], c[3], c[4]); break; }
    case 's': { const us = mine(c[1]); if (us.length) smart(S, us, c[2] || {}, c[3]); break; }
    case 'stop': for (const u of mine(c[1])) { give(u, null); u.post = [u.x, u.y]; } break;
    case 'hold': for (const u of mine(c[1])) { give(u, null); u.hold = 1; u.post = [u.x, u.y]; } break;
    case 'del': for (const i of (c[1] || []).slice(0, 100)) { const e = S.ents.get(i); if (e && e.o === pi) { e.temp = 1; kill(S, e, -1); } } break;
    case 'b': { const k = c[1], x = c[2] | 0, y = c[3] | 0; if (!BLDS[k] || lockB(S, p, k)) return; const us = mine(c[4]).filter(u => u.k === 'vil'); if (!us.length) return; const co = bldCost(p, k); if (!canPay(p, co) || !canPlace(S, p, k, x, y)) { ev(S, { e: 'nope', p: pi, why: canPay(p, co) ? 'spot' : 'pay' }); return; }
      if (k === 'gate') { const w = S.ents.get(S.blk[y * S.n + x]); if (w && w.b) removeB(S, w); } pay(p, co); const b = addB(S, pi, k, x, y, false); for (const u of us) give(u, { t: 'build', id: b.id }, c[5]); break; }
    case 'w': { const k = c[1]; if ((k !== 'wall' && k !== 'pal') || lockB(S, p, k)) return; const us = mine(c[6]).filter(u => u.k === 'vil'); if (!us.length) return; let first = true; for (const [x, y] of wallLine(c[2] | 0, c[3] | 0, c[4] | 0, c[5] | 0)) { const co = bldCost(p, k); if (!canPay(p, co)) break; if (!canPlace(S, p, k, x, y)) continue; pay(p, co); const b = addB(S, pi, k, x, y, false); if (first) for (const u of us) give(u, { t: 'build', id: b.id }); first = false; } break; }
    case 't': { const k = c[2], u = UNITS[k]; if (!u) return; const bs = (Array.isArray(c[1]) ? c[1] : [c[1]]).map(bl).filter(b => b && b.done && u.at === b.k); if (!bs.length || lockU(S, p, k)) return; const co = unitCost(p, k); for (let i = 0; i < Math.min(20, c[3] || 1); i++) { bs.sort((a, b) => a.q.length - b.q.length || a.id - b.id); if (bs[0].q.length >= 15 || !canPay(p, co)) { if (!i) ev(S, { e: 'nope', p: pi, why: 'pay' }); break; } pay(p, co); bs[0].q.push({ k, left: u.time, all: u.time, c: co }); } break; }
    case 'r': { const b = bl(c[1]), k = c[2], T = TECHS[k]; if (!b || !b.done || !T || T.at !== b.k || lockT(S, p, k) || b.q.length >= 15) return; if (!canPay(p, techCost(p, k))) { ev(S, { e: 'nope', p: pi, why: 'pay' }); return; } pay(p, techCost(p, k)); p.busy[k] = 1; b.q.push({ t: 1, k, left: T.time, all: T.time }); break; }
    case 'x': { const b = bl(c[1]); if (!b) return; const q = b.q[c[2]]; if (!q) return; b.q.splice(c[2], 1); if (q.t) { delete p.busy[q.k]; pay(p, techCost(p, q.k), -1); } else pay(p, q.c, -1); break; }
    case 'ry': for (const i of (c[1] || []).slice(0, 40)) { const b = bl(i); if (b) b.rally = c[2] ? { x: +c[2].x, y: +c[2].y, id: c[2].id, c: c[2].c } : null; } break;
    case 'd': if (p.offer && p.offer.includes(c[1])) decree(S, p, c[1]); break;
    case 'bd': { const d = c[1], i = (p.shop || []).indexOf(d); if (i < 0 || !d || p.dec.includes(d) || !count(S, p, 'bazaar')) return; const co = decCost(p, d); if (!canPay(p, co)) { ev(S, { e: 'nope', p: pi, why: 'pay' }); return; } pay(p, co); p.shop[i] = null; decree(S, p, d, 1); stock(S, p); break; }
    case 'rs': if (p.shop && count(S, p, 'bazaar') && p.res.g >= RESTOCK) { p.res.g -= RESTOCK; stock(S, p, 1); } break;
    case 'pw': power(S, p, c[1], +c[2], +c[3]); break;
    case 'up': { const b = bl(c[1]); if (!b || b.k !== 'hall' || !b.done || !p.dec.includes('walk')) return; const f = b.hp / p.bst.hall.hp; removeB(S, b); const u = addU(S, pi, 'walker', b.cx, b.cy); u.hp = p.st.walker.hp * f; ev(S, { e: 'standup', u }); break; }
    case 'set': { const u = mine([c[1]])[0]; if (u && u.k === 'walker') give(u, { t: 'settle', x: c[2] | 0, y: c[3] | 0 }); break; }
    case 'mk': { const r = c[1]; if (!(r in S.mk) || !count(S, p, 'market')) return; const fee = Math.max(.05, .3 + p.eco.fee); if (c[2] > 0) { const g = Math.round(S.mk[r] * (1 + fee)); if (p.res.g < g) return; p.res.g -= g; p.res[r] += 100; S.mk[r] = Math.min(400, S.mk[r] + 4); } else { if (p.res[r] < 100) return; p.res[r] -= 100; p.res.g += Math.round(S.mk[r] * (1 - fee)); S.mk[r] = Math.max(20, S.mk[r] - 4); } break; }
    case 'tri': { const q = S.P[c[1]], a = Math.min(c[3] | 0, Math.floor(p.res[c[2]] || 0)); if (!q || q === p || q.dead || a < 1 || !RES.includes(c[2])) return; p.res[c[2]] -= a; q.res[c[2]] += a; ev(S, { e: 'gift', p: q.i, from: pi, r: c[2], a }); break; }
    case 'ping': ev(S, { e: 'ping', p: pi, x: +c[1], y: +c[2] }); break;
    case 'res': eliminate(S, p); break;
    case 'bot': p.bot = p.bot || 'normal'; p.sub = 1; break;
    case 'unbot': if (p.sub) { p.bot = null; p.sub = 0; } break;
  }
}
export function wallLine(x0, y0, x1, y1) { const out = [], dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx - dy, x = x0, y = y0; for (let i = 0; i < 90; i++) { out.push([x, y]); if (x === x1 && y === y1) break; const q = 2 * e; if (q > -dy && x !== x1) { e -= dy; x += sx; if (q < dx && y !== y1) { out.push([x, y]); } } if (q < dx && y !== y1) { e += dx; y += sy; } } return out; }
function power(S, p, d, x, y) {
  const P = DECREES[d] && DECREES[d].pow; if (!P || !p.dec.includes(d) || S.t < (p.cd[d] || 0) || !(x >= 0 && y >= 0 && x < S.n && y < S.n)) return; p.cd[d] = S.t + P.cd * TPS; ev(S, { e: 'power', p: p.i, d, x, y, r: P.r });
  if (d === 'tornado') for (let i = 0; i < 20; i++) S.fxq.push({ t: S.t + 4 + i * 3, k: 'gust', o: p.i, x, y, i });
  if (d === 'love') { const L = []; around(S, x, y, P.r, v => { if (!ally(S, v.o, p.i) && isMil(v.k) && !v.temp && !UNITS[v.k].cls.includes('wild') && !UNITS[v.k].cls.includes('ship') && L.length < 4) L.push(v); }); for (const v of L) swap(S, v, p.i); }
  if (d === 'portal') { const h = anyHall(S, p), hx = h ? h.cx ?? h.x : p.home.x, hy = h ? h.cy ?? h.y : p.home.y, L = S.units.filter(u => u.o === p.i && !u.gone && isMil(u.k) && !UNITS[u.k].sea && u.k !== 'walker').map(u => [u, (u.x - hx) * (u.x - hx) + (u.y - hy) * (u.y - hy)]).sort((a, b) => a[1] - b[1] || a[0].id - b[0].id).slice(0, 20); L.forEach(([u], i) => { ev(S, { e: 'twin', x: u.x, y: u.y, p: p.i }); u.x = u.px = Math.max(1, Math.min(S.n - 1.1, x + (i % 5 - 2) * .8)); u.y = u.py = Math.max(1, Math.min(S.n - 1.1, y + ((i / 5 | 0) - 1.5) * .8)); if (!p.st[u.k].fly) { const c = free(S, u.x, u.y, p.team); if (c) { u.x = u.px = c[0]; u.y = u.py = c[1]; } } give(u, null); u.post = [u.x, u.y]; }); }
  if (d === 'meteor') S.fxq.push({ t: S.t + 22, k: 'meteor', o: p.i, x, y }); if (d === 'quake') for (let i = 0; i < 4; i++) S.fxq.push({ t: S.t + 6 + i * 8, k: 'quake', o: p.i, x, y });
  if (d === 'freeze') { around(S, x, y, P.r, v => { if (!ally(S, v.o, p.i)) v.fz = S.t + 70; }); for (const b of S.blds) if (!ally(S, b.o, p.i) && bdist(b, x, y) < P.r) b.fz = S.t + 70; }
  if (d === 'clone') { const L = []; around(S, x, y, P.r, v => { if (v.o === p.i && isMil(v.k) && !v.temp && !UNITS[v.k].cls.includes('wild') && L.length < 20) L.push(v); }); for (const v of L) { const u = addU(S, p.i, v.k, v.x + .5, v.y + .3, { temp: S.t + 400, ghost: 1 }); p.pop -= popOf(p, v.k); u.npop = 1; u.hp = v.hp; if (v.ord && (v.ord.t === 'amove' || v.ord.t === 'move' || v.ord.t === 'att')) u.ord = { ...v.ord }; } }
}
function eliminate(S, p) { if (p.dead) return; p.dead = true; p.deadAt = S.t; ev(S, { e: 'out', p: p.i }); for (const u of S.units) if (u.o === p.i && !u.gone) { u.temp = 1; u.gone = 1; S.ents.delete(u.id); ev(S, { e: 'die', x: u.x, y: u.y, t: u, by: -1 }); } for (const b of S.blds) if (b.o === p.i && !b.gone) { ev(S, { e: 'raze', x: b.cx, y: b.cy, t: b, by: -1 }); b.q.length = 0; removeB(S, b); } p.pop = 0; }

/* ---------- one step of the world ---------- */
export function tick(S) {
  if (S.over) return; S.t++; S.budget = 15000; const t = S.t; rehash(S);
  for (let i = 0; i < S.units.length; i++) tickU(S, S.units[i]); separate(S);
  if (S.proj.length) { const L = S.proj; S.proj = []; for (const q of L) if (t >= q.t1) land(S, q); else S.proj.push(q); }
  for (let i = 0; i < S.blds.length; i++) tickB(S, S.blds[i]);
  if (S.fxq.length) { const L = S.fxq; S.fxq = []; for (const f of L) { if (t < f.t) { S.fxq.push(f); continue; }
    if (f.k === 'spawn' && !S.P[f.o].dead) { const u = addU(S, f.o, f.u, f.x, f.y, f.temp ? { temp: t + f.temp * TPS } : {}); u.post = [u.x, u.y]; ev(S, { e: 'rise', x: f.x, y: f.y, k: f.u }); }
    if (f.k === 'meteor') { ev(S, { e: 'meteor', x: f.x, y: f.y }); const h = []; around(S, f.x, f.y, 3, v => { if (!ally(S, v.o, f.o)) h.push(v); }); for (const v of h) hurt(S, v, 85, f.o); for (const b of S.blds.slice()) if (!b.gone && !ally(S, b.o, f.o) && bdist(b, f.x, f.y) < 2.4) hurt(S, b, 420, f.o); }
    if (f.k === 'trap') { ev(S, { e: 'boom', x: f.x, y: f.y, r: 3.2 }); const h = []; around(S, f.x, f.y, 4.6, v => { if (!ally(S, v.o, f.o)) h.push(v); }); for (const v of h) hurt(S, v, 55, f.o); }
    if (f.k === 'gust') { ev(S, { e: 'gust', x: f.x, y: f.y, i: f.i }); const h = []; around(S, f.x, f.y, 6, (v, q) => { if (!ally(S, v.o, f.o) && UNITS[v.k].r < 1) h.push([v, Math.sqrt(q)]); }); for (const [v, d] of h) { if (d > .7) tryMove(S, v, (f.x - v.x) / d * .55, (f.y - v.y) / d * .55, S.P[v.o].st[v.k].fly); v.path = null; hurt(S, v, 2.6, f.o); } }
    if (f.k === 'quake') { ev(S, { e: 'quake', x: f.x, y: f.y }); const h = []; around(S, f.x, f.y, 6, v => { if (!ally(S, v.o, f.o) && !S.P[v.o].st[v.k].fly && S.blk[cellOf(S, v)] !== -1) h.push(v); }); for (const v of h) { v.slow = t + 20; hurt(S, v, 7, f.o); } for (const b of S.blds.slice()) if (!b.gone && !ally(S, b.o, f.o) && bdist(b, f.x, f.y) < 6) hurt(S, b, Math.min(260, S.P[b.o].bst[b.k].hp * .11), f.o); } } }
  if (S.units.some(u => u.gone)) S.units = S.units.filter(u => !u.gone); if (S.blds.some(b => b.gone)) S.blds = S.blds.filter(b => !b.gone);
  if (t % 10 === 0) second(S);
  for (const p of S.P) if (p.bot && !p.dead && (t + p.i * 3) % 10 === 0) think(S, p, (...c) => exec(S, p.i, c));
}
function second(S) {
  for (const r of ['f', 'w', 's']) { const b = r === 's' ? 130 : 100; S.mk[r] += (b - S.mk[r]) * .004; }
  for (const p of S.P) { if (p.dead) continue; const t = S.t; p.res.g += p.eco.bank; p.stat.got += p.eco.bank;
    if (p.offer && t - p.offerAt > (p.bot ? 30 : 750)) decree(S, p, p.bot ? botPick(S, p) : p.offer[S.R.int(3)]);
    const T = p.timers, h = anyHall(S, p), hx = h ? h.cx ?? h.x : 0, hy = h ? (h.b ? h.cy + 3 : h.y) : 0;
    if (T.boom && t >= T.boom && h) { let c = 0; for (const u of S.units) if (u.o === p.i && u.k === 'boom') c++; if (c < 5) { addU(S, p.i, 'boom', hx, hy); T.boom = t + 500; ev(S, { e: 'baa', x: hx, y: hy, p: p.i }); } else T.boom = t + 50; }
    if (T.lotto && t >= T.lotto) { T.lotto = t + 400; const r = RES[S.R.int(4)], a = (6 + S.R.int(13)) * 10; p.res[r] += a; ev(S, { e: 'lotto', p: p.i, r, a }); }
    if (p.dec.includes('cluck') && t % 200 === 0) { const u = S.units.find(u => u.o === p.i && u.k === 'cluck' && !u.gone); if (u) { p.res.g += 25; ev(S, { e: 'coin', p: p.i, x: u.x, y: u.y, a: 25 }); } }
    if (p.dec.includes('storm') && t % 30 === 0) { const L = S.units.filter(u => u.o === p.i && !u.gone && isMil(u.k)); for (let i = 0; i < 6 && L.length; i++) { const u = L[S.R.int(L.length)]; let v = null, bd = 1e9; around(S, u.x, u.y, 8, (w, q) => { if (!ally(S, w.o, p.i) && q < bd) { bd = q; v = w; } }); if (v) { ev(S, { e: 'zap', x: v.x, y: v.y }); hurt(S, v, 45, p.i, 'storm'); break; } } }
    for (const k of ['dragon', 'colossus', 'cluck', 'kraken']) if (T[k] && t >= T[k] && h) { T[k] = 0; const u = addU(S, p.i, k, hx, hy); ev(S, { e: 'hatch', p: p.i, k, x: u.x, y: u.y }); u.post = [u.x, u.y]; } }
  for (const p of S.P) { p.pop = 0; p.sail = p.wade || count(S, p, 'dock') ? 1 : 0; } for (const u of S.units) if (!u.npop && !u.gone) S.P[u.o].pop += popOf(S.P[u.o], u.k);
  // Crown Stones
  for (const q of S.sites) { const c = {}; let k = 0; around(S, q.x, q.y, 3.4, u => { if (isMil(u.k) && !isSea(u.k)) { const T = S.P[u.o].team; if (!(T in c)) { c[T] = u.o; k++; } } }); const T = Object.keys(c);
    if (k === 1) { const o = c[T[0]]; if (q.own >= 0 && ally(S, q.own, o)) q.prog = 0; else { if (q.by !== o) { q.by = o; q.prog = 0; } if (++q.prog >= 8) { q.own = o; q.prog = 0; ev(S, { e: 'site', p: o, x: q.x, y: q.y }); } } } else if (!k) q.prog = Math.max(0, q.prog - 1); if (q.own >= 0) { if (S.P[q.own].dead) q.own = -1; else S.P[q.own].res.g += SITE_GOLD * (S.P[q.own].dec.includes('crown') ? 3 : 1); } }
  // who is still in, and has anyone won
  const live = new Set(); for (const b of S.blds) { const B = BLDS[b.k]; if (!B.wall && !B.flat) live.add(b.o); } for (const u of S.units) if (u.k === 'walker' || (u.k === 'vil' && S.t < 600)) live.add(u.o);
  for (const p of S.P) if (!p.dead && !live.has(p.i)) eliminate(S, p);
  const teams = new Set(S.P.filter(p => !p.dead).map(p => p.team)), solo = new Set(S.P.map(p => p.team)).size < 2; if (teams.size <= 1 && !solo) end(S, teams.size ? [...teams][0] : -1, 'conquest');
  for (const b of S.blds) if (b.k === 'monument' && b.done && S.t >= b.tm) end(S, S.P[b.o].team, 'monument');
  if (S.cfg.mins && S.t >= S.cfg.mins * 60 * TPS) { const s = {}; for (const p of S.P) if (!p.dead) s[p.team] = (s[p.team] || 0) + score(S, p); let b = -1, v = -1; for (const k in s) if (s[k] > v) { v = s[k]; b = +k; } end(S, b, 'time'); }
}
function end(S, team, why) { if (S.over) return; S.over = { team, why, t: S.t }; ev(S, { e: 'over', team, why }); }
const val = c => { let v = 0; for (const r in c) v += c[r]; return v; };
export function score(S, p) { if (p.dead) return 0; let v = 0; for (const u of S.units) if (u.o === p.i && !u.temp) v += (val(UNITS[u.k].cost) || 200) * .5; for (const b of S.blds) if (b.o === p.i && b.done) v += val(BLDS[b.k].cost) * .5; for (const t in p.tech) v += val(TECHS[t].cost) * .4; v += p.stat.kill * 25 + p.stat.razed * 40; for (const q of S.sites) if (q.own === p.i) v += 250; return Math.round(v / 5); }
function botPick(S, p) { return p.offer[S.R.int(p.offer.length)]; }
export function hashOf(S) { let h = S.t | 0; const m = v => { h = Math.imul(h ^ (v | 0), 16777619); }; for (const u of S.units) { m(u.x * 256); m(u.y * 256); m(u.hp * 8); } for (const b of S.blds) m(b.hp * 4); for (const p of S.P) for (const r of RES) m(p.res[r] * 4); return h >>> 0; }
