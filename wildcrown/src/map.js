// Builds a map from a seed. Runs identically on every computer: only + - * / floor and our own random numbers and sine.
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.int = n => Math.floor(f() * n);
  return f;
}
const PI = 3.141592653589793;
export function dsin(x) { x = x - Math.floor(x / (2 * PI)) * 2 * PI; let s = 1; if (x > PI) { x -= PI; s = -1; } if (x > PI / 2) x = PI - x; const q = x * x; return s * x * (1 - q / 6 * (1 - q / 20 * (1 - q / 42 * (1 - q / 72 * (1 - q / 110))))); }
export const dcos = x => dsin(x + PI / 2);

function noise(R, n, step) {
  const w = Math.ceil(n / step) + 3, g = new Float64Array(w * w); for (let i = 0; i < g.length; i++) g[i] = R();
  const sm = t => t * t * (3 - 2 * t);
  return (x, y) => { x /= step; y /= step; const i = Math.floor(x), j = Math.floor(y), u = sm(x - i), v = sm(y - j), a = g[j * w + i], b = g[j * w + i + 1], c = g[(j + 1) * w + i], d = g[(j + 1) * w + i + 1]; return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v; };
}
export const TREE = 1, GOLD = 2, STONE = 3, BERRY = 4, FISH = 5;
export const SIZES = [0, 72, 84, 98, 110, 120, 130];

