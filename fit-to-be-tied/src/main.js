import * as WD from './world.js';
import { W, H, GY, BEAT, T, RINGS, HOME, newWorld, hostStep, hostAct, bossAt, swellAt, slamEnd, jets, drib, rain, shocks, wave, whirl } from './world.js';
import { newPlayer, stepPlayer, heal, revive, shoulderOf, grabbable, LOOPY, LOOPR } from './player.js';
import { INK, PAPER, TAU, clamp, lerp, ease, over, hash, setBoil, resetInk, shape, pen, oval, stroke, smooth } from './ink.js';
import { drawHero, glove, head, KIDS } from './hero.js';
import { drawBoss, shoulder, drawNozzle, hosePath, drawHose, drawKnot } from './boss.js';
import * as FX from './fx.js';
import { makePost } from './post.js';
import * as AU from './audio.js';
import { makeBot } from './bot.js';
import * as NET from './net.js';

const Q = new URLSearchParams(location.search), $ = id => document.getElementById(id), BASE = new URL('../', import.meta.url).href;
const view = $('view'), cv = document.createElement('canvas'), c = cv.getContext('2d', { alpha: false }); let RS = 1, post = null, grain = localStorage.getItem('fbt_film') !== '0';
const sizeTo = s => { RS = s; cv.width = Math.round(W * s); cv.height = Math.round(H * s); view.width = cv.width; view.height = cv.height; };
const img = {}; const loadImg = n => new Promise((ok, no) => { const i = new Image(); i.onload = () => { img[n] = i; ok(); }; i.onerror = no; i.src = BASE + 'art/' + n + '.webp'; });

/* ---------- state ---------- */
const S = { mode: 'title', w: newWorld(1), t0: 0, me: null, uid: 'me', kid: +(localStorage.getItem('fbt_kid') || 0), others: {}, dead: new Set(), easy: localStorage.getItem('fbt_easy') === '1', solo: true, host: true, paused: 0, knotsTied: +(localStorage.getItem('fbt_knots') || 0), result: null };
const testClock = Q.has('step') ? { t: 1000 } : null; const clock = () => testClock ? testClock.t : S.solo ? performance.now() : NET.now();
const beatNow = () => S.mode === 'title' ? (performance.now() / 1000 / BEAT) : ((S.paused || clock()) - S.t0) / 1000 / BEAT;
let bot = Q.has('bot') ? makeBot(+Q.get('bot') || 1) : null;

