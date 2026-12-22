// Lob Squad simulation: terrain mask, squaddie physics, projectiles, turns.
// Pure logic with no DOM, so the online phase and a bot sim can reuse it.
// Everything random comes from the seeded generator, so a seed + inputs replays the same match.

export const W = 2400, H = 1200;

export const T = {
  grav: 900,          // px/s^2
  r: 9,               // squaddie radius
  walk: 78,           // px/s
  hopVx: 125, hopVy: -300,
  flipVx: 85, flipVy: -450,
  hp: 100,
  turnSec: 20, retreatSec: 3,
  windMax: 150,       // px/s^2 at full wind
  rocketPow: 1000, ballPow: 780,
  fallSafe: 470, fallMul: 0.1,
  shredStart: 360,    // seconds of play before the shredder starts rising
  shredRise: 36,      // px per turn once rising
  shredMin: 430,
  lastHp: 10,         // extra health for the squad that moves last (free-for-all, turn mode)
};

// kind: shot (flies, physics by grav/wind/fuse/bounce/stick/impact) or a special action.
// ammo: -1 = unlimited, 0 = only from crates. tool: moves you instead of attacking (not in Volley).
export const WEAPONS = {
  rocket:   { name: 'Bottle Rocket', icon: '🚀', kind: 'shot', R: 42, D: 46, pow: 1000, wind: 1, grav: 1, impact: 1, ammo: -1, charge: 1 },
  ball:     { name: 'Bouncy Ball', icon: '🏀', kind: 'shot', R: 46, D: 50, pow: 780, wind: 0.35, grav: 1, fuse: 3, bounce: 0.55, ammo: -1, charge: 1 },
  staple:   { name: 'Staple Gun', icon: '📎', kind: 'staple', ammo: -1 },
  glue:     { name: 'Glue Bomb', icon: '🧴', kind: 'shot', R: 44, D: 48, pow: 720, wind: 0.3, grav: 1, stick: 1, fuse: 2, ammo: 2, charge: 1 },
  plane:    { name: 'Paper Plane', icon: '✈️', kind: 'shot', R: 36, D: 42, pow: 520, wind: 0.6, grav: 0.12, impact: 1, ammo: 2, charge: 1, dive: 1 },
  glove:    { name: 'Spring Glove', icon: '🥊', kind: 'glove', ammo: 2 },
  fan:      { name: 'Desk Fan', icon: '🌬️', kind: 'fan', ammo: 1 },
  mine:     { name: 'Thumbtack Mine', icon: '📌', kind: 'mine', ammo: 2 },
  scissors: { name: 'Scissors', icon: '✂️', kind: 'dig', ammo: 2 },
  pinata:   { name: 'Piñata', icon: '🪅', kind: 'shot', R: 30, D: 25, pow: 900, wind: 0.8, grav: 1, impact: 1, split: 5, ammo: 0, charge: 1 },
  weight:   { name: 'Paperweight', icon: '🪨', kind: 'drop', R: 50, D: 55, wind: 0, grav: 1, impact: 1, ammo: 0 },
  nuke:     { name: 'Glitter Nuke', icon: '✨', kind: 'shot', R: 85, D: 60, pow: 850, wind: 0.8, grav: 1, impact: 1, glitter: 10, ammo: 0, charge: 1 },
  candy:    { name: 'Candy', icon: '🍬', kind: 'shot', R: 22, D: 18, wind: 0, grav: 1, fuse: 1.4, bounce: 0.5, ammo: 0, hidden: 1 },
  kite:     { name: 'Kite', icon: '🪁', kind: 'kite', ammo: 2, tool: 1 },
  tape:     { name: 'Tape Bridge', icon: '🩹', kind: 'tape', ammo: 3, tool: 1 },
  fold:     { name: 'Fold', icon: '🌀', kind: 'fold', ammo: 1, tool: 1 },
};
export const WEAPON_ORDER = ['rocket', 'ball', 'staple', 'glue', 'plane', 'glove', 'fan', 'mine', 'scissors', 'pinata', 'weight', 'nuke', 'kite', 'tape', 'fold'];
const CRATE_TABLE = [['pinata', 1, 2], ['weight', 1, 2], ['nuke', 1, 1], ['glue', 1, 2], ['plane', 1, 1], ['mine', 1, 1], ['glove', 1, 1], ['hp', 25, 2]];

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// Shared random stream lives in G.rs so it travels with the synced state.
export function rand(G) {
  let s = G.rs; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; G.rs = s;
  return s / 4294967296;
}

