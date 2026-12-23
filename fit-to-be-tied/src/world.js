// Rules. The host picks attacks and writes them down as "at beat N, do this"; every screen then works out the same water
// from the same beat, so each player dodges what they see on their own screen with no lag.
export const W = 1920, H = 1080, GY = 900, BPM = 160, BEAT = 60 / BPM;
export const RINGS = [{ x: 560, y: 215 }, { x: 1110, y: 215 }];
export const HOME = { r: 1600, m: 960, l: 320 };
export const T = { hpSolo: 640, hpEach: .62, run: 540, jump: 1190, g: 2500, reach: 590, grab: 680, stick: 13, hold: 15, swell: 20, finKnot: 44, inv: 1.7 };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = s => { const x = Math.sin(s * 91.7 + 17.3) * 47453.5453; return x - Math.floor(x); };

export function newWorld(n, easy) { const max = Math.round(T.hpSolo * (1 + T.hpEach * (n - 1)) * (easy ? .85 : 1)); return { id: 1, ph: 1, max, hp: max, bx: HOME.r, face: -1, ev: [], next: 8, step: 0, fin: 0, end: null, eb: 0, dmg: 0, knots: 0, lastKnot: -99 }; }

/* ---------- where everything is at a given beat ---------- */
export function bossAt(w, b) {
  let x = w.bx, lift = w.ph > 1 ? 62 : 0, air = 0, crouch = 0, face = w.face;
  for (const e of w.ev) {
    if (e.k === 'hop') { const t = b - e.b; if (t >= 0 && t < 2) { x = e.fr; crouch = Math.min(1, t / 1.6); } else if (t >= 2 && t < 4) { const u = (t - 2) / 2; x = e.fr + (e.to - e.fr) * u; air = 4 * u * (1 - u); lift = 62 + 440 * air; } else if (t >= 4 && t < 7) x = e.to; if (t >= 3) face = e.fc; }
    if (e.k === 'change' && w.ph === 2) { const t = b - e.b; lift = 62 * clamp((t - 3) / 2, 0, 1); }
  }
  return { x, lift, air, crouch, face };
}
export const swellAt = (w, b) => { let s = 0; for (const e of w.ev) if (e.kb != null && !w.end) { const t = b - e.kb; if (t >= 0 && t < T.swell) s = Math.max(s, Math.min(1, t / 3.5) * (t > T.swell - .5 ? (T.swell - t) * 2 : 1)); } return s; };
export const slamEnd = (e, w) => e.kb != null ? e.kb + (e.fin ? T.finKnot : T.swell) : e.by ? e.hb + T.hold : e.b + 4 + (e.st || T.stick);
export const shoulderX = (bx, a) => bx + (a ? 146 : -146);
// jets: pulses of water along the street
export const JET = { v: 570, len: 400, lo: 846, hi: 742 };
export function jets(w, b) {
  const o = [];
  for (const e of w.ev) if (e.k === 'spray') e.pat.forEach((ln, i) => { const f = e.b + 4 + i * e.gap, t = b - f; if (t < 0 || t > 4) return; const x0 = e.x + e.d * 135, hx = x0 + e.d * JET.v * t, tx = hx - e.d * Math.min(JET.len, JET.v * t); o.push({ x: hx, tx, y: ln ? JET.hi : JET.lo, d: e.d, i, id: e.id, t }); });
  return o;
}
export function drib(e, i, b) { // little walking drips
  const t = b - (e.b + 2 + i * .75); if (t < 0) return null; const lx = e.xs[i];
  if (t < 2) { const u = t / 2, y0 = 610; return { x: e.x + (lx - e.x) * u, y: y0 + (GY - 32 - y0) * u - 460 * u * (1 - u) * 1.2, air: 1, t }; }
  const s = t - 2, n = Math.floor(s), u = s - n; if (s > 22) return null; const x = lx + e.d * 125 * (n + u); if (x < -80 || x > W + 80) return null;
  return { x, y: GY - 32 - 92 * 4 * u * (1 - u), t, u };
}
export function rain(w, b) { const o = []; for (const e of w.ev) if (e.k === 'rain') e.xs.forEach((x, i) => { const f = e.b + 5 + i * e.gap, t = b - f; if (t < -2 || t > .9) return; o.push({ x, t, y: t < 0 ? null : -80 + (GY + 60) * Math.min(1, t * 1.25) * (t < .8 ? 1 : 1), hit: t >= 0 && t <= .82, id: e.id, i }); }); return o; }
export function shocks(w, b) { const o = []; for (const e of w.ev) if (e.k === 'hop') { const t = b - e.b - 4; if (t >= 0 && t < 2.4) for (const d of [-1, 1]) o.push({ x: e.to + d * (90 + 480 * t), d, t }); } return o; }
export function wave(w, b) { for (const e of w.ev) if (e.k === 'wave') { const t = b - e.b - 6; if (t > -6 && t < 7) return { x: e.d < 0 ? W + 260 - 370 * t : -260 + 370 * t, d: e.d, t, b: e.b }; } return null; }
export function whirl(w, b) { const o = []; for (const e of w.ev) if (e.k === 'whirl') for (let j = 0; j < 22; j++) { const f = e.b + 3 + j * .5, t = (b - f) * BEAT; if (t < 0 || t > 3.4) continue; for (let k = 0; k < 2; k++) { const a = e.s0 + e.dr * j * .37 + k * Math.PI, x = e.x + Math.cos(a) * (90 + 400 * t), y = 520 + Math.sin(a) * (90 + 400 * t); if (y < GY - 6) o.push({ x, y, a }); } } return o; }