/* ---------- input ---------- */
const keys = {}, ms = { x: 1300, y: 500, l: 0, r: 0 }; let press = {}, padOn = false;
const KM = { KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', KeyS: 'd', ArrowDown: 'd', Space: 'j', KeyW: 'j', ArrowUp: 'j', ShiftLeft: 'rl', ShiftRight: 'rl', KeyJ: 'pu', KeyE: 'gr', KeyK: 'gr' };
addEventListener('keydown', e => { if (/INPUT/.test(e.target.tagName)) return; const k = KM[e.code]; if (k && S.mode === 'fight') { e.preventDefault(); if (!keys[k]) press[k] = 1; keys[k] = 1; padOn = false; } if (e.code === 'Escape' || e.code === 'KeyP') togglePause(); if (e.code === 'KeyR' && S.result && (S.solo || S.host)) again(); });
addEventListener('keyup', e => { const k = KM[e.code]; if (k) keys[k] = 0; });
addEventListener('blur', () => { for (const k in keys) keys[k] = 0; ms.l = ms.r = 0; if (S.solo && S.mode === 'fight' && !S.result && !S.paused && !testClock && !bot) togglePause(); });
const toWorld = e => { const r = view.getBoundingClientRect(); ms.x = (e.clientX - r.left) / r.width * W; ms.y = (e.clientY - r.top) / r.height * H; };
addEventListener('pointermove', e => { toWorld(e); padOn = false; }); addEventListener('contextmenu', e => { if (S.mode === 'fight') e.preventDefault(); });
view.addEventListener('pointerdown', e => { toWorld(e); AU.wake(); if (e.button === 2) { ms.r = 1; press.gr = 1; } else if (e.button === 0) { ms.l = 1; press.pu = 1; } e.preventDefault(); });
addEventListener('pointerup', e => { if (e.button === 2) ms.r = 0; else ms.l = 0; });
let pb = {};
function readInput() {
  const i = { l: keys.l, r: keys.r, d: keys.d, j: keys.j, jp: press.j, rp: press.rl, ax: ms.x, ay: ms.y, pu: ms.l || keys.pu, pp: press.pu, gr: ms.r || keys.gr, gp: press.gr }; press = {};
  const g = [...(navigator.getGamepads?.() || [])].find(Boolean);
  if (g) { const b = n => g.buttons[n]?.pressed || g.buttons[n]?.value > .4, x = g.axes[0] || 0, y = g.axes[1] || 0, rx = g.axes[2] || 0, ry = g.axes[3] || 0, now = { j: b(0), rl: b(1), pu: b(2) || b(7), gr: b(6) || b(5) || b(4) };
    if (Math.abs(x) > .3 || Math.abs(y) > .3 || Math.hypot(rx, ry) > .3 || Object.values(now).some(Boolean)) padOn = true;
    if (padOn) { i.l ||= x < -.35 || b(14); i.r ||= x > .35 || b(15); i.d ||= y > .55 || b(13); i.j ||= now.j; i.jp ||= now.j && !pb.j; i.rp ||= now.rl && !pb.rl; i.pu ||= now.pu; i.pp ||= now.pu && !pb.pu; i.gr ||= now.gr; i.gp ||= now.gr && !pb.gr;
      const p = S.me, [sx, sy] = shoulderOf(p); if (Math.hypot(rx, ry) > .35) { i.ax = sx + rx * 480; i.ay = sy + ry * 480; } else { const q = bossAt(S.w, beatNow()); i.ax = q.x; i.ay = GY - q.lift - 250; if (i.gr) { const c0 = grabbable({ ...p, look: [p.x + x * 260, p.y - 300] }, ctxFor()).sort((a, b) => (a.k === 'ring') - (b.k === 'ring') || a.d - b.d)[0]; if (c0) { i.ax = c0.x; i.ay = c0.y; } } } }
    pb = now; }
  return i;
}

/* ---------- the look of each player (springs, tails) ---------- */
const V = {}; const viewOf = id => V[id] ||= { sq: 0, sv: 0, ph: 0, lag: 0, tail: null, koT: 0, trail: [] };
function stepView(v, p, dt, b) {
  v.sv += (-v.sq * 420 - v.sv * 17) * dt; v.sq = clamp(v.sq + v.sv * dt, -.4, .45); v.ph = b % 1; v.koT = p.ko ? v.koT + dt : 0; v.lag += (clamp(-p.vx / 900 * p.face - p.vy / 3000, -.7, .7) - v.lag) * Math.min(1, dt * 14);
  const rx = p.x - p.face * 16, ry = p.y - 62; if (!v.tail || Math.hypot(v.tail[0][0] - rx, v.tail[0][1] - ry) > 400) v.tail = Array.from({ length: 6 }, (_, i) => [rx - p.face * i * 20, ry - i * 6, 0, 0]);
  v.tail[0][0] = rx; v.tail[0][1] = ry; const want = [[0, 0], [-34, 4], [-60, -14], [-72, -44], [-58, -66], [-40, -56]];
  for (let i = 1; i < 6; i++) { const q = v.tail[i], a = v.tail[i - 1], bx = Math.sin(b * Math.PI * 2 - i * .8) * 5 * i * .35, tx = rx + want[i][0] * p.face, ty = ry + want[i][1] + bx, k = 210 - i * 24; q[2] += ((tx - q[0]) * k - q[2] * 13) * dt; q[3] += ((ty - q[1]) * k - q[3] * 13) * dt; q[0] += q[2] * dt; q[1] += q[3] * dt; const dx = q[0] - a[0], dy = q[1] - a[1], d = Math.hypot(dx, dy) || 1; if (d > 40) { q[0] = a[0] + dx / d * 40; q[1] = a[1] + dy / d * 40; } if (q[1] > GY - 6) q[1] = GY - 6; }
}
function grabPoint(p, b) { // where a grabbing hand is reaching
  const g = p.g; if (!g) return null; if (g.k === 'ring') return [RINGS[g.ref].x + ringSway(g.ref), RINGS[g.ref].y]; if (g.k === 'pal') { const q = everyone().find(v => v.id === g.ref); return q ? [q.p.x, q.p.y - 40] : [g.x, g.y]; }
  if (g.on && g.k === 'noz') return [p.x + p.face * 58, p.y - 88]; if (g.on && g.k === 'drib') { const [sx, sy] = shoulderOf(p), a = Math.atan2(p.look[1] - sy, p.look[0] - sx); return [sx + Math.cos(a) * 78, sy + Math.sin(a) * 78 - 10]; } return [g.x, g.y];
}
function poseOf(id, p, kid, b, t) {
  const v = viewOf(id), T24 = Math.floor(t * 24) / 24, hand = []; let st = 'idle';
  if (p.ko) st = p.y < GY - 4 ? 'hurt' : 'dead'; else if (p.hurt > 0) st = 'hurt'; else if (p.roll > 0) st = 'ball'; else if (p.hang) st = 'swing'; else if (!p.gr && p.y < GY - 3) st = p.vy < 60 ? 'up' : 'down'; else if (p.duck) st = 'duck'; else if (S.w.end === 'win' && b - S.w.eb > 6) st = 'win'; else if (Math.abs(p.vx) > 60) st = 'run';
  let face = p.face; const sq0 = v.sq, loc = (x, y) => ({ x: (x - p.x) * face, y: y - p.y });
  if (st !== 'dead' && st !== 'ball') {
    if (p.pu) { const u = t - p.pu.t, out = .055, back = .15; if (u < out + back) { if (!p.g) face = Math.sign(p.pu.ux) || face; const k = u < out ? ease(u / out * .5 + .5) * (.35 + .65 * u / out) : 1 - ease((u - out) / back), [sx, sy] = shoulderOf(p), L = 46 + (p.pu.len - 46) * Math.max(0, k), q = loc(sx + p.pu.ux * L, sy + p.pu.uy * L); hand[p.g ? 0 : p.pu.side] = { ...q, a: Math.atan2(p.pu.uy, p.pu.ux * face), kind: 'fist', s: 1 + .55 * k, wob: u > out ? 20 * (1 - (u - out) / back) : 0 }; } }
    if (p.g) { const g = p.g, gp = grabPoint(p, b), [sx, sy] = shoulderOf(p), k = g.on ? 1 : g.k === 'air' ? Math.max(0, 1 - Math.abs((t - g.t) / .24 * 2 - .7)) : clamp((t - g.t) / .085, 0, 1), q = loc(lerp(sx, gp[0], k), lerp(sy, gp[1], k)); hand[1] = { ...q, a: Math.atan2(gp[1] - sy, (gp[0] - sx) * face), kind: g.on ? 'fist' : 'grab', s: g.on ? 1.05 : 1.25 }; if (g.on && g.k === 'noz') { hand[1].a = 0; hand[0] = { ...loc(gp[0] - face * 34, gp[1] + 8), a: 0, kind: 'fist' }; } }
  }
  const [lx, ly] = [(p.look[0] - p.x) * face, p.look[1] - (p.y - 150)], ll = Math.hypot(lx, ly) || 1;
  return { x: p.x, y: p.y, face, st, ph: v.ph, beat: b % 1, bar: Math.floor(b), sq: sq0 + (st === 'up' ? -.06 : 0), T: T24 + kid * .7, vx: p.vx, hand, bt: p.bt, mx: p.mx, koT: v.koT, lag: v.lag, look: [clamp(lx / ll, -.9, .9), clamp(ly / ll, -.8, .8)], tail: v.tail?.map(q => [(q[0] - p.x) * face, q[1] - p.y]) };
}
const everyone = () => { const o = []; if (S.me) o.push({ id: S.uid, p: S.me, kid: S.kid, name: NET.st.name, me: 1 }); for (const id in S.others) if (S.others[id].p) o.push({ id, p: S.others[id].p, kid: S.others[id].kid, name: S.others[id].name }); return o; };

/* ---------- the Chief's body language ---------- */
const BV = { x: HOME.r, sq: 0, sv: 0, lean: 0, wob: 0, mouth: .1, hat: 0, hv: 0, hr: 0, flash: 0, arms: [null, null], laugh: 0, dizzy: 0, look: [-.8, .1], fly: null };
function armGoal(i, b, q, t) {
  const sd = i ? 1 : -1, sx = q.x + sd * 146, sy = GY - 262 - q.lift, w = S.w, bp = Math.cos(b * TAU);
  let o = { x: sx + sd * (70 + 10 * bp), y: sy + 150 + 16 * bp, a: Math.PI / 2 - sd * .5 + bp * .1 * sd, rate: 13 };
  if (q.air > .01) o = { x: sx + sd * 130, y: sy - 150 * q.air + 40, a: -sd * .5 - (sd < 0 ? Math.PI : 0), rate: 12 };
  if (w.end === 'win') return { x: sx + sd * 120, y: sy + 60 + Math.sin(t * 30 + i) * 30, a: sd < 0 ? Math.PI : 0, rate: 10, kb: 1 };
  for (const e of w.ev) {
    const u = b - e.b; if (e.k === 'change' && u < 6) o = { x: sx + sd * 120, y: sy - 170 + Math.sin(t * 40) * 14, a: -Math.PI / 2 + sd * .5, rate: 12 };
    if (e.k === 'rain' && u < 5 + e.xs.length * e.gap) { const pf = u - 1; o = { x: sx + sd * 60, y: sy - 190, a: -Math.PI / 2 + sd * .12, rate: 11, gush: pf > 0 && pf < e.xs.length * e.gap, bul: pf > -1 ? [(b * 1.5) % 1, (b * 1.5 + .5) % 1] : [] }; }
    if (e.k === 'whirl' && u < 15) { const a = e.s0 + e.dr * Math.max(0, (u - 3)) * .74 + (i ? Math.PI : 0) ; o = { x: q.x + Math.cos(a) * 285, y: 520 + Math.sin(a) * 150 * (u > 1 ? 1 : u), a, rate: 20, bul: u > 2 ? [(b * 2) % 1] : [] }; }
  }
  for (const e of w.ev) if (e.a === i) {
    const u = b - e.b;
    if (e.k === 'spray') { const n = e.pat.length, end = 4 + n * e.gap; if (u >= 0 && u < end) { const k = clamp(Math.floor((u - 4 + e.gap * .55) / e.gap), 0, n - 1), f = 4 + k * e.gap, y = e.pat[k] ? WD.JET.hi : WD.JET.lo, near = u - f, rec = near > 0 && near < .5 ? (1 - near * 2) * 46 : 0; o = { x: e.x + e.d * (225 - rec + (near < 0 && near > -.4 ? -26 : 0)), y, a: e.d < 0 ? Math.PI : 0, rate: 15, bul: near > -1.5 && near < 0 ? [1 + near / 1.5] : near >= 0 && near < .5 && k < n - 1 ? [.15] : [], fire: near > 0 && near < .35 }; } }
    if (e.k === 'slam' && b < slamEnd(e, w)) {
      if (e.kb != null) { o = { x: sx + sd * 105 + Math.sin(t * 9) * 8, y: GY - 62, a: Math.PI / 2 - sd * .25, rate: 10, kb: 1, sw: 1 }; continue; }
      if (e.by) { const h = everyone().find(v => v.id === e.by); if (h) { const gx = h.p.x + h.p.face * 58, gy = h.p.y - 88, left = slamEnd(e, w) - b; o = { x: gx + h.p.face * 10, y: gy, a: h.p.face < 0 ? Math.PI : 0, exact: 1, held: h, loop: e.lx != null ? { x: e.lx + (left < 3 ? Math.sin(t * 50) * 6 : 0), y: LOOPY, r: LOOPR * ease((b - e.hb) / .8) } : null }; continue; } }
      const tg = everyone().find(v => v.id === e.tg), hx = e.x ?? clamp(tg ? tg.p.x : 960, 90, W - 90);
      if (u < 3.55) o = { x: hx + Math.sin(t * 11) * 14 * (u < 2.6 ? 1 : .2), y: (e.x == null ? 250 : 205 - 50 * ease((u - 2.6))) + Math.sin(t * 7) * 10, a: Math.PI / 2, rate: u < 1 ? 7 : 11, aim: 1 };
      else if (u < 4) o = { x: e.x ?? hx, y: lerp(155, 852, ((u - 3.55) / .45) ** 2.2), a: Math.PI / 2, exact: 1 };
      else { const left = slamEnd(e, w) - b, tr = left < 3 ? (3 - left) * 3 : 0; o = { x: e.x + Math.sin(t * 60) * tr + Math.sin(t * 8) * 3, y: 852 + (u < 4.4 ? Math.sin((u - 4) * 40) * 14 * (4.4 - u) : 0), a: Math.PI / 2 + Math.sin(t * 8) * .06, exact: 1, stuck: 1 }; }
    }
  }
  return o;
}
function stepBoss(dt, b, t) {
  const w = S.w, q = bossAt(w, b), sw = swellAt(w, b), B = BV; const gone = w.end === 'win';
  B.x = q.x; let sq = .035 * Math.cos(b * TAU) + .2 * q.crouch - (q.air > 0 ? .1 : 0) , lean = q.face * .06, mouth = .08 + .04 * Math.cos(b * TAU), mood = w.ph > 2 || w.hp < w.max * .68 ? 'mad' : 'sly', shake = 0;
  for (const e of w.ev) { const u = b - e.b; if (e.k === 'slam' && !e.by && e.kb == null) { if (u < 3.6) { lean = -.3 * q.face; mouth = .3; } else if (u < 6) { lean = .35 * q.face; mouth = .75; } } if (e.k === 'spray' && u > 3 && u < 4 + e.pat.length * e.gap) { lean = -.15 * e.d; mouth = .25; } if (e.k === 'dribs' && u < 5) { const k = (u - 2) / .75, f = k - Math.floor(k); mouth = u > 1.4 ? (f < .5 ? 1 : .55) : .05; sq += u < 1.7 ? .1 * u : (f < .3 ? -.09 : 0); mood = 'shock'; } if (e.k === 'rain' && u < 6) { mouth = .7; lean = 0; } if (e.k === 'wave' && u < 5) { mouth = 1; sq += u < 4 ? -.05 * u / 4 : .15; mood = 'mad'; } if (e.k === 'whirl' && u > 2 && u < 15) { mouth = .8; lean = Math.sin(b * Math.PI) * .25; } if (e.k === 'change' && u < 7) { mouth = 1; shake = 1; mood = 'mad'; } if (e.by && e.kb == null) { mood = 'shock'; mouth = .5; } if (e.kb != null && b > slamEnd(e, w) && b < slamEnd(e, w) + 3) B.dizzy = .2; }
  if (B.laugh > 0) { B.laugh -= dt; mouth = .75 + .25 * Math.sin(t * 34); sq += Math.sin(t * 34) * .02; } if (B.dizzy > 0) { B.dizzy -= dt; mood = 'dizzy'; } if (sw > .1) { mood = 'shock'; mouth = .02; shake = sw * .7; }
  B.sv += ((sq - B.sq) * 520 - B.sv * 20) * dt; B.sq = clamp(B.sq + B.sv * dt, -.3, .42); B.lean += (lean - B.lean) * Math.min(1, dt * 9); B.wob *= 1 - 5 * dt; B.mouth += (mouth - B.mouth) * Math.min(1, dt * 22); B.mood = mood; if (!B.fly) B.swell = sw; B.shake = shake; B.flash = Math.max(0, B.flash - dt);
  B.hv += (-B.hat * 260 - B.hv * 13) * dt; B.hat = Math.max(-4, B.hat + B.hv * dt); B.lift = q.lift; B.face = q.face; B.air = q.air;
  const tg = everyone().filter(e => !e.p.ko)[0]; if (tg) { const dx = tg.p.x - q.x, dy = tg.p.y - 90 - (GY - q.lift - 370), l = Math.hypot(dx, dy) || 1; B.look[0] += (dx / l * .9 - B.look[0]) * Math.min(1, dt * 8); B.look[1] += (dy / l * .9 - B.look[1]) * Math.min(1, dt * 8); }
  for (const i of [0, 1]) { const g = armGoal(i, b, q, t), a = B.arms[i] ||= { x: g.x, y: g.y, a: g.a }; if (g.exact) { a.x = lerp(a.x, g.x, Math.min(1, dt * 60)); a.y = lerp(a.y, g.y, Math.min(1, dt * 90)); } else { const k = Math.min(1, dt * g.rate); a.x += (g.x - a.x) * k; a.y += (g.y - a.y) * k; } let da = ((g.a - a.a + Math.PI) % TAU + TAU) % TAU - Math.PI; a.a += da * Math.min(1, dt * (g.exact ? 30 : 14)); a.g = g; }
}

/* ---------- events that make noise and mess ---------- */
let shake = 0, flash = 0; const cam = { x: 0 }; const say = (s, x, y, r = 90, col = '#ffd45e', life = 1.1) => FX.spawn({ k: 'word', s, x, y, r, c: col, a: (Math.random() - .5) * .2, life, vy: -50 });
function emitFor(id) {
  const v = viewOf(id); return (n, o) => { const e = everyone().find(q => q.id === id); if (!e) return; const p = e.p, vol = e.me ? 1 : .45;
    if (n === 'jump') { v.sq = -.16; v.sv = -2; AU.play('jump', .5 * vol, .95 + Math.random() * .1); FX.puffs(p.x, GY, p.y > GY - 40 ? 4 : 0, 120, 16); }
    if (n === 'land') { v.sq = .12 + .2 * o; v.sv = 1.5; AU.play('land', .6 * o * vol); FX.puffs(p.x, GY, 2 + Math.round(o * 5), 190, 20); }
    if (n === 'roll') { v.sq = .15; AU.play('tumble', .5 * vol); FX.puffs(p.x, p.y, 4, 120, 18); }
    if (n === 'punch') { v.sq = -.04; AU.play('swish', .45 * vol, .9 + Math.random() * .25); }
    if (n === 'hit') { BV.sv += o.big ? 1.6 : .9; BV.wob += o.ux * (o.big ? .5 : .28); BV.hv += o.big ? 260 : 120; AU.play(o.big ? 'hitbig' : 'hit', .55 * vol, .92 + Math.random() * .16); FX.spawn({ k: 'hit', x: o.x + 10 * o.ux, y: o.y, r: o.big ? 62 : 40, a: Math.random() * 6, life: .2, c: o.big ? '#ffb05e' : '#ffe9a8' }); if (o.big) { FX.splash(o.x, o.y, 3, 420, 12); if (Math.random() < .5) FX.spawn({ k: 'star', x: o.x, y: o.y, vx: -o.ux * 300 * Math.random(), vy: -300 * Math.random(), g: 700, r: 18, va: 9, life: .5 }); } }
    if (n === 'pop') { AU.play('pop', .7 * vol); FX.splash(o.x, o.y, 9, 480, 13); FX.spawn({ k: 'hit', x: o.x, y: o.y, r: 46, a: Math.random() * 6, life: .2, c: '#d8f3ee' }); }
    if (n === 'reach') AU.play('swish', .5 * vol, .7); if (n === 'latch' || n === 'catch') { AU.play('grab', .8 * vol, n === 'latch' ? 1.15 : .95); v.sq = -.14; } if (n === 'letgo') { AU.play('throw', .45 * vol, .8); v.sq = -.12; } if (n === 'throw') AU.play('throw', .7 * vol);
    if (n === 'lost') { AU.play('hitbig', .6 * vol); p.vy = -500; p.gr = false; FX.puffs(p.x, p.y - 40, 4); }
    if (n === 'thud') { BV.sv += 2; BV.wob += .6; BV.hv += 300; AU.play('hitbig', .8 * vol); AU.play('pop', .6 * vol); FX.splash(o.x, o.y, 14, 620, 16); FX.spawn({ k: 'hit', x: o.x, y: o.y, r: 78, a: 1, life: .24, c: '#d8f3ee' }); shake = Math.max(shake, .3); }
    if (n === 'plop') { AU.play('pop', .5 * vol); FX.splash(o.x, Math.min(o.y, GY), 10, 460, 13); }
    if (n === 'hurt') { v.sq = .3; AU.play('hurt', .9 * vol); AU.play('button', .7 * vol, 1, .1); BV.laugh = 1.1; if (e.me) { shake = .5; flash = 1; } FX.spawn({ k: 'btn', x: p.x, y: p.y - 80, vx: (Math.random() - .5) * 420, vy: -620, g: 1500, va: 9, life: 1.5 }); FX.spawn({ k: 'hit', x: p.x, y: p.y - 90, r: 62, a: Math.random(), life: .22, c: '#ff9a6b' }); if (o?.k !== 'hop') FX.splash(p.x, p.y - 80, 8, 420, 13); }
    if (n === 'up') { AU.play('sew', .9); FX.puffs(p.x, GY, 6); }
  };
}
const ctxFor = () => ({ w: S.w, b: beatNow(), t: ((S.paused || clock()) - S.t0) / 1000, dead: S.dead, uid: S.uid, pals: Object.entries(S.others).filter(([, o]) => o.p).map(([id, o]) => ({ id, x: o.p.x, y: o.p.y, ko: o.p.ko })), act: sendAct, emit: emitFor(S.uid) });
function sendAct(m) { if (S.solo || S.host) onAct(S.uid, m); if (!S.solo) NET.act(m); }
function onAct(uid, m) { // runs on the host for the rules; revives reach everyone directly
  if (m.a === 'rev') { if (m.to === S.uid) revive(S.me, ctxFor()); return; } if (S.host && hostAct(S.w, beatNow(), uid, m)) S.dirty = true;
}
let seen = {}; // one-off moments, worked out from the same beat on every screen
const once = (k, f) => { if (!seen[k]) { seen[k] = 1; f(); } };
function moments(b) {
  const w = S.w;
  for (const e of w.ev) { const u = b - e.b, id = e.id; if (u > 26) continue;
    if (e.k === 'slam') { if (u > .2 && u < 1.5) once(id + 'r', () => AU.play('rise', .5)); if (u >= 4 && u < 5) once(id + 's', () => { AU.play('slam', 1); shake = .55; FX.puffs(e.x, GY, 9, 420, 30); FX.splash(e.x, GY - 20, 8, 520, 13); FX.spawn({ k: 'ring', x: e.x, y: GY - 6, r: 190, sq: .18, life: .35 }); });
      if (e.by && e.kb == null) once(id + 'g' + e.hb, () => AU.play('creak', .8));
      if (e.kb != null) { once(id + 'k', () => { AU.play('knot', 1); AU.play('swell', .75, 1, .35); AU.play('sew', .8, 1, .5); shake = .5; const x = e.lx ?? 960; FX.spawn({ k: 'hit', x, y: LOOPY, r: 130, a: .3, life: .3, c: '#ffd45e' }); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; FX.spawn({ k: 'star', x, y: LOOPY, vx: Math.cos(a) * 520, vy: Math.sin(a) * 520, g: 500, va: 8, r: 24, life: .7 }); } say(w.fin ? (w.end || w.ev.filter(q => q.fin && q.kb != null).length > 1 ? 'TIED IN A BOW!' : 'ONE MORE!') : ['KNOTTED!', 'ALL TIED UP!', 'HITCHED!', 'BUNGED UP!'][w.knots % 4], clamp(x, 540, W - 540), 400, 120); if (!S.me.ko) heal(S.me); S.knotsTied++; localStorage.setItem('fbt_knots', S.knotsTied); });
        if (!w.end && b >= slamEnd(e, w) - .3) once(id + 'b', () => { AU.play('burst', 1); shake = 1; BV.dizzy = 1.3; BV.sv += 5; BV.hv += 900; const q = bossAt(w, b); FX.splash(q.x, GY - 260, 40, 1100, 22); FX.puffs(q.x, GY, 12, 480, 40); FX.spawn({ k: 'hit', x: q.x, y: GY - 280, r: 330, a: .2, life: .22, c: '#d8f3ee' }); }); } }
    if (e.k === 'spray') e.pat.forEach((_, i) => { const f = 4 + i * e.gap; if (u > f - 1.5 && u < f) once(id + 'g' + i, () => AU.play('gurgle', .5, 1.1)); if (u >= f && u < f + 1) once(id + 'f' + i, () => { AU.play('jet', .85); shake = Math.max(shake, .15); FX.splash(e.x + e.d * 230, e.pat[i] ? WD.JET.hi : WD.JET.lo, 5, 380, 11); }); });
    if (e.k === 'dribs') e.xs.forEach((_, i) => { const f = 2 + i * .75; if (u >= f && u < f + 1) once(id + 'd' + i, () => { AU.play('plip', .7, .8); BV.sv -= 1.4; }); const d = drib(e, i, b); if (d && !d.air && !S.dead.has(id + ':' + i)) { const n = Math.floor(d.t); once(id + 'h' + i + '_' + n, () => AU.play('plip', .16, .8 + .12 * i)); } });
    if (e.k === 'rain') { if (u > 1 && u < 2) once(id + 'u', () => AU.play('wave', .6, 1.4)); e.xs.forEach((x, i) => { const f = 5 + i * e.gap; if (u >= f + .72 && u < f + 2) once(id + 'x' + i, () => { AU.play('pop', .55, .7); FX.splash(x, GY - 10, 9, 520, 15); }); }); }
    if (e.k === 'hop') { if (u > 0 && u < 1) once(id + 'c', () => AU.play('hop', .6, .7)); if (u >= 2 && u < 3) once(id + 'j', () => { AU.play('jump', .7, .5); AU.play('hop', .8); FX.puffs(e.fr, GY, 8, 300, 34); }); if (u >= 4 && u < 5) once(id + 'l', () => { AU.play('stomp', 1); shake = .9; BV.sq = .34; BV.sv = 2; BV.hv += 420; FX.puffs(e.to, GY, 12, 520, 38); }); }
    if (e.k === 'wave') { if (u > 0 && u < 1) once(id + 'a', () => { AU.play('gurgle', .8, .6); say('HANG ON!', 960, 330, 105, '#d8f3ee', 1.8); }); if (u > 4.6 && u < 6) once(id + 'w', () => AU.play('wave', 1)); }
    if (e.k === 'whirl') { if (u > 0 && u < 1) once(id + 'w', () => AU.play('steam', .7)); for (let j = 0; j < 22; j += 2) if (u >= 3 + j * .5 && u < 4 + j * .5) once(id + 'v' + j, () => AU.play('jet', .3, 1.4)); }
    if (e.k === 'change') { if (u >= 0 && u < 1) once(id + 'c', () => { AU.play('steam', .9); say(['', '', 'HE’S PULLED UP HIS PLUG!', 'HE’S BOILING OVER!', 'TIE BOTH ARMS!'][e.ph], 960, 330, 96, e.ph === 4 ? '#ffd45e' : '#ff9a6b', 2.6); }); if (u >= 3 && u < 4 && e.ph === 2) once(id + 'p', () => { AU.play('stomp', 1); shake = 1; FX.puffs(BV.x, GY, 14, 520, 42); FX.splash(BV.x, GY, 16, 900, 18); BV.sv -= 4; BV.hv += 500; }); }
  }
  if (Math.floor(b) !== seen.beat) { seen.beat = Math.floor(b); if (b >= 0 && b < 4) AU.play('stick', .8, b >= 3 ? 1.25 : 1); }
  if (w.end && !seen.end) { seen.end = 1; finish(w.end); }
}
const MIX = { 1: { rhythm: 1, lead: .85, horns: 0 }, 2: { rhythm: 1, lead: .9, horns: .8 }, 3: { rhythm: 1.05, lead: 1, horns: 1.1 }, 4: { rhythm: 1.05, lead: 1, horns: 1.2 } }; let mixPh = 0;

