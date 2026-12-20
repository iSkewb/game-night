// Smash & Grab world logic: map generation, movement/collision, guards, loot rules.
// No rendering here, so the host, the bots and sim/sim.mjs (node) all share it.

export const T = {
  heist: 150,            // seconds per heist
  heists: 3, guards: 1,
  walk: 4.6, sprint: 7.0, carrySlow: .06, minSpeed: .6,
  radius: .34,
  guardWalk: 2.6, guardChase: 5.0, guardSearch: 3.6, alarmBoost: 1.22,
  viewRange: 5.5, viewHalf: .62,  // radians (about 35°)
  catchDist: .75, stun: 3.5,
  loseSight: 2.4, searchTime: 3.5,
  coin: 50, safeCoins: 28, crackTime: 3.2, crackRange: 1.7,
  shoveRange: 1.5, shoveCd: 5, shoveDrop: .4,
  sprintNoise: 5.5, smashNoise: 8, safeNoise: 11, shoveNoise: 5, honkNoise: 14,
  alarmCut: 45,          // tripping a laser cuts the clock to this many seconds (if more were left)
  laserPeriod: 3.2,      // seconds per on/off cycle
};

export const LOOT = {
  cash:     { v: 60,  w: .4, name: 'Cash stack' },
  vase:     { v: 120, w: 1.2, name: 'Fancy vase' },
  gem:      { v: 260, w: .3, name: 'Gem', cased: 1 },
  painting: { v: 300, w: 2.2, name: 'Painting' },
  gold:     { v: 420, w: 2.8, name: 'Gold bar' },
  trophy:   { v: 180, w: 1.6, name: 'Trophy' },
};

// later heists are richer (heist 3 pays 1.5x) so a bad first heist isn't the end
export const mult = n => 1 + .25 * ((n || 1) - 1);
export const lootValue = (t, n) => Math.round(LOOT[t].v * mult(n) / 10) * 10;

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  const f = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  f.int = n => Math.floor(f() * n);
  f.pick = a => a[f.int(a.length)];
  f.shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = f.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  return f;
}

/* ---------------- map ----------------
   Grid cells, 1 unit each. x to the right, z downwards (towards the yard and the van).
   cell codes: 0 floor, 1 wall, 2 furniture (blocks), 3 door (floor), 4 yard (floor) */
export const RS = 8; // room interior size
const ROOM_TYPES = ['lounge', 'gallery', 'bedroom', 'study', 'kitchen', 'library', 'trophy'];