// what would touch a player whose feet are at x,y
export function hazard(w, b, p, dead) {
  const top = p.y - (p.duck ? 78 : 172), bot = p.y - 6, near = (x, y, r) => { const cy = clamp(y, top + 24, bot - 10); return (x - p.x) ** 2 + (y - cy) ** 2 < (r + 24) ** 2; };
  for (const j of jets(w, b)) { const a = Math.min(j.x, j.tx) - 14, c = Math.max(j.x, j.tx) + 14; if (p.x > a && p.x < c && bot > j.y - 26 && top < j.y + 26) return { x: p.x - j.d * 50, k: 'jet' }; }
  for (const e of w.ev) {
    if (e.k === 'slam' && e.x != null) { const t = b - e.b - 4; if (t > -.12 && t < .3 && Math.abs(p.x - e.x) < 88 && bot > 420) return { x: e.x, k: 'slam' }; }
    if (e.k === 'dribs') for (let i = 0; i < e.xs.length; i++) { if (dead.has(e.id + ':' + i)) continue; const d = drib(e, i, b); if (d && near(d.x, d.y, 30)) return { x: d.x, k: 'drib' }; }
    if (e.k === 'hop') { const t = b - e.b - 4; if (t > -.35 && t < .3 && Math.abs(p.x - e.to) < 165) return { x: e.to, k: 'hop' }; }
  }
  for (const r of rain(w, b)) if (r.hit && Math.abs(r.x - p.x) < 50 && bot > r.y - 60 && top < r.y + 20) return { x: r.x, k: 'rain' };
  for (const s of shocks(w, b)) if (Math.abs(s.x - p.x) < 46 && p.y > GY - 62) return { x: s.x - s.d * 40, k: 'shock' };
  const wv = wave(w, b); if (wv && wv.t > -1 && Math.abs(wv.x - p.x) < 120 && p.y > 600 && !p.hang) return { x: wv.x, k: 'wave' };
  for (const d of whirl(w, b)) if (near(d.x, d.y, 19)) return { x: d.x, k: 'whirl' };
  return null;
}
// does a fist at (x,y) touch the Chief?
export function onBoss(w, b, x, y, pad = 26) { const q = bossAt(w, b), s = swellAt(w, b), dy = (GY - q.lift) - y; if (dy < -30 || dy > 560) return false; return Math.abs(x - q.x) < 128 * (1 + s * .7 * Math.sin(Math.PI * clamp(dy / 520, 0, 1))) + pad; }