// ---------- sync helpers ----------
const KEYS = ['time', 'turnNo', 'phase', 'wind', 'active', 'shredY', 'stats', 'ptr', 'rs', 'winner', 'retreat', 'settleT', 'timer', 'objs', 'ammo', 'vu', 'plans', 'queue', 'rbusy', 'oid'];
export function exportState(G) {
  const o = {};
  for (const k of KEYS) o[k] = G[k];
  o.units = G.units.map(u => ({ ...u }));
  o.proj = G.proj.map(p => ({ ...p }));
  o.craters = G.craters.map(c => c.slice());
  o.next = G.players.map(p => p.next);
  return JSON.parse(JSON.stringify(o));
}
export function importState(G, s) {
  for (const k of KEYS) G[k] = s[k] ?? G[k];
  G.units = s.units.map(u => ({ ...u }));
  G.proj = (s.proj || []).map(p => ({ ...p }));
  G.craters = (s.craters || []).map(c => c.slice());
  (s.next || []).forEach((n, i) => { if (G.players[i]) G.players[i].next = n; });
  G.ev = [];
}
// Terrain edits: [x, y, R] or [x, y, R, 1] (clean cut) carve; ['t', x1, y1, x2, y2] lays tape.
export function carveCrater(G, c) {
  if (c[0] === 't') addTape(G, c[1], c[2], c[3], c[4]);
  else carve(G.mask, c[0], c[1], c[2]);
}
function addTape(G, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1;
  for (let y = Math.max(0, Math.min(y1, y2) - 5 | 0); y <= Math.min(H - 1, Math.max(y1, y2) + 5); y++)
    for (let x = Math.max(0, Math.min(x1, x2) - 5 | 0); x <= Math.min(W - 1, Math.max(x1, x2) + 5); x++) {
      const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / L2));
      if (Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) <= 4) G.mask[y * W + x] = 1;
    }
}

// ---------- terrain ----------
export function genMask(seed) {
  const r = rng(seed * 7 + 3);
  const m = new Uint8Array(W * H);
  const waves = [];
  for (let i = 0; i < 6; i++) waves.push({ a: (95 / (i + 1)) * (0.5 + r()), f: 0.0016 * (i + 1) * (0.6 + r() * 0.8), p: r() * 6.283 });
  const base = H * 0.6;
  const ng = r() < 0.5 ? 1 : 2, gaps = [];
  for (let i = 0; i < ng; i++) gaps.push({ c: W * (ng === 1 ? 0.5 : (i ? 0.68 : 0.32)) + (r() - 0.5) * 220, w: 45 + r() * 45 });
  const hts = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    let h = base;
    for (const w of waves) h += w.a * Math.sin(w.f * x + w.p);
    const e = Math.min(x, W - 1 - x);
    if (e < 170) h += (170 - e) * (170 - e) / 36;
    for (const g of gaps) {
      const d = Math.abs(x - g.c);
      if (d < g.w) h = H + 10; else if (d < g.w + 90) h += ((g.w + 90 - d) / 90) ** 2 * 320;
    }
    hts[x] = Math.max(H * 0.32, Math.min(H + 10, h));
    for (let y = Math.ceil(hts[x]); y < H; y++) m[y * W + x] = 1;
  }
  // floating ledges
  const np = 2 + (r() * 2 | 0);
  for (let i = 0; i < np; i++) {
    const cx = W * (0.14 + 0.72 * r()), rx = 90 + r() * 90, ry = 22 + r() * 16;
    const cy = Math.min(hts[cx | 0] - 150 - r() * 140, base - 120);
    for (let y = (cy - ry * 0.35) | 0; y < cy + ry; y++) for (let x = (cx - rx) | 0; x < cx + rx; x++) {
      if (x < 0 || x >= W || y < 0) continue;
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1) m[y * W + x] = 1;
    }
  }
  // caves
  for (let i = 0; i < 3; i++) {
    const cx = W * (0.12 + 0.76 * r()), rx = 40 + r() * 60, ry = 26 + r() * 22;
    const cy = hts[cx | 0] + 70 + r() * 110;
    if (cy + ry > H - 70) continue;
    carve(m, cx, cy, rx, ry);
  }
  return m;
}

function carve(m, cx, cy, rx, ry = rx) {
  for (let y = Math.max(0, (cy - ry) | 0); y <= Math.min(H - 1, cy + ry); y++)
    for (let x = Math.max(0, (cx - rx) | 0); x <= Math.min(W - 1, cx + rx); x++)
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) m[y * W + x] = 0;
}

export const solid = (G, x, y) => {
  x |= 0; y |= 0;
  return x >= 0 && x < W && y >= 0 && y < H && G.mask[y * W + x] === 1;
};
const RING = [...Array(12)].map((_, i) => [Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6)]);
export function hits(G, x, y, r = T.r) {
  if (solid(G, x, y)) return true;
  for (const [c, s] of RING) if (solid(G, x + c * r, y + s * r)) return true;
  return false;
}