export function makeMap(seed, players) {
  const r = rng(seed);
  const RX = players >= 5 ? 5 : 4, RY = 4, YARD = 7;
  const W = RX * (RS + 1) + 1, HH = RY * (RS + 1) + 1, H = HH + YARD;
  const g = new Uint8Array(W * H);
  const at = (x, z) => g[z * W + x];
  const set = (x, z, v) => { g[z * W + x] = v; };
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    if (z >= HH) set(x, z, 4);
    else set(x, z, (x % (RS + 1) === 0 || z % (RS + 1) === 0) ? 1 : 0);
  }
  // doors: random spanning tree + a few extra loops
  const rooms = [];
  for (let j = 0; j < RY; j++) for (let i = 0; i < RX; i++) rooms.push({ i, j, x0: i * (RS + 1) + 1, z0: j * (RS + 1) + 1 });
  const id = (i, j) => j * RX + i;
  const edges = [];
  for (let j = 0; j < RY; j++) for (let i = 0; i < RX; i++) { if (i < RX - 1) edges.push([id(i, j), id(i + 1, j)]); if (j < RY - 1) edges.push([id(i, j), id(i, j + 1)]); }
  const parent = rooms.map((_, k) => k), find = k => parent[k] === k ? k : (parent[k] = find(parent[k]));
  const doors = [];
  const open = ([a, b]) => {
    const A = rooms[a], B = rooms[b];
    const off = 1 + r.int(RS - 3);
    if (A.j === B.j) { const x = B.x0 - 1; for (let d = 0; d < 2; d++) set(x, A.z0 + off + d, 3); doors.push({ x: x + .5, z: A.z0 + off + 1, vert: 1, a, b }); }
    else { const z = B.z0 - 1; for (let d = 0; d < 2; d++) set(A.x0 + off + d, z, 3); doors.push({ x: A.x0 + off + 1, z: z + .5, vert: 0, a, b }); }
  };
  r.shuffle(edges).forEach(e => {
    const fa = find(e[0]), fb = find(e[1]);
    if (fa !== fb) { parent[fa] = fb; open(e); } else if (r() < .28) open(e);
  });
  // front door from the bottom-middle room to the yard
  const ei = Math.floor(RX / 2), entry = rooms[id(ei, RY - 1)];
  for (let d = 0; d < 5; d++) set(entry.x0 + 2 + d, HH - 1, 3);
  const front = { x: entry.x0 + 4.5, z: HH - .5 };
  // room depth from the entrance (BFS over doors) decides how rich it is
  const adj = rooms.map(() => []);
  doors.forEach(d => { adj[d.a].push(d.b); adj[d.b].push(d.a); });
  const depth = rooms.map(() => -1); depth[entry.j * RX + entry.i] = 0;
  const q = [id(ei, RY - 1)];
  while (q.length) { const k = q.shift(); adj[k].forEach(n => { if (depth[n] < 0) { depth[n] = depth[k] + 1; q.push(n); } }); }
  const maxD = Math.max(...depth);
  const vaultRoom = depth.indexOf(maxD);
  rooms.forEach((rm, k) => { rm.depth = depth[k]; rm.type = k === vaultRoom ? 'vault' : k === id(ei, RY - 1) ? 'hall' : r.pick(ROOM_TYPES); });

  // furniture: blocks inside rooms, never next to a door, never breaking connectivity
  const nearDoor = (x, z) => { for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const v = g[(z + dz) * W + x + dx]; if (v === 3) return true; } return false; };
  const props = [];
  rooms.forEach(rm => {
    if (rm.type === 'hall') return;
    const n = 2 + r.int(3);
    for (let t = 0; t < n * 4 && props.filter(p => p.room === rm).length < n; t++) {
      const w = 1 + r.int(2), d = 1 + r.int(2), x = rm.x0 + 1 + r.int(RS - w - 1), z = rm.z0 + 1 + r.int(RS - d - 1);
      let ok = true;
      for (let dz = -1; dz <= d && ok; dz++) for (let dx = -1; dx <= w && ok; dx++) { const v = at(x + dx, z + dz); if (v === 2 || nearDoor(x + dx, z + dz)) ok = false; }
      if (!ok) continue;
      for (let dz = 0; dz < d; dz++) for (let dx = 0; dx < w; dx++) set(x + dx, z + dz, 2);
      if (!connected()) { for (let dz = 0; dz < d; dz++) for (let dx = 0; dx < w; dx++) set(x + dx, z + dz, 0); continue; }
      props.push({ x, z, w, d, room: rm, kind: r.pick(['table', 'sofa', 'shelf', 'crate', 'plant']) });
    }
  });
  function connected() {
    const seen = new Uint8Array(W * H), st = [Math.floor(front.z) * W + Math.floor(front.x)]; seen[st[0]] = 1; let c = 1;
    while (st.length) { const k = st.pop(), x = k % W, z = (k / W) | 0; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => { const n = (z + b) * W + x + a; if (x + a >= 0 && x + a < W && z + b >= 0 && z + b < H && !seen[n] && g[n] !== 1 && g[n] !== 2) { seen[n] = 1; c++; st.push(n); } }); }
    let total = 0; for (let k = 0; k < W * H; k++) if (g[k] !== 1 && g[k] !== 2) total++;
    return c === total;
  }
  // loot
  const loot = [], safes = [];
  let lid = 0;
  const freeCell = (rm, wallSide) => {
    for (let t = 0; t < 40; t++) {
      const x = rm.x0 + r.int(RS), z = rm.z0 + r.int(RS);
      if (at(x, z) !== 0 || nearDoor(x, z)) continue;
      if (loot.some(l => Math.abs(l.x - x - .5) < 1.2 && Math.abs(l.z - z - .5) < 1.2)) continue;
      if (wallSide && !(at(x - 1, z) === 1 || at(x + 1, z) === 1 || at(x, z - 1) === 1)) continue;
      return [x + .5, z + .5];
    }
    return null;
  };
  rooms.forEach(rm => {
    if (rm.type === 'hall') return;
    const rich = rm.depth / Math.max(1, maxD);
    if (rm.type === 'vault') {
      const ns = players >= 5 ? 2 : 1;
      for (let s = 0; s < ns; s++) { const c = freeCell(rm, true); if (c) { safes.push({ id: 's' + s, x: c[0], z: c[1] }); set(Math.floor(c[0]), Math.floor(c[1]), 2); } }
      for (let k = 0; k < 2; k++) { const c = freeCell(rm); if (c) loot.push({ id: 'l' + lid++, t: 'gold', x: c[0], z: c[1] }); }
      return;
    }
    const n = 2 + r.int(2) + (rich > .5 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const pool = rich < .34 ? ['cash', 'cash', 'vase', 'trophy'] : rich < .67 ? ['vase', 'trophy', 'gem', 'painting', 'cash'] : ['gem', 'painting', 'gold', 'trophy'];
      let t = r.pick(pool);
      if (rm.type === 'gallery' && r() < .6) t = 'painting';
      if (rm.type === 'trophy' && r() < .6) t = 'trophy';
      const c = freeCell(rm, t === 'painting');
      if (c) loot.push({ id: 'l' + lid++, t, x: c[0], z: c[1] });
    }
  });
  // lasers in some deep doorways (they blink on and off)
  const lasers = r.shuffle(doors.filter(d => Math.min(rooms[d.a].depth, rooms[d.b].depth) >= 1)).slice(0, players >= 5 ? 3 : 2)
    .map((d, k) => ({ id: 'z' + k, x: d.x, z: d.z, vert: d.vert, phase: r() * T.laserPeriod }));
  const van = { x: front.x, z: HH + 3.6, w: 4.2, d: 2.6 };
  // guard patrol points: room centres
  const posts = rooms.filter(rm => rm.type !== 'hall').map(rm => ({ x: rm.x0 + RS / 2, z: rm.z0 + RS / 2 }));
  const hall = { x0: entry.x0 - 1, z0: entry.z0 - 1, x1: entry.x0 + RS + 1, z1: HH };
  return { seed, W, H, HH, RX, RY, g, hall, rooms: rooms.map(({ x0, z0, type, depth }) => ({ x0, z0, type, depth })), doors, props: props.map(({ x, z, w, d, kind, room }) => ({ x, z, w, d, kind, rt: room.type })), loot, safes, lasers, van, front, posts };
}

