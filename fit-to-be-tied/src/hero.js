// The possum kids: noodle limbs, big gloves, buttons for health.
import { INK, PAPER, TAU, clamp, lerp, ease, smooth, oval, shape, pen, stroke, limb, bez, eye, hash } from './ink.js';
export const KIDS = [
  { name: 'Tuck', cloth: '#e0a52e', dark: '#b87a22', hat: 'cap', hatc: '#7d5a3c', hatd: '#5d4130' },
  { name: 'Dilly', cloth: '#9a5a7c', dark: '#743f60', hat: 'bow', hatc: '#e6b23c', hatd: '#bd8526' },
  { name: 'Bram', cloth: '#5e8f62', dark: '#416b4b', hat: 'boater', hatc: '#ead9a0', hatd: '#c9ab6a' },
  { name: 'Posy', cloth: '#d9764a', dark: '#ad5333', hat: 'flower', hatc: '#f4ead0', hatd: '#e6b23c' }];
const SHOE = '#8a4a30', SHOED = '#67331f', GLOVE = '#fff8e6', GLOVED = '#dccdb0', FUR = '#857c86', FURD = '#675e6b', FACE = '#fbf0d8', FACED = '#e3cfab', PINK = '#e58f86', PINKD = '#c46a66';

export function glove(c, x, y, a, kind = 'open', s = 1, flip = 1, cuff = null) {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s * flip);
  const F = kind === 'fist' ? null : kind === 'grab' ? [[-.75, 25], [-.15, 30], [.45, 27]] : kind === 'point' ? [[0, 32], [.55, 15], [.95, 13]] : [[-.5, 24], [0, 28], [.48, 24]];
  shape(c, [[-20, -11], [-11, -15], [-4, -12], [-4, 12], [-11, 15], [-20, 11]], { fill: cuff?.cloth || GLOVE, shade: cuff?.dark || GLOVED, sx: 2, sy: 5, w: 4.2, seg: 4 });
  if (!F) {
    shape(c, [[-8, -13], [6, -18], [20, -15], [25, -3], [23, 9], [13, 16], [-3, 15], [-10, 6]], { fill: GLOVE, shade: GLOVED, sx: 3, sy: 5, w: 4.5 });
    for (const yy of [-7, 1, 8]) pen(c, [[24, yy], [17, yy + 1], [13, yy]], 3);
    shape(c, [[-2, 4], [8, 1], [15, 5], [12, 12], [2, 13]], { fill: GLOVE, w: 3.6 });
  } else {
    const th = kind === 'point' ? -1.2 : -1.45, seg = (w, col) => { for (const [f, l] of F) stroke(c, [[3, Math.sin(f) * 7], [3 + Math.cos(f) * l, Math.sin(f) * l]], w, col); stroke(c, [[0, -5], [Math.cos(th) * 23 + 3, Math.sin(th) * 23]], w, col); c.beginPath(); c.arc(3, 0, w === 18 ? 16.5 : 13, 0, TAU); c.fillStyle = col; c.fill(); };
    seg(18, INK); seg(11, GLOVE);
    c.beginPath(); c.ellipse(5, 7, 9, 4, .1, 0, TAU); c.fillStyle = GLOVED; c.globalAlpha = .7; c.fill(); c.globalAlpha = 1;
    for (const yy of [-6, 0, 6]) pen(c, [[-3, yy], [6, yy * 1.05]], 2.6);
  }
  c.restore();
}
function shoe(c, x, y, a) {
  c.save(); c.translate(x, y); c.rotate(a);
  shape(c, [[-15, -9], [-7, -21], [6, -20], [16, -15], [31, -13], [37, -4], [32, 1], [8, 2], [-13, 1]], { fill: SHOE, shade: SHOED, sx: 2, sy: 6, w: 4.6 });
  pen(c, [[-13, -3], [10, -2], [35, -3]], 2.6); pen(c, [[17, -11], [25, -10]], 3, '#d99a72');
  c.restore();
}
const LW = 13;
function arm(c, sh, h, len, side) { const q = limb(sh, h, len, side); stroke(c, q, LW, INK); stroke(c, q.map(p => [p[0] - 2, p[1] - 2.6]), 2.4, '#6a5a60'); return q; }