/* ---------- fight flow ---------- */
export function startFight({ solo, host, t0, uid = 'me', n = 1, easy, seat = 0 }) {
  S.mode = 'fight'; S.solo = solo; S.host = host; S.uid = uid; S.w = newWorld(n, easy); S.easy = easy; S.me = newPlayer(300 + seat * 110, easy ? 5 : 3); S.dead = new Set(); S.t0 = t0; S.paused = 0; S.result = null; S.acc = 0; S.lost = 0; seen = {}; mixPh = 0; FX.parts.length = 0; for (const k in V) delete V[k]; Object.assign(BV, { sq: 0, sv: 0, dizzy: 0, laugh: 0, arms: [null, null], fly: null, hat: 0 }); if (solo) S.others = {}; S.iris = 0; ui(null); document.body.classList.add('playing'); press = {};
  AU.load(BASE + 'audio/').then(() => { if (S.mode === 'fight' && !S.result) { AU.muffle(false); AU.music(beatNow(), MIX[S.w.ph]); mixPh = S.w.ph; } });
}
const soloStart = () => { AU.wake(); const k = clock(); startFight({ solo: true, host: true, t0: k + 700, easy: S.easy }); };
function again() { if (S.solo) soloStart(); else if (S.host) NET.start(); }
function finish(how) { AU.stop(.3); if (how === 'win') { AU.play('swell', 1, .8); BV.fly = { t: 0 }; S.winB = beatNow(); } else AU.play('lose', .9, 1, .3); const el = S.w.eb * BEAT; S.result = { how, t: el }; if (how === 'win' && S.solo) { const k = 'fbt_best' + (S.easy ? 'e' : ''); const old = +localStorage.getItem(k) || 1e9; S.result.best = el < old; if (el < old) localStorage.setItem(k, el); } setTimeout(() => { if (S.result && S.mode === 'fight') { ui('end'); document.body.classList.remove('playing'); } }, how === 'win' ? 8600 : 2600); }
function togglePause() { if (S.mode !== 'fight' || S.result) return; if (S.solo) { if (S.paused) { S.t0 += clock() - S.paused; S.paused = 0; AU.pause(false); ui(null); document.body.classList.add('playing'); } else { S.paused = clock(); AU.pause(true); ui('pause'); document.body.classList.remove('playing'); } } else { const o = $('ui').dataset.s === 'pause'; ui(o ? null : 'pause'); document.body.classList.toggle('playing', o); } }
function toTitle() { AU.pause(false); if (!S.solo) NET.leave(); S.mode = 'title'; S.solo = true; S.host = true; S.paused = 0; S.result = null; S.others = {}; AU.stop(); titleMusic(); document.body.classList.remove('playing'); ui('title'); }
const titleMusic = () => AU.load(BASE + 'audio/').then(() => { if (S.mode === 'title') { AU.muffle(true); AU.music(0, { rhythm: .7, lead: .28 }); } });