export const blocked = (M, x, z) => { const cx = Math.floor(x), cz = Math.floor(z); if (cx < 0 || cz < 0 || cx >= M.W || cz >= M.H) return true; const v = M.g[cz * M.W + cx]; return v === 1 || v === 2; };

// move a circle through the grid, sliding along walls
export function moveCircle(M, p, dx, dz, rad = T.radius) {
  const hit = (x, z) => blocked(M, x - rad, z - rad) || blocked(M, x + rad, z - rad) || blocked(M, x - rad, z + rad) || blocked(M, x + rad, z + rad);
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / .25));
  for (let s = 0; s < steps; s++) {
    const nx = p.x + dx / steps; if (!hit(nx, p.z)) p.x = nx;
    const nz = p.z + dz / steps; if (!hit(p.x, nz)) p.z = nz;
  }
  p.x = Math.max(.5, Math.min(M.W - .5, p.x)); p.z = Math.max(.5, Math.min(M.H - .5, p.z));
}

export function lineOfSight(M, ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / .2);
  for (let i = 1; i < n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; const v = M.g[Math.floor(z) * M.W + Math.floor(x)]; if (v === 1) return false; }
  return true;
}

export function laserOn(L, t) { return ((t + L.phase) % T.laserPeriod) < T.laserPeriod * .55; }
export const inYard = (M, p) => p.z > M.HH + .2;
// the entry hall and the yard are safe: guards never go there
export const inHall = (M, p) => p.x > M.hall.x0 && p.x < M.hall.x1 && p.z > M.hall.z0 && p.z < M.hall.z1;
export const inSafe = (M, p) => inYard(M, p) || inHall(M, p);
export const inVan = (M, p) => Math.abs(p.x - M.van.x) < M.van.w / 2 + .6 && Math.abs(p.z - M.van.z) < M.van.d / 2 + .9;

