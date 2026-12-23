// Water with ink on it, puffs, stars and lettering.
import { INK, PAPER, TAU, clamp, lerp, hash, oval, shape, pen, stroke, smooth, eye, limb, trace } from './ink.js';
export const WA = '#a5d6d2', WAD = '#5fa3ad', WAL = '#eefaf0';
export function drawJet(c, j, T) { // a slug of water with a curling head
  const d = j.d, L = Math.abs(j.x - j.tx); if (L < 30) return; const x = j.x, y = j.y, w = (k, a) => Math.sin(k * 2.1 + T * 30) * a, up = [], dn = [], n = Math.max(3, Math.round(L / 55));
  for (let i = 0; i <= n; i++) { const u = i / n, h = 33 * (1 - u * .72); up.push([x - d * (18 + L * u), y - h + w(i, 5)]); dn.push([x - d * (18 + L * u), y + h + w(i + 3, 5)]); }
  shape(c, [[x + d * 24, y - 6], [x + d * 6, y - 30], ...up, ...dn.reverse(), [x + d * 8, y + 32], [x + d * 28, y + 12]], { fill: WA, shade: WAD, sx: 0, sy: 13, w: 6, seg: 4 });
  for (let k = 0; k < 3; k++) { const s = (T * 5 + k * .33) % 1, xx = x - d * (20 + s * L * .8); pen(c, [[xx, y - 12 + k * 9], [xx - d * 34, y - 15 + k * 10], [xx - d * 78, y - 11 + k * 9]], 6, WAL); }
  pen(c, [[x + d * 14, y - 12], [x - d * 6, y - 18], [x - d * 14, y - 2], [x, y + 4]], 5);
  for (let k = 0; k < 4; k++) { const s = hash(k + Math.floor(T * 14)), sx = x - d * (L * hash(k + 9 + Math.floor(T * 14))); drop(c, sx, y + (k % 2 ? 1 : -1) * (36 + s * 20), 7 + s * 6, k % 2 ? 2.6 : .5); }
}
export function drop(c, x, y, r, a = 0) { c.save(); c.translate(x, y); c.rotate(a); shape(c, [[0, -r * 1.75], [r * .3, -r * 1.05], [r * .72, -r * .3], [r, r * .3], [r * .72, r * .85], [0, r * 1.08], [-r * .72, r * .85], [-r, r * .3], [-r * .72, -r * .3], [-r * .3, -r * 1.05]], { fill: WA, shade: WAD, sx: r * .2, sy: r * .3, w: Math.max(3, r * .22), seg: 4 }); if (r > 12) pen(c, [[-r * .45, -r * .2], [-r * .5, r * .2], [-r * .25, r * .5]], r * .22, WAL); c.restore(); }
export function drawDrib(c, x, y, o) { // a drip that has learnt to walk
  const u = o.u ?? .5, s = Math.sin(u * Math.PI), sq = o.air || o.held ? -.12 : lerp(.24, -.14, s), d = o.d; c.save(); c.translate(x, y + 32); if (o.rot) { c.translate(0, -40); c.rotate(o.rot); c.translate(0, 40); }
  if (!o.held) for (const k of [-1, 1]) { const fx = k * 15 + d * (o.air ? 0 : s * 12 * k), fy = o.air ? -4 : -Math.max(0, s * 12 * (k * d > 0 ? 1 : .3)); stroke(c, limb([k * 9, -28], [fx, fy - 7], 32, k), 9, INK); shape(c, [[fx - 11, fy - 9], [fx, fy - 13], [fx + d * 13, fy - 7], [fx + d * 15, fy], [fx - 11, fy]], { fill: '#8a4a30', w: 4, seg: 3 }); }
  c.scale(1 + sq * .7, 1 - sq); const p = [[0, -112], [9, -84], [30, -58], [36, -36], [22, -16], [0, -11], [-22, -16], [-36, -36], [-30, -58], [-9, -84]].map(q => [q[0] + (q[1] < -80 ? -d * 9 * (1 - s) : 0), q[1]]);
  shape(c, p, { fill: WA, shade: WAD, sx: 8, sy: 8, w: 5.4 }); pen(c, [[-20, -58], [-25, -40], [-17, -26]], 6, WAL);
  eye(c, -9 + d * 5, -50, 9.5, 15, d * .8, 0, { w: 3.4 }); eye(c, 11 + d * 5, -50, 9.5, 15, d * .8, 0, { w: 3.4 });
  pen(c, [[-20 + d * 5, -70], [-6 + d * 5, d > 0 ? -66 : -62]], 5); pen(c, [[6 + d * 5, d > 0 ? -62 : -66], [22 + d * 5, -70]], 5);
  if (o.air || o.held) shape(c, oval(d * 5, -26, 8, 8, 0, 10), { fill: '#6b2230', w: 3.4, seg: 2 }); else pen(c, [[-7 + d * 5, -26], [d * 5, -30], [9 + d * 5, -26]], 4);
  c.restore();
}
export function drawWave(c, v, T) {
  const d = v.d, X = v.x, G = 965, w = i => Math.sin(i * 1.7 + T * 7) * 7, P = (x, y) => [X + x * d, y];
  const p = [P(-420, G + 30), P(-400, 850 + w(1)), P(-300, 760 + w(2)), P(-190, 640 + w(3)), P(-70, 545), P(60, 505 + w(4) * .5), P(165, 545), P(198, 620 + w(5) * .5), P(160, 660), P(140, 618), P(92, 606), P(52, 650), P(48, 740), P(80, 830), P(150, 905), P(220, G + 30)];
  shape(c, p, { fill: WA, shade: WAD, sx: -14 * d, sy: 26, w: 8, seg: 6 });
  for (let i = 0; i < 5; i++) pen(c, [P(-330 + i * 60, 880 - i * 22 + w(i)), P(-230 + i * 52, 780 - i * 34 + w(i + 1)), P(-90 + i * 30, 640 - i * 14 + w(i + 2) * .4)], 9 - i, i % 2 ? WAL : WAD);
  for (let i = 0; i < 8; i++) { const a = i / 7, q = P(lerp(40, 205, a), lerp(500, 665, a * a)); shape(c, oval(q[0], q[1] + w(i) * .5, 25 + 7 * hash(i), 21 + 6 * hash(i + 4), 0, 10), { fill: '#f7faea', shade: '#bfded6', sx: 3, sy: 7, w: 5.5, seg: 3 }); }
  const e = P(-12, 640); eye(c, e[0] - 24, e[1], 21, 32, d, .1, { w: 5 }); eye(c, e[0] + 24, e[1], 21, 32, d, .1, { w: 5 }); pen(c, [[e[0] - 52, e[1] - 34 - d * 8], [e[0] - 8, e[1] - 34 + d * 8]], 12, INK, false, .5); pen(c, [[e[0] + 8, e[1] - 34 + d * -8 + 0], [e[0] + 52, e[1] - 34 - d * -8]], 12, INK, false, .5);
  const m = P(-18, 722); shape(c, [[m[0] - 46, m[1] - 12], [m[0], m[1] - 2], [m[0] + 46, m[1] - 12], [m[0] + 30, m[1] + 26], [m[0], m[1] + 36], [m[0] - 30, m[1] + 26]], { fill: '#1f4d5c', w: 6, inside: () => { c.fillStyle = '#fff'; c.fillRect(m[0] - 50, m[1] - 20, 100, 20); } });
  for (let i = 0; i < 7; i++) shape(c, oval(X + d * (-340 + i * 95), G - 4 + w(i), 58, 25, 0, 12), { fill: '#f7faea', shade: '#bfded6', sx: 2, sy: 9, w: 5, seg: 3 });
}
export function drawRing(c, r, T, hot, sway = 0) {
  const x = r.x + sway, y = r.y; stroke(c, [[r.x, -20], [r.x + sway * .5, y * .5 - 20], [x, y - 40]], 8, INK); stroke(c, [[r.x, -20], [r.x + sway * .5, y * .5 - 20], [x, y - 40]], 3, '#c9a56b');
  shape(c, [[x - 10, y - 46], [x + 10, y - 46], [x + 8, y - 26], [x - 8, y - 26]], { fill: '#a8722a', w: 4, seg: 3 });
  for (const [w, col] of [[21, INK], [11, hot ? '#ffd766' : '#e0a93f']]) { c.beginPath(); c.arc(x, y, 30 * (hot ? 1 + .05 * Math.sin(T * 20) : 1), 0, TAU); c.lineWidth = w; c.strokeStyle = col; c.stroke(); }
  c.beginPath(); c.arc(x, y, 30, 3.5, 4.6); c.lineWidth = 4; c.strokeStyle = '#fff0c0'; c.stroke();
}
export function burst(c, x, y, r, n, a, fill, w = 6) { const p = []; for (let i = 0; i < n * 2; i++) { const t = i / n * Math.PI + a, R = i % 2 ? r * .5 : r * (.85 + .3 * hash(i + a * 10)); p.push([x + Math.cos(t) * R, y + Math.sin(t) * R]); } c.beginPath(); trace(c, p); c.fillStyle = fill; c.lineJoin = 'miter'; c.miterLimit = 6; c.lineWidth = w * 2; c.strokeStyle = INK; c.stroke(); c.fill(); }