function update(dt) {
  const b = beatNow(), t = b * BEAT, w = S.w; if (S.paused) return;
  if (S.host) { w.dmg = S.me.d + Object.values(S.others).reduce((a, o) => a + (o.d || 0), 0); const P = {}; for (const e of everyone()) P[e.id] = e.p; if (hostStep(w, b, P)) S.dirty = true; }
  const c0 = ctxFor(); let inp = bot ? bot(S.me, c0, dt) : readInput(); if (b < 2 || (w.end === 'win')) inp = { ...inp, pu: 0, pp: 0, gp: 0, l: w.end ? inp.l : 0, r: w.end ? inp.r : 0, ax: inp.ax, ay: inp.ay };
  const n = Math.max(1, Math.ceil(dt / .0125)); for (let k = 0; k < n; k++) { stepPlayer(S.me, inp, dt / n, c0); inp = { ...inp, jp: 0, rp: 0, pp: 0, gp: 0 }; }
  if (!S.solo) NET.stepOthers(S, dt, b, emitFor);
  for (const e of everyone()) stepView(viewOf(e.id), e.p, dt, b);
  moments(b); stepBoss(dt, b, t); FX.stepParts(dt); shake = Math.max(0, shake - dt * 2.4); flash = Math.max(0, flash - dt * 4);
  if (w.ph !== mixPh && !w.end) { mixPh = w.ph; AU.mixTo(MIX[w.ph]); } S.dt2 = (S.dt2 || 0) + dt; if (S.dt2 > 2 && !w.end && !testClock) { S.dt2 = 0; if (Math.abs(AU.drift(b)) > .06) AU.music(b, MIX[w.ph]); }
  if (BV.fly) flyStep(dt, b);
  if (!S.solo) NET.tick(S, dt, b);
}
function flyStep(dt, b) { const f = BV.fly; f.t += dt; const u = f.t; if (u < 1.6) { BV.swell = f.s = Math.max(f.s || 0, Math.min(1.35, .75 + u * .4)); BV.mood = 'shock'; BV.shake = 1.4; f.x = BV.x; f.y = GY - 62; f.a = 0; if (Math.random() < .4) FX.splash(BV.x, GY - 480, 1, 300, 12); } else { if (!f.go) { f.go = 1; AU.play('burst', 1); AU.play('swell', .8, 1.6); shake = 1; f.vx = -300; f.vy = -500; AU.play('win', 1, 1, 1.9); } BV.swell = Math.max(0, 1.35 - (u - 1.6) * .32); const h = u - 1.6; f.x = 960 + Math.sin(h * 3.1) * 640 * Math.min(1, h * .9) * (1 - h * .06); f.y = 640 - h * 175 + Math.sin(h * 5.2) * 170; f.a = Math.sin(h * 3.1 + 1.3) * 2.2 + h * 2; if (h < 4.4) { FX.splash(f.x, f.y, 2, 500, 15); if (Math.random() < .5) FX.spawn({ k: 'puff', x: f.x, y: f.y, r: 34, life: .5 }); } } }