// BFS path on the grid between two points (cell centres). Returns list of points.
export function path(M, ax, az, bx, bz, guard = false) {
  const W = M.W, start = Math.floor(az) * W + Math.floor(ax);
  let goal = Math.floor(bz) * W + Math.floor(bx);
  if (blocked(M, bx, bz)) { // aim for the free cell next to a blocked target (a safe, a wall painting)
    let best = -1, bd = 1e9;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const x = bx + a, z = bz + b; if (!blocked(M, x, z)) { const d = Math.hypot(x - ax, z - az); if (d < bd) { bd = d; best = Math.floor(z) * W + Math.floor(x); } } }
    if (best >= 0) goal = best;
  }
  const prev = new Int32Array(W * M.H).fill(-1); prev[start] = start;
  const q = [start]; let qi = 0;
  const free = k => { const v = M.g[k]; if (v === 1 || v === 2) return false; if (guard) { const x = k % W + .5, z = ((k / W) | 0) + .5; if (z > M.HH - .5 || inHall(M, { x, z: z })) return false; } return true; };
  while (qi < q.length) {
    const k = q[qi++]; if (k === goal) break;
    const x = k % W, z = (k / W) | 0;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + a, nz = z + b; if (nx < 0 || nz < 0 || nx >= W || nz >= M.H) continue; const n = nz * W + nx; if (prev[n] < 0 && free(n)) { prev[n] = k; q.push(n); } }
  }
  if (prev[goal] < 0) return [];
  const out = []; for (let k = goal; k !== start; k = prev[k]) out.push({ x: k % W + .5, z: ((k / W) | 0) + .5 });
  out.reverse();
  // smooth: drop points we can walk to directly
  const sm = []; let cur = { x: ax, z: az };
  for (let i = 0; i < out.length; i++) { const nxt = out[i + 1]; if (nxt && clearWalk(M, cur, nxt)) continue; sm.push(out[i]); cur = out[i]; }
  return sm;
}
function clearWalk(M, a, b) { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / .2); for (let i = 1; i <= n; i++) { const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n; for (const [ox, oz] of [[-.35, -.35], [.35, -.35], [-.35, .35], [.35, .35]]) if (blocked(M, x + ox, z + oz)) return false; } return true; }

/* ---------------- heist state (host) ---------------- */
export function newHeist(M, ids, n, r) {
  const guards = [];
  const ng = Math.min(M.posts.length, T.guards + Math.ceil(ids.length / 2));
  r.shuffle(M.posts.filter(p => p.z < M.HH - RS)).concat(M.posts).slice(0, ng).forEach((p, k) => guards.push({ id: k, x: p.x, z: p.z, a: r() * 6.28, st: 'patrol', path: [], tgt: null, seen: 0, until: 0 }));
  const pl = {};
  ids.forEach((id, k) => { pl[id] = { bag: 0, w: 0, items: 0, bust: 0, cd: 0, kick: null }; });
  return { n, t: T.heist, clock: 0, alarm: 0, taken: {}, cased: {}, coins: [], cid: 0, safes: Object.fromEntries(M.safes.map(s => [s.id, { p: 0, open: 0 }])), guards, pl, noise: [], ev: [] };
}
export function spawnPoint(M, k, n) { return { x: M.front.x - (n - 1) * .4 + k * .8, z: M.HH + 1.2 + (k % 2) * .5 }; }

function addNoise(H, x, z, rad) { H.noise.push({ x, z, rad }); }
function dropCoins(H, x, z, value, r, spread = 1.6) {
  const n = Math.max(0, Math.round(value / T.coin));
  for (let i = 0; i < n; i++) { const a = r() * 6.28, d = .4 + r() * spread; H.coins.push({ id: H.cid++, x: x + Math.cos(a) * d, z: z + Math.sin(a) * d }); }
}
// keep spilled coins out of walls
function settleCoins(M, H, from) { for (let i = from; i < H.coins.length; i++) { const c = H.coins[i]; if (blocked(M, c.x, c.z)) { const p = { x: c.x, z: c.z }; for (let t = 0; t < 12 && blocked(M, p.x, p.z); t++) { p.x += (M.W / 2 - p.x) * .1; p.z += (M.HH / 2 - p.z) * .1; } c.x = p.x; c.z = p.z; } } }