// ---------- setup ----------
// players: [{ name, color, team }]; teams: bool; volley: everyone plans at once, shots resolve in order
export function newGame({ seed, players, teams = false, fast = false, volley = false }) {
  const G = {
    seed, rs: (seed >>> 0) || 1, mask: genMask(seed), players: players.map(p => ({ ...p, next: -1 })),
    teams: !!teams, volley: !!volley, units: [], proj: [], objs: [], oid: 0, ev: [], time: 0, turnNo: 0, phase: 'aim', wind: 0, active: -1,
    shredY: H - 40, craters: [], stats: players.map(() => ({ dmg: 0, self: 0, shoves: 0, kills: 0 })),
    turnSec: fast ? 12 : T.turnSec, shredStart: fast ? 60 : T.shredStart, order: [], ptr: -1,
    timer: 0, retreat: 0, settleT: 0, winner: null,
    ammo: players.map(() => Object.fromEntries(Object.entries(WEAPONS).map(([k, w]) => [k, w.ammo]))),
    vu: players.map(() => -1), plans: players.map(() => null), queue: [], rbusy: false,
  };
  const n = players.length, per = n <= 2 ? 4 : n <= 4 ? 3 : 2;
  const list = [];
  for (let k = 0; k < per; k++) for (let pi = 0; pi < n; pi++) list.push(pi);
  const N = list.length, r = () => rand(G);
  // shuffle so neighbours are mixed
  for (let i = N - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [list[i], list[j]] = [list[j], list[i]]; }
  for (let i = 0; i < N; i++) {
    const slot = 140 + (i + 0.5) * (W - 280) / N + (r() - 0.5) * 60;
    const p = findSpawn(G, slot);
    G.units.push({ id: i, pi: list[i], x: p.x, y: p.y, vx: 0, vy: 0, hp: T.hp, alive: true, air: false, face: p.x < W / 2 ? 1 : -1, lastHitBy: -1, hopT: 9, flipped: false, walkT: 0, kite: 0 });
  }
  // turn order: interleave teams
  if (G.teams) {
    const by = {};
    players.forEach((p, i) => (by[p.team] = by[p.team] || []).push(i));
    const groups = Object.values(by), max = Math.max(...groups.map(g => g.length));
    for (let k = 0; k < max; k++) for (const g of groups) if (g[k] != null) G.order.push(g[k]);
  } else G.order = players.map((_, i) => i);
  // going last is a handicap in turn mode (bot matches: last seat won 44% of duels and 12% of 6-player games), so that squad starts a bit tougher
  if (!G.teams && !G.volley && T.lastHp) for (const u of G.units) if (u.pi === G.order[G.order.length - 1]) u.hp += T.lastHp;
  if (G.volley) startRound(G); else nextTurn(G);
  return G;
}

function findSpawn(G, x0) {
  for (let d = 0; d < 400; d += 8) for (const s of [1, -1]) {
    const x = Math.round(x0 + d * s);
    if (x < 60 || x > W - 60) continue;
    for (let y = 0; y < H - 120; y++) if (solid(G, x, y)) {
      const sy = y - T.r - 1;
      if (sy > 60 && !hits(G, x, sy)) return { x, y: sy };
      break;
    }
  }
  return { x: x0, y: 200 };
}

export const teamOf = (G, pi) => (G.teams ? G.players[pi].team : pi);
export function aliveTeams(G) {
  const s = new Set();
  for (const u of G.units) if (u.alive) s.add(teamOf(G, u.pi));
  return s;
}
function checkOver(G) {
  const at = aliveTeams(G);
  if (at.size > 1) return false;
  G.phase = 'over'; G.winner = at.size ? [...at][0] : null; G.ev.push({ t: 'over' });
  return true;
}
// Next living squaddie of player pi, cycling through their squad.
function pickNext(G, pi) {
  const P = G.players[pi], mine = G.units.filter(u => u.pi === pi);
  for (let j = 1; j <= mine.length; j++) {
    const u = mine[(P.next + j) % mine.length];
    if (u.alive) { P.next = mine.indexOf(u); return u.id; }
  }
  return -1;
}
function newRoundStuff(G, dropCrate) {
  for (const u of G.units) { u.lastHitBy = -1; u.kite = 0; }
  G.turnNo++;
  const calm = rand(G) < 0.12;
  G.wind = calm ? 0 : Math.round((rand(G) * 2 - 1) * T.windMax);
  G.timer = G.turnSec; G.retreat = 0; G.settleT = 0;
  if (G.time >= G.shredStart && G.shredY > T.shredMin) {
    G.shredY = Math.max(T.shredMin, G.shredY - T.shredRise);
    G.ev.push({ t: 'shredrise' });
  }
  if (dropCrate) {
    const x = Math.round(120 + rand(G) * (W - 240));
    G.objs.push({ t: 'crate', id: G.oid++, x, y: -30, vy: 0, rest: false });
    G.ev.push({ t: 'crate', x });
  }
}