/* particles: k = drop | puff | star | hit | btn | line | note */
export const parts = [];
export const spawn = o => { if (parts.length < 260) parts.push({ t: 0, vx: 0, vy: 0, g: 0, r: 12, life: .5, a: 0, va: 0, ...o }); };
export function stepParts(dt) { for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.t += dt; if (p.t > p.life) { parts.splice(i, 1); continue; } p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt; if (p.dr) { p.vx *= 1 - p.dr * dt; p.vy *= 1 - p.dr * dt; } if (p.k === 'btn' && p.y > 893 && p.vy > 0) { p.y = 893; p.vy *= -.5; p.vx *= .6; } } }
export function drawParts(c) {
  for (const p of parts) { const u = p.t / p.life;
    if (p.t < 0) continue;
    if (p.k === 'drop') drop(c, p.x, p.y, p.r * (1 - u * .4), Math.atan2(p.vy, p.vx) - Math.PI / 2 + Math.PI);
    else if (p.k === 'puff') { const r = p.r * (.45 + .75 * Math.sqrt(u)); if (u < .55) shape(c, oval(p.x, p.y, r, r * .9, 0, 9).map((q, i) => [q[0] + (hash(i + p.x) - .5) * r * .35, q[1] + (hash(i * 3 + p.y) - .5) * r * .35]), { fill: p.c || '#fbf0d6', shade: p.cd || '#dcc49a', sx: 2, sy: r * .2, w: 4.5, seg: 4 }); else { const s = (u - .55) / .45; for (let i = 0; i < 4; i++) { const a = i * 1.6 + p.x; pen(c, [[p.x + Math.cos(a) * r, p.y + Math.sin(a) * r], [p.x + Math.cos(a + .5) * r * 1.1, p.y + Math.sin(a + .5) * r * 1.1], [p.x + Math.cos(a + 1) * r, p.y + Math.sin(a + 1) * r]], 5 * (1 - s)); } } }
    else if (p.k === 'star') { c.save(); c.translate(p.x, p.y); c.rotate(p.a); const r = p.r * (1 - u * .6), q = []; for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - Math.PI / 2, R = i % 2 ? r * .45 : r; q.push([Math.cos(a) * R, Math.sin(a) * R]); } c.beginPath(); trace(c, q); c.lineJoin = 'round'; c.lineWidth = 6; c.strokeStyle = INK; c.stroke(); c.fillStyle = p.c || '#ffd45e'; c.fill(); c.restore(); }
    else if (p.k === 'hit') { const r = p.r * (u < .3 ? .6 + u * 1.6 : 1.1 - (u - .3) * .3); if (u < .6) { burst(c, p.x, p.y, r, 8, p.a, p.c || '#ffe9a8', 4); burst(c, p.x, p.y, r * .55, 7, p.a + .4, '#fffdf2', 0.01); } else for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + p.a; pen(c, [[p.x + Math.cos(a) * r * .8, p.y + Math.sin(a) * r * .8], [p.x + Math.cos(a) * r * 1.25, p.y + Math.sin(a) * r * 1.25]], 6); } }
    else if (p.k === 'btn') { c.save(); c.translate(p.x, p.y); c.rotate(p.a); shape(c, oval(0, 0, 12, 12 * Math.abs(Math.cos(p.t * 9)) + 2, 0, 10), { fill: '#fdf6e0', w: 4.4, seg: 2 }); c.restore(); }
    else if (p.k === 'line') pen(c, [[p.x, p.y], [p.x - p.vx * .05, p.y - p.vy * .05], [p.x - p.vx * .1, p.y - p.vy * .1]], p.r * (1 - u), p.c || INK);
    else if (p.k === 'ring') { c.beginPath(); c.ellipse(p.x, p.y, p.r * (.3 + u), p.r * (.3 + u) * (p.sq || 1), 0, 0, TAU); c.lineWidth = 9 * (1 - u); c.strokeStyle = p.c || INK; c.stroke(); }
    else if (p.k === 'word') { c.save(); c.translate(p.x, p.y); c.rotate(p.a); const s = u < .15 ? u / .15 * 1.15 : 1; c.scale(s, s); if (u > .85) c.globalAlpha = (1 - u) / .15; letters(c, p.s, 0, 0, p.r, { fill: p.c || '#ffd45e', arc: .5 }); c.restore(); }
  }
}
export function splash(x, y, n, v = 500, r = 14, up = 1) { for (let i = 0; i < n; i++) { const a = -Math.PI * (.1 + .8 * Math.random()), s = v * (.4 + Math.random() * .8); spawn({ k: 'drop', x: x + (Math.random() - .5) * 40, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * up, g: 1700, r: r * (.5 + Math.random() * .8), life: .45 + Math.random() * .4 }); } }
export function puffs(x, y, n, v = 160, r = 24) { for (let i = 0; i < n; i++) { const d = i % 2 ? 1 : -1; spawn({ k: 'puff', x: x + d * 12 * i * .4, y: y - 8 - Math.random() * 10, vx: d * v * (.4 + Math.random()), vy: -30 - Math.random() * 60, r: r * (.6 + Math.random() * .7), life: .32 + Math.random() * .25, dr: 4 }); } }