// One host tick. P: { uid: {x,z,a,sp(sprinting),hold(id of safe being held)} }; acts: list of {uid,a,...}
export function step(M, H, P, acts, dt, r) {
  H.clock += dt; H.t = Math.max(0, H.t - dt); H.noise = []; H.ev = [];
  const now = H.clock;
  const alive = id => H.pl[id] && P[id] && now >= H.pl[id].bust;
  // actions
  acts.forEach(A => {
    const me = P[A.uid], S = H.pl[A.uid]; if (!me || !S || now < S.bust) return;
    if (A.a === 'grab') {
      const L = M.loot.find(l => l.id === A.id); if (!L || H.taken[L.id]) return;
      if (Math.hypot(L.x - me.x, L.z - me.z) > 1.6) return;
      const def = LOOT[L.t];
      if (def.cased && !H.cased[L.id]) { H.cased[L.id] = 1; addNoise(H, L.x, L.z, T.smashNoise); H.ev.push({ e: 'smash', x: L.x, z: L.z }); return; }
      H.taken[L.id] = A.uid; const v = lootValue(L.t, H.n); S.bag += v; S.w += def.w; S.items++; H.ev.push({ e: 'grab', uid: A.uid, t: L.t, v });
    } else if (A.a === 'shove') {
      if (now < S.cd) return;
      S.cd = now + T.shoveCd;
      let best = null, bd = 1e9;
      Object.keys(P).forEach(o => { if (o === A.uid || !alive(o)) return; const q = P[o], d = Math.hypot(q.x - me.x, q.z - me.z); if (d < T.shoveRange && d < bd) { bd = d; best = o; } });
      addNoise(H, me.x, me.z, T.shoveNoise);
      if (!best) { H.ev.push({ e: 'whiff', uid: A.uid }); return; }
      const q = P[best], V = H.pl[best], drop = Math.round(V.bag * T.shoveDrop / T.coin) * T.coin;
      const nx = (q.x - me.x) / (bd || 1), nz = (q.z - me.z) / (bd || 1);
      const c0 = H.coins.length;
      if (drop > 0) { V.bag -= drop; V.w = Math.max(0, V.w * (1 - T.shoveDrop)); dropCoins(H, q.x + nx * .8, q.z + nz * .8, drop, r, 1.2); settleCoins(M, H, c0); }
      V.kick = { x: nx * 2.6, z: nz * 2.6, k: (V.kick?.k || 0) + 1 };
      H.ev.push({ e: 'shove', uid: A.uid, tgt: best, drop });
    } else if (A.a === 'honk') {
      if (!inVan(M, me) || now < (S.honk || 0)) return; S.honk = now + 4; addNoise(H, me.x, me.z, T.honkNoise); H.ev.push({ e: 'honk', uid: A.uid });
    }
  });
  // sprint noise
  Object.entries(P).forEach(([id, p]) => { if (alive(id) && p.sp && p.mv && !inYard(M, p)) addNoise(H, p.x, p.z, T.sprintNoise); });
  // safes: two or more thieves holding E nearby
  M.safes.forEach(s => {
    const st = H.safes[s.id]; if (st.open) return;
    const holders = Object.entries(P).filter(([id, p]) => alive(id) && p.hold === s.id && Math.hypot(p.x - s.x, p.z - s.z) < T.crackRange).map(([id]) => id);
    st.who = holders;
    if (holders.length >= 2) st.p = Math.min(1, st.p + dt / T.crackTime); else st.p = Math.max(0, st.p - dt * .25);
    if (st.p >= 1) { st.open = 1; const c0 = H.coins.length; dropCoins(H, s.x, s.z, Math.round(T.safeCoins * mult(H.n)) * T.coin, r, 2.4); settleCoins(M, H, c0); addNoise(H, s.x, s.z, T.safeNoise); H.ev.push({ e: 'safe', id: s.id, by: holders }); }
  });
  // coins: walk over to grab
  H.coins = H.coins.filter(c => {
    for (const [id, p] of Object.entries(P)) if (alive(id) && Math.hypot(p.x - c.x, p.z - c.z) < .62) { H.pl[id].bag += T.coin; H.pl[id].w += .05; return false; }
    return true;
  });
  // lasers
  M.lasers.forEach(L => {
    if (!laserOn(L, now)) return;
    Object.entries(P).forEach(([id, p]) => {
      if (!alive(id)) return;
      const along = L.vert ? Math.abs(p.z - L.z) : Math.abs(p.x - L.x), across = L.vert ? Math.abs(p.x - L.x) : Math.abs(p.z - L.z);
      if (across < .3 && along < 1.1 && !H.alarm) { H.alarm = 1; H.t = Math.min(H.t, T.alarmCut); addNoise(H, L.x, L.z, 99); H.ev.push({ e: 'alarm', uid: id }); }
    });
  });
  // banking at the van
  Object.entries(P).forEach(([id, p]) => { const S = H.pl[id]; if (S && inVan(M, p) && S.bag > 0 && now >= S.bust) { H.ev.push({ e: 'bank', uid: id, v: S.bag }); S.bank = (S.bank || 0) + S.bag; S.bag = 0; S.w = 0; S.items = 0; } });
  // guards
  const boost = H.alarm ? T.alarmBoost : 1;
  H.guards.forEach(G => {
    if (now < G.until) return;
    // look for thieves
    let seen = null, sd = 1e9;
    if (now >= (G.blind || 0)) Object.entries(P).forEach(([id, p]) => {
      if (!alive(id) || inSafe(M, p)) return;
      const dx = p.x - G.x, dz = p.z - G.z, d = Math.hypot(dx, dz);
      if (d > T.viewRange * (G.st === 'chase' ? 1.25 : 1)) return;
      let da = Math.atan2(dz, dx) - G.a; da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > T.viewHalf && d > 1.2) return;
      if (!lineOfSight(M, G.x, G.z, p.x, p.z)) return;
      if (d < sd) { sd = d; seen = id; }
    });
    if (seen) { if (G.st !== 'chase') H.ev.push({ e: 'spotted', uid: seen, g: G.id }); G.st = 'chase'; G.tgt = seen; G.seen = now; G.lx = P[seen].x; G.lz = P[seen].z; G.path = []; }
    else if (G.st === 'chase' && now - G.seen > T.loseSight) { G.st = 'search'; G.path = path(M, G.x, G.z, G.lx, G.lz, true); G.until2 = now + T.searchTime + 2; }
    if (G.st !== 'chase') {
      const nz = H.noise.filter(n => Math.hypot(n.x - G.x, n.z - G.z) < n.rad).sort((a, b) => b.rad - a.rad)[0];
      if (nz && (G.st !== 'search' || Math.hypot(nz.x - G.lx, nz.z - G.lz) > 2)) { G.st = 'search'; G.lx = nz.x; G.lz = nz.z; G.path = path(M, G.x, G.z, nz.x, nz.z, true); G.until2 = now + T.searchTime + 6; }
    }
    let spd = T.guardWalk, tx = null, tz = null;
    if (G.st === 'chase') {
      spd = T.guardChase; const p = P[G.tgt];
      if (p && lineOfSight(M, G.x, G.z, p.x, p.z)) { tx = p.x; tz = p.z; }
      else { if (!G.path.length) G.path = path(M, G.x, G.z, G.lx, G.lz, true); }
      if (p && inSafe(M, p)) { G.st = 'patrol'; G.blind = now + 3; G.path = farPost(M, G, r); G.until2 = now + 3; G.tgt = null; return; }
      if (p && Math.hypot(p.x - G.x, p.z - G.z) < T.catchDist && alive(G.tgt)) {
        const S = H.pl[G.tgt], c0 = H.coins.length;
        if (S.bag > 0) { dropCoins(H, p.x, p.z, S.bag, r, 1.4); settleCoins(M, H, c0); }
        H.ev.push({ e: 'bust', uid: G.tgt, lost: S.bag, g: G.id });
        S.bag = 0; S.w = 0; S.items = 0; S.bust = now + T.stun; S.busts = (S.busts || 0) + 1;
        G.st = 'patrol'; G.tgt = null; G.until = now + 1.2; G.blind = now + 5; G.path = farPost(M, G, r);
        return;
      }
    } else if (G.st === 'search') {
      spd = T.guardSearch;
      if (!G.path.length) { G.a += dt * 2.2; if (now > G.until2) G.st = 'patrol'; }
    } else if (!G.path.length) {
      const p = r.pick(M.posts); G.path = path(M, G.x, G.z, p.x + (r() - .5) * 4, p.z + (r() - .5) * 4, true);
      if (!G.path.length) G.until = now + 1;
    }
    spd *= boost;
    if (tx == null && G.path.length) { tx = G.path[0].x; tz = G.path[0].z; }
    if (tx != null) {
      const dx = tx - G.x, dz = tz - G.z, d = Math.hypot(dx, dz);
      if (d < .15) { if (G.path.length) G.path.shift(); }
      else {
        const want = Math.atan2(dz, dx); let da = want - G.a; da = Math.atan2(Math.sin(da), Math.cos(da));
        G.a += Math.max(-dt * 7, Math.min(dt * 7, da));
        const s = Math.min(d, spd * dt);
        const before = { x: G.x, z: G.z };
        moveCircle(M, G, dx / d * s, dz / d * s, .3);
        if (inSafe(M, G)) { G.x = before.x; G.z = before.z; G.path = []; if (G.st === 'chase') { G.st = 'search'; G.tgt = null; G.until2 = now + 2; } }
        if (Math.hypot(G.x - before.x, G.z - before.z) < s * .2 && G.path.length) G.path.shift();
      }
    }
  });
}

