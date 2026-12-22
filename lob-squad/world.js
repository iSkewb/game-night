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
};

export const WEAPONS = {
  rocket: { name: 'Bottle Rocket', icon: '🚀', R: 42, D: 46, pow: 'rocketPow', wind: 1 },
  ball:   { name: 'Bouncy Ball', icon: '🏀', R: 46, D: 50, pow: 'ballPow', wind: 0.35, fuse: 3, bounce: 0.55 },
};
export const WEAPON_ORDER = ['rocket', 'ball'];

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
const KEYS = ['time', 'turnNo', 'phase', 'wind', 'active', 'shredY', 'stats', 'ptr', 'rs', 'winner', 'retreat', 'settleT', 'timer'];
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
export const carveCrater = (G, [x, y, R]) => carve(G.mask, x, y, R);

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
// players: [{ name, color, team }]; teams: bool
export function newGame({ seed, players, teams = false, fast = false }) {
  const G = {
    seed, rs: (seed >>> 0) || 1, mask: genMask(seed), players: players.map(p => ({ ...p, next: -1 })),
    teams: !!teams, units: [], proj: [], ev: [], time: 0, turnNo: 0, phase: 'aim', wind: 0, active: -1,
    shredY: H - 40, craters: [], stats: players.map(() => ({ dmg: 0, self: 0, shoves: 0, kills: 0 })),
    turnSec: fast ? 12 : T.turnSec, shredStart: fast ? 60 : T.shredStart, order: [], ptr: -1,
    timer: 0, retreat: 0, settleT: 0, winner: null,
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
    G.units.push({ id: i, pi: list[i], x: p.x, y: p.y, vx: 0, vy: 0, hp: T.hp, alive: true, air: false, face: p.x < W / 2 ? 1 : -1, lastHitBy: -1, hopT: 9, flipped: false, walkT: 0 });
  }
  // turn order: interleave teams
  if (G.teams) {
    const by = {};
    players.forEach((p, i) => (by[p.team] = by[p.team] || []).push(i));
    const groups = Object.values(by), max = Math.max(...groups.map(g => g.length));
    for (let k = 0; k < max; k++) for (const g of groups) if (g[k] != null) G.order.push(g[k]);
  } else G.order = players.map((_, i) => i);
  nextTurn(G);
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

export function nextTurn(G) {
  const at = aliveTeams(G);
  if (at.size <= 1) { G.phase = 'over'; G.winner = at.size ? [...at][0] : null; G.ev.push({ t: 'over' }); return; }
  for (let k = 0; k < G.order.length; k++) {
    G.ptr = (G.ptr + 1) % G.order.length;
    const pi = G.order[G.ptr], P = G.players[pi];
    const mine = G.units.filter(u => u.pi === pi);
    if (!mine.some(u => u.alive)) continue;
    for (let j = 1; j <= mine.length; j++) {
      const u = mine[(P.next + j) % mine.length];
      if (u.alive) { P.next = mine.indexOf(u); G.active = u.id; break; }
    }
    break;
  }
  for (const u of G.units) u.lastHitBy = -1;
  G.turnNo++;
  const calm = rand(G) < 0.12;
  G.wind = calm ? 0 : Math.round((rand(G) * 2 - 1) * T.windMax);
  G.phase = 'aim'; G.timer = G.turnSec; G.retreat = 0; G.settleT = 0;
  if (G.time >= G.shredStart && G.shredY > T.shredMin) {
    G.shredY = Math.max(T.shredMin, G.shredY - T.shredRise);
    G.ev.push({ t: 'shredrise' });
  }
  G.ev.push({ t: 'turn', pi: G.units[G.active].pi });
}

// ---------- actions ----------
export function fire(G, k, ang, pow) {
  if (G.phase !== 'aim') return false;
  const u = G.units[G.active], w = WEAPONS[k];
  if (!u || !u.alive || !w) return false;
  pow = Math.max(0.08, Math.min(1, pow));
  const sp = T[w.pow] * pow, c = Math.cos(ang), s = Math.sin(ang);
  G.proj.push({ k, x: u.x + c * (T.r + 5), y: u.y - 2 + s * (T.r + 5), vx: c * sp, vy: s * sp, t: 0, owner: u.pi, shooter: u.id });
  u.face = c >= 0 ? 1 : -1;
  G.phase = 'retreat'; G.retreat = T.retreatSec;
  G.ev.push({ t: 'fire', k });
  return true;
}

// inp: { dir: -1|0|1, hop: bool (edge), face: -1|1 }
export function step(G, dt, inp) {
  if (G.phase === 'over') return;
  G.time += dt;
  const u = G.units[G.active];
  if (u && u.alive && (G.phase === 'aim' || G.phase === 'retreat') && inp) {
    u.hopT += dt;
    if (inp.hop) {
      if (!u.air) { u.air = true; u.vy = T.hopVy; u.vx = u.face * T.hopVx; u.hopT = 0; u.flipped = false; G.ev.push({ t: 'hop' }); }
      else if (u.hopT < 0.3 && !u.flipped) { u.vy = T.flipVy; u.vx = -u.face * T.flipVx; u.flipped = true; G.ev.push({ t: 'flip' }); }
    }
    if (!u.air && inp.dir) { u.face = inp.dir; walkPx(G, u, inp.dir * T.walk * dt); u.walkT += dt; }
    else if (!u.air && inp.face) u.face = inp.face;
  }
  for (const v of G.units) stepUnit(G, v, dt);
  for (const p of G.proj) stepProj(G, p, dt);
  G.proj = G.proj.filter(p => !p.dead);

  if (G.phase !== 'settle' && !G.proj.length && aliveTeams(G).size <= 1) { G.phase = 'settle'; G.settleT = 0; }
  if (G.phase === 'aim') {
    G.timer -= dt;
    if (G.timer <= 0 || !u || !u.alive) { G.phase = 'settle'; G.settleT = 0; }
  } else if (G.phase === 'retreat') {
    G.retreat -= dt;
    if (G.retreat <= 0 || !u || !u.alive) { G.phase = 'settle'; G.settleT = 0; }
  } else if (G.phase === 'settle') {
    G.settleT += dt;
    const still = !G.proj.length && G.units.every(v => !v.alive || (!v.air && v.vx === 0));
    if ((still && G.settleT > 0.6) || G.settleT > 10) nextTurn(G);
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
  if (u.y - T.r > G.shredY) {
    if (u.lastHitBy >= 0 && teamOf(G, u.lastHitBy) !== teamOf(G, u.pi)) G.stats[u.lastHitBy].shoves++;
    kill(G, u, 'shred');
  }
}

function land(G, u) {
  const v = u.vy;
  u.air = false; u.vy = 0; u.vx *= 0.35;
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

function stepProj(G, p, dt) {
  const w = WEAPONS[p.k];
  p.t += dt;
  p.vx += G.wind * w.wind * dt;
  p.vy += T.grav * dt;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(p.vx), Math.abs(p.vy)) * dt / 2));
  for (let i = 0; i < n; i++) {
    const nx = p.x + p.vx * dt / n, ny = p.y + p.vy * dt / n;
    let hitU = null;
    for (const u of G.units) {
      if (!u.alive || (u.id === p.shooter && p.t < 0.15)) continue;
      if (Math.hypot(u.x - nx, u.y - ny) < T.r + 4) { hitU = u; break; }
    }
    if (hitU && p.k === 'rocket') { explode(G, nx, ny, w.R, w.D, p.owner); p.dead = true; return; }
    if (hitU) {
      const dx = nx - hitU.x, dy = ny - hitU.y, l = Math.hypot(dx, dy) || 1;
      bounce(p, dx / l, dy / l, w.bounce); G.ev.push({ t: 'boing', x: p.x, y: p.y }); break;
    }
    if (solid(G, nx, ny)) {
      if (p.k === 'rocket') { explode(G, nx, ny, w.R, w.D, p.owner); p.dead = true; return; }
      const [ax, ay] = normalAt(G, nx, ny);
      const sp = Math.hypot(p.vx, p.vy);
      bounce(p, ax, ay, w.bounce);
      if (sp > 120) G.ev.push({ t: 'boing', x: p.x, y: p.y });
      if (Math.hypot(p.vx, p.vy) < 25) { p.vx = 0; p.vy = 0; }
      // nudge out of the ground
      for (let k = 0; k < 6 && solid(G, p.x, p.y); k++) { p.x += ax; p.y += ay; }
      break;
    }
    p.x = nx; p.y = ny;
  }
  if (w.fuse && p.t >= w.fuse) { explode(G, p.x, p.y, w.R, w.D, p.owner); p.dead = true; return; }
  if (p.y > G.shredY + 30 || p.x < -700 || p.x > W + 700) { p.dead = true; G.ev.push({ t: 'fizzle' }); }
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
    const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy);
    if (d < R * 2 && d > 0.5) { p.vx += dx / d * 300; p.vy += dy / d * 300 - 100; }
  }
}

// First stretch of the flight path, ignoring wind, for the aiming arc.
export function aimPath(G, k, ang, pow, secs = 0.32) {
  const u = G.units[G.active], w = WEAPONS[k];
  if (!u) return [];
  const sp = T[w.pow] * Math.max(0.08, pow), c = Math.cos(ang), s = Math.sin(ang);
  let x = u.x + c * (T.r + 5), y = u.y - 2 + s * (T.r + 5), vx = c * sp, vy = s * sp;
  const out = [];
  for (let t = 0; t < secs; t += 1 / 120) {
    vy += T.grav / 120; x += vx / 120; y += vy / 120;
    if (solid(G, x, y)) break;
    if (Math.round(t * 120) % 4 === 0) out.push([x, y]);
  }
  return out;
}