export function makeMap(seed, np, cfg) {
  const R = rng(seed), n = SIZES[np] + (cfg.shape === 'isles' ? 12 : 0), N = n * n;
  const ter = new Uint8Array(N), res = new Uint8Array(N), amt = new Float64Array(N), h = new Float32Array((n + 1) * (n + 1));
  const id = (x, y) => y * n + x, inb = (x, y) => x >= 0 && y >= 0 && x < n && y < n;
  const n1 = noise(R, n, 13), n2 = noise(R, n, 5), l1 = noise(R, n, 19), h1 = noise(R, n + 1, 22), h2 = noise(R, n + 1, 9);
  const c = n / 2, starts = [], rad = n * .355, a0 = R() * 2 * PI;
  for (let i = 0; i < np; i++) { const a = a0 + i * 2 * PI / np; starts.push({ x: Math.round(c + dcos(a) * rad), y: Math.round(c + dsin(a) * rad), dx: dcos(a), dy: dsin(a), a }); }
  const near = (x, y) => { let d = 1e9; for (const s of starts) { const q = (x - s.x) * (x - s.x) + (y - s.y) * (y - s.y); if (q < d) d = q; } return Math.sqrt(d); };
  // dry land on the sea maps: an island for everyone, one in the middle, and small ones in between
  const sea = cfg.shape, isl = []; if (sea === 'isles') { for (const s of starts) isl.push([s.x, s.y, 16.5]); isl.push([c, c, np > 3 ? 11 : 8.5]); const m = np < 3 ? 2 : np; for (let i = 0; i < m; i++) { const a = a0 + (i + .5) * 2 * PI / m; isl.push([c + dcos(a) * n * .25, c + dsin(a) * n * .25, 5.5]); if (np > 1) isl.push([c + dcos(a) * n * .41, c + dsin(a) * n * .41, 5.5]); } }
  const wet = (x, y, dc) => { if (!sea) return false; const w = (l1(x, y) - .5) * 9 + (n2(x, y) - .5) * 3; if (sea === 'gulf') return dc < n * .195 + w && dc > 6.5 + w * .25; for (const q of isl) { const r = q[2] + w * (q[2] > 12 ? .45 : .25); if ((x - q[0]) * (x - q[0]) + (y - q[1]) * (y - q[1]) < r * r) return false; } return true; };
  // lakes and forests
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = id(x, y), ds = near(x, y), dc = Math.sqrt((x - c) * (x - c) + (y - c) * (y - c)), v = n1(x, y) * .68 + n2(x, y) * .32;
    if (wet(x, y, dc)) ter[i] = 1;
    else if (cfg.lake && l1(x, y) < cfg.lake && ds > 13 && dc > 5) ter[i] = 1;
    else if (v < cfg.forest - .12 + (ds > 13 ? .03 : 0) || v > 1 - cfg.forest * .52) { if (ds > 11 && dc > 6) { res[i] = TREE; amt[i] = 110; } }
    if (x < 2 || y < 2 || x > n - 3 || y > n - 3) { if (!ter[i]) { res[i] = TREE; amt[i] = 110; } }
  }
  // roads: every start reaches the middle and its neighbours
  const carve = (x0, y0, x1, y1, w) => {
    const L = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0)), m = Math.ceil(L * 2), px = -(y1 - y0) / L, py = (x1 - x0) / L, wob = (R() - .5) * 9;
    for (let k = 0; k <= m; k++) { const t = k / m, o = dsin(t * PI) * wob, X = x0 + (x1 - x0) * t + px * o, Y = y0 + (y1 - y0) * t + py * o;
      for (let b = -w - 1; b <= w + 1; b++) for (let a = -w - 1; a <= w + 1; a++) { const x = Math.round(X + a), y = Math.round(Y + b); if (!inb(x, y) || a * a + b * b > (w + .6) * (w + .6)) continue; const i = id(x, y); res[i] = 0; amt[i] = 0; ter[i] = a * a + b * b < 2.2 ? 2 : ter[i] === 1 ? 2 : ter[i]; } }
  };
  if (!sea) for (const s of starts) carve(s.x, s.y, c, c, 2);
  if (sea === 'gulf') { const m = 8 * Math.max(1, np); for (let i = 0; i < m; i++) { const a = a0 + i * 2 * PI / m, b = a0 + (i + 1) * 2 * PI / m; carve(c + dcos(a) * rad, c + dsin(a) * rad, c + dcos(b) * rad, c + dsin(b) * rad, 2); } }
  if (np > 2 && !sea) for (let i = 0; i < np; i++) { const s = starts[i], q = starts[(i + 1) % np]; carve(s.x, s.y, q.x, q.y, 2); }
  // resource patches
  const patch = (x, y, k, count, a) => {
    x = Math.round(x); y = Math.round(y); let left = count; const seen = new Set(), q = [[x, y]];
    while (q.length && left) { const [X, Y] = q.shift(), i = Y * n + X; if (seen.has(i) || !inb(X, Y) || (sea && ter[i] === 1) || X < 2 || Y < 2 || X > n - 3 || Y > n - 3) continue; seen.add(i);
      ter[i] = ter[i] === 1 ? 0 : ter[i]; res[i] = k; amt[i] = a; left--; const o = R.int(4), D = [[1, 0], [0, 1], [-1, 0], [0, -1]]; for (let d = 0; d < 4; d++) q.push([X + D[(d + o) % 4][0], Y + D[(d + o) % 4][1]]); }
  };
  const clear = (x, y, r) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r && inb(x + i, y + j)) { const q = id(x + i, y + j); res[q] = 0; amt[q] = 0; if (ter[q] === 1) ter[q] = 0; } };
  const rich = cfg.biome === 'desert' || sea === 'isles' ? 1.5 : 1;
  for (const s of starts) {
    clear(s.x, s.y, 9); { const a = s.a - 152 * PI / 180; s.cx = Math.round(s.x + dcos(a) * 7.2); s.cy = Math.round(s.y + dsin(a) * 7.2); }
    const at = (deg, d) => { const a = s.a + deg * PI / 180; return [s.x + dcos(a) * d, s.y + dsin(a) * d]; };
    patch(...at(180 - 55, 7.2), BERRY, 7, 160);
    patch(...at(75, 7.6), GOLD, 7, 480 * rich); patch(...at(-75, 7.6), STONE, 5, 420);
    for (const [d, r] of [[20, 10], [-25, 10.5], [130, 12], [-130, 11]]) { const [X, Y] = at(d, r); patch(X, Y, TREE, 26, 110); }
    clear(s.cx, s.cy, 3); patch(...at(110, 17), GOLD, 6, 480 * rich); patch(...at(-110, 17), GOLD, 4, 420 * rich); patch(...at(-60, 17), STONE, 5, 420);
  }
  for (let i = 0; i < np; i++) { const a = a0 + (i + .5) * 2 * PI / np, x = c + dcos(a) * n * .4, y = c + dsin(a) * n * .4; patch(x, y, GOLD, 7, 520 * rich); patch(x + 4, y + 3, STONE, 4, 420); patch(x - 4, y - 2, BERRY, 5, 160); }
  // Crown Stones: the middle, plus one between each pair of neighbours
  const sites = [], site = (x, y) => { x = Math.round(x); y = Math.round(y); clear(x, y, 4); sites.push({ x: x + .5, y: y + .5, own: -1, by: -1, prog: 0 }); };
  site(c, c);
  const m = np < 3 ? 2 : np; for (let i = 0; i < m; i++) { const a = a0 + (i + .5) * 2 * PI / m; const d = n * (sea ? .25 : .23) + (sea === 'gulf' ? 1.5 : 0); site(c + dcos(a) * d, c + dsin(a) * d); }
  if (!sea) for (let i = 1; i < sites.length; i++) carve(sites[i].x, sites[i].y, c, c, 1);
  // puddles too small to sail on dry up, and shoals of fish go in the rest
  const lab = new Uint8Array(N); let water = 0;
  for (let i = 0; i < N; i++) if (ter[i] === 1 && !lab[i]) { const L = [i]; lab[i] = 1; for (let k = 0; k < L.length; k++) { const q = L[k], x = q % n; for (const w of [x ? q - 1 : -1, x < n - 1 ? q + 1 : -1, q - n, q + n]) if (w >= 0 && w < N && ter[w] === 1 && !lab[w]) { lab[w] = 1; L.push(w); } } if (L.length < 45) for (const q of L) ter[q] = 0; else { water += L.length;
    let k = Math.ceil(L.length / (sea === 'isles' ? 150 : sea ? 80 : 60)); for (let t = 0; t < 400 && k > 0; t++) { const q = L[R.int(L.length)], x = q % n, y = (q / n) | 0; if (x < 3 || y < 3 || x > n - 4 || y > n - 4) continue; let ok = true; for (let b = -2; b <= 2 && ok; b++) for (let a = -2; a <= 2; a++) { const w = q + b * n + a; if (res[w] || ((a > -2 && a < 2 && b > -2 && b < 2) && ter[w] !== 1)) { ok = false; break; } } if (!ok) continue; k--; for (const w of [q, q + 1, q + n]) { res[w] = FISH; amt[w] = 320; } } } }
  // scenery height (looks only)
  for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) h[y * (n + 1) + x] = (h1(x, y) * .75 + h2(x, y) * .25) * 2.6 - .9;
  return { n, water, ter, res, amt, h, starts, sites };
}