// p: x,y (feet), face, st, ph (run phase 0..1), beat (0..1), sq (squash), lean, aim, hand [{x,y,kind,s}|null], bt (buttons), hurt, look [x,y], air (vy), tail[[x,y]..] in local space, T
export function drawHero(c, p, kid) {
  const K = KIDS[kid % KIDS.length], T = p.T, st = p.st;
  c.save(); c.translate(p.x, p.y);
  if (st === 'ball') return ball(c, p, K);
  if (st === 'dead') return dead(c, p, K);
  c.scale(p.face, 1);
  const bp = Math.cos(p.beat * TAU), sq = p.sq || 0;     // bp: +1 on the beat
  let hip = [0, -60], chest = [2, -106], hd = [6, -150], hr = 0, fl = [-17, 0, 0], fr = [15, 0, 0], hl = [-44, -66, 1.9, 'open'], hR = [46, -68, 1.2, 'open'], bow = 1, mouth = 'grin', blink = (T * .37 + kid * .3) % 1 < .035;
  if (st === 'idle') { const d = 5 + 6 * bp; hip[1] += d; chest[1] += d * 1.3; hd[1] += d * 1.55; hd[0] += 3 * Math.sin(p.beat * Math.PI); hl[1] += d * .8 - 6; hR[1] += -d * .9; hl[0] -= bp * 4; hR[0] += bp * 4; hr = bp * .04; }
  if (st === 'run') {
    const a = p.ph * TAU, k = u => [Math.cos(u) * 46 - 2, -Math.max(0, Math.sin(u)) * 44 - 1, Math.sin(u) > 0 ? .9 * Math.sin(u) * (Math.cos(u) > 0 ? -.6 : 1.1) : 0], bo = Math.abs(Math.sin(a)) * 15;
    fl = k(-a); fr = k(-a + Math.PI); hip = [2, -58 - bo]; chest = [13, -103 - bo * 1.1]; hd = [27, -144 - bo * 1.35]; hr = .1 + Math.sin(a * 2) * .05;
    hl = [-10 + Math.cos(a) * 50, -82 - bo + Math.sin(a) * 14, .3, 'fist']; hR = [22 - Math.cos(a) * 50, -80 - bo - Math.sin(a) * 14, .3, 'fist'];
  }
  if (st === 'up') { hip = [0, -72]; chest = [4, -122]; hd = [8, -170]; hr = -.12; fl = [-20, -8, .7]; fr = [16, -30, .25]; hl = [-38, -168, -2.2, 'open']; hR = [44, -176, -1.1, 'open']; mouth = 'o'; }
  if (st === 'down') { hip = [0, -62]; chest = [2, -108]; hd = [6, -150]; hr = .1; const f = Math.sin(T * 26) * 7; fl = [-30, -14 + f, .5]; fr = [27, -20 - f, -.2]; hl = [-58, -140 + f, -2.7, 'open']; hR = [60, -146 - f, -.5, 'open']; mouth = 'o'; }
  if (st === 'duck') { hip = [-4, -26]; chest = [8, -42]; hd = [17, -60 + bp * 2]; hr = .1; fl = [-32, 0, 0]; fr = [28, 0, 0]; hl = [-46, -14, 2.6, 'open']; hR = [58, -14, .5, 'open']; mouth = 'flat'; bow = -1; }
  if (st === 'hurt') { hip = [0, -66]; chest = [-8, -110]; hd = [-16, -152]; hr = -.35; fl = [-36, -26, .9]; fr = [40, -34, -.6]; hl = [-60, -150, -2.4, 'grab']; hR = [54, -158, -.8, 'grab']; mouth = 'yell'; }
  if (st === 'swing') { const s = clamp((p.vx || 0) * p.face / 900, -1, 1); hip = [-14 * s, -58]; chest = [0, -108]; hd = [4, -148]; hr = -.2; fl = [-22 - 34 * s, -6 - 14 * Math.abs(s), .5]; fr = [6 - 38 * s, -12 - 22 * Math.abs(s), .2]; hl = [-50, -88, 2.4, 'open']; }
  if (st === 'win') { const s = Math.sin(p.beat * Math.PI), o = (p.bar | 0) % 2 ? 1 : -1; hip = [o * 12, -60 - 10 * s]; chest = [-o * 6, -106 - 12 * s]; hd = [o * 9, -150 - 14 * s]; hr = o * .16; fl = [-20, o > 0 ? -22 * s : 0, 0]; fr = [18, o < 0 ? -26 * s : 0, 0]; hl = [-48, -150 - 30 * s * (o > 0 ? 1 : -.6), -2, 'open']; hR = [52, -150 - 30 * s * (o < 0 ? 1 : -.6), -1, 'open']; mouth = 'laugh'; }
  c.scale(1 + sq * .55, 1 - sq);
  const inv = q => [q.x / (1 + sq * .55), q.y / (1 - sq)];
  // tail
  if (p.tail) { const q = smooth([[hip[0] - 14, hip[1] - 2], ...p.tail.slice(1)], false, 5); stroke(c, q, 14, INK); stroke(c, q, 6.5, PINK); }
  const shL = [chest[0] - 15, chest[1] + 6], shR = [chest[0] + 16, chest[1] + 7], H = p.hand || [];
  // far arm and leg
  const doArm = (i, s, d) => {
    const h = H[i];
    if (h) { const [hx, hy] = inv(h), dist = Math.hypot(hx - s[0], hy - s[1]), a = h.a ?? Math.atan2(hy - s[1], hx - s[0]);
      let q = limb(s, [hx, hy], Math.max(70, dist * 1.02), i ? 1 : -1, 16);
      if (h.wob) q = q.map((u, k) => { const t = k / (q.length - 1), w = Math.sin(t * Math.PI) * h.wob * Math.sin(t * 9 + T * 60); return [u[0] - Math.sin(a) * w, u[1] + Math.cos(a) * w]; });
      const thin = clamp(LW * (1 - (dist - 90) / 1500), 7.5, LW); stroke(c, q, thin, INK); stroke(c, q.map(u => [u[0] - 1.6, u[1] - 2]), 2, '#6a5a60');
      glove(c, hx, hy, a, h.kind, h.s || 1, Math.cos(a) < 0 ? -1 : 1, K);
    } else { arm(c, s, d, 74, i ? -1 : 1); glove(c, d[0], d[1], d[2], d[3], .92, i ? 1 : -1, K); }
  };
  doArm(0, shL, hl);
  for (const [h, f, sd] of [[[hip[0] - 11, hip[1] + 8], fl, -1], [[hip[0] + 11, hip[1] + 8], fr, -1]]) { const an = [f[0] - 5 + Math.sin(f[2]) * 14, f[1] - 14 * Math.cos(f[2])]; const q = limb(h, an, 56, sd * bow); stroke(c, q, LW, INK); stroke(c, q.map(u => [u[0] - 2, u[1] - 1]), 2.4, '#6a5a60'); shoe(c, f[0], f[1], f[2]); }
  // body: dungarees with buttons
  const ax = Math.atan2(chest[0] - hip[0], -(chest[1] - hip[1])), bl = Math.hypot(chest[0] - hip[0], chest[1] - hip[1]);
  c.save(); c.translate(hip[0], hip[1]); c.rotate(ax);
  shape(c, [[-19, -bl - 8], [0, -bl - 13], [19, -bl - 8], [25, -bl * .5], [29, -6], [22, 13], [3, 17], [-18, 14], [-29, -4], [-25, -bl * .5]], { fill: FACE, shade: FACED, w: 5 });
  shape(c, [[-20, -bl * .72], [0, -bl * .66], [20, -bl * .72], [26, -bl * .35], [29, -4], [22, 13], [3, 17], [-18, 14], [-29, -4], [-26, -bl * .35]], { fill: K.cloth, shade: K.dark, sx: 7, sy: 6, w: 4.4 });
  pen(c, [[-17, -bl * .72], [-14, -bl - 8]], 8, K.dark, false, .8); pen(c, [[17, -bl * .72], [14, -bl - 8]], 8, K.dark, false, .8);
  pen(c, [[2, 0], [3, 16]], 3); 
  const nb = p.bt ?? 3, mx = p.mx || 3;
  for (let i = 0; i < mx; i++) { const bx = mx > 3 ? (i % 2 ? 8 : -8) : 1, by = mx > 3 ? -bl * .56 + (i >> 1) * 13 : -bl * .55 + i * 14; if (i < nb) { shape(c, oval(bx, by, 5.4, 5.4, 0, 10), { fill: '#fdf6e0', w: 3, seg: 2 }); c.fillStyle = INK; c.fillRect(bx - 2, by - 1, 1.6, 1.8); c.fillRect(bx + 1, by - 1, 1.6, 1.8); } else pen(c, [[bx - 1, by - 3], [bx + 2, by], [bx, by + 4]], 2.4); }
  c.restore();
  head(c, hd[0], hd[1], hr, K, { mouth, blink, look: p.look || [.6, 0], lag: p.lag || 0, T });
  doArm(1, shR, hR);
  c.restore();
}
export function head(c, x, y, r, K, o) {
  c.save(); c.translate(x, y); c.rotate(r); const l = o.lag || 0;
  for (const [ex, ey, er, k] of [[-34, -22, -.95, 1], [25, -34, .62, .92]]) { c.save(); c.translate(ex, ey); c.rotate(er + l * .5); c.scale(k, k); shape(c, [[-13, 8], [-17, -12], [-9, -31], [1, -40], [10, -30], [16, -12], [12, 8]], { fill: '#4a3d47', w: 4.6, inside: () => { c.fillStyle = '#f3dfc0'; c.beginPath(); c.moveTo(-16, -25); c.lineTo(-5, -28); c.lineTo(1, -24); c.lineTo(7, -28); c.lineTo(18, -24); c.lineTo(4, -48); c.lineTo(-6, -48); c.fill(); } }); shape(c, [[-5, 6], [-8, -8], [0, -21], [8, -8], [6, 6]], { fill: PINK, w: 0, seg: 4 }); c.restore(); }
  shape(c, [[-42, 4], [-38, -24], [-16, -41], [12, -42], [34, -28], [40, -4], [30, 22], [4, 32], [-26, 26]], { fill: FUR, shade: FURD, sx: 5, sy: 9, w: 5 });
  // cheek tufts
  pen(c, [[-42, 6], [-52, 12], [-40, 16]], 5); pen(c, [[-38, 16], [-46, 24], [-32, 25]], 5);
  shape(c, [[-19, 2], [-16, -20], [-4, -29], [9, -21], [22, -29], [36, -20], [42, -3], [60, 2], [66, 10], [58, 19], [36, 27], [8, 31], [-14, 21]], { fill: FACE, shade: FACED, sx: 3, sy: 9, w: 4 });
  const lk = o.look;
  if (o.dead) { for (const ex of [2, 25]) { pen(c, [[ex - 7, -14], [ex + 7, 2]], 5, INK, false, .6); pen(c, [[ex + 7, -14], [ex - 7, 2]], 5, INK, false, .6); } }
  else { const big = o.mouth === 'yell' || o.mouth === 'o' ? 1.12 : 1; eye(c, 2, -5, 10.5 * big, 17.5 * big, lk[0], lk[1], { w: 3.6, shut: o.blink || o.mouth === 'laugh' ? 1 : 0 }); eye(c, 25, -6, 10 * big, 17 * big, lk[0], lk[1], { w: 3.6, shut: o.blink || o.mouth === 'laugh' ? 1 : 0 }); }
  shape(c, oval(65, 7, 10, 8, .1, 12), { fill: PINK, shade: PINKD, sx: 2, sy: 4, w: 4, seg: 3 }); c.beginPath(); c.ellipse(62, 4, 3, 2, -.4, 0, TAU); c.fillStyle = '#fff4e6'; c.fill();
  const m = o.mouth;
  if (m === 'grin') { pen(c, [[56, 17], [42, 23], [22, 22], [10, 14]], 4.2); pen(c, [[6, 17], [10, 13], [14, 11]], 3.4); shape(c, [[44, 22], [48, 21], [46, 28]], { fill: '#fffaf0', w: 2.4, seg: 2 }); }
  else if (m === 'flat') pen(c, [[54, 19], [38, 20], [20, 19]], 4.2);
  else if (m === 'o') shape(c, oval(36, 21, 8, 9, 0, 12), { fill: '#6b2230', w: 4, seg: 3 });
  else { const h = m === 'yell' ? 21 : 15; shape(c, [[12, 14], [34, 18], [54, 15], [48, 16 + h], [30, 22 + h], [16, 14 + h * .7]], { fill: '#6b2230', w: 4.2, inside: () => { c.fillStyle = PINK; c.beginPath(); c.ellipse(34, 22 + h, 13, 8, 0, 0, TAU); c.fill(); c.fillStyle = '#fffaf0'; c.fillRect(10, 8, 46, 11); } }); }
  for (const [a, b] of [[14, 3], [19, 12]]) pen(c, [[50, a], [60 + b, a + 6 + b * .4]], 1.8);
  hat(c, K, l); c.restore();
}
function hat(c, K, l) {
  c.save(); c.translate(-4, -38); c.rotate(-.12 + l * .3);
  if (K.hat === 'cap') { shape(c, [[-28, 2], [-32, -12], [-18, -25], [8, -27], [27, -15], [28, 0], [2, 4]], { fill: K.hatc, shade: K.hatd, w: 4.6 }); shape(c, [[14, -5], [34, -6], [50, 2], [44, 7], [24, 4]], { fill: K.hatd, w: 4.4 }); shape(c, oval(-3, -27, 4, 3, 0, 8), { fill: K.hatd, w: 3, seg: 3 }); pen(c, [[-3, -25], [-6, -12], [-14, 0]], 2.6); }
  if (K.hat === 'bow') { c.translate(6, -8); for (const s of [-1, 1]) { shape(c, [[0, 0], [s * 14, -15], [s * 30, -16], [s * 33, 2], [s * 27, 13], [s * 12, 9]], { fill: K.hatc, shade: K.hatd, w: 4.4 }); pen(c, [[s * 6, 0], [s * 18, -3]], 3); } shape(c, oval(0, -1, 8, 9, 0, 10), { fill: K.hatc, w: 4, seg: 3 }); }
  if (K.hat === 'boater') { shape(c, oval(2, -2, 44, 9, 0, 16), { fill: K.hatc, shade: K.hatd, sx: 1, sy: 4, w: 4.4, seg: 3 }); shape(c, [[-24, -4], [-23, -22], [-19, -26], [22, -26], [26, -22], [27, -4], [2, 0]], { fill: K.hatc, shade: K.hatd, w: 4.4, seg: 3 }); shape(c, [[-24, -5], [-24, -13], [2, -10], [27, -13], [27, -5], [2, -1]], { fill: '#5d7f96', w: 3, seg: 3 }); }
  if (K.hat === 'flower') { c.translate(-10, -6); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + .3; shape(c, oval(Math.cos(a) * 12, Math.sin(a) * 12, 8.5, 8.5, 0, 10), { fill: K.hatc, w: 3.4, seg: 2 }); } shape(c, oval(0, 0, 8, 8, 0, 10), { fill: K.hatd, w: 3.4, seg: 2 }); }
  c.restore();
}
function ball(c, p, K) {
  const s = p.sq || 0; c.translate(0, -44); c.rotate(p.T * 22 * p.face); c.scale(p.face * (1 + s), 1 - s);
  shape(c, oval(0, 0, 42, 40, 0, 14), { fill: K.cloth, shade: K.dark, w: 5, seg: 3 });
  shape(c, [[-6, -38], [22, -34], [40, -12], [36, 12], [14, 10], [-4, -10]], { fill: FUR, w: 4 }); shape(c, [[8, -26], [30, -20], [38, 2], [26, 10], [8, -4]], { fill: FACE, w: 3.4 }); eye(c, 21, -9, 7, 11, .4, .3, { w: 3 });
  const q = []; for (let i = 0; i < 24; i++) { const a = i / 23 * 4.6 + .6, r = 41 + i * .5; q.push([Math.cos(a) * r, Math.sin(a) * r]); } stroke(c, q, 13, INK); stroke(c, q, 6, PINK); shoe(c, -10, 34, .3); c.restore();
}
function dead(c, p, K) { // playing possum
  c.scale(p.face, 1); const t = p.koT || 0, up = over2(t);
  c.translate(0, -8); const q = smooth([[-34, -14], [-66, -8], [-92, -26], [-84, -48], [-68, -40], [-76, -28]], false, 6); stroke(c, q, 14, INK); stroke(c, q, 6.5, PINK);
  for (const [x, o] of [[-22, 0], [-2, 5]]) { stroke(c, [[x, -24], [x + 2, -60 * up - 10], [x - 1, -84 * up]], LW, INK); shoe(c, x + 2, -86 * up + o, -1.45); }
  c.save(); c.translate(-6, -20); c.rotate(Math.PI / 2 - .05); shape(c, [[-18, -44], [0, -48], [20, -42], [24, -8], [22, 22], [2, 28], [-20, 22], [-24, -8]], { fill: K.cloth, shade: K.dark, w: 5 }); c.restore();
  c.save(); c.translate(56, -34); c.rotate(-1.35); head(c, 0, 0, 0, K, { mouth: 'flat', dead: 1, look: [0, 0], lag: 0 }); shape(c, [[36, 20], [46, 20], [48, 36], [41, 42], [35, 35]], { fill: PINK, w: 3.6 }); c.restore();
  stroke(c, limb([16, -40], [8, -72], 44, -1), LW, INK); glove(c, 6, -74, -1.4, 'fist', .85, 1, K);
  // a daisy, for effect
  stroke(c, [[8, -80], [12, -104]], 4, '#4c7a4a'); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; shape(c, oval(13 + Math.cos(a) * 9, -113 + Math.sin(a) * 9, 6, 6, 0, 8), { fill: '#fffaf0', w: 2.6, seg: 2 }); } shape(c, oval(13, -113, 5.5, 5.5, 0, 8), { fill: '#e6b23c', w: 2.6, seg: 2 });
  c.restore();
}
const over2 = t => { t = clamp(t * 3, 0, 1); return 1 + 2.6 * (t - 1) ** 3 + 1.6 * (t - 1) ** 2; };