/* ---------- drawing ---------- */
const ringSway = i => { const p = everyone().find(e => e.p.hang === RINGS[i] || (e.p.g?.k === 'ring' && e.p.g.on && e.p.g.ref === i)); return p ? clamp((p.p.x - RINGS[i].x) * .06, -22, 22) : Math.sin(perfT * 1.4 + i) * 5; };
let perfT = 0;
function backdrop(t, wet) { const px = cam.x; for (const [i, k] of [[img.sky, .15], [img.far, .35], [img.street, 1]]) c.drawImage(i, -121 - px * k, -13, 2162, 1106); if (wet > 0) { c.fillStyle = `rgba(70,110,140,${wet * .13})`; c.fillRect(0, 0, W, H); } }
function shadow(x, w, a = .28) { c.beginPath(); c.ellipse(x, GY + 4, w, w * .16, 0, 0, TAU); c.fillStyle = `rgba(50,30,40,${a})`; c.fill(); }
function drawArm(i, t, front) {
  const a = BV.arms[i]; if (!a) return; const g = a.g || {}, s = shoulder(BB, i), q = hosePath(s, a, i ? 1 : -1, 1, g.loop && g.loop.r > 12 ? g.loop : null, t);
  drawHose(c, q, { bulges: g.bul, swell: g.sw ? .5 + .5 * BV.swell : 0 }); if (g.kb) { const m = q[Math.round(q.length * .52)]; drawKnot(c, m[0], m[1], Math.sin(t * 9) * .1, .95); }
  drawNozzle(c, a.x, a.y, a.a, 1.08); if (g.gush) { for (let k = 0; k < 5; k++) { const u = (t * 2.6 + k / 5) % 1; FX.drop(c, a.x + Math.sin(k * 7 + t * 9) * 22 * u + (i ? 1 : -1) * 30 * u, a.y - 60 - u * 560, 22 - u * 6, 0); } }
  if (g.fire) { const d = Math.cos(a.a) < 0 ? -1 : 1; for (let k = -1; k < 2; k++) FX.drop(c, a.x + d * 64, a.y + k * 34, 12, d * (1.57 - k * .4)); }
  if (g.loop && g.loop.r > 60 && g.held) { c.save(); c.setLineDash([18, 14]); c.lineDashOffset = -t * 90; c.beginPath(); c.arc(g.loop.x, g.loop.y, 62 + 5 * Math.sin(t * 14), 0, TAU); c.lineWidth = 11; c.strokeStyle = INK; c.stroke(); c.lineWidth = 5.5; c.strokeStyle = '#ffe08a'; c.stroke(); c.restore(); }
}
let BB = {};
function drawChief(t) {
  const sh = BV.shake || 0, f = BV.fly, air = BV.air > 0;
  BB = { x: BV.x + Math.sin(t * 73) * 6 * sh, y: GY, lift: BV.lift, face: BV.face, sq: BV.sq, lean: BV.lean, swell: BV.swell || 0, wob: BV.wob + sh * .18 * Math.sin(t * 40), T: Math.floor(t * 24) / 24, mood: BV.mood, look: BV.look, mouth: BV.mouth, gauge: BV.swell > .1 ? 1 : 1 - S.w.hp / S.w.max, hatY: BV.hat * .5 + (BV.swell > .1 ? 16 * BV.swell : 0), hatR: BV.hat * .003, hot: S.w.ph > 2 ? .6 + .4 * Math.sin(t * 9) : 0, blink: (t * .31) % 1 < .03, feet: air ? [[-70, -BV.lift + 78, .5], [78, -BV.lift + 66, -.3]] : null };
  if (f?.go) { if (f.t > 7) return; c.save(); c.translate(f.x, f.y); c.rotate(f.a); const k = Math.max(.25, .92 - (f.t - 1.6) * .1); c.scale(k, k); c.translate(0, 300); BB.x = 0; BB.y = 0; BB.lift = 0; BB.mouth = 1; BB.mood = 'dizzy'; drawBoss(c, BB); c.restore(); return; }
  shadow(BV.x, 190 * (1 - .5 * BV.air) * (1 + .5 * BB.swell), .32); const back = BV.face < 0 ? 1 : 0, heldF = a => a?.g?.held || a?.g?.aim || a?.g?.stuck || a?.g?.kb;
  drawArm(back, t); drawBoss(c, BB); drawArm(1 - back, t);
  if (S.w.ph > 2 && Math.random() < .12) FX.spawn({ k: 'puff', x: BV.x + (Math.random() - .5) * 90, y: GY - BV.lift - 560, vy: -160, r: 22, life: .5 });
}
function drawRain(b, t) { for (const r of rain(S.w, b)) { if (r.t < 0) { const u = clamp((r.t + 2) / 2, 0, 1), rr = 58 * u; c.beginPath(); c.ellipse(r.x, GY + 6, rr, rr * .2, 0, 0, TAU); c.fillStyle = 'rgba(40,60,80,.45)'; c.fill(); c.lineWidth = 5; c.strokeStyle = INK; c.setLineDash([14, 10]); c.lineDashOffset = t * 60; c.stroke(); c.setLineDash([]); } else if (r.t < .82) { FX.drop(c, r.x, r.y - 30, 40, 0); FX.drop(c, r.x + 16, r.y - 128, 15, 0); FX.drop(c, r.x - 13, r.y - 175, 10, 0); } } }
function drawShocks(b) { for (const s of shocks(S.w, b)) { const h = 74 * (1 - s.t / 3.4), x = s.x, d = s.d; shape(c, [[x - d * 80, GY + 6], [x - d * 50, GY - h * .4], [x - d * 6, GY - h], [x + d * 30, GY - h * .92], [x + d * 40, GY - h * .55], [x + d * 22, GY - h * .5], [x + d * 26, GY - h * .2], [x + d * 52, GY + 6]], { fill: FX.WA, shade: FX.WAD, sx: -8 * d, sy: 8, w: 6 }); for (let k = 0; k < 3; k++) shape(c, oval(x + d * (4 + k * 16), GY - h * .95 + k * 9, 15 - k * 2, 12, 0, 9), { fill: '#f7faea', w: 4, seg: 2 }); } }
function drawPlayers(b, t) {
  const E = everyone(); E.sort((a, z) => (a.me ? 1 : 0) - (z.me ? 1 : 0));
  for (const e of E) { const p = e.p, v = viewOf(e.id); if (p.inv > 0 && !p.ko && p.hurt <= 0 && p.roll <= 0 && Math.floor(t * 16) % 2 && S.w.end !== 'win') continue; shadow(p.x, 52 * clamp(1 - (GY - p.y) / 700, .3, 1)); const P = poseOf(e.id, p, e.kid, b, t); drawHero(c, P, e.kid);
    if (p.g?.on && p.g.k === 'drib') { const q = grabPoint(p, b); FX.drawDrib(c, q[0], q[1] + 10, { held: 1, d: p.face, rot: Math.sin(t * 20) * .2 }); }
    if (E.length > 1 && !e.me) { c.font = '27px Ranchers'; c.textAlign = 'center'; c.lineWidth = 7; c.strokeStyle = INK; c.lineJoin = 'round'; c.strokeText(e.name || '', p.x, p.y - 222); c.fillStyle = KIDS[e.kid].cloth; c.fillText(e.name || '', p.x, p.y - 222); }
    if (p.ko && !S.w.end && !e.me && !S.me.ko) { const y = p.y - 175 + Math.sin(t * 8) * 6; FX.mouseIcon(c, p.x, y, 'r', .85); } }
  for (const e of E) if (e.p.th) FX.drawDrib(c, e.p.th.x, e.p.th.y, { air: 1, d: Math.sign(e.p.th.vx) || 1, rot: t * 18 });
}
function hints(b, t) {
  const w = S.w, bob = Math.sin(t * 8) * 7, learn = S.knotsTied < 4; if (w.end || S.me.ko) return;
  for (const e of w.ev) if (e.k === 'slam' && e.x != null && e.kb == null && b > e.b + 4.3) { if (!e.by && b < slamEnd(e, w) - 1) { FX.mouseIcon(c, e.x, 700 + bob, 'r', 1); if (learn) FX.letters(c, 'GRAB IT', e.x, 650 + bob, 46, { fill: '#ffd45e' }); pen(c, [[e.x, 742 + bob], [e.x + 3, 762 + bob], [e.x, 782 + bob]], 9, INK, false, .4); } else if (e.by === S.uid && e.lx != null && learn) FX.letters(c, 'JUMP THROUGH THE LOOP', clamp(e.lx, 380, W - 380), 440 + bob, 56, { fill: '#ffd45e' }); }
  if (learn && swellAt(w, b) > .6) { const x = BV.x; FX.letters(c, 'SOCK HIM!', x, 210 + bob * 2, 74, { fill: '#ff9a6b' }); }
  if (b < 9 && b > -1 && S.me) { const y = 480, a = clamp(b + 1, 0, 1), sl = (1 - over(a)) * 500 - ease(b - 8) * 700; c.save(); c.translate(sl, 0); const K = [['A', 'D', 'RUN'], ['SPACE', 'JUMP'], ['S', 'DUCK'], ['SHIFT', 'TUMBLE']]; let yy = y - 180; for (const k of K) { const nm = k[k.length - 1], ks = k.slice(0, -1); let xx = 110; ks.forEach(z => { const ww = z.length > 1 ? 96 : 46; FX.keyIcon(c, xx + (ww > 50 ? 26 : 0), yy, z, ww); xx += 58; }); FX.letters(c, nm, 300, yy + 14, 40, { fill: PAPER }); yy += 66; } FX.mouseIcon(c, 122, yy + 14, 'l', .85); FX.letters(c, 'PUNCH', 300, yy + 26, 40, { fill: PAPER }); FX.mouseIcon(c, 122, yy + 92, 'r', .85); FX.letters(c, 'GRAB (HOLD)', 300, yy + 104, 40, { fill: PAPER }); c.restore(); }
}
let hpShow = 1;
function hud(b, t) {
  const w = S.w, E = everyone(); hpShow += (w.hp / w.max - hpShow) * .12;
  // the Chief's water, in a glass tube
  const x0 = 610, x1 = 1310, y = 58, lv = lerp(x0 + 14, x1 - 14, clamp(hpShow, 0, 1)); shape(c, [[x0, y - 21], [960, y - 22], [x1, y - 21], [x1, y + 21], [960, y + 22], [x0, y + 21]], { fill: 'rgba(255,250,232,.86)', w: 6, seg: 1, inside: () => { c.fillStyle = FX.WAD; c.fillRect(x0 - 30, y - 30, lv - x0 + 30, 60); c.fillStyle = FX.WA; c.beginPath(); c.moveTo(x0 - 30, y + 9); for (let x = x0 - 30; x <= lv; x += 24) c.lineTo(x, y + 7 + Math.sin(x * .05 + t * 6) * 3); c.lineTo(lv + Math.sin(t * 7) * 4, y - 30); c.lineTo(x0 - 30, y - 30); c.fill(); c.fillStyle = 'rgba(255,255,255,.7)'; c.fillRect(x0, y - 13, x1 - x0, 5); for (let k = 0; k < 5; k++) { const u = (t * .3 + k * .21) % 1; c.beginPath(); c.arc(x0 + hash(k) * (lv - x0), y + 18 - u * 34, 3 + k % 3, 0, TAU); c.fill(); } } });
  for (const f of [.34, .68]) { const x = lerp(x0, x1, f); pen(c, [[x, y - 22], [x + 2, y], [x, y + 22]], 6, INK, false, .7); } for (const x of [x0 - 6, x1 + 6]) shape(c, [[x - 18, y - 31], [x + 18, y - 31], [x + 20, y], [x + 18, y + 31], [x - 18, y + 31], [x - 20, y]], { fill: '#e0a93f', shade: '#a8722a', sx: 3, sy: 8, w: 5.5, seg: 4 });
  // buttons
  E.sort((a, z) => (z.me ? 1 : 0) - (a.me ? 1 : 0)).forEach((e, n) => { const x = 108 + n * 330, yy = 1000, K = KIDS[e.kid], p = e.p; c.save(); c.translate(x, yy); c.rotate(p.hurt > 0 ? Math.sin(t * 50) * .08 : 0); shape(c, [[-60, -34], [30, -44], [70 + p.mx * 41, -33], [78 + p.mx * 41, 4], [66 + p.mx * 41, 37], [0, 42], [-62, 34]], { fill: K.cloth, shade: K.dark, sx: 4, sy: 10, w: 6 }); c.save(); c.scale(.78, .78); head(c, -14, -6, 0, K, { mouth: p.ko ? 'flat' : p.hurt > 0 ? 'yell' : 'grin', dead: !!p.ko, look: [.6, 0] }); c.restore(); for (let i = 0; i < p.mx; i++) { const bx = 74 + i * 41, bp = 1 + .06 * Math.max(0, Math.cos((b - i * .12) * TAU)); if (i < p.bt) { shape(c, oval(bx, 0, 17 * bp, 17 * bp, 0, 12), { fill: '#fff6df', shade: '#dcc59a', sx: 2, sy: 4, w: 4.6, seg: 3 }); for (const [dx, dy] of [[-4.5, -4.5], [4.5, -4.5], [-4.5, 4.5], [4.5, 4.5]]) { c.beginPath(); c.arc(bx + dx, dy, 2.5, 0, TAU); c.fillStyle = INK; c.fill(); } } else pen(c, [[bx - 6, -10], [bx + 7, -3], [bx - 5, 4], [bx + 3, 12]], 4); } c.restore(); });
}
function reticle(t) { if (bot || padOn) return; const x = ms.x, y = ms.y, near = S.me && !S.me.g && grabbable({ ...S.me, look: [x, y] }, ctxFor())[0]; if (near) { const g = near; c.save(); c.setLineDash([12, 9]); c.lineDashOffset = -t * 50; c.beginPath(); c.arc(g.x, g.y, g.k === 'ring' ? 54 : 50, 0, TAU); c.lineWidth = 9; c.strokeStyle = INK; c.stroke(); c.lineWidth = 4; c.strokeStyle = '#ffe08a'; c.stroke(); c.restore(); }
  for (const [w, col] of [[10, INK], [4.5, '#fffaf0']]) { c.lineWidth = w; c.strokeStyle = col; c.lineCap = 'round'; c.beginPath(); c.arc(x, y, 17, 0, TAU); c.stroke(); c.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .78; c.moveTo(x + Math.cos(a) * 21, y + Math.sin(a) * 21); c.lineTo(x + Math.cos(a) * 29, y + Math.sin(a) * 29); } c.stroke(); } c.beginPath(); c.arc(x, y, 3.5, 0, TAU); c.fillStyle = INK; c.fill(); }