/* ---------- the host's script ---------- */
const alive = P => Object.entries(P).filter(([, p]) => !p.ko);
export function hostStep(w, b, P, R = Math.random) { // returns true when something worth sending changed
  if (w.end) return false; let ch = false;
  const push = e => { e.id = ++w.id; w.ev.push(e); ch = true; return e; }, live = alive(P);
  if (b > 4 && Object.keys(P).length && !live.length) { w.end = 'lose'; w.eb = b; return true; }
  w.hp = Math.max(0, w.max - w.dmg);
  // tidy up finished attacks
  const n0 = w.ev.length;
  w.ev = w.ev.filter(e => { const t = b - e.b; if (e.k === 'slam') return b < slamEnd(e, w) + 2; if (e.k === 'hop') { if (t >= 4.5) { w.bx = e.to; w.face = e.fc; } return t < 7; } return t < ({ spray: 9 + (e.pat?.length || 0) * (e.gap || 0), dribs: 30, rain: 16, wave: 14, whirl: 24, change: 9 })[e.k]; });
  if (w.ev.length !== n0) ch = true;
  for (const e of w.ev) if (e.k === 'slam' && e.x == null && b >= e.b + 2.6) {
    const p = P[e.tg] && !P[e.tg].ko ? P[e.tg] : live[0]?.[1], q = bossAt(w, b); let x = (p ? p.x + (p.vx || 0) * .12 : 960) + (e.off || 0);
    if (Math.abs(x - q.x) < 225) x = q.x + (x < q.x ? -225 : 225); e.x = Math.round(clamp(x, 90, W - 90)); if (Math.abs(e.x - q.x) < 220) e.x = Math.round(q.x + (e.x > q.x ? -225 : 225)); ch = true;
  }
  // change of act
  const want = w.hp <= w.max * .03 ? 4 : w.hp <= w.max * .34 ? 3 : w.hp <= w.max * .68 ? 2 : 1;
  if (want > w.ph && !w.ev.some(e => e.k === 'slam' && (e.by && e.kb == null)) && swellAt(w, b) === 0 && !w.ev.some(e => (e.k === 'hop' || e.k === 'wave') && b < e.b + 9)) {
    w.ph++; w.step = 0; if (w.ph === 4) w.fin = 1; w.ev = w.ev.filter(e => e.k !== 'slam' || b > slamEnd(e, w)); push({ k: 'change', b: Math.ceil(b), ph: w.ph }); w.next = Math.ceil(b) + 9; return true;
  }
  if (w.fin) { const k = w.ev.filter(e => e.fin && e.kb != null && b < slamEnd(e, w)); if (k.length >= 2 && k.some(e => e.a === 0) && k.some(e => e.a === 1)) { w.end = 'win'; w.eb = b; return true; } }
  if (b < w.next - 1) return ch;
  const q = bossAt(w, b), at = w.next, tgt = () => live.length ? live[Math.floor(R() * live.length)] : [null, { x: 900 }];
  const busy = a => w.ev.some(e => (e.k === 'slam' || e.k === 'spray') && e.a === a && b < (e.k === 'slam' ? slamEnd(e, w) + 1 : e.b + 4 + e.pat.length * e.gap));
  const free = () => { const front = q.face < 0 ? 0 : 1; return !busy(front) ? front : !busy(1 - front) ? 1 - front : -1; };
  const A = {
    spray(n = 3, gap = 2) { const a = free(); if (a < 0) return A.dribs(2); const pat = []; for (let i = 0; i < n; i++) { let l = R() < .5 ? 0 : 1; if (i > 1 && pat[i - 1] === l && pat[i - 2] === l) l = 1 - l; if (gap < 2 && i && pat[i - 1] === 0) l = R() < .75 ? 1 : 0; pat.push(l); }
      const t = tgt()[1], d = w.bx === HOME.m ? (t.x < q.x ? -1 : 1) : q.face; push({ k: 'spray', a, b: at, pat, gap, d, x: q.x }); w.next = at + 4 + n * gap + 1; },
    slam() { const a = free(); if (a < 0) return A.dribs(2); push({ k: 'slam', a, b: at, x: null, tg: tgt()[0] }); w.next = at + 8; },
    dribs(n = 3) { const d = w.bx === HOME.m ? (R() < .5 ? -1 : 1) : q.face, xs = []; for (let i = 0; i < n; i++) xs.push(Math.round(q.x + d * (330 + 150 * i + R() * 90))); push({ k: 'dribs', b: at, xs, d, x: q.x + d * 60 }); w.next = at + 5 + n * .5; },
    rain(n = 9, gap = .75) { const xs = [], c = 170, m = Math.floor((W - 200) / c); let last = -1; for (let i = 0; i < n; i++) { const t = tgt()[1]; let k = i % 3 === 0 ? Math.round((t.x - 100) / c) : Math.floor(R() * m); if (k === last) k = (k + 2) % m; last = k; const x = 100 + k * c + (i % 3 === 0 ? 0 : 40); xs.push(Math.round(Math.abs(x - q.x) < 170 ? x + (x < q.x ? -200 : 200) : x)); } push({ k: 'rain', b: at, xs, gap }); w.next = at + 5 + n * gap; },
    hops(list) { let fr = q.x, bb = at; for (const to of list) { push({ k: 'hop', b: bb, fr, to, fc: to === HOME.r ? -1 : to === HOME.l ? 1 : (to > fr ? 1 : -1) }); fr = to; bb += 5; } w.next = bb + 1; },
    wave() { push({ k: 'wave', b: at, d: q.face < 0 ? -1 : 1 }); w.next = at + 12; },
    whirl() { push({ k: 'whirl', b: at, x: HOME.m, s0: R() * 6.28, dr: R() < .5 ? 1 : -1 }); w.next = at + 17; },
  };
  const side = q.x > 1200 ? 'r' : q.x < 700 ? 'l' : 'm', s = w.step++;
  if (w.ph === 1) { const c = ['jet1', 'slam', 'dribs', 'slam', 'spray', 'slam', 'rain', 'slam', 'spray'][s < 3 ? s : 3 + (s - 3) % 6]; c === 'jet1' ? A.spray(2) : c === 'spray' ? A.spray(3) : c === 'dribs' ? A.dribs(3) : A[c](); }
  else if (w.ph === 2) { const c = s % 9; c === 0 || c === 5 ? A.hops(side === 'r' ? [HOME.m, HOME.l] : [HOME.m, HOME.r]) : c === 1 || c === 4 || c === 7 ? A.slam() : c === 2 ? A.wave() : c === 3 ? A.dribs(4) : c === 6 ? A.spray(4) : A.rain(10, .6); }
  else if (w.ph === 3) { const c = s % 9; if (c === 0) side === 'm' ? A.whirl() : A.hops([HOME.m]); else if (c === 1) side === 'm' ? A.whirl() : A.hops([HOME.m]); else if (c === 2 || c === 5 || c === 7) A.slam(); else if (c === 3) A.spray(5, 1.75); else if (c === 4) A.hops([R() < .5 ? HOME.l : HOME.r]); else if (c === 6) A.wave(); else A.rain(14, .5); }
  else { // last act: both arms at once
    if (side !== 'm') { A.hops([HOME.m]); return true; }
    if (!w.ev.some(e => e.k === 'slam' && b < slamEnd(e, w) + 1)) { const t = tgt()[0]; push({ k: 'slam', a: 0, b: at, x: null, tg: t, fin: 1, st: 22 }); push({ k: 'slam', a: 1, b: at + 3, x: null, tg: t, fin: 1, st: 22 }); w.next = at + 16; }
    else { const a = w.ev.find(e => e.fin && e.kb != null && b < slamEnd(e, w)); const other = a && !w.ev.some(e => e.k === 'slam' && e.a === 1 - a.a && b < slamEnd(e, w) + 1); if (other) { push({ k: 'slam', a: 1 - a.a, b: at, x: null, tg: tgt()[0], fin: 1, st: 18 }); w.next = at + 9; } else A.dribs(2); }
  }
  return true;
}
// player asks for something; the host decides
export function hostAct(w, b, uid, m) {
  const e = w.ev.find(v => v.id === m.id); if (!e) return false;
  if (m.a === 'grab' && e.x != null && !e.by && e.kb == null && b > e.b + 3.6 && b < slamEnd(e, w)) { e.by = uid; e.hb = b; const q = bossAt(w, b), d = Math.sign(q.x - e.x) || 1; let lx = e.x + d * 300; if (Math.abs(lx - q.x) < 270) lx = e.x - d * 300; if (lx < 120 || lx > W - 120) lx = e.x + d * 180; e.lx = Math.round(lx); return true; }
  if (m.a === 'drop' && e.by === uid && e.kb == null) { e.by = null; e.x = Math.round(clamp(m.x ?? e.x, 80, W - 80)); e.st = Math.max(e.st || T.stick, b - e.b - 4 + 5); return true; }
  if (m.a === 'tie' && e.by === uid && e.kb == null && b < slamEnd(e, w) + 1) { e.kb = b; w.knots++; w.lastKnot = b; if (!w.fin) w.next = Math.max(w.next, Math.ceil(b) + (w.ph === 1 ? 21 : 12)); return true; }
  return false;
}