export function nextTurn(G) {
  if (checkOver(G)) return;
  for (let k = 0; k < G.order.length; k++) {
    G.ptr = (G.ptr + 1) % G.order.length;
    const id = pickNext(G, G.order[G.ptr]);
    if (id >= 0) { G.active = id; break; }
  }
  const n = G.order.length;
  newRoundStuff(G, G.turnNo >= n && G.turnNo % n === 0);
  G.phase = 'aim';
  G.ev.push({ t: 'turn', pi: G.units[G.active].pi });
}

// Volley: every player picks their next squaddie and plans one shot in secret.
export function startRound(G) {
  if (checkOver(G)) return;
  G.vu = G.players.map((_, pi) => pickNext(G, pi));
  G.plans = G.players.map(() => null);
  G.queue = [];
  G.rbusy = false;
  G.active = G.vu.find(id => id >= 0);
  newRoundStuff(G, G.turnNo >= 1);
  G.phase = 'plan';
  G.ev.push({ t: 'round' });
}
// Record a player's secret Volley plan: { k, a, p, tx, ty }
export function setPlan(G, pi, plan) {
  if (!G.volley || G.phase !== 'plan' || G.vu[pi] < 0 || !plan || !WEAPONS[plan.k] || WEAPONS[plan.k].tool) return false;
  G.plans[pi] = { k: plan.k, a: +plan.a || 0, p: +plan.p || 0, tx: +plan.tx || 0, ty: +plan.ty || 0 };
  return true;
}

// ---------- actions ----------
const hasAmmo = (G, pi, k) => G.ammo[pi][k] !== 0;
export function fire(G, k, ang, pow, tx = 0, ty = 0) {
  if (G.phase !== 'aim' || G.volley) return false;
  const u = G.units[G.active];
  if (!u || !u.alive) return false;
  if (!launch(G, u, k, ang, pow, tx, ty)) return false;
  G.phase = 'retreat'; G.retreat = k === 'kite' ? 4.5 : T.retreatSec;
  return true;
}
// Plane dive (click during flight).
export function action(G, a) {
  if (a !== 'dive') return false;
  const p = G.proj.find(p => p.k === 'plane' && !p.dive && p.shooter === G.active);
  if (!p) return false;
  p.dive = true; p.vy = Math.max(p.vy, 380); p.vx *= 0.5;
  G.ev.push({ t: 'dive' });
  return true;
}