// hand-set lettering, each letter tilted along an arc
export function letters(c, s, x, y, size, o = {}) {
  c.save(); c.font = `${size}px Ranchers`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; const ws = [...s].map(ch => c.measureText(ch).width + size * (o.gap ?? .03)), tot = ws.reduce((a, b) => a + b, 0), arc = o.arc || 0; let u = -tot / 2; const L = [];
  [...s].forEach((ch, i) => { const m = u + ws[i] / 2, t = tot ? m / tot * 2 : 0; u += ws[i]; L.push([ch, x + m, y + arc * t * t * size * .55 - (o.hop ? Math.max(0, Math.sin(o.hop * TAU - i * .5)) * size * .09 : 0), t * arc * .38 + (o.jit ? (hash(i + 3) - .5) * o.jit : 0)]); });
  const each = f => { for (const [ch, lx, ly, r] of L) { c.save(); c.translate(lx, ly); c.rotate(r); f(ch); c.restore(); } }; c.lineJoin = 'round';
  const dp = o.depth ?? size * .07; each(ch => { c.strokeStyle = INK; c.lineWidth = size * .17; c.strokeText(ch, 0, 0); for (let k = 1; k <= 3; k++) c.strokeText(ch, dp * k / 3, dp * k / 3); });
  if (o.rim) each(ch => { c.strokeStyle = o.rim; c.lineWidth = size * .075; c.strokeText(ch, 0, 0); });
  each(ch => { if (o.fill2) { const g = c.createLinearGradient(0, -size * .75, 0, 0); g.addColorStop(0, o.fill); g.addColorStop(.52, o.fill); g.addColorStop(.53, o.fill2); g.addColorStop(1, o.fill2); c.fillStyle = g; } else c.fillStyle = o.fill || PAPER; c.fillText(ch, 0, 0); });
  c.restore();
}
// mouse picture with one button lit
export function mouseIcon(c, x, y, btn, s = 1) { c.save(); c.translate(x, y); c.scale(s, s); shape(c, [[-22, -14], [-14, -32], [14, -32], [22, -14], [23, 14], [12, 32], [-12, 32], [-23, 14]], { fill: '#fffaf0', w: 5, inside: () => { c.fillStyle = '#e0563a'; if (btn === 'l') c.fillRect(-30, -40, 30, 38); if (btn === 'r') c.fillRect(0, -40, 30, 38); } }); stroke(c, [[0, -32], [0, -3]], 3.4, INK, 'butt'); stroke(c, [[-22, -3], [22, -3]], 3.4, INK, 'butt'); c.restore(); }
export function keyIcon(c, x, y, t, w = 44) { shape(c, [[x - w / 2, y - 20], [x, y - 23], [x + w / 2, y - 20], [x + w / 2 + 2, y + 20], [x, y + 23], [x - w / 2 - 2, y + 20]], { fill: '#fffaf0', shade: '#d9c7a2', sx: 0, sy: 7, w: 4.6, seg: 4 }); c.fillStyle = INK; c.font = '25px Ranchers'; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText(t, x, y + 6); }