function iris(x, y, r) { c.beginPath(); c.rect(-20, -20, W + 40, H + 40); c.arc(x, y, Math.max(0, r), 0, TAU, true); c.fillStyle = '#140e10'; c.fill(); if (r > 4) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.lineWidth = 10; c.strokeStyle = '#140e10'; c.stroke(); } }

function drawFight() {
  const b = beatNow(), t = b * BEAT, w = S.w, wet = w.end === 'win' ? clamp((b - w.eb - 5) / 5, 0, 1) : 0; perfT = t; setBoil(Math.floor(t * 12)); resetInk(); S.wet = wet;
  const tx = S.me ? (S.me.x - 960) / 960 * 34 : 0; cam.x += (tx - cam.x) * .06; const sh = shake * shake * 22, ox = Math.sin(t * 91) * sh, oy = Math.cos(t * 77) * sh;
  c.setTransform(RS, 0, 0, RS, 0, 0); c.save(); backdrop(t, wet); c.translate(ox * RS, oy);
  const mine = S.me?.g?.k === 'ring', wv = wave(w, b); RINGS.forEach((r, i) => FX.drawRing(c, r, t, !!wv && wv.t < 4, ringSway(i)));
  drawChief(t); drawShocks(b); drawRain(b, t);
  for (const e of w.ev) if (e.k === 'dribs') e.xs.forEach((_, i) => { if (S.dead.has(e.id + ':' + i)) return; const d = drib(e, i, b); if (d) { if (!d.air) shadow(d.x, 34 * (1 - .4 * Math.sin((d.u || 0) * Math.PI))); FX.drawDrib(c, d.x, d.y, { ...d, d: e.d }); } });
  drawPlayers(b, t); for (const j of jets(w, b)) FX.drawJet(c, j, t); for (const d of whirl(w, b)) FX.drop(c, d.x, d.y, 21, d.a - Math.PI / 2 + Math.PI); if (wv && wv.t > -1.5) FX.drawWave(c, wv, t);
  FX.drawParts(c); hints(b, t);
  if (wet > 0) { for (let i = 0; i < 90 * wet; i++) { const s = hash(i), x = (s * 2200 + t * 120) % 2050 - 60, y = ((hash(i + 50) + t * (1.5 + s * .5)) % 1) * 1000 - 40; pen(c, [[x, y], [x - 5, y + 22], [x - 11, y + 46]], 5, i % 3 ? '#e4f4ef' : '#5fa3ad'); if (i % 9 === 0) { const u = (t * 3 + s * 7) % 1; c.beginPath(); c.ellipse(s * W, 885 + hash(i + 9) * 90, 26 * u, 6 * u, 0, 0, TAU); c.lineWidth = 3; c.strokeStyle = `rgba(240,250,245,${1 - u})`; c.stroke(); } } }
  c.restore(); hud(b, t); if (flash > 0) { c.fillStyle = `rgba(255,240,210,${flash * .35})`; c.fillRect(0, 0, W, H); }
  if (S.mode === 'fight' && !S.result && !S.paused) reticle(t);
  if (b < 1) iris(S.me.x, 800, ease((b + 2) / 3) * 2100); if (b > 1 && b < 4.6) { FX.letters(c, b < 4 ? ['', 'A ONE...', 'A TWO...', 'A ONE TWO THREE...'][Math.floor(b)] : 'DRY HIM OUT!', 960, 420, b < 4 ? 130 : 170, { fill: b < 4 ? PAPER : '#ffd45e', fill2: b < 4 ? null : '#e0853a', arc: .5 }); }
  if (w.end === 'lose') { const k = (b - w.eb - 2) / 4; if (k > 0) iris(S.me.x, 850, lerp(1900, 190, ease(k))); }
}
const TW = newWorld(1);
function drawTitle() {
  const t = performance.now() / 1000, b = t / BEAT; perfT = t; setBoil(Math.floor(t * 12)); resetInk(); S.wet = 0; const T24 = Math.floor(t * 24) / 24, bp = Math.cos(b * TAU);
  c.setTransform(RS, 0, 0, RS, 0, 0); cam.x = Math.sin(t * .2) * 20; backdrop(t, 0); const BX = 1500; shadow(BX, 250, .3);
  BB = { x: BX, y: GY + 60, lift: 0, face: -1, sq: .04 * bp, lean: Math.sin(b * Math.PI / 2) * .12, swell: .1 + .1 * Math.sin(b * Math.PI / 4), wob: 0, T: T24, mood: 'mad', look: [-.85, .35], mouth: .45 + .3 * Math.sin(b * Math.PI), gauge: .75, hatY: Math.max(0, -bp) * 9, hatR: 0, blink: (t * .29) % 1 < .03 };
  const aL = { x: 1150, y: 630 + 18 * bp, a: Math.PI - .35 }, aR = { x: 1800, y: 420 + 22 * bp, a: -1.2 }; for (const [i, a] of [[1, aR]]) { drawHose(c, hosePath(shoulder(BB, i), a, 1, 1, null, t), { bulges: [(b / 2) % 1] }); drawNozzle(c, a.x, a.y, a.a, 1.1); } drawBoss(c, BB); { const q = hosePath(shoulder(BB, 0), aL, -1, 1, null, t); drawHose(c, q, { bulges: [(b / 2 + .4) % 1] }); drawNozzle(c, aL.x, aL.y, aL.a, 1.1); FX.drop(c, aL.x - 52, aL.y + 40 + ((b % 2) / 2) ** 2 * 300, 17, 0); }
  const k1 = S.kid, k2 = (S.kid + 1) % 4; [[k2, 720, 1.15, .5], [k1, 905, 1.3, 0]].forEach(([k, x, s, o]) => { shadow(x, 70 * s); c.save(); c.translate(x, GY + 60); c.scale(s, s); const bb = (b + o * .0), tail = [[0, 0], [-44, -56 + 6 * bp], [-74, -76], [-88, -108 - 8 * bp], [-72, -132], [-54, -120]]; drawHero(c, { x: 0, y: 0, face: 1, st: 'idle', beat: bb % 1, T: T24 + k, sq: .02 * bp, tail, bt: 3, mx: 3, look: [.8, -.25], hand: o ? [] : [null, { x: 62, y: -128 + 8 * bp, a: -.2, kind: 'fist', s: 1.15 }] }, k); c.restore(); });
  const y = 250; FX.letters(c, 'FIT', 330, y - 20, 215, { fill: '#ffe08a', fill2: '#f0b440', hop: b / 2, arc: .25, rim: '#c8432f' }); FX.letters(c, 'TO BE', 700, y - 56, 120, { fill: PAPER, hop: b / 2 + .2, arc: .2, rim: '#3f7d78' }); FX.letters(c, 'TIED', 610, y + 170, 250, { fill: '#ffe08a', fill2: '#f0b440', hop: b / 2 + .35, arc: .3, rim: '#c8432f' });
}