function launch(G, u, k, ang, pow, tx, ty) {
  const w = WEAPONS[k];
  if (!w || w.hidden || !hasAmmo(G, u.pi, k)) return false;
  pow = Math.max(0.08, Math.min(1, pow || 0));
  const c = Math.cos(ang), s = Math.sin(ang);
  u.face = c >= 0 ? 1 : -1;
  if (w.kind === 'shot') {
    const sp = w.pow * pow;
    G.proj.push({ k, x: u.x + c * (T.r + 5), y: u.y - 2 + s * (T.r + 5), vx: c * sp, vy: s * sp, t: 0, owner: u.pi, shooter: u.id });
  } else if (w.kind === 'drop') {
    G.proj.push({ k, x: Math.max(10, Math.min(W - 10, Math.round(tx))), y: -40, vx: 0, vy: 250, t: 0, owner: u.pi, shooter: u.id });
  } else if (w.kind === 'staple') {
    const segs = [];
    for (let i = -1; i <= 1; i++) {
      const a = ang + i * 0.035;
      let x = u.x + Math.cos(a) * (T.r + 3), y = u.y - 2 + Math.sin(a) * (T.r + 3), hit = null;
      const x0 = x, y0 = y;
      for (let d = 0; d < 900; d += 2) {
        x += Math.cos(a) * 2; y += Math.sin(a) * 2;
        hit = G.units.find(v => v.alive && v.id !== u.id && Math.hypot(v.x - x, v.y - y) < T.r + 2);
        if (hit || solid(G, x, y) || y > G.shredY) break;
      }
      segs.push([Math.round(x0), Math.round(y0), Math.round(x), Math.round(y)]);
      if (hit) {
        hit.vx += Math.cos(a) * 120; hit.vy += Math.sin(a) * 120 - 60; hit.air = true; hit.lastHitBy = u.pi;
        hurt(G, hit, 9, u.pi);
      } else if (solid(G, x, y)) { x = Math.round(x); y = Math.round(y); carve(G.mask, x, y, 7); G.craters.push([x, y, 7, 1]); }
    }
    G.ev.push({ t: 'staple', segs });
  } else if (w.kind === 'glove') {
    const hx = u.x + c * 14, hy = u.y + s * 14;
    let any = false;
    for (const v of G.units) {
      if (!v.alive || v.id === u.id || Math.hypot(v.x - hx, v.y - hy) > 22) continue;
      v.vx += c * 620; v.vy += s * 620 - 220; v.air = true; v.lastHitBy = u.pi; any = true;
      hurt(G, v, 15, u.pi);
    }
    G.ev.push({ t: 'punch', x: hx, y: hy, hit: any });
  } else if (w.kind === 'fan') {
    for (const v of G.units) {
      if (!v.alive || v.id === u.id) continue;
      const dx = v.x - u.x, dy = v.y - u.y, d = Math.hypot(dx, dy);
      if (d > 300) continue;
      let da = Math.atan2(dy, dx) - ang; da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > 0.6) continue;
      const f = 1 - d / 300 * 0.6;
      v.vx += c * 540 * f; v.vy += s * 540 * f - 160 * f; v.air = true; v.lastHitBy = u.pi;
    }
    for (const p of G.proj) { p.vx += c * 300; p.vy += s * 300; }
    G.ev.push({ t: 'fan', x: u.x, y: u.y, a: ang });
  } else if (w.kind === 'mine') {
    G.objs.push({ t: 'mine', id: G.oid++, x: Math.round(u.x + u.face * 14), y: u.y, vy: 0, rest: false, placed: G.turnNo, fuse: -1, owner: u.pi });
    G.ev.push({ t: 'place' });
  } else if (w.kind === 'dig') {
    for (let d = 10; d <= 100; d += 15) {
      const x = Math.round(u.x + c * d), y = Math.round(u.y - 2 + s * d);
      carve(G.mask, x, y, 13); G.craters.push([x, y, 13, 1]);
    }
    G.ev.push({ t: 'snip' });
  } else if (w.kind === 'kite') {
    u.kite = 4;
    if (!u.air) { u.air = true; u.vy = -280; u.vx = u.face * 60; }
    G.ev.push({ t: 'kite' });
  } else if (w.kind === 'tape') {
    const x1 = Math.round(u.x + c * 16), y1 = Math.round(u.y + 6 + s * 16), x2 = Math.round(u.x + c * 126), y2 = Math.round(u.y + 6 + s * 126);
    addTape(G, x1, y1, x2, y2);
    G.craters.push(['t', x1, y1, x2, y2]);
    // free anyone the tape landed on
    for (const v of G.units) if (v.alive) for (let k = 0; k < 12 && hits(G, v.x, v.y); k++) v.y -= 1;
    G.ev.push({ t: 'tape' });
  } else if (w.kind === 'fold') {
    tx = Math.round(tx); ty = Math.round(ty);
    if (tx < 10 || tx > W - 10 || ty < 10 || ty > G.shredY - 30 || hits(G, tx, ty)) return false;
    G.ev.push({ t: 'fold', x: u.x, y: u.y, x2: tx, y2: ty });
    u.x = tx; u.y = ty; u.vx = 0; u.vy = 0; u.air = true;
  }
  if (G.ammo[u.pi][k] > 0) G.ammo[u.pi][k]--;
  G.ev.push({ t: 'fire', k });
  return true;
}

// ---------- stepping ----------
const objsBusy = G => G.objs.some(o => !o.rest || o.fuse >= 0);
const still = G => !G.proj.length && !objsBusy(G) && G.units.every(v => !v.alive || (!v.air && v.vx === 0));