/* ---------- a possum's body ---------- */
export function newBody(x) { return { x, y: GY, vx: 0, vy: 0, face: 1, gr: true, duck: false, coy: 0, buf: 0, roll: 0, rcd: 0, air2: 1, inv: 0, hurt: 0, hang: null, len: 0, ko: 0, land: 0, held: false }; }
// i: {l,r,d,j (jump held), jp (pressed), rp (roll pressed)}
export function stepBody(p, i, dt, w, b) {
  p.inv = Math.max(0, p.inv - dt); p.hurt = Math.max(0, p.hurt - dt); p.rcd = Math.max(0, p.rcd - dt); p.land = 0; p.jumped = 0; p.rolled = 0;
  const q = bossAt(w, b), inp = p.ko || p.hurt > 0 ? { l: 0, r: 0, d: 0 } : i, mx = (inp.r ? 1 : 0) - (inp.l ? 1 : 0);
  if (inp.jp) p.buf = .13; else p.buf = Math.max(0, p.buf - dt);
  if (p.hang) { // swinging on a stretched arm
    const R = p.hang, sx = p.x, sy = p.y - 112; let dx = sx - R.x, dy = sy - R.y, d = Math.hypot(dx, dy) || 1; p.len = Math.max(105, p.len - dt * 1500);
    p.vx += mx * 1500 * dt; p.vy += T.g * (dy < 40 && p.len < 200 ? 2.6 : .8) * dt; const nx = dx / d, ny = dy / d;
    if (d > p.len) { const vr = p.vx * nx + p.vy * ny, pull = Math.min(1500, (d - p.len) * 13); const k = -pull - vr; p.vx += nx * k * Math.min(1, dt * 26); p.vy += ny * k * Math.min(1, dt * 26); }
    p.vx *= 1 - .5 * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (Math.abs(p.vx) > 30) p.face = Math.sign(p.vx);
    if (p.buf > 0) { p.buf = 0; p.hang = null; p.vy = Math.min(p.vy, -820); p.jumped = 1; }
  } else {
    if (p.roll > 0) { p.roll -= dt; p.vx = p.rd * 980; p.vy = Math.min(p.vy, 0) * .8; if (p.roll <= 0) p.vx = p.rd * T.run; }
    else {
      const max = T.run * (p.duck && p.gr ? 0 : p.held ? .86 : 1), acc = p.gr ? 7200 : 4600; const tv = mx * max; p.vx += clamp(tv - p.vx, -acc * dt, acc * dt); if (mx) p.face = mx;
      if (inp.rp && p.rcd <= 0 && (p.gr || p.air2)) { p.roll = .27; p.rcd = .62; p.rd = mx || p.face; p.inv = Math.max(p.inv, .3); p.rolled = 1; if (!p.gr) p.air2 = 0; }
    }
    p.duck = !!inp.d && p.gr && p.roll <= 0;
    p.coy = p.gr ? .1 : Math.max(0, p.coy - dt);
    if (p.buf > 0 && p.coy > 0) { p.vy = -T.jump; p.gr = false; p.coy = 0; p.buf = 0; p.roll = 0; p.jumped = 1; p.cut = 1; }
    if (p.cut && !inp.j && p.vy < -420) { p.vy = -420; p.cut = 0; } if (p.vy >= 0) p.cut = 0;
    if (p.roll <= 0) p.vy += T.g * (p.vy > 0 ? 1.25 : Math.abs(p.vy) < 160 ? .72 : 1) * (inp.d && p.vy > -200 ? 1.5 : 1) * dt; p.vy = Math.min(p.vy, 1500); p.x += p.vx * dt; p.y += p.vy * dt;
  }
  const was = p.gr; if (p.y >= GY) { if (!was) p.land = Math.max(.2, p.vy / 1500); p.y = GY; p.vy = Math.min(0, p.vy); p.gr = true; p.air2 = 1; } else p.gr = false;
  // the Chief is solid; at the ends of the street he fills it
  if (q.lift < 150) { const m = 168; if (q.x > 1300) { if (p.x > q.x - m) { p.x = q.x - m; if (p.vx > 0) p.vx = 0; } } else if (q.x < 620) { if (p.x < q.x + m) { p.x = q.x + m; if (p.vx < 0) p.vx = 0; } } else if (Math.abs(p.x - q.x) < m && p.y > GY - q.lift - 420) { p.x = q.x + (p.x < q.x ? -m : m); p.vx = 0; } }
  p.x = clamp(p.x, 46, W - 46); if (p.y < 160) { p.y = 160; p.vy = Math.max(0, p.vy); }
}