/* ---------- menus ---------- */
const esc = s => String(s ?? '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m])), fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const opts = () => `<div class="opts"><label>Volume <input type="range" id="vol" min="0" max="1" step=".05" value="${AU.getVol()}"></label><button class="tiny" data-a="film">Old film look: ${grain ? 'on' : 'off'}</button></div>`;
const kidRow = taken => `<div class="kids">${KIDS.map((k, i) => `<button data-kid="${i}" class="${i === S.kid ? 'on' : ''}" ${taken?.includes(i) ? 'disabled' : ''} style="--k:${k.cloth}"><canvas width="190" height="170" data-face="${i}"></canvas><b>${k.name}</b></button>`).join('')}</div>`;
export function ui(s, extra) {
  const u = $('ui'); u.dataset.s = s || ''; u.hidden = !s; let h = '';
  if (s === 'title') { const best = +localStorage.getItem('fbt_best' + (S.easy ? 'e' : '')); h = `<div class="card left">${kidRow()}<div class="row two"><button data-a="easy" class="${S.easy ? 'on' : ''}">Matinee<small>5 buttons</small></button><button data-a="hard" class="${S.easy ? '' : 'on'}">Late show<small>3 buttons</small></button></div><button class="big" data-a="solo">Play alone</button><div class="row"><button data-a="make">Play with friends</button><form id="jf"><input id="code" maxlength="4" placeholder="CODE" autocomplete="off" spellcheck="false" aria-label="Room code"><button>Join</button></form></div>${best ? `<p class="note">Best time ${fmt(best)}</p>` : ''}${extra ? `<p class="err">${esc(extra)}</p>` : ''}${opts()}<a class="back" href="../">Back to Game Night</a></div>`; }
  if (s === 'name') h = `<div class="card mid"><h2>What do we call you?</h2><form id="nf"><input id="nm" maxlength="12" value="${esc(localStorage.getItem('fbt_name') || '')}" aria-label="Your name"><button class="big">Go</button></form><button class="tiny" data-a="menu">Back</button></div>`;
  if (s === 'lobby') { const L = NET.st.players, host = NET.isHost(), taken = L.filter(p => p.id !== NET.uid()).map(p => p.kid); h = `<div class="card left"><h2 class="code">${esc(NET.st.code)}</h2><p class="note">Friends open the same page and type this code, or use the link.</p><button class="tiny" data-a="copy">Copy link</button>${kidRow(taken)}<ul>${L.map(p => `<li style="--k:${KIDS[p.kid].cloth}">${esc(p.name)}${p.id === NET.st.game?.hostId ? ' <i>host</i>' : ''}</li>`).join('')}</ul>${host ? `<div class="row two"><button data-a="easy" class="${S.easy ? 'on' : ''}">Matinee<small>5 buttons</small></button><button data-a="hard" class="${S.easy ? '' : 'on'}">Late show<small>3 buttons</small></button></div><button class="big" data-a="go">Start</button>` : `<p class="note">Waiting for the host to start.</p>`}${opts()}<button class="tiny" data-a="menu">Leave</button></div>`; }
  if (s === 'pause') h = `<div class="card mid"><h2>${S.solo ? 'Intermission' : 'Menu'}</h2><button class="big" data-a="resume">Back to it</button>${opts()}<div class="row">${S.solo ? '<button data-a="again">Start over</button>' : ''}<button data-a="menu">Leave</button></div></div>`;
  if (s === 'end') { const r = S.result, win = r.how === 'win', w = S.w, left = Math.ceil(w.hp / w.max * 100), can = S.solo || S.host; h = `<div class="card mid ${win ? 'win' : ''}"><h2>${win ? 'Free water for everyone!' : 'Playing possum'}</h2><p>${win ? `The Chief went dry in <b>${fmt(r.t)}</b>${r.best ? ', your best yet' : ''}. Knots tied: <b>${w.knots}</b>.` : `The Chief still had <b>${left}%</b> of his water.${w.knots ? '' : ' Tip: when a nozzle sticks in the street, grab it and jump through the loop.'}`}</p>${can ? `<button class="big" data-a="again">${win ? 'Encore' : 'Try again'} <small>R</small></button>` : '<p class="note">Waiting for the host.</p>'}<div class="row">${!S.solo && S.host ? '<button data-a="lobby">Back to the room</button>' : ''}<button data-a="menu">Leave</button></div></div>`; }
  u.innerHTML = h; u.querySelectorAll('[data-face]').forEach(cv2 => { const g = cv2.getContext('2d'); g.translate(82, 108); g.scale(1.3, 1.3); resetInk(); head(g, 0, 0, 0, KIDS[+cv2.dataset.face], { mouth: 'grin', look: [.6, 0] }); });
  $('vol')?.addEventListener('input', e => { AU.wake(); AU.setVol(+e.target.value); }); $('jf')?.addEventListener('submit', e => { e.preventDefault(); const k = $('code').value.trim().toUpperCase(); if (k.length === 4) askName(() => NET.join(k)); }); $('nf')?.addEventListener('submit', e => { e.preventDefault(); const n = $('nm').value.trim() || KIDS[S.kid].name; localStorage.setItem('fbt_name', n); NET.st.name = n; pendingName?.(); }); if (s === 'name') $('nm').focus();
}
let pendingName = null; const askName = f => { pendingName = f; ui('name'); };
document.addEventListener('click', e => { const el = e.target.closest('button'); if (!el) return; AU.wake(); AU.play('click', .6); if (S.mode === 'title' && !titleOn) { titleOn = 1; titleMusic(); }
  if (el.dataset.kid != null) { S.kid = +el.dataset.kid; localStorage.setItem('fbt_kid', S.kid); if (NET.st.code) NET.setKid(S.kid); ui($('ui').dataset.s); return; }
  const a = el.dataset.a; if (a === 'solo') soloStart(); if (a === 'easy' || a === 'hard') { S.easy = a === 'easy'; localStorage.setItem('fbt_easy', S.easy ? '1' : '0'); ui($('ui').dataset.s); } if (a === 'make') askName(() => NET.make()); if (a === 'go') NET.start(); if (a === 'menu') toTitle(); if (a === 'resume') togglePause(); if (a === 'again') { if (S.solo) AU.pause(false); again(); } if (a === 'lobby') NET.toLobby(); if (a === 'copy') { navigator.clipboard?.writeText(location.origin + location.pathname + '?room=' + NET.st.code); el.textContent = 'Copied'; } if (a === 'film') { grain = !grain; localStorage.setItem('fbt_film', grain ? '1' : '0'); el.textContent = 'Old film look: ' + (grain ? 'on' : 'off'); } });
let titleOn = 0;
export const app = { S, ui, startFight, onAct, toTitle, clock };

/* ---------- loop ---------- */
let lastT = 0, slow = 0, frames = 0;
export function frame(dt) { if (S.mode === 'fight') { update(dt); drawFight(); } else drawTitle(); if (post) post(perfT || performance.now() / 1000, (S.wet || 0) * .42, grain ? 1 : 0); else view.getContext('2d').drawImage(cv, 0, 0, view.width, view.height); }
function loop(now) { requestAnimationFrame(loop); let dt = (now - lastT) / 1000; lastT = now; if (dt <= 0) return; if (S.solo && S.mode === 'fight' && !S.paused && dt > .12) { S.t0 += (dt - .05) * 1000; dt = .05; } dt = Math.min(dt, .1); frame(dt);
  if (document.hidden) return; frames++; slow += dt > .022 ? 1 : 0; if (frames >= 90) { if (slow > 50 && RS > .55) sizeTo(RS > .8 ? .75 : .55); frames = slow = 0; } }
setInterval(() => { if (document.hidden && S.mode === 'fight' && !S.solo && S.host) { const b = beatNow(); update(.05); } }, 250);
(async () => {
  sizeTo(1); try { post = Q.has('nopost') ? null : makePost(view, cv); } catch (e) { console.warn('plain picture', e); } await Promise.all([loadImg('sky'), loadImg('far'), loadImg('street'), document.fonts.load('40px Ranchers')]);
  NET.init(app); ui('title'); if (matchMedia('(pointer:coarse)').matches && !matchMedia('(pointer:fine)').matches) $('touch').hidden = false; const r = Q.get('room'); if (r) { askName(() => NET.join(r.toUpperCase())); }
  window.FB = { S, BV, frame, upd: update, draw: () => { drawFight(); if (post) post(perfT, (S.wet || 0) * .42, grain ? 1 : 0); }, clock: testClock, ui, start: startFight, NET, WD, soloStart, setBot: x => { bot = x; }, makeBot, cv, view, sizeTo, FX, AU, ms, keys, beatNow }; if (!testClock) requestAnimationFrame(n => { lastT = n; loop(n); }); document.title = 'Fit to Be Tied'; document.body.dataset.ready = 1; AU.load(BASE + 'audio/');
})();
