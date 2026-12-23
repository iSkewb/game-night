// Chief Gusher: a fireplug full of the whole town's water. Everything on him goes through warp(), so he can lean, squash and swell.
import { INK, TAU, clamp, lerp, ease, smooth, oval, shape, pen, stroke, hose, bez, eye, outline, trace } from './ink.js';
const RED = '#c8432f', REDD = '#94291f', REDL = '#e2694c', BR = '#e0a93f', BRD = '#a8722a', HOSE = '#e3cd98', HOSED = '#b7965f';
// b: x, y(ground), lift, face(-1 left), sq, lean, swell, wob, T, mood, look, legs, hot, blink, mouth, hatY, hatR, feet
export function bossWarp(b) {
  return (x, y) => {
    const v = clamp(-y / 490, 0, 1.25), s = b.swell, belly = Math.sin(Math.PI * clamp(v * .92 + .05, 0, 1)) ** .75;
    let X = x * (1 + s * .78 * belly) * (1 + b.sq * .55), Y = y * (1 + s * .1) * (1 - b.sq);
    X += b.lean * v * v * 130 + b.wob * Math.sin(v * 3.4 + b.T * 21) * 16 * v; return [X, Y - b.lift];
  };
}
export function shoulder(b, i) { const w = bossWarp(b), p = w(i ? 128 : -128, -262); return [b.x + p[0], b.y + p[1]]; }
export function drawBoss(c, b) {
  const W = bossWarp(b), m = p => p.map(q => W(q[0], q[1])), f = b.face, S = b.swell, hot = b.hot || 0;
  const red = hot ? mix(RED, '#e2502a', hot) : RED;
  c.save(); c.translate(b.x, b.y);
  if (b.lift > 4) for (const s of [-1, 1]) { // hose legs and boots
    const ft = b.feet?.[s < 0 ? 0 : 1] || [s * 74, 0, 0], hip = W(s * 62, -20); hose(c, bez(hip, [hip[0] + s * 26, hip[1] + 34], [ft[0] + s * 22, ft[1] - 60], [ft[0], ft[1] - 24], 12), () => 34, { fill: HOSE, shade: HOSED, step: 4, w: 5 });
    c.save(); c.translate(ft[0], ft[1]); c.rotate(ft[2]); shape(c, [[-34, -8], [-30, -48], [24, -50], [28, -30], [62 , -26], [70, -6], [60, 2], [-28, 2]].map(q => [q[0] * f, q[1]]), { fill: '#4b3f49', shade: '#30272f', w: 6.5 }); pen(c, [[-30 * f, -38], [0, -34], [25 * f, -39]], 7, BR); c.restore();
  }
  // flange
  shape(c, m([[-150, -6], [-146, -44], [-120, -56], [0, -48], [120, -56], [146, -44], [150, -6], [120, 4], [0, 9], [-120, 4]]), { fill: BR, shade: BRD, sx: 6, sy: 14, w: 7 });
  for (const x of [-116, -60, 0, 60, 116]) { const q = W(x, -24); shape(c, oval(q[0], q[1], 13, 11, 0, 8), { fill: '#f2cf7a', shade: BRD, sx: 2, sy: 4, w: 4.4, seg: 3 }); }
  // body
  const body = m([[-108, -42], [-116, -110], [-108, -186], [-134, -240], [-140, -310], [-122, -396], [-66, -470], [0, -486], [66, -470], [122, -396], [140, -310], [134, -240], [108, -186], [116, -110], [108, -42], [0, -32]]);
  shape(c, body, { fill: red, shade: REDD, sx: 22 , sy: 10, w: 8, inside: () => {
    const g = m([[-104, -400], [-88, -426], [-64, -442], [-70, -424], [-90, -392], [-101, -350], [-108, -300], [-112, -330]]); shape(c, g, { fill: REDL, w: 0 }); const g2 = m([[-116, -170], [-106, -190], [-104, -120], [-108, -76], [-117, -100]]); shape(c, g2, { fill: REDL, w: 0 });
  } });
  // fluted barrel, chain and caps: he is a fireplug after all
  for (const x of [-78, -42, 42, 78]) pen(c, m([[x, -58], [x * 1.05, -100], [x, -146]]), 6, REDD, false, .4);
  // belt with a pressure gauge for a buckle
  shape(c, m([[-134, -164], [-140, -184], [-132, -206], [0, -194], [132, -206], [140, -184], [134, -164], [0, -150]]), { fill: BR, shade: BRD, sx: 6, sy: 9, w: 6 });
  const g = W(f * 14, -176), gr = 38 * (1 + S * .35); shape(c, oval(g[0], g[1], gr, gr, 0, 14), { fill: BR, shade: BRD, sx: 3, sy: 6, w: 6, seg: 3 }); shape(c, oval(g[0], g[1], gr * .74, gr * .74, 0, 14), { fill: '#fff6df', w: 4, seg: 3 });
  for (let i = 0; i < 6; i++) { const a = -2.6 + i * .66 - Math.PI / 2 + .95; stroke(c, [[g[0] + Math.cos(a) * gr * .5, g[1] + Math.sin(a) * gr * .5], [g[0] + Math.cos(a) * gr * .64, g[1] + Math.sin(a) * gr * .64]], 3, i > 3 ? RED : INK, 'butt'); }
  const na = lerp(-2.3, 2.2, clamp(b.gauge ?? .2, 0, 1)) - Math.PI / 2 + Math.sin(b.T * 40) * .06 * (1 + S * 4); pen(c, [[g[0] - Math.cos(na) * 8, g[1] - Math.sin(na) * 8], [g[0] + Math.cos(na) * gr * .6, g[1] + Math.sin(na) * gr * .6]], 5.5, RED, false, .5); c.beginPath(); c.arc(g[0], g[1], 5, 0, TAU); c.fillStyle = INK; c.fill();
  // shoulder ports
  for (const s of [-1, 1]) { const p = W(s * 134, -262); c.save(); c.translate(p[0], p[1]); shape(c, [[-s * 22, -34], [s * 4, -36], [s * 8, 0], [s * 4, 36], [-s * 22, 34]], { fill: red, shade: REDD, sx: 4, sy: 12, w: 6 }); shape(c, [[-s * 2, -44], [s * 16, -45], [s * 24, -30], [s * 25, 28], [s * 16, 45], [-s * 2, 44]], { fill: BR, shade: BRD, sx: 4, sy: 12, w: 6 }); for (const yy of [-16, 12]) pen(c, [[s * 1, yy], [s * 23, yy]], 4);
    const q0 = [s * 4, 44], ch = smooth([q0, [s * -6 + b.wob * 9, 66], [-s * 34, 72]], false, 4); for (let i = 0; i < ch.length; i += 2) shape(c, oval(ch[i][0], ch[i][1], 6, 5, i, 8), { fill: BR, w: 3.4, seg: 2 }); c.restore(); }
  face(c, b, W, f);
  helmet(c, b, W, f);
  c.restore();
}
function mix(a, b, t) { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), x = p(a), y = p(b); return `rgb(${x.map((v, i) => Math.round(lerp(v, y[i], t))).join()})`; }
function face(c, b, W, f) {
  const S = b.swell, M = b.mood, P = (x, y) => W(x * f, y), k = 1 + S * .28, lk = b.look || [f, .2];
  const dizzy = M === 'dizzy' ? b.T * 9 : null, ang = M === 'mad' || M === 'strain' ? .22 : 0;
  // cheeks
  if (S > .05) for (const x of [-52, 88]) { const p = P(x, -300); c.beginPath(); c.ellipse(p[0], p[1], 32 * k, 26 * k, 0, 0, TAU); c.fillStyle = 'rgba(255,150,110,' + .55 * S + ')'; c.fill(); }
  // mouth sits under the moustache
  const mo = b.mouth ?? .2, mw = 58 * k, c0 = P(26, -262), jaw = 16 + mo * 66;
  if (mo > .06) shape(c, [[c0[0] - mw * (1 - mo * .25), c0[1] - 8], [c0[0], c0[1] - 14], [c0[0] + mw * (1 - mo * .25), c0[1] - 8], [c0[0] + mw * .72, c0[1] + jaw * .62], [c0[0], c0[1] + jaw * .9], [c0[0] - mw * .72, c0[1] + jaw * .62]], { fill: '#551722', w: 6, inside: () => {
    c.fillStyle = '#d9645c'; c.beginPath(); c.ellipse(c0[0] + f * 6, c0[1] + jaw * .92, mw * .55, jaw * .42, 0, 0, TAU); c.fill();
    c.fillStyle = '#fff4da'; c.beginPath(); c.rect(c0[0] - mw, c0[1] - 24, mw * 2, 31 + mo * 5); c.fill(); for (let i = -2; i < 3; i++) stroke(c, [[c0[0] + i * mw * .36, c0[1] - 20], [c0[0] + i * mw * .36, c0[1] + 7 + mo * 5]], 3, INK, 'butt'); stroke(c, [[c0[0] - mw, c0[1] + 7 + mo * 5], [c0[0] + mw, c0[1] + 7 + mo * 5]], 4, INK);
  } });
  // eyes
  const shut = b.blink ? 1 : M === 'hurt' ? 1 : 0;
  for (const [x, i] of [[-14, 0], [58, 1]]) { const p = P(x, -374), e = 1 + S * .3 + (M === 'shock' ? .15 : 0); eye(c, p[0], p[1], 31 * e, 45 * e, lk[0], lk[1], { w: 6, dizzy, shut, lid: !shut && dizzy == null && ang ? .3 : 0, tilt: (i ? -1 : 1) * f * .5, lidc: RED, pr: S > .3 ? .34 : .56 }); }
  // brows
  const br = M === 'shock' || S > .4 ? -26 : M === 'sly' ? -6 : 0;
  for (const [x, s] of [[-18, -1], [64, 1]]) { const p0 = P(x - 36, -432 + br + s * (ang ? 15 : -7)), p1 = P(x, -442 + br), p2 = P(x + 36, -432 + br - s * (ang ? 15 : -7)); pen(c, [p0, p1, p2], 25, INK, false, .45); }
  // nose: a brass tap
  const n = P(34, -326); shape(c, oval(n[0] + f * 8, n[1], 30 * k, 25 * k, 0, 14), { fill: BR, shade: BRD, sx: 5, sy: 9, w: 6, seg: 3 }); c.beginPath(); c.ellipse(n[0] - 4, n[1] - 9, 8, 5, -.5, 0, TAU); c.fillStyle = '#fbe3a0'; c.fill();
  // walrus moustache, two swags that swing with him
  const sw = Math.sin(b.T * 8) * 3 + b.wob * 10, q = P(30, -296), up = mo * 10 + (M === 'shock' ? 12 : 0);
  for (const s of [-1, 1]) { const L = s * f > 0 ? 80 : 92; shape(c, [[q[0], q[1] - 12], [q[0] + s * L * .42, q[1] - 20 - up], [q[0] + s * L * .86, q[1] - 2 - up], [q[0] + s * L * 1.12, q[1] + 25 - up * 1.8 + sw * s], [q[0] + s * L * .86, q[1] + 37 - up + sw * s * .7], [q[0] + s * L * .45, q[1] + 34 - up * .5], [q[0], q[1] + 20]].map(z => [q[0] + (z[0] - q[0]) * k, z[1]]), { fill: '#f7ecd0', shade: '#d2bd92', sx: 2, sy: 12, w: 6 });
    for (let i = 1; i < 4; i++) pen(c, [[q[0] + s * L * .22 * i * k, q[1] - 6 - up * .7], [q[0] + s * L * (.22 * i + .1) * k, q[1] + 8 - up * .7], [q[0] + s * L * (.22 * i + .15) * k, q[1] + 24 - up * .8]], 3); }
}
function helmet(c, b, W, f) {
  const p = W(0, -462), hy = b.hatY || 0; c.save(); c.translate(p[0], p[1] - hy); c.rotate(b.lean * .35 + (b.hatR || 0) - f * .04); c.scale(f, 1);
  shape(c, [[-150, 26], [-112, -4], [-60, -18], [0, -22], [70, -18], [116, 0], [132, 14], [90, 20], [0, 12], [-90, 26]], { fill: '#3c4a50', shade: '#26313a', sx: 4, sy: 10, w: 7 });
  shape(c, [[-86, -8], [-88, -52], [-62, -92], [-10, -110], [46, -98], [82, -58], [84, -8], [40, 4], [-40, 6]], { fill: '#4d5f66', shade: '#2c3a43', sx: 14, sy: 8, w: 7 });
  for (const x of [-46, -4, 38]) pen(c, [[x * .5, -106], [x * 1.15, -60], [x * 1.45, -10]], 5);
  shape(c, [[-8, -108], [-6, -124], [10, -124], [12, -108]], { fill: BR, w: 5 });
  shape(c, [[22, -6], [18, -52], [28, -74], [48, -86], [70, -72], [80, -50], [76, -4], [50, 8]], { fill: BR, shade: BRD, sx: 4, sy: 8, w: 6 });
  c.fillStyle = INK; c.font = '46px Ranchers'; c.textAlign = 'center'; c.translate(49, -20); c.scale(f, 1); c.fillText('5¢', 0, 0); c.restore();
}
export function drawNozzle(c, x, y, a, s = 1, o = {}) {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s * (Math.cos(a) < 0 ? -1 : 1));
  shape(c, [[-74, -22], [-60, -27], [-46, -22], [-46, 22], [-60, 27], [-74, 22]], { fill: BR, shade: BRD, sx: 3, sy: 10, w: 5.5 });
  shape(c, [[-48, -21], [-10, -17], [20, -15], [34, -26], [44, -30], [48, 0], [44, 30], [34, 26], [20, 15], [-10, 17], [-48, 21]], { fill: BR, shade: BRD, sx: 2, sy: 13, w: 6 });
  shape(c, oval(43, 0, 10, 29, 0, 14), { fill: '#3a2420', w: 5, seg: 3 }); pen(c, [[-40, -10], [-8, -8], [18, -7]], 5, '#fbe3a0'); pen(c, [[-22, -17], [-19, 0], [-22, 17]], 4);
  if (o.lever) shape(c, [[-24, -20], [-16, -44], [-6, -50], [0, -42], [-10, -20]], { fill: '#4d5f66', w: 5 });
  c.restore();
}
// arm: s shoulder, n nozzle {x,y,a}, side, bulge 0..1 or null, loop {x,y,r}, slack
export function hosePath(s, n, side, slack = 1, loop = null, T = 0) {
  const tail = [n.x - Math.cos(n.a) * 66, n.y - Math.sin(n.a) * 66], d = Math.hypot(tail[0] - s[0], tail[1] - s[1]), k = clamp(d * .55, 90, 420) * slack;
  if (loop) { const { x, y, r } = loop, dir = tail[0] < x ? -1 : 1; // comes in from the shoulder, goes once round, leaves toward the hand
    const q1 = bez(s, [s[0] + side * 60, s[1] - 60], [x - dir * 170, y + r + 10], [x, y + r], 20), q2 = []; for (let i = 1; i <= 48; i++) { const a = Math.PI / 2 - dir * i / 48 * TAU; q2.push([x + Math.cos(a) * r * (1 + .03 * Math.sin(T * 9 + i)) + dir * i * .5, y + Math.sin(a) * r * 1.06]); }
    const e = q2[q2.length - 1]; return q1.concat(q2, bez(e, [e[0] + dir * 130, e[1] + 14], [tail[0] - Math.cos(n.a) * 110, tail[1] - Math.sin(n.a) * 110], tail, 18).slice(1)); }
  const wob = Math.sin(T * 5 + side) * 10; return bez(s, [s[0] + side * k * .9, s[1] - k * .25 + wob], [tail[0] - Math.cos(n.a) * k, tail[1] - Math.sin(n.a) * k], tail, 54);
}
export function drawHose(c, q, o = {}) {
  const w0 = 40, B = o.bulges || [], S = o.swell || 0;
  hose(c, q, s => w0 * (1 + B.reduce((a, u) => a + .75 * Math.exp(-(((s - u) / .075) ** 2)), 0) + (S && s < .5 ? S * .7 * Math.sin(Math.PI * clamp(s * 2, 0, 1)) ** .5 : 0) - (S && s > .56 ? .28 * S : 0)), { fill: HOSE, shade: HOSED, w: 5.5, step: 6, ticks: 8, tick: '#a9864f' });
}
export function drawKnot(c, x, y, a, s = 1) {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s); const o = { fill: HOSE, shade: HOSED, w: 5.5, step: 4 };
  const q = []; for (let i = 0; i <= 84; i++) { const t = i / 84 * TAU * .97 + 2.1; q.push([(Math.sin(t) + 2 * Math.sin(2 * t)) * 21, (Math.cos(t) - 2 * Math.cos(2 * t)) * 19]); }
  hose(c, q, () => 31, o); hose(c, q.slice(0, 13), () => 31, o);
  c.restore();
}