// inp: { dir: -1|0|1, hop: bool (edge), face: -1|1 }
export function step(G, dt, inp) {
  if (G.phase === 'over') return;
  G.time += dt;
  const u = G.units[G.active];
  if (!G.volley && u && u.alive && (G.phase === 'aim' || G.phase === 'retreat') && inp) {
    u.hopT += dt;
    if (u.kite > 0 && u.air) {
      if (inp.dir) { u.vx = Math.max(-170, Math.min(170, u.vx + inp.dir * 420 * dt)); u.face = inp.dir; }
    } else if (inp.hop) {
      if (!u.air) { u.air = true; u.vy = T.hopVy; u.vx = u.face * T.hopVx; u.hopT = 0; u.flipped = false; G.ev.push({ t: 'hop' }); }
      else if (u.hopT < 0.3 && !u.flipped) { u.vy = T.flipVy; u.vx = -u.face * T.flipVx; u.flipped = true; G.ev.push({ t: 'flip' }); }
    }
    if (!u.air && inp.dir) { u.face = inp.dir; walkPx(G, u, inp.dir * T.walk * dt); u.walkT += dt; }
    else if (!u.air && inp.face) u.face = inp.face;
  }
  for (const v of G.units) stepUnit(G, v, dt);
  for (const p of G.proj) stepProj(G, p, dt);
  G.proj = G.proj.filter(p => !p.dead);
  for (const o of G.objs) stepObj(G, o, dt);
  G.objs = G.objs.filter(o => !o.dead);

  if (G.phase !== 'settle' && G.phase !== 'plan' && !G.proj.length && aliveTeams(G).size <= 1) { G.phase = 'settle'; G.settleT = 0; }
  if (G.phase === 'aim') {
    G.timer -= dt;
    if (G.timer <= 0 || !u || !u.alive) { G.phase = 'settle'; G.settleT = 0; }
  } else if (G.phase === 'retreat') {
    G.retreat -= dt;
    if (G.retreat <= 0 || !u || !u.alive) { G.phase = 'settle'; G.settleT = 0; }
  } else if (G.phase === 'settle') {
    G.settleT += dt;
    if ((still(G) && G.settleT > 0.6) || G.settleT > 12) G.volley ? startRound(G) : nextTurn(G);
  } else if (G.phase === 'plan') {
    G.timer -= dt;
    if (G.timer <= 0 || G.vu.every((id, pi) => id < 0 || !G.units[id].alive || G.plans[pi])) {
      // who fires first rotates every round: a fixed order let the first seat win ~31% of 4-player bot matches (last seats ~19%)
      const k0 = G.turnNo % G.order.length;
      G.queue = G.order.slice(k0).concat(G.order.slice(0, k0)).filter(pi => G.vu[pi] >= 0 && G.plans[pi]);
      G.phase = 'resolve'; G.rbusy = false; G.settleT = 0;
      G.ev.push({ t: 'resolve' });
    }
  } else if (G.phase === 'resolve') {
    if (!G.rbusy) {
      G.settleT += dt;
      if (G.settleT < 0.5) return;            // small beat between shots
      while (G.queue.length && !G.rbusy) {
        const pi = G.queue.shift(), v = G.units[G.vu[pi]], pl = G.plans[pi];
        if (v && v.alive && pl) {
          G.active = v.id;
          if (launch(G, v, pl.k, pl.a, pl.p, pl.tx, pl.ty)) { G.rbusy = true; G.settleT = 0; G.ev.push({ t: 'shooter', pi }); }
        }
      }
      if (!G.rbusy) { G.phase = 'settle'; G.settleT = 0; }
    } else {
      G.settleT += dt;
      if ((still(G) && G.settleT > 0.4) || G.settleT > 12) { G.rbusy = false; G.settleT = 0; }
    }
  }
}

function walkPx(G, u, dx) {
  const s = Math.sign(dx); let left = Math.abs(dx);
  while (left > 0) {
    const st = Math.min(1, left); left -= st;
    const nx = u.x + s * st;
    let up = 0;
    while (up <= 4 && hits(G, nx, u.y - up)) up++;
    if (up > 4) return false;
    u.x = nx; u.y -= up;
    let dn = 0;
    while (dn < 5 && !hits(G, u.x, u.y + 1)) { u.y += 1; dn++; }
    if (!hits(G, u.x, u.y + 1)) { u.air = true; u.vx = s * T.walk * 0.6; u.vy = 0; return true; }
  }
  return true;
}

function stepUnit(G, u, dt) {
  if (!u.alive) return;
  if (!u.air) {
    if (!hits(G, u.x, u.y + 1)) { u.air = true; }
    else {
      u.vy = 0;
      if (u.vx) { u.vx *= Math.exp(-9 * dt); if (Math.abs(u.vx) < 4) u.vx = 0; else if (!walkPx(G, u, u.vx * dt)) u.vx = 0; }
    }
  }
  if (u.air) {
    u.vy = Math.min(1400, u.vy + T.grav * dt);
    if (u.kite > 0) { u.kite -= dt; u.vy = Math.min(u.vy, 65); u.vx += G.wind * 0.25 * dt; }
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(u.vx), Math.abs(u.vy)) * dt / 1.5));
    const sx = u.vx * dt / n, sy = u.vy * dt / n;
    for (let i = 0; i < n && u.air; i++) {
      if (sx) {
        if (!hits(G, u.x + sx, u.y)) u.x += sx;
        else if (u.vy >= 0 && !hits(G, u.x + sx, u.y - 3)) { u.x += sx; u.y -= 3; }
        else { u.vx *= -0.25; }
      }
      if (sy) {
        if (!hits(G, u.x, u.y + sy)) u.y += sy;
        else if (sy > 0) land(G, u);
        else u.vy = 0;
      }
    }
  }
  // crates
  for (const o of G.objs) if (o.t === 'crate' && !o.dead && Math.hypot(o.x - u.x, o.y - 8 - u.y) < T.r + 14) openCrate(G, o, u);
  if (u.y - T.r > G.shredY) {
    if (u.lastHitBy >= 0 && teamOf(G, u.lastHitBy) !== teamOf(G, u.pi)) G.stats[u.lastHitBy].shoves++;
    kill(G, u, 'shred');
  }
}

function openCrate(G, o, u) {
  o.dead = true;
  const tot = CRATE_TABLE.reduce((s, c) => s + c[2], 0);
  let r = rand(G) * tot, pick = CRATE_TABLE[0];
  for (const c of CRATE_TABLE) { r -= c[2]; if (r <= 0) { pick = c; break; } }
  if (pick[0] === 'hp') u.hp = Math.min(T.hp + 25, u.hp + pick[1]);
  else { const a = G.ammo[u.pi]; if (a[pick[0]] >= 0) a[pick[0]] += pick[1]; }
  G.ev.push({ t: 'loot', x: u.x, y: u.y, k: pick[0], pi: u.pi });
}