// a patrol route to a room well away from the entry hall (so guards don't camp the door)
function farPost(M, G, r) {
  const far = M.posts.filter(p => Math.hypot(p.x - (M.hall.x0 + M.hall.x1) / 2, p.z - (M.hall.z0 + M.hall.z1) / 2) > 10);
  const p = r.pick(far.length ? far : M.posts);
  return path(M, G.x, G.z, p.x, p.z, true);
}

// What one thief would do (used by bots and the sim): returns {dx,dz,sp,hold,act}
export function botThink(M, H, P, uid, mem, r) {
  const me = P[uid], S = H.pl[uid];
  if (!me || H.clock < S.bust) return { dx: 0, dz: 0 };
  mem.repath = (mem.repath || 0) - 1;
  if (mem.safeBack && H.clock > mem.safeBack) { mem.safe = true; mem.safeBack = 0; }
  const danger = H.guards.find(G => Math.hypot(G.x - me.x, G.z - me.z) < 4.5 && (G.st === 'chase' && G.tgt === uid));
  const timeToVan = (Math.hypot(me.x - M.van.x, me.z - M.van.z) * 1.4) / T.walk + 6;
  let goal = null, hold = null, act = null, sp = 0;
  const homeward = S.bag >= (mem.greed || 700) || H.t < timeToVan || danger || (S.bag > 0 && H.t < timeToVan + 12);
  if (homeward) { goal = { x: M.van.x, z: M.van.z }; sp = danger || H.t < timeToVan ? 1 : 0; }
  else {
    // join a safe someone is working on, or go for the nearest loot / coins
    const s = M.safes.find(s => !H.safes[s.id].open && (H.safes[s.id].who || []).some(w => w !== uid) && Math.hypot(s.x - me.x, s.z - me.z) < 14);
    if (s) { goal = s; if (Math.hypot(s.x - me.x, s.z - me.z) < T.crackRange - .3) { hold = s.id; goal = null; } }
    else {
      const cands = [];
      H.coins.forEach(c => cands.push({ x: c.x, z: c.z, v: T.coin * 1.5 }));
      M.loot.forEach(l => { if (!H.taken[l.id]) cands.push({ x: l.x, z: l.z, v: LOOT[l.t].v, id: l.id }); });
      M.safes.forEach(sf => { if (!H.safes[sf.id].open && mem.safe) cands.push({ x: sf.x, z: sf.z, v: 900, safe: sf.id }); });
      let best = null, bs = -1e9;
      cands.forEach(c => { const d = Math.hypot(c.x - me.x, c.z - me.z); const sc = c.v / (d + 3) + (mem.fav === c.id ? 30 : 0); if (sc > bs) { bs = sc; best = c; } });
      if (best) {
        mem.fav = best.id; goal = best;
        if (best.id && Math.hypot(best.x - me.x, best.z - me.z) < 1.3) act = { a: 'grab', id: best.id };
        if (best.safe && Math.hypot(best.x - me.x, best.z - me.z) < T.crackRange - .3) {
          hold = best.safe; goal = null; mem.waitT = (mem.waitT || 0) + .1;
          if (mem.waitT > 9) { mem.safe = false; mem.waitT = 0; mem.safeBack = H.clock + 25; } // nobody came to help
        }
      }
    }
  }
  // a guard is looking our way: bail towards the van, sprinting
  const watcher = H.guards.find(G => { const d = Math.hypot(G.x - me.x, G.z - me.z); if (d > T.viewRange + 1.5) return false; let da = Math.atan2(me.z - G.z, me.x - G.x) - G.a; da = Math.atan2(Math.sin(da), Math.cos(da)); return (Math.abs(da) < T.viewHalf + .5 || G.tgt === uid) && lineOfSight(M, G.x, G.z, me.x, me.z); });
  if (watcher && !inSafe(M, me)) { goal = { x: M.van.x, z: M.van.z }; sp = 1; hold = null; if (mem.fleeFrom !== watcher.id) { mem.fleeFrom = watcher.id; mem.repath = 0; } }
  else mem.fleeFrom = null;
  // don't stroll out of the hall into a guard: wait for them to pass
  if (!mem.fleeFrom && inSafe(M, me) && !homeward && H.guards.some(G => Math.hypot(G.x - me.x, G.z - me.z) < 7 && lineOfSight(M, G.x, G.z, me.x, me.z))) goal = null;
  let dx = 0, dz = 0;
  if (goal) {
    if (!mem.path || mem.repath <= 0 || !mem.goal || Math.hypot(mem.goal.x - goal.x, mem.goal.z - goal.z) > .5) { mem.path = path(M, me.x, me.z, goal.x, goal.z); mem.goal = { x: goal.x, z: goal.z }; mem.repath = 8; }
    while (mem.path.length && Math.hypot(mem.path[0].x - me.x, mem.path[0].z - me.z) < .3) mem.path.shift();
    const tgt = mem.path[0] || goal;
    const d = Math.hypot(tgt.x - me.x, tgt.z - me.z); if (d > .05) { dx = (tgt.x - me.x) / d; dz = (tgt.z - me.z) / d; }
    // wait for a blinking laser ahead to switch off (unless running from a guard)
    if (!mem.fleeFrom) for (const L of M.lasers) {
      const near = Math.hypot(L.x - me.x, L.z - me.z) < 1.6, ahead = Math.hypot(L.x - (me.x + dx), L.z - (me.z + dz)) < Math.hypot(L.x - me.x, L.z - me.z);
      if (near && ahead && (laserOn(L, H.clock) || laserOn(L, H.clock + .45))) { dx = 0; dz = 0; break; }
    }
  }
  // the mean ones shove whoever is next to them with a fat bag
  if (!act && mem.mean && H.clock > (S.cd || 0)) { for (const [o, q] of Object.entries(P)) if (o !== uid && H.pl[o]?.bag >= 300 && Math.hypot(q.x - me.x, q.z - me.z) < T.shoveRange - .2) { act = { a: 'shove' }; break; } }
  return { dx, dz, sp, hold, act };
}

