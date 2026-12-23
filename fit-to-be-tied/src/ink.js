// Pen and paint: every shape is a smooth curve with an ink line that swells on its shaded side and wobbles a little, like redrawn cels.
export const INK = '#1b1315', PAPER = '#f6e9c8';
let boil = 0;
export const setBoil = n => { boil = n | 0; };
export const TAU = Math.PI * 2, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
export const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const over = t => { t = clamp(t, 0, 1); const c = 1.9; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };

// Catmull-Rom through the points; returns [[x,y],...]
export function smooth(p, closed = true, seg = 7) {
  const n = p.length, out = [], m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = p[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = p[i], c = p[(i + 1) % n], d = p[closed ? (i + 2) % n : Math.min(n - 1, i + 2)];
    for (let k = 0; k < seg; k++) {
      const t = k / seg, t2 = t * t, t3 = t2 * t;
      out.push([.5 * (2 * b[0] + (c[0] - a[0]) * t + (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0]) * t2 + (3 * b[0] - a[0] - 3 * c[0] + d[0]) * t3),
        .5 * (2 * b[1] + (c[1] - a[1]) * t + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t2 + (3 * b[1] - a[1] - 3 * c[1] + d[1]) * t3)]);
    }
  }
  if (!closed) out.push(p[n - 1].slice(0, 2));
  return out;
}
export const oval = (x, y, rx, ry, rot = 0, n = 20) => {
  const o = [], c = Math.cos(rot), s = Math.sin(rot);
  for (let i = 0; i < n; i++) { const a = i / n * TAU, u = Math.cos(a) * rx, v = Math.sin(a) * ry; o.push([x + u * c - v * s, y + u * s + v * c]); }
  return o;
};
export function trace(c, q, close = true) { c.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length; i++) c.lineTo(q[i][0], q[i][1]); if (close) c.closePath(); }
let sid = 0; export const resetInk = () => { sid = 0; };
// closed outline of varying width
export function outline(c, q, w = 5, col = INK) {
  const n = q.length; let area = 0;
  for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const sg = area > 0 ? 1 : -1, out = [], inn = [], seed = (++sid % 97) * 3.1 + boil * 7.7;
  for (let i = 0; i < n; i++) {
    const a = q[(i - 1 + n) % n], b = q[(i + 1) % n]; let nx = (b[1] - a[1]) * sg, ny = -(b[0] - a[0]) * sg; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const f = i / n * TAU, wob = Math.sin(f * 3 + seed) * .10 + Math.sin(f * 5 + seed * 1.7) * .07;
    const ww = w * (.62 + .62 * clamp(nx * .45 + ny * .8, -.35, 1) + wob), j = wob * w * .55;
    out.push([q[i][0] + nx * (ww * .62 + j), q[i][1] + ny * (ww * .62 + j)]); inn.push([q[i][0] - nx * (ww * .38 - j), q[i][1] - ny * (ww * .38 - j)]);
  }
  c.beginPath(); trace(c, out); trace(c, inn); c.fillStyle = col; c.fill('evenodd');
}
// filled shape; o: fill, w (ink width, 0 = none), shade (colour), sx/sy (how far the light side is pushed), raw (already smooth)
export function shape(c, pts, o) {
  const q = o.raw ? pts : smooth(pts, true, o.seg || 7);
  if (o.shade) {
    c.save(); c.beginPath(); trace(c, q); c.fillStyle = o.shade; c.fill(); c.clip();
    c.beginPath(); trace(c, q.map(p => [p[0] - (o.sx ?? 7), p[1] - (o.sy ?? 9)])); c.fillStyle = o.fill; c.fill(); if (o.inside) o.inside(c); c.restore();
  } else if (o.fill) { c.beginPath(); trace(c, q); c.fillStyle = o.fill; c.fill(); if (o.inside) { c.save(); c.clip(); o.inside(c); c.restore(); } }
  if (o.w !== 0) outline(c, q, o.w || 5, o.ink || INK);
  return q;
}
// pen stroke that starts and ends in a point
export function pen(c, pts, w = 5, col = INK, raw = false, blunt = 0) {
  const q = raw ? pts : smooth(pts, false, 7), n = q.length; if (n < 2) return; const L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = q[Math.max(0, i - 1)], b = q[Math.min(n - 1, i + 1)]; let nx = b[1] - a[1], ny = a[0] - b[0]; const l = Math.hypot(nx, ny) || 1;
    const ww = w * .5 * Math.max(blunt, Math.sin(Math.PI * (i + .35) / (n - .3)) ** .6) * (1 + .12 * Math.sin(i * .9 + boil * 5)); nx *= ww / l; ny *= ww / l; L.push([q[i][0] + nx, q[i][1] + ny]); R.push([q[i][0] - nx, q[i][1] - ny]);
  }
  c.beginPath(); trace(c, L.concat(R.reverse())); c.fillStyle = col; c.fill();
}
export function stroke(c, q, w, col, cap = 'round') { c.beginPath(); trace(c, q, false); c.lineWidth = w; c.lineCap = cap; c.lineJoin = 'round'; c.strokeStyle = col; c.stroke(); }
export function bez(a, b, c2, d, n = 18) {
  const o = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push([u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c2[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c2[1] + t * t * t * d[1]]); } return o;
}
// a rubber limb of fixed length: when the ends come together it bows out
export function limb(a, b, len, side, n = 12) {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, bow = Math.sqrt(Math.max(0, len * len - d * d)) * .62 * side, nx = -dy / d, ny = dx / d;
  return bez(a, [a[0] + dx * .28 + nx * bow, a[1] + dy * .28 + ny * bow], [a[0] + dx * .72 + nx * bow, a[1] + dy * .72 + ny * bow], b, n);
}
// fat hose drawn piece by piece so it can cross over itself. wf(s) = width at 0..1 along it
export function hose(c, q, wf, o) {
  const n = q.length, N = [];
  for (let i = 0; i < n; i++) { const a = q[Math.max(0, i - 1)], b = q[Math.min(n - 1, i + 1)], nx = b[1] - a[1], ny = a[0] - b[0], l = Math.hypot(nx, ny) || 1; N.push([nx / l, ny / l]); }
  const quad = (i0, i1, k, add) => { const L = [], R = []; for (let i = i0; i <= i1; i++) { const h = wf(i / (n - 1)) * .5 * k + add; L.push([q[i][0] + N[i][0] * h, q[i][1] + N[i][1] * h]); R.push([q[i][0] - N[i][0] * h, q[i][1] - N[i][1] * h]); } return L.concat(R.reverse()); };
  const st = o.step || 5;
  for (let i = 0; i < n - 1; i += st) {
    const e = Math.min(n - 1, i + st), e1 = Math.min(n - 1, e + 1), i0 = Math.max(0, i - 1);
    c.beginPath(); trace(c, quad(i, e, 1, o.w || 5)); c.fillStyle = INK; c.fill();
    c.beginPath(); trace(c, quad(i0, e1, 1, 0)); c.fillStyle = o.shade; c.fill();
    // lit side: always the upper side of the tube
    const L = [], R = [];
    for (let k = i0; k <= e1; k++) { const h = wf(k / (n - 1)) * .5, up = N[k][1] < 0 ? 1 : -1, f = Math.abs(N[k][1]) * .5 + .3; L.push([q[k][0] + N[k][0] * h * up, q[k][1] + N[k][1] * h * up]); R.push([q[k][0] - N[k][0] * h * up * (f - .25), q[k][1] - N[k][1] * h * up * (f - .25)]); }
    c.beginPath(); trace(c, L.concat(R.reverse())); c.fillStyle = o.fill; c.fill();
  }
  if (o.ticks) for (let i = 3; i < n - 2; i += o.ticks) { const h = wf(i / (n - 1)) * .5; pen(c, [[q[i][0] + N[i][0] * h, q[i][1] + N[i][1] * h], [q[i][0] + (q[i + 1][0] - q[i][0]) * .8, q[i][1] + (q[i + 1][1] - q[i][1]) * .8], [q[i][0] - N[i][0] * h, q[i][1] - N[i][1] * h]], 2.6, o.tick, false); }
}
// pie-cut eye
export function eye(c, x, y, rx, ry, lx, ly, o = {}) {
  if (o.shut) { pen(c, [[x - rx, y + 2], [x, y + (o.shut > 0 ? -ry * .45 : ry * .4)], [x + rx, y + 2]], o.w * 1.2); return; }
  shape(c, oval(x, y, rx, ry, 0, 16), { fill: '#fffaf0', w: o.w || 4, raw: false, seg: 2, inside: () => {
    if (o.dizzy != null) { const q = []; for (let i = 0; i < 26; i++) { const a = i * .55 + o.dizzy, r = i / 26 * rx * .95; q.push([x + Math.cos(a) * r, y + Math.sin(a) * r * ry / rx]); } stroke(c, q, o.w * .9, INK); return; }
    const px = x + lx * rx * .42, py = y + ly * ry * .4, pr = rx * (o.pr || .6), ph = ry * (o.pr || .6), a = Math.atan2(-.8, -lx || -.3) ;
    c.beginPath(); c.moveTo(px, py); c.ellipse(px, py, pr, ph, 0, a + .36, a - .36 + TAU); c.closePath(); c.fillStyle = INK; c.fill();
    if (o.lid) { c.fillStyle = o.lidc; c.beginPath(); c.moveTo(x - rx * 1.3, y - ry * 1.3); c.lineTo(x + rx * 1.3, y - ry * 1.3); c.lineTo(x + rx * 1.3, y - ry + ry * 2 * o.lid * (1 + (o.tilt || 0))); c.lineTo(x - rx * 1.3, y - ry + ry * 2 * o.lid * (1 - (o.tilt || 0))); c.fill(); }
  } });
  if (o.lid) pen(c, [[x - rx * 1.05, y - ry + ry * 2 * o.lid * (1 - (o.tilt || 0))], [x + rx * 1.05, y - ry + ry * 2 * o.lid * (1 + (o.tilt || 0))]], o.w * 1.3, INK, false, .5);
}