function stepObj(G, o, dt) {
  // fall until resting on ground
  const r = o.t === 'crate' ? 9 : 3;
  if (!solid(G, o.x, o.y + r + 1)) { o.rest = false; o.vy = Math.min(900, o.vy + T.grav * dt); }
  if (!o.rest) {
    const n = Math.max(1, Math.ceil(o.vy * dt));
    for (let i = 0; i < n; i++) {
      if (solid(G, o.x, o.y + r + 1)) { o.rest = true; o.vy = 0; break; }
      o.y += o.vy * dt / n;
    }
  }
  if (o.y > G.shredY) { o.dead = true; return; }
  if (o.t === 'mine') {
    if (o.fuse < 0 && o.rest && o.placed < G.turnNo && G.units.some(v => v.alive && Math.hypot(v.x - o.x, v.y - o.y) < 30)) { o.fuse = 0.8; G.ev.push({ t: 'beep', x: o.x, y: o.y }); }
    if (o.fuse >= 0) { o.fuse -= dt; if (o.fuse <= 0) { o.dead = true; explode(G, o.x, o.y, 40, 42, o.owner); } }
  }
}

function land(G, u) {
  const v = u.vy;
  u.air = false; u.vy = 0; u.vx *= 0.35; u.kite = 0;
  if (Math.abs(u.vx) < 6) u.vx = 0;
  G.ev.push({ t: 'land', v, x: u.x, y: u.y });
  if (v > T.fallSafe) hurt(G, u, Math.round((v - T.fallSafe) * T.fallMul), u.lastHitBy);
}

function hurt(G, u, dmg, owner) {
  if (!u.alive || dmg <= 0) return;
  dmg = Math.min(dmg, u.hp);
  u.hp -= dmg;
  G.ev.push({ t: 'dmg', x: u.x, y: u.y, n: dmg, pi: u.pi });
  if (owner >= 0) {
    if (owner === u.pi) G.stats[owner].self += dmg;
    else if (teamOf(G, owner) !== teamOf(G, u.pi)) G.stats[owner].dmg += dmg;
  }
  if (u.hp <= 0) {
    if (owner >= 0 && teamOf(G, owner) !== teamOf(G, u.pi)) G.stats[owner].kills++;
    kill(G, u, 'pop');
  }
}

function kill(G, u, how) {
  if (!u.alive) return;
  u.alive = false; u.hp = 0;
  G.ev.push({ t: 'die', x: u.x, y: Math.min(u.y, G.shredY), pi: u.pi, how });
}

function normalAt(G, x, y) {
  let nx = 0, ny = 0;
  for (let dy = -4; dy <= 4; dy += 2) for (let dx = -4; dx <= 4; dx += 2) if (solid(G, x + dx, y + dy)) { nx -= dx; ny -= dy; }
  const l = Math.hypot(nx, ny);
  return l ? [nx / l, ny / l] : [0, -1];
}

function boom(G, p) {
  const w = WEAPONS[p.k];
  p.dead = true;
  explode(G, p.x, p.y, w.R, w.D, p.owner);
  if (w.split) for (let i = 0; i < w.split; i++) {
    const a = -Math.PI / 2 + (rand(G) - 0.5) * 2.2, sp = 220 + rand(G) * 220;
    G.proj.push({ k: 'candy', x: p.x, y: p.y - 6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, fuse: 1.1 + rand(G) * 0.7, owner: p.owner, shooter: -1 });
  }
  if (w.glitter) {
    for (const v of G.units) if (v.alive) hurt(G, v, w.glitter, p.owner);
    G.ev.push({ t: 'glitter', x: p.x, y: p.y });
  }
}