export function speedOf(H, uid, sprint) {
  const S = H?.pl?.[uid]; const w = S ? S.w : 0;
  return (sprint ? T.sprint : T.walk) * Math.max(T.minSpeed, 1 - T.carrySlow * w);
}

// Clock ran out: whoever is at the van keeps their bag, everyone else leaves it behind.
export function endHeist(M, H, P) {
  const res = {};
  Object.entries(H.pl).forEach(([id, S]) => {
    const p = P[id], safe = p && inVan(M, p) && H.clock >= S.bust;
    res[id] = { kept: safe ? S.bag : 0, lost: safe ? 0 : S.bag };
    if (safe) S.bank = (S.bank || 0) + S.bag;
    S.bag = 0; S.w = 0;
  });
  return res;
}

// Move a thief one tick (client side for humans, host side for bots).
export function moveThief(M, H, p, uid, inp, dt) {
  const S = H?.pl?.[uid];
  if (S && H.clock < S.bust) return;
  let { dx, dz } = inp; const l = Math.hypot(dx, dz);
  if (l > 1) { dx /= l; dz /= l; }
  const sp = speedOf(H, uid, inp.sp);
  moveCircle(M, p, dx * sp * dt, dz * sp * dt);
  if (l > .1) p.a = Math.atan2(dz, dx);
  p.mv = l > .1 ? 1 : 0; p.sp = inp.sp ? 1 : 0; p.hold = inp.hold || null;
}
