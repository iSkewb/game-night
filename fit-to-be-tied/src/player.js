// What a possum can do with those arms: punch, grab, swing, carry, tie, throw. No drawing here, so it can be simulated.
import { T, RINGS, GY, BEAT, W, newBody, stepBody, hazard, onBoss, swellAt, drib, slamEnd, bossAt } from './world.js';
export const LOOPY = 588, LOOPR = 98;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const shoulderOf = p => [p.x, p.y - (p.duck ? 52 : 108)];
export function newPlayer(x, mx) { return { ...newBody(x), bt: mx, mx, d: 0, pu: null, pt: -9, side: 0, g: null, th: null, thn: 0, kills: [], hits: 0, punches: 0, aim: [1, 0], look: [x + 300, 700] }; }
// ctx: {w, b (beat), t (seconds), dead:Set, pals:[{id,x,y,ko}], act(m), emit(name,o), free}
export function grabbable(p, c) {
  const [sx, sy] = shoulderOf(p), o = []; const add = (k, ref, x, y, wt = 1) => { const d = Math.hypot(x - sx, y - sy); if (d < T.grab) o.push({ k, ref, x, y, d, s: Math.hypot(x - p.look[0], y - p.look[1]) / wt }); };
  RINGS.forEach((r, i) => add('ring', i, r.x, r.y));
  for (const e of c.w.ev) {
    if (e.k === 'slam' && e.x != null && !e.by && e.kb == null && c.b > e.b + 4.05 && c.b < slamEnd(e, c.w) - .2) add('noz', e.id, e.x, 850, 1.7);
    if (e.k === 'dribs') e.xs.forEach((_, i) => { const id = e.id + ':' + i; if (c.dead.has(id)) return; const d = drib(e, i, c.b); if (d && d.t > .6) add('drib', id, d.x, d.y, 1); });
  }
  for (const q of c.pals || []) if (q.ko) add('pal', q.id, q.x, q.y - 40, 1.4);
  return o.filter(q => q.s < 260).sort((a, b) => a.s - b.s);
}
function punch(p, c) {
  const [sx, sy] = shoulderOf(p), dx = p.look[0] - sx, dy = p.look[1] - sy, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l; p.side ^= 1; p.punches++;
  let len = T.reach, hit = null;
  for (let r = 40; r <= T.reach && !hit; r += 16) {
    const x = sx + ux * r, y = sy + uy * r; if (y > GY - 8) { len = r; break; }
    for (const e of c.w.ev) if (e.k === 'dribs') for (let i = 0; i < e.xs.length; i++) { const id = e.id + ':' + i; if (c.dead.has(id)) continue; const d = drib(e, i, c.b); if (d && Math.hypot(d.x - x, d.y - 4 - y) < 56) { hit = { k: 'drib', id, x: d.x, y: d.y, e, i }; len = r; break; } }
    if (!hit && onBoss(c.w, c.b, x, y, 12)) { hit = { k: 'boss', x, y }; len = r; }
  }
  if (Math.abs(ux) > .12 && !p.g) p.face = Math.sign(ux); p.pu = { t: c.t, len, ux, uy, side: p.side, hit: !!hit }; p.pt = c.t; c.emit('punch', { hit });
  if (hit?.k === 'drib') { c.dead.add(hit.id); p.kills.push(hit.id); c.emit('pop', hit); }
  if (hit?.k === 'boss' && !c.w.end) { const s = swellAt(c.w, c.b) > .25; p.d += s ? 3 : 1; p.hits++; c.emit('hit', { ...hit, big: s, ux, uy }); }
}
export function heal(p, n = 1) { p.bt = Math.min(p.mx, p.bt + n); }
export function hurt(p, c, h) {
  if (p.ko || p.inv > 0) return; p.bt--; p.inv = T.inv; p.hurt = .32; p.hang = null; p.roll = 0; const s = Math.sign(p.x - h.x) || 1; p.vx = s * 620; p.vy = -620; p.gr = false; release(p, c, true); c.emit('hurt', h);
  if (p.bt <= 0) { p.ko = c.t; p.hurt = 0; p.duck = false; c.emit('ko', h); }
}
export function revive(p, c) { if (!p.ko) return; p.ko = 0; p.bt = 1; p.inv = 2.4; p.vy = -800; p.gr = false; c.emit('up', {}); }
function release(p, c, hurtNow) {
  const g = p.g; if (!g) return; p.g = null; p.held = false;
  if (g.k === 'ring' && p.hang) { p.hang = null; p.vy = Math.min(p.vy * 1.12, -430); p.vx *= 1.12; p.gr = false; p.air2 = 1; c.emit('letgo', {}); }
  if (g.k === 'noz' && g.on) { const e = c.w.ev.find(v => v.id === g.ref); if (e && e.by === c.uid && e.kb == null) c.act({ a: 'drop', id: g.ref, x: p.x }); }
  if (g.k === 'drib' && g.on) { const [sx, sy] = shoulderOf(p), dx = p.look[0] - sx, dy = p.look[1] - sy, l = Math.hypot(dx, dy) || 1, k = hurtNow ? 300 : 1500; p.th = { n: ++p.thn, x: sx + dx / l * 40, y: sy + dy / l * 40, vx: dx / l * k, vy: dy / l * k - 160, t: c.t }; c.emit('throw', p.th); }
}
export function stepPlayer(p, i, dt, c) {
  if (i.ax != null) p.look = [i.ax, i.ay];
  stepBody(p, i, dt, c.w, c.b); if (p.g?.k === 'ring' && p.g.on && !p.hang) { p.g = null; c.emit('letgo', {}); }
  if (p.jumped) c.emit('jump'); if (p.rolled) c.emit('roll'); if (p.land) c.emit('land', p.land);
  const able = !p.ko && p.hurt <= 0;
  // punches fall on the half-beat while the button is held, so a flurry plays in time
  const grid = Math.floor(c.b * 2); if (able && !(p.g?.on && p.g.k !== 'ring') && p.roll <= 0 && ((i.pp && c.t - p.pt > .12) || (i.pu && grid !== p.pg && c.t - p.pt > .14))) { p.pg = grid; punch(p, c); }
  if (able && i.gp && !p.g) { const q = grabbable(p, c)[0]; if (q) { p.g = { k: q.k, ref: q.ref, t: c.t, on: false, x: q.x, y: q.y }; c.emit('reach', q); } else { const [sx, sy] = shoulderOf(p), dx = p.look[0] - sx, dy = p.look[1] - sy, l = Math.hypot(dx, dy) || 1, r = Math.min(l, 420); p.g = { k: 'air', t: c.t, on: false, x: sx + dx / l * r, y: sy + dy / l * r }; c.emit('reach', null); } }
  const g = p.g;
  if (g) {
    if (!g.on && c.t - g.t > .085) {
      if (g.k === 'air') { if (c.t - g.t > .24) p.g = null; }
      else if (g.k === 'ring') { g.on = true; p.hang = RINGS[g.ref]; const [sx, sy] = [p.x, p.y - 112]; p.len = Math.hypot(sx - p.hang.x, sy - p.hang.y); p.gr = false; p.roll = 0; p.vy = Math.min(p.vy, -200); c.emit('latch', p.hang); }
      else if (g.k === 'noz') { g.on = true; g.b = c.b; c.act({ a: 'grab', id: g.ref }); c.emit('catch', g); }
      else if (g.k === 'drib') { if (c.dead.has(g.ref)) p.g = null; else { c.dead.add(g.ref); p.kills.push(g.ref); g.on = true; c.emit('catch', g); } }
      else if (g.k === 'pal') { g.on = true; c.emit('catch', g); }
    }
    if (g.on && g.k === 'noz') { const e = c.w.ev.find(v => v.id === g.ref); if (!e || (e.kb != null) || (e.by !== c.uid && c.b - g.b > 1.6)) { p.g = null; p.held = false; if (e && e.kb == null) c.emit('lost', {}); } else { p.held = true; if (e.by === c.uid && e.lx != null && Math.hypot(p.x - e.lx, p.y - 95 - LOOPY) < 100 && !g.tied) { g.tied = 1; c.act({ a: 'tie', id: e.id }); } } } else if (g.k !== 'noz') p.held = false;
    if (g.on && g.k === 'pal') { const q = (c.pals || []).find(v => v.id === g.ref); if (!q || !q.ko) p.g = null; else if (c.t - g.t > .6) { c.act({ a: 'rev', to: g.ref }); p.g = null; } }
    if (p.g && !i.gr && (p.g.on || c.t - g.t > .3)) release(p, c);
  } else p.held = false;
  if (p.th) { const h = p.th; h.vy += 700 * dt; h.x += h.vx * dt; h.y += h.vy * dt; if (onBoss(c.w, c.b, h.x, h.y, 34) && !c.w.end) { p.d += 7; c.emit('thud', h); p.th = null; } else if (h.y > GY - 20 || h.x < -80 || h.x > W + 80 || c.t - h.t > 2) { c.emit('plop', h); p.th = null; } }
  if (!p.ko && p.inv <= 0 && !c.w.end) { const h = hazard(c.w, c.b, { x: p.x, y: p.y, duck: p.duck || p.roll > 0, hang: !!p.hang }, c.dead); if (h) hurt(p, c, h); }
  if (p.kills.length > 24) p.kills.splice(0, p.kills.length - 24);
}