function stepProj(G, p, dt) {
  const w = WEAPONS[p.k];
  p.t += dt;
  if (p.stuck != null) {
    const v = G.units[p.stuck];
    if (v && v.alive) { p.x = v.x + p.sdx; p.y = v.y + p.sdy; } else p.stuck = null;
  } else if (p.st) {
    if (!solid(G, p.x, p.y + 4) && !solid(G, p.x + 4, p.y) && !solid(G, p.x - 4, p.y) && !solid(G, p.x, p.y - 4)) p.st = false;
  }
  if (p.stuck == null && !p.st) {
    p.vx += G.wind * w.wind * dt;
    p.vy += T.grav * (p.dive ? 1.6 : w.grav) * dt;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(p.vx), Math.abs(p.vy)) * dt / 2));
    for (let i = 0; i < n; i++) {
      const nx = p.x + p.vx * dt / n, ny = p.y + p.vy * dt / n;
      let hitU = null;
      for (const u of G.units) {
        if (!u.alive || (u.id === p.shooter && p.t < 0.15)) continue;
        if (Math.hypot(u.x - nx, u.y - ny) < T.r + 4) { hitU = u; break; }
      }
      if (hitU) {
        if (w.impact) { p.x = nx; p.y = ny; boom(G, p); return; }
        if (w.stick) { p.stuck = hitU.id; p.sdx = nx - hitU.x; p.sdy = ny - hitU.y; G.ev.push({ t: 'splat', x: nx, y: ny }); break; }
        const dx = nx - hitU.x, dy = ny - hitU.y, l = Math.hypot(dx, dy) || 1;
        bounce(p, dx / l, dy / l, w.bounce); G.ev.push({ t: 'boing', x: p.x, y: p.y }); break;
      }
      if (solid(G, nx, ny)) {
        if (w.impact) { p.x = nx; p.y = ny; boom(G, p); return; }
        if (w.stick) { p.st = true; p.vx = 0; p.vy = 0; G.ev.push({ t: 'splat', x: p.x, y: p.y }); break; }
        const [ax, ay] = normalAt(G, nx, ny);
        const sp = Math.hypot(p.vx, p.vy);
        bounce(p, ax, ay, w.bounce);
        if (sp > 120) G.ev.push({ t: 'boing', x: p.x, y: p.y });
        if (Math.hypot(p.vx, p.vy) < 25) { p.vx = 0; p.vy = 0; }
        for (let k = 0; k < 6 && solid(G, p.x, p.y); k++) { p.x += ax; p.y += ay; }
        break;
      }
      p.x = nx; p.y = ny;
    }
  }
  if (w.stick) {
    if (p.st || p.stuck != null) { p.fz = (p.fz ?? w.fuse) - dt; if (p.fz <= 0) { boom(G, p); return; } }
    else if (p.t > 5) { boom(G, p); return; }
  } else if (w.fuse && p.t >= (p.fuse ?? w.fuse)) { boom(G, p); return; }
  if (p.y > G.shredY + 30 || p.x < -700 || p.x > W + 700 || p.t > 12) { p.dead = true; G.ev.push({ t: 'fizzle' }); }
}

function bounce(p, nx, ny, e) {
  const vn = p.vx * nx + p.vy * ny;
  if (vn < 0) { p.vx -= (1 + e) * vn * nx; p.vy -= (1 + e) * vn * ny; }
  p.vx *= 0.85; p.vy *= 0.85;
}

export function explode(G, x, y, R, D, owner) {
  x = Math.round(x); y = Math.round(y);
  carve(G.mask, x, y, R);
  G.craters.push([x, y, R]);
  G.ev.push({ t: 'boom', x, y, R });
  for (const u of G.units) {
    if (!u.alive) continue;
    const dx = u.x - x, dy = u.y - y, d = Math.hypot(dx, dy), reach = R + T.r + 8;
    if (d >= reach) continue;
    const f = Math.min(1, (1 - d / reach) * 1.35);
    const ux = d > 0.5 ? dx / d : 0, uy = d > 0.5 ? dy / d : -1;
    const k = 380 * f + 90;
    u.vx += ux * k; u.vy += uy * k - 160 * f; u.air = true;
    if (owner >= 0) u.lastHitBy = owner;
    hurt(G, u, Math.round(D * f), owner);
  }
  for (const p of G.proj) {
    if (p.stuck != null || p.st) continue;
    const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy);
    if (d < R * 2 && d > 0.5) { p.vx += dx / d * 300; p.vy += dy / d * 300 - 100; }
  }
  for (const o of G.objs) if (!o.dead && Math.hypot(o.x - x, o.y - y) < R + 10) {
    o.dead = true;
    if (o.t === 'mine') { G.ev.push({ t: 'beep', x: o.x, y: o.y }); }
    else G.ev.push({ t: 'cratepop', x: o.x, y: o.y });
  }
  for (const o of G.objs) o.rest = false;
}

// First stretch of the flight path, ignoring wind, for the aiming arc.
export function aimPath(G, k, ang, pow, uid = G.active, secs = 0.32) {
  const u = G.units[uid], w = WEAPONS[k];
  if (!u || !w || w.kind !== 'shot') return [];
  const sp = w.pow * Math.max(0.08, pow), c = Math.cos(ang), s = Math.sin(ang);
  let x = u.x + c * (T.r + 5), y = u.y - 2 + s * (T.r + 5), vx = c * sp, vy = s * sp;
  const out = [];
  for (let t = 0; t < secs; t += 1 / 120) {
    vy += T.grav * w.grav / 120; x += vx / 120; y += vy / 120;
    if (solid(G, x, y)) break;
    if (Math.round(t * 120) % 4 === 0) out.push([x, y]);
  }
  return out;
}
