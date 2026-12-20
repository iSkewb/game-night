import * as THREE from './lib/three.module.min.js';
import { makeStore, newRoomCode, esc, ls, Q, sfx, unlockAudio, isMuted, toggleMute } from '../kit/party.js';
import { T, LOOT, RS, makeMap, newHeist, step, endHeist, moveThief, botThink, spawnPoint, laserOn, inVan, inYard, rng, moveCircle, lootValue } from './world.js?v=4';

/* ============ setup ============ */
const GAME = 'smash-grab';
const FAST = Q.has('fast');
const COLORS = ['#ff5d73', '#3ec7ff', '#ffc93c', '#7ae582', '#b388ff', '#ff9f43'];
const BOT_NAMES = ['Sticky', 'Butterfingers', 'Lockjaw', 'Pockets', 'Sneaky Pete'];
const ROOM_COL = { lounge: '#f6d6ad', gallery: '#e8e1f5', bedroom: '#cfe8ff', study: '#d9ead3', kitchen: '#fff1c1', library: '#ead1c3', trophy: '#ffe0e9', vault: '#c9ccd6', hall: '#f2e6d8' };
const LOOT_COL = { cash: '#43c463', vase: '#4aa3ff', gem: '#ff4fd8', painting: '#ff8a3d', gold: '#ffcc00', trophy: '#ffd166' };
const HEIST_LEN = FAST ? 45 : T.heist;
const $ = s => document.querySelector(s);

let seen = {};
let S, code = null, pub = null, G = null, players = [], unsub = [], errMsg = '', loaded = false;
let M = null, mapKey = '';                      // current mansion
let W = null;                                   // latest world snapshot from the host
let posAll = {};                                // everyone's reported position
let me = { x: 0, z: 0, a: -1.57, mv: 0, sp: 0, hold: null };
let vel = { x: 0, z: 0 }, lastKick = 0, wasBust = false, lastEv = 0, lastWAt = 0;
// host only
let H = null, hostR = null, hostTimer = null, bots = {}, botMem = {}, botPos = {}, acts = [], lastActK = {}, evSeq = 0, evLog = [];

const uid = () => S.uid;
const isHost = () => G && G.hostId === uid();
const nameOf = id => G?.names?.[id] || players.find(p => p.id === id)?.name || '?';
const colOf = id => G?.cols?.[id] || COLORS[Math.max(0, players.findIndex(p => p.id === id)) % COLORS.length];
const hostGone = () => !!(G && G.phase !== 'lobby' && !isHost() && seen[G.hostId] && S.now() - seen[G.hostId] > 15000);
const TAKE = () => hostGone() ? `<button class="go take" id="takeover">The host dropped · take over</button>` : '';
const money = v => '$' + Math.round(v).toLocaleString();

/* ============ rooms ============ */
async function createRoom(name) {
  const c = await newRoomCode(S);
  await S.set(`rooms/${c}`, { meta: { created: S.now(), game: GAME }, pub: { game: { phase: 'lobby', hostId: uid() }, players: { [uid()]: { name, joined: S.now() } } } });
  enter(c);
}
async function joinRoom(c, name) {
  const m = await S.get(`rooms/${c}/meta`);
  if (!m) { errMsg = `No room called ${c}.`; renderUI(); return; }
  if (m.game !== GAME) { errMsg = `${c} is a room for a different game.`; renderUI(); return; }
  const g = await S.get(`rooms/${c}/pub/game`);
  if (g && g.phase !== 'lobby' && !(g.ids || []).includes(uid())) { errMsg = 'That heist already started. Wait for the next one.'; renderUI(); return; }
  await S.set(`rooms/${c}/pub/players/${uid()}`, { name, joined: S.now() });
  enter(c);
}
function enter(c) {
  code = c; loaded = false;
  const q = new URLSearchParams(location.search); q.set('room', c); history.replaceState(null, '', location.pathname + '?' + q);
  unsub.forEach(u => u && u()); unsub = [];
  // Only pub/ is readable by everyone under the shared rules, so all live data lives there.
  // Listen to game and players separately so 10Hz world updates don't re-render menus.
  let gotG = false, gotP = false;
  unsub.push(S.on(`rooms/${c}/pub/game`, v => {
    gotG = true; loaded = gotG && gotP; const old = G; G = v || null;
    onGame(old); renderUI();
  }, e => { errMsg = 'Connection problem: ' + (e?.message || e); renderUI(); }));
  unsub.push(S.on(`rooms/${c}/pub/players`, v => {
    gotP = true; loaded = gotG && gotP;
    players = Object.entries(v || {}).map(([id, p]) => ({ id, ...p })).sort((a, b) => a.joined - b.joined);
    renderUI();
  }));
  unsub.push(S.on(`rooms/${c}/pub/pos`, v => { posAll = v || {}; }));
  unsub.push(S.on(`rooms/${c}/pub/seen`, v => { seen = v || {}; }));
  unsub.push(S.on(`rooms/${c}/pub/w`, v => { if (v) { W = typeof v === 'string' ? JSON.parse(v) : v; lastWAt = performance.now(); onWorld(); } }));
  unsub.push(S.on(`rooms/${c}/pub/act`, v => { if (isHost()) queueActs(v || {}); }));
  renderUI();
}
function leave() {
  if (code && G?.phase === 'lobby') S.remove(`rooms/${code}/pub/players/${uid()}`);
  unsub.forEach(u => u && u()); unsub = []; stopHost();
  code = null; pub = null; G = null; W = null; M = null; mapKey = '';
  history.replaceState(null, '', location.pathname + (Q.has('local') ? '?local' + (FAST ? '&fast' : '') : ''));
  clearScene(); renderUI();
}

/* ============ host ============ */
function stopHost() { if (hostTimer) clearInterval(hostTimer); hostTimer = null; }
async function hostBegin() {
  const seats = players.slice(0, 6);
  if (seats.length < 2) return;
  const ids = seats.map(p => p.id);
  const cols = Object.fromEntries(seats.map((p, k) => [p.id, COLORS[k % COLORS.length]]));
  const bt = Object.fromEntries(seats.filter(p => p.bot).map(p => [p.id, 1]));
  await S.set(`rooms/${code}/pub/pos`, null);
  await S.set(`rooms/${code}/pub/w`, null);
  await S.update(`rooms/${code}/pub`, { game: { phase: 'intro', hostId: uid(), heist: 1, seed: (Math.random() * 2 ** 31) | 0, ids, cols, bots: bt, names: Object.fromEntries(seats.map(p => [p.id, p.name])), totals: Object.fromEntries(ids.map(id => [id, 0])), startAt: S.now() + 3500 } });
}
async function hostNextHeist() {
  if (G.heist >= T.heists) { await S.update(`rooms/${code}/pub/game`, { phase: 'over' }); return; }
  await S.set(`rooms/${code}/pub/w`, null);
  await S.update(`rooms/${code}/pub/game`, { phase: 'intro', heist: G.heist + 1, seed: (Math.random() * 2 ** 31) | 0, startAt: S.now() + 3500, last: null });
}
function hostStartHeist() {
  hostR = rng(G.seed ^ 0x5bd1e995);
  H = newHeist(M, G.ids, G.heist, hostR);
  H.t = HEIST_LEN;
  bots = {}; botMem = {}; botPos = {}; acts = []; evLog = [];
  G.ids.forEach((id, k) => { if (G.bots?.[id]) { bots[id] = 1; botMem[id] = { greed: 500 + (k % 3) * 250, mean: k % 2, safe: true }; botPos[id] = { ...spawnPoint(M, k, G.ids.length), a: -1.57 }; } });
  stopHost();
  let last = performance.now();
  hostTimer = setInterval(() => hostTick((performance.now() - (last)) / 1000, last = performance.now()), 100);
}
function queueActs(v) {
  for (const [id, A] of Object.entries(v)) { if (!A || A.k === lastActK[id]) continue; lastActK[id] = A.k; acts.push({ uid: id, ...A }); }
}
function hostTick(dtReal) {
  if (!H || !M || G?.phase !== 'heist') return;
  // background tabs tick slowly: catch up in small steps so the clock stays real-time
  let left = Math.min(2, dtReal);
  while (left > 1e-3 && H) { const d = Math.min(.12, left); left -= d; hostStep(d); }
  if (H) hostPublish();
}
function hostStep(dt) {
  const P = {};
  G.ids.forEach(id => {
    if (bots[id]) P[id] = botPos[id];
    else if (id === uid()) P[id] = { ...me };
    else if (posAll[id]) P[id] = { ...posAll[id] };
  });
  // bots
  Object.keys(bots).forEach(id => {
    const S0 = H.pl[id], p = botPos[id], m = botMem[id];
    if (S0.kick && S0.kick.k !== m.kick) { m.kick = S0.kick.k; p.x += S0.kick.x * .3; p.z += S0.kick.z * .3; }
    if (S0.bust && H.clock >= S0.bust && !m.re) { Object.assign(p, spawnPoint(M, 0, 1)); m.re = 1; }
    if (H.clock < S0.bust) m.re = 0;
    const d = botThink(M, H, P, id, m, hostR);
    moveThief(M, H, p, id, d, dt);
    if (d.act) acts.push({ uid: id, ...d.act });
  });
  const a = acts; acts = [];
  step(M, H, P, a, dt, hostR);
  H.ev.forEach(e => evLog.push({ ...e, s: ++evSeq }));
  evLog = evLog.slice(-14);
  if (H.t <= 0) hostEnd(P);
}
let pubBusy = false;
function hostPublish() {
  if (pubBusy) return; pubBusy = true;
  const snap = {
    n: G.heist, c: +H.clock.toFixed(2), t: +H.t.toFixed(2), al: H.alarm,
    tk: Object.keys(H.taken), cs: Object.keys(H.cased),
    co: H.coins.map(c => [c.id, +c.x.toFixed(2), +c.z.toFixed(2)]),
    sf: Object.fromEntries(Object.entries(H.safes).map(([k, s]) => [k, [+s.p.toFixed(2), s.open, (s.who || []).length]])),
    gu: H.guards.map(g => [+g.x.toFixed(2), +g.z.toFixed(2), +g.a.toFixed(2), g.st === 'chase' ? 2 : g.st === 'search' ? 1 : 0, H.clock < (g.blind || 0) ? 1 : 0]),
    pl: Object.fromEntries(Object.entries(H.pl).map(([k, s]) => [k, { b: s.bag, w: +s.w.toFixed(2), x: Math.max(0, +(s.bust - H.clock).toFixed(2)), k: s.kick || 0, bk: s.bank || 0, cd: Math.max(0, +((s.cd || 0) - H.clock).toFixed(1)), n: s.busts || 0 }])),
    bp: Object.fromEntries(Object.entries(botPos).map(([k, p]) => [k, { x: +p.x.toFixed(2), z: +p.z.toFixed(2), a: +(p.a || 0).toFixed(2), mv: p.mv || 0, sp: p.sp || 0, h: p.hold || 0 }])),
    ev: evLog,
  };
  // stored as one JSON string: Firebase drops empty arrays and this keeps the write small and atomic
  S.set(`rooms/${code}/pub/w`, JSON.stringify(snap)).finally(() => { pubBusy = false; });
}
async function hostEnd(P) {
  stopHost();
  const res = endHeist(M, H, P);
  const totals = { ...(G.totals || {}) };
  const last = {};
  G.ids.forEach(id => { const s = H.pl[id]; totals[id] = (totals[id] || 0) + (s.bank || 0); last[id] = { bank: s.bank || 0, lost: res[id].lost, busts: s.busts || 0 }; });
  hostPublish();
  await S.update(`rooms/${code}/pub/game`, { phase: 'tally', totals, last });
  H = null;
}
function hostLoop() {
  if (!isHost() || !G) return;
  if (G.phase === 'intro' && S.now() >= G.startAt && M && mapKey === G.seed + ':' + G.heist) {
    S.update(`rooms/${code}/pub/game`, { phase: 'heist', endsAt: S.now() + HEIST_LEN * 1000 });
  }
  if (G.phase === 'heist' && !H && M) hostStartHeist(); // also covers a host takeover mid-heist (fresh heist state)
}

/* ============ game flow on clients ============ */
function onGame(old) {
  if (!G) return;
  if ((G.phase === 'intro' || G.phase === 'heist') && mapKey !== G.seed + ':' + G.heist) {
    M = makeMap(G.seed, G.ids.length); mapKey = G.seed + ':' + G.heist;
    W = null; lastEv = 0; lastKick = 0; wasBust = false; vel = { x: 0, z: 0 };
    const k = Math.max(0, G.ids.indexOf(uid()));
    me = { ...spawnPoint(M, k, G.ids.length), a: -1.57, mv: 0, sp: 0, hold: null };
    buildScene();
  }
  if (G.phase === 'heist' && old?.phase !== 'heist') sfx.gong();
  if (G.phase === 'tally' && old?.phase === 'heist') sfx.fanfare();
  if (G.phase !== 'heist') stopHost();
  if (G.phase === 'lobby' || G.phase === 'over') { if (G.phase === 'lobby') clearScene(); }
  hostLoop();
}
function onWorld() {
  if (!W || !G) return;
  const mine = W.pl?.[uid()];
  if (mine) {
    if (mine.k && mine.k.k !== lastKick) { lastKick = mine.k.k; vel.x += mine.k.x * 2.2; vel.z += mine.k.z * 2.2; sfx.zap(); }
    const busted = mine.x > 0;
    if (wasBust && !busted) { const k = Math.max(0, G.ids.indexOf(uid())); Object.assign(me, spawnPoint(M, k, G.ids.length)); }
    wasBust = busted;
  }
  for (const e of W.ev || []) {
    if (e.s <= lastEv) continue; lastEv = e.s;
    handleEvent(e);
  }
}
function handleEvent(e) {
  const mine = e.uid === uid();
  const who = `<b style="color:${colOf(e.uid)}">${esc(nameOf(e.uid))}</b>`;
  if (e.e === 'grab') { if (mine) { sfx.ding(); pop('+' + money(e.v), '#7ae582'); } }
  else if (e.e === 'smash') { sfx.buzz(); burst(e.x, e.z, '#bfefff'); }
  else if (e.e === 'bank') { if (mine) { sfx.fanfare(); pop('Banked ' + money(e.v), '#ffc93c'); } feed(`${who} banked ${money(e.v)}`); }
  else if (e.e === 'bust') { sfx.buzz(); feed(`🚨 ${who} got busted${e.lost ? ` and dropped ${money(e.lost)}` : ''}`); if (mine) { shake(); pop('BUSTED!', '#ff5d73'); } }
  else if (e.e === 'spotted') { if (mine) { sfx.zap(); pop('SPOTTED!', '#ff5d73'); } }
  else if (e.e === 'shove') { sfx.pop(); feed(`👊 ${who} shoved <b style="color:${colOf(e.tgt)}">${esc(nameOf(e.tgt))}</b>${e.drop ? ` (${money(e.drop)} spilled)` : ''}`); }
  else if (e.e === 'safe') { sfx.fanfare(); feed(`💰 The safe is open! Grab the cash!`); shake(); }
  else if (e.e === 'alarm') { sfx.buzz(); feed(`🚨 ${who} tripped the alarm! Guards are faster and the van leaves soon.`); shake(); }
  else if (e.e === 'honk') { sfx.buzz(); feed(`📯 ${who} honked the van`); }
}

/* ============ input ============ */
const keys = {};
let eDown = false;
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') { if (e.target.id === 'cd') $('#join')?.click(); else ($('#joinhere') || $('#create'))?.click(); } return; }
  const k = e.key.toLowerCase(); keys[k] = true;
  if (G?.phase !== 'heist') return;
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (k === 'e' && !e.repeat) { eDown = true; tryGrab(); }
  if (k === 'f' && !e.repeat) act('shove');
  if (k === 'h' && !e.repeat) act('honk');
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys[k] = false; if (k === 'e') eDown = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; eDown = false; });
let actK = 0;
function act(a, extra = {}) { if (!code) return; actK = Math.max(actK + 1, Date.now()); S.set(`rooms/${code}/pub/act/${uid()}`, { k: actK, a, ...extra }); }
function nearestLoot() {
  if (!M || !W) return null;
  let best = null, bd = 1.5;
  const tk = new Set(W.tk || []);
  M.loot.forEach(l => { if (tk.has(l.id)) return; const d = Math.hypot(l.x - me.x, l.z - me.z); if (d < bd) { bd = d; best = l; } });
  return best;
}
function nearestSafe() {
  if (!M || !W) return null;
  return M.safes.find(s => !W.sf?.[s.id]?.[1] && Math.hypot(s.x - me.x, s.z - me.z) < T.crackRange) || null;
}
function tryGrab() { const l = nearestLoot(); if (l) act('grab', { id: l.id }); }

// touch: left half drags a joystick, buttons for grab/shove
let touchVec = null;
const TOUCH = matchMedia('(pointer: coarse)').matches;
addEventListener('pointerdown', e => { if (e.target.id === 'tgrab') { eDown = true; } });
addEventListener('pointerup', () => { if (TOUCH) eDown = false; });
addEventListener('touchstart', e => {
  if (G?.phase !== 'heist') return;
  for (const t of e.changedTouches) if (t.target.id === 'gl' && t.clientX < innerWidth * .6) touchVec = { id: t.identifier, x0: t.clientX, y0: t.clientY, dx: 0, dz: 0 };
}, { passive: true });
addEventListener('touchmove', e => { for (const t of e.changedTouches) if (touchVec && t.identifier === touchVec.id) { const dx = t.clientX - touchVec.x0, dy = t.clientY - touchVec.y0, l = Math.hypot(dx, dy); touchVec.dx = l > 8 ? dx / Math.max(l, 50) : 0; touchVec.dz = l > 8 ? dy / Math.max(l, 50) : 0; touchVec.sp = l > 90; } }, { passive: true });
addEventListener('touchend', e => { for (const t of e.changedTouches) if (touchVec && t.identifier === touchVec.id) touchVec = null; });

/* ============ three.js scene ============ */
const canvas = document.createElement('canvas'); canvas.id = 'gl';
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#1d2440');
const camera = new THREE.PerspectiveCamera(42, 1, .1, 200);
const hemi = new THREE.HemisphereLight('#ffffff', '#5a4a7a', 1.6); scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff4e0', 1.9);
sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 60 });
scene.add(sun, sun.target);
let world = null; // group of per-heist meshes
const dyn = { thieves: {}, guards: [], loot: {}, safes: {}, lasers: [], coins: null, labels: {} };
const mat = c => new THREE.MeshLambertMaterial({ color: c });
const flat = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
const box = (w, h, d, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.castShadow = m.receiveShadow = true; return m; };

function clearScene() { if (world) { scene.remove(world); world.traverse(o => { o.geometry?.dispose?.(); }); } world = null; dyn.thieves = {}; dyn.guards = []; dyn.loot = {}; dyn.safes = {}; dyn.lasers = []; dyn.coins = null; }
function buildScene() {
  clearScene();
  world = new THREE.Group(); scene.add(world);
  // ground + yard + driveway
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(M.W + 40, M.H + 40), mat('#6cc070')); yard.rotation.x = -Math.PI / 2; yard.position.set(M.W / 2, -.02, M.H / 2); yard.receiveShadow = true; world.add(yard);
  const drive = new THREE.Mesh(new THREE.PlaneGeometry(7, M.H - M.HH + 20), mat('#a9a2b8')); drive.rotation.x = -Math.PI / 2; drive.position.set(M.front.x, -.01, M.HH + (M.H - M.HH + 20) / 2); drive.receiveShadow = true; world.add(drive);
  // room floors
  M.rooms.forEach(rm => {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(RS + 1, RS + 1), mat(ROOM_COL[rm.type] || '#eee')); f.rotation.x = -Math.PI / 2; f.position.set(rm.x0 + RS / 2, 0, rm.z0 + RS / 2); f.receiveShadow = true; world.add(f);
    if (rm.type === 'vault') { const s = new THREE.Mesh(new THREE.RingGeometry(1.6, 2, 32), mat('#ffcc00')); s.rotation.x = -Math.PI / 2; s.position.set(rm.x0 + RS / 2, .01, rm.z0 + RS / 2); world.add(s); }
  });
  // walls: one instanced mesh
  let nWall = 0; for (let i = 0; i < M.W * M.HH; i++) if (M.g[i] === 1) nWall++;
  const wallGeo = new THREE.BoxGeometry(1, 1.5, 1);
  const walls = new THREE.InstancedMesh(wallGeo, flat('#f7efe2'), nWall);
  const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.02, .12, 1.02), flat('#8b6bb8'), nWall);
  walls.castShadow = walls.receiveShadow = true;
  const m4 = new THREE.Matrix4(); let wi = 0;
  for (let z = 0; z < M.HH; z++) for (let x = 0; x < M.W; x++) if (M.g[z * M.W + x] === 1) { m4.makeTranslation(x + .5, .75, z + .5); walls.setMatrixAt(wi, m4); m4.makeTranslation(x + .5, 1.56, z + .5); caps.setMatrixAt(wi, m4); wi++; }
  world.add(walls, caps);
  // furniture
  const PCOL = { table: '#a0673d', sofa: '#e76f51', shelf: '#6d4c41', crate: '#c9a227', plant: '#2a9d8f' };
  M.props.forEach(p => {
    const g = new THREE.Group(); g.position.set(p.x + p.w / 2, 0, p.z + p.d / 2);
    if (p.kind === 'plant') { const pot = box(.6, .5, .6, '#c26a3d'); pot.position.y = .25; const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(.55, 0), flat('#3fbf6f')); leaf.position.y = .95; leaf.castShadow = true; g.add(pot, leaf); }
    else if (p.kind === 'shelf') { const b = box(p.w * .95, 1.3, p.d * .95, PCOL.shelf); b.position.y = .65; g.add(b); for (let i = 0; i < 4; i++) { const bk = box(.15, .35, .2, ['#ff6b6b', '#4ecdc4', '#ffe66d', '#a29bfe'][i]); bk.position.set(-p.w * .3 + i * .2, 1.1, p.d * .48); g.add(bk); } }
    else if (p.kind === 'sofa') { const b = box(p.w * .95, .45, p.d * .95, PCOL.sofa); b.position.y = .25; const back = box(p.w * .95, .5, .25, '#d65a40'); back.position.set(0, .65, -p.d * .4); g.add(b, back); }
    else { const b = box(p.w * .9, p.kind === 'crate' ? .8 : .7, p.d * .9, PCOL[p.kind]); b.position.y = p.kind === 'crate' ? .4 : .35; g.add(b); }
    world.add(g);
  });
  // loot
  M.loot.forEach(l => {
    const g = new THREE.Group(); g.position.set(l.x, 0, l.z);
    const c = LOOT_COL[l.t];
    let m;
    if (l.t === 'cash') { m = box(.5, .25, .35, c); }
    else if (l.t === 'vase') { m = new THREE.Mesh(new THREE.CylinderGeometry(.18, .28, .6, 8), flat(c)); }
    else if (l.t === 'gem') { m = new THREE.Mesh(new THREE.OctahedronGeometry(.25, 0), flat(c)); const cs = new THREE.Mesh(new THREE.BoxGeometry(.7, .7, .7), new THREE.MeshLambertMaterial({ color: '#bfefff', transparent: true, opacity: .35 })); cs.position.y = .65; cs.name = 'case'; const ped = box(.7, .3, .7, '#ddd'); ped.position.y = .15; g.add(cs, ped); }
    else if (l.t === 'painting') { m = box(.9, .7, .06, c); m.rotation.x = -.25; const fr = box(1.04, .84, .04, '#8d6e63'); fr.position.set(0, .7, -.04); fr.rotation.x = -.25; [-.35, .35].forEach(x => { const leg = box(.06, 1, .06, '#6d4c41'); leg.position.set(x, .45, .1); leg.rotation.x = -.2; g.add(leg); }); g.add(fr); }
    else if (l.t === 'gold') { m = box(.55, .22, .3, c); }
    else { m = new THREE.Mesh(new THREE.CylinderGeometry(.22, .12, .45, 8), flat(c)); }
    m.castShadow = true; m.position.y = l.t === 'gem' ? .65 : l.t === 'painting' ? .7 : .45; m.name = 'item'; if (l.t === 'painting') m.userData.still = 1;
    const ring = new THREE.Mesh(new THREE.RingGeometry(.42, .52, 24), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .7 })); ring.rotation.x = -Math.PI / 2; ring.position.y = .02;
    g.add(m, ring); world.add(g); dyn.loot[l.id] = g;
  });
  // safes
  M.safes.forEach(s => {
    const g = new THREE.Group(); g.position.set(s.x, 0, s.z);
    const b = box(.95, 1.1, .95, '#4a4e69'); b.position.y = .55;
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, .08, 12), flat('#ffcc00')); dial.rotation.x = Math.PI / 2; dial.position.set(0, .65, .5);
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.8, .26), new THREE.MeshBasicMaterial({ color: '#7ae582', depthTest: false })); bar.position.set(0, 1.7, 0); bar.name = 'bar'; bar.visible = false; bar.renderOrder = 11;
    const lock = makeLabel('🔐 2 thieves', '#ffc93c', 36); lock.position.set(0, 2.1, 0); lock.name = 'lock';
    g.add(b, dial, bar, lock); world.add(g); dyn.safes[s.id] = g;
  });
  // lasers
  M.lasers.forEach(L => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(L.vert ? .06 : 2.1, .06, L.vert ? 2.1 : .06), new THREE.MeshBasicMaterial({ color: '#ff1f4b' }));
    beam.position.set(L.x, .55, L.z);
    const beam2 = beam.clone(); beam2.position.y = .95;
    const posts = [-1, 1].map(s => { const p = box(.18, 1.2, .18, '#333'); p.position.set(L.x + (L.vert ? 0 : s * 1.1), .6, L.z + (L.vert ? s * 1.1 : 0)); return p; });
    world.add(beam, beam2, ...posts); dyn.lasers.push({ L, beams: [beam, beam2] });
  });
  // van
  const van = new THREE.Group(); van.position.set(M.van.x, 0, M.van.z + .4);
  const body = box(2.2, 1.5, 3.4, '#f4f1de'); body.position.y = 1.05;
  const cab = box(2.2, 1.1, 1.2, '#e07a5f'); cab.position.set(0, .85, 2.2);
  const stripe = box(2.24, .25, 3.42, '#3d405b'); stripe.position.y = 1.2;
  van.add(body, cab, stripe);
  [[-1.1, 1.2], [1.1, 1.2], [-1.1, -1.1], [1.1, -1.1]].forEach(([x, z]) => { const w = new THREE.Mesh(new THREE.CylinderGeometry(.38, .38, .3, 12), flat('#222')); w.rotation.z = Math.PI / 2; w.position.set(x, .38, z); van.add(w); });
  van.rotation.y = Math.PI; world.add(van);
  const zone = new THREE.Mesh(new THREE.PlaneGeometry(M.van.w + 1.2, M.van.d + 1.8), new THREE.MeshBasicMaterial({ color: '#ffc93c', transparent: true, opacity: .35 })); zone.rotation.x = -Math.PI / 2; zone.position.set(M.van.x, .02, M.van.z); world.add(zone);
  // coins
  dyn.coins = new THREE.InstancedMesh(new THREE.CylinderGeometry(.16, .16, .06, 10), flat('#ffd23f'), 400); dyn.coins.count = 0; world.add(dyn.coins);
  // guards
  for (let i = 0; i < 8; i++) {
    const g = new THREE.Group();
    const bodyM = new THREE.Mesh(new THREE.CapsuleGeometry(.3, .5, 4, 8), flat('#2b4c9b')); bodyM.position.y = .6; bodyM.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(.24, 10, 8), flat('#ffd7b5')); head.position.y = 1.25;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.26, .26, .14, 10), flat('#1b2d5c')); cap.position.y = 1.42;
    const brim = box(.3, .04, .2, '#1b2d5c'); brim.position.set(.22, 1.37, 0);
    const cone = new THREE.Mesh(new THREE.CircleGeometry(T.viewRange, 20, -T.viewHalf, T.viewHalf * 2), new THREE.MeshBasicMaterial({ color: '#fff27a', transparent: true, opacity: .28, depthWrite: false }));
    cone.rotation.x = -Math.PI / 2; cone.position.y = .03; cone.name = 'cone';
    const mark = makeLabel('!', '#ff5d73', 64); mark.position.y = 2.1; mark.name = 'mark'; mark.visible = false;
    const huh = makeLabel('?', '#ffb347', 64); huh.position.y = 2.1; huh.name = 'huh'; huh.visible = false;
    g.add(bodyM, head, cap, brim, cone, mark, huh); g.visible = false; world.add(g); dyn.guards.push(g);
  }
}
function thiefMesh(id) {
  const g = new THREE.Group();
  const c = colOf(id);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.32, .45, 4, 10), flat(c)); body.position.y = .62; body.castShadow = true;
  const mask = new THREE.Mesh(new THREE.CylinderGeometry(.335, .335, .14, 14), flat('#222')); mask.position.y = .86;
  const eyes = [-.11, .11].map(s => { const e = new THREE.Mesh(new THREE.SphereGeometry(.06, 8, 6), mat('#fff')); e.position.set(.29, .87, s); return e; });
  const beanie = new THREE.Mesh(new THREE.SphereGeometry(.3, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), flat('#222')); beanie.position.y = 1.02;
  const sack = new THREE.Mesh(new THREE.IcosahedronGeometry(.28, 0), flat('#d4a373')); sack.position.set(-.35, .75, 0); sack.name = 'sack'; sack.castShadow = true;
  const sym = makeLabel('$', '#6b4f2a', 48); sym.position.set(-.36, .78, 0); sym.scale.set(.25, .25, 1); sym.name = 'sym';
  const body2 = new THREE.Group(); body2.name = 'b'; body2.add(body, mask, ...eyes, beanie, sack, sym);
  const lab = makeLabel(nameOf(id), c, 40); lab.position.y = 1.8; lab.name = 'lab';
  const stars = makeLabel('✦ ✦', '#ffe66d', 40); stars.position.y = 1.4; stars.name = 'stars'; stars.visible = false;
  const noise = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .5, depthWrite: false })); noise.rotation.x = -Math.PI / 2; noise.position.y = .05; noise.name = 'noise'; noise.visible = false;
  g.add(body2, lab, stars, noise);
  world.add(g);
  return g;
}
function makeLabel(text, color, size) {
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  ctx.font = `800 ${size}px Nunito, sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + 24; cv.width = w; cv.height = size + 20;
  ctx.font = `800 ${size}px Nunito, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 8; ctx.strokeStyle = '#1d2440'; ctx.strokeText(text, w / 2, cv.height / 2); ctx.fillStyle = color; ctx.fillText(text, w / 2, cv.height / 2);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sp.scale.set(w / cv.height * .5, .5, 1); sp.renderOrder = 10;
  return sp;
}
const particles = [];
function burst(x, z, c) {
  if (!world) return;
  for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(new THREE.TetrahedronGeometry(.08), new THREE.MeshBasicMaterial({ color: c })); m.position.set(x, .7, z); world.add(m); particles.push({ m, v: new THREE.Vector3((Math.random() - .5) * 4, 2 + Math.random() * 3, (Math.random() - .5) * 4), t: 0 }); }
}

/* ============ main loop ============ */
let lastFrame = performance.now(), sendAcc = 0, camPos = new THREE.Vector3(), hostHeart = 0;
const remote = {}; // smoothed remote positions
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - lastFrame) / 1000); lastFrame = now;
  resize();
  if (!M || !world || !G || (G.phase !== 'heist' && G.phase !== 'intro' && G.phase !== 'tally')) return;
  const playing = G.phase === 'heist' && W;
  const mine = W?.pl?.[uid()];
  const stunned = mine && mine.x > 0;
  // my movement
  if (playing && !stunned) {
    let dx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0), dz = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
    let sp = keys.shift ? 1 : 0;
    if (touchVec) { dx = touchVec.dx; dz = touchVec.dz; sp = touchVec.sp ? 1 : 0; }
    const safe = nearestSafe();
    const fakeH = { clock: 0, pl: { [uid()]: { w: mine?.w || 0, bust: 0 } } };
    moveThief(M, fakeH, me, uid(), { dx, dz, sp, hold: eDown && safe ? safe.id : null }, dt);
    if (vel.x || vel.z) { const p = { x: me.x, z: me.z }; import_move(p, vel.x * dt, vel.z * dt); me.x = p.x; me.z = p.z; vel.x *= Math.pow(.02, dt); vel.z *= Math.pow(.02, dt); if (Math.hypot(vel.x, vel.z) < .05) vel.x = vel.z = 0; }
  } else { me.mv = 0; me.hold = null; }
  // send my position ~12x a second
  sendAcc += dt;
  if (playing && sendAcc > .083) { sendAcc = 0; S.set(`rooms/${code}/pub/pos/${uid()}`, { x: +me.x.toFixed(2), z: +me.z.toFixed(2), a: +me.a.toFixed(2), mv: me.mv, sp: me.sp, hold: me.hold || null }); }
  // thieves
  const clock = W ? W.c + (G.phase === 'heist' ? (now - lastWAt) / 1000 : 0) : 0;
  (G.ids || []).forEach(id => {
    const g = dyn.thieves[id] ||= thiefMesh(id);
    let p;
    if (id === uid()) p = me;
    else {
      const src = W?.bp?.[id] || posAll[id]; if (!src) { g.visible = false; return; }
      const r0 = remote[id] ||= { x: src.x, z: src.z, a: src.a || 0 };
      const k = 1 - Math.pow(.0005, dt); r0.x += (src.x - r0.x) * k; r0.z += (src.z - r0.z) * k;
      let da = (src.a || 0) - r0.a; da = Math.atan2(Math.sin(da), Math.cos(da)); r0.a += da * k; r0.mv = src.mv;
      p = r0;
    }
    g.visible = true;
    const st = W?.pl?.[id], down = st && st.x > 0;
    g.position.set(p.x, 0, p.z);
    const b = g.getObjectByName('b');
    b.rotation.y = -p.a;
    const t = now / 1000 + id.length;
    b.position.y = p.mv && !down ? Math.abs(Math.sin(t * 12)) * .12 : 0;
    b.rotation.z = down ? Math.PI / 2 : (p.mv ? Math.sin(t * 12) * .08 : 0);
    g.getObjectByName('stars').visible = !!down;
    const nz = g.getObjectByName('noise'), loud = p.mv && (id === uid() ? me.sp : (W?.bp?.[id]?.sp || posAll[id]?.sp)) && !down && !inYard(M, p);
    nz.visible = !!loud; if (loud) { const ph = (now / 600) % 1; nz.scale.setScalar(.3 + ph * T.sprintNoise); nz.material.opacity = .55 * (1 - ph); }
    const bag = st?.b || 0, sz = bag ? .9 + Math.min(1.6, bag / 600) : 0;
    const sack = b.getObjectByName('sack'); sack.visible = bag > 0; sack.scale.setScalar(sz || 1);
    b.getObjectByName('sym').visible = bag > 0;
  });
  // guards
  (W?.gu || []).forEach((gd, i) => {
    const g = dyn.guards[i]; if (!g) return;
    g.visible = true;
    const k = 1 - Math.pow(.0005, dt);
    if (!g.userData.init) { g.position.set(gd[0], 0, gd[1]); g.userData.init = 1; g.userData.a = gd[2]; }
    g.position.x += (gd[0] - g.position.x) * k; g.position.z += (gd[1] - g.position.z) * k;
    let da = gd[2] - g.userData.a; da = Math.atan2(Math.sin(da), Math.cos(da)); g.userData.a += da * k;
    g.rotation.y = -g.userData.a;
    const cone = g.getObjectByName('cone'); cone.visible = !gd[4];
    cone.material.color.set(gd[3] === 2 ? '#ff4d6d' : gd[3] === 1 ? '#ffb347' : '#fff27a');
    cone.material.opacity = gd[3] === 2 ? .35 : .26;
    g.getObjectByName('mark').visible = gd[3] === 2; g.getObjectByName('huh').visible = gd[3] === 1;
  });
  // loot + safes + lasers + coins
  if (W) {
    const tk = new Set(W.tk || []), cs = new Set(W.cs || []);
    for (const [id, g] of Object.entries(dyn.loot)) {
      g.visible = !tk.has(id);
      const it = g.getObjectByName('item'); if (it && !it.userData.still) { it.rotation.y = now / 700; }
      const cse = g.getObjectByName('case'); if (cse) cse.visible = !cs.has(id);
    }
    for (const [id, g] of Object.entries(dyn.safes)) {
      const s = W.sf?.[id] || [0, 0, 0], bar = g.getObjectByName('bar');
      bar.visible = s[0] > 0 && !s[1]; bar.scale.x = Math.max(.01, s[0]); bar.quaternion.copy(camera.quaternion);
      g.children[0].material.color.set(s[1] ? '#22223b' : '#4a4e69'); g.getObjectByName('lock').visible = !s[1];
    }
    dyn.lasers.forEach(({ L, beams }) => { const on = laserOn(L, clock); beams.forEach(b => { b.visible = on; }); });
    const co = W.co || []; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    dyn.coins.count = Math.min(400, co.length);
    co.slice(0, 400).forEach((c, i) => { e.set(Math.PI / 2, 0, now / 300 + i); q.setFromEuler(e); m4.compose(new THREE.Vector3(c[1], .25 + Math.sin(now / 250 + i) * .05, c[2]), q, new THREE.Vector3(1, 1, 1)); dyn.coins.setMatrixAt(i, m4); });
    dyn.coins.instanceMatrix.needsUpdate = true;
  }
  for (let i = particles.length - 1; i >= 0; i--) { const p = particles[i]; p.t += dt; p.v.y -= 9 * dt; p.m.position.addScaledVector(p.v, dt); if (p.t > 1.2) { world.remove(p.m); particles.splice(i, 1); } }
  // camera follows me
  const target = new THREE.Vector3(me.x, 0, me.z);
  const want = target.clone().add(new THREE.Vector3(0, 15.5, 9.5));
  if (camPos.lengthSq() === 0) camPos.copy(want);
  camPos.lerp(want, 1 - Math.pow(.002, dt));
  if (shakeT > 0) { shakeT -= dt; camPos.x += (Math.random() - .5) * .4; camPos.z += (Math.random() - .5) * .4; }
  camera.position.copy(camPos); camera.lookAt(camPos.x, 0, camPos.z - 9.5);
  sun.position.set(me.x + 6, 14, me.z + 4); sun.target.position.set(me.x, 0, me.z);
  renderer.render(scene, camera);
  hud(clock, now);
  if (isHost() && performance.now() - hostHeart > 1000) { hostHeart = performance.now(); hostLoop(); }
}
function import_move(p, dx, dz) { moveCircle(M, p, dx, dz); }
let shakeT = 0;
function shake() { shakeT = .35; }
function resize() {
  const w = innerWidth, h = innerHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
}

/* ============ HUD ============ */
let feedItems = [];
function feed(html) { feedItems.push({ html, t: performance.now() }); feedItems = feedItems.slice(-5); drawFeed(); }
function drawFeed() { const el = $('#feed'); if (el) el.innerHTML = feedItems.filter(f => performance.now() - f.t < 7000).map(f => `<div class="fi">${f.html}</div>`).join(''); }
function pop(text, color) { const d = document.createElement('div'); d.className = 'popup'; d.textContent = text; d.style.color = color; document.body.appendChild(d); setTimeout(() => d.remove(), 1300); }
let hudKey = '';
function hud(clock, now) {
  const el = $('#hud'); if (!el) return;
  if (G.phase === 'intro') {
    const s = Math.max(0, Math.ceil((G.startAt - S.now()) / 1000));
    el.innerHTML = `<div class="intro"><div class="hn">Heist ${G.heist} of ${T.heists}</div><div class="cd">${s || 'GO!'}</div><div class="tipline">Grab loot, crack the vault with a friend, and get back to the <b>van</b> before it leaves.</div></div>`;
    return;
  }
  if (G.phase !== 'heist' || !W) { el.innerHTML = ''; return; }
  const mine = W.pl?.[uid()] || {};
  const t = Math.max(0, Math.ceil(W.t - (now - lastWAt) / 1000));
  const l = nearestLoot(), s = nearestSafe(), atVan = inVan(M, me);
  let prompt = '';
  if (mine.x > 0) prompt = `<span class="red">Busted! Back to the van in ${Math.ceil(mine.x)}…</span>`;
  else if (l) { const d = LOOT[l.t], cased = d.cased && !(W.cs || []).includes(l.id); prompt = `<kbd>E</kbd> ${cased ? 'Smash the case (loud!)' : `Grab ${d.name} <b>${money(lootValue(l.t, G.heist))}</b>`}`; }
  else if (s) { const sf = W.sf?.[s.id] || [0, 0, 0]; prompt = sf[2] >= 2 ? `<b class="grn">Cracking… keep holding E!</b>` : `<kbd>E</kbd> hold with a friend to crack the safe`; }
  else if (atVan) prompt = mine.b ? '' : `<kbd>H</kbd> honk (makes the guards come running)`;
  const sh = mine.cd > 0 ? `<span class="mute">shove ${Math.ceil(mine.cd)}s</span>` : `<kbd>F</kbd> shove`;
  const board = (G.ids || []).map(id => ({ id, v: (G.totals?.[id] || 0) + (W.pl?.[id]?.bk || 0), bag: W.pl?.[id]?.b || 0 })).sort((a, b) => b.v - a.v);
  const key = [hostGone(), t, W.al, mine.b, mine.bk, mine.x > 0, prompt, sh, board.map(b => b.v + ':' + b.bag).join()].join('|');
  if (key === hudKey) { drawFeed(); return; }
  hudKey = key;
  el.innerHTML = `
    <div class="timer ${t <= 20 ? 'low' : ''} ${W.al ? 'alarm' : ''}">${W.al ? '🚨 ' : ''}${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}<small>${t <= 20 ? 'VAN IS LEAVING' : 'heist ' + G.heist + '/' + T.heists}</small></div>
    <div class="board">${board.map(b => `<div class="br"><span class="dot" style="background:${colOf(b.id)}"></span><span class="bn">${esc(nameOf(b.id))}</span><b>${money(b.v)}</b>${b.bag ? `<span class="bag">💰${money(b.bag)}</span>` : ''}</div>`).join('')}</div>
    <div class="me"><div class="bagbox"><span class="ico">💰</span><div><b>${money(mine.b || 0)}</b><small>in your bag${mine.w > 3 ? ' · heavy!' : ''}</small></div></div>
      <div class="prompt">${prompt}</div><div class="keys">${sh} · <kbd>Shift</kbd> sprint (noisy)</div></div>
    <div id="feed" class="feed"></div>
    <canvas id="mini" width="180" height="180"></canvas>${TAKE()}${TOUCH ? `<div class="tbtns"><button id="tgrab">✋ GRAB</button><button id="tshove">👊 SHOVE</button></div>` : ''}`;
  drawFeed(); drawMini();
}
function drawMini() {
  const c = $('#mini'); if (!c || !M) return;
  const x = c.getContext('2d'), sc = Math.min(180 / M.W, 180 / M.H);
  x.clearRect(0, 0, 180, 180); x.fillStyle = '#0008'; x.fillRect(0, 0, 180, 180);
  for (let z = 0; z < M.H; z++) for (let i = 0; i < M.W; i++) { const v = M.g[z * M.W + i]; if (v === 1) { x.fillStyle = '#f7efe2'; x.fillRect(i * sc, z * sc, sc, sc); } }
  x.fillStyle = '#ffc93c'; x.fillRect((M.van.x - 1.5) * sc, (M.van.z - 1) * sc, 3 * sc, 2 * sc);
  M.safes.forEach(s => { if (!W?.sf?.[s.id]?.[1]) { x.fillStyle = '#ffcc00'; x.beginPath(); x.arc(s.x * sc, s.z * sc, 3, 0, 7); x.fill(); } });
  (G.ids || []).forEach(id => { const p = id === uid() ? me : (W?.bp?.[id] || posAll[id]); if (!p) return; x.fillStyle = colOf(id); x.beginPath(); x.arc(p.x * sc, p.z * sc, id === uid() ? 4 : 3, 0, 7); x.fill(); });
}

/* ============ menus (HTML) ============ */
function renderUI() {
  $('#hdr').innerHTML = `${code ? `<span class="code" title="Room code">${esc(code)}</span>` : ''}<button class="ghost" id="mute">${isMuted() ? '🔇' : '🔊'}</button>${code ? `<button class="ghost" id="leave">Leave</button>` : `<a class="lnk" href="../guides/smash-grab.html">How to play</a>`}`;
  const ov = $('#overlay');
  const inGame = G && (G.phase === 'intro' || G.phase === 'heist');
  document.body.classList.toggle('ingame', !!(code && G && G.phase !== 'lobby'));
  if (!code) ov.innerHTML = homeView();
  else if (!loaded) ov.innerHTML = `<div class="panel narrow">Joining ${esc(code)}…</div>`;
  else if (!G) ov.innerHTML = `<div class="panel narrow"><h2>That room is gone.</h2><button id="leave2">Back</button></div>`;
  else if (G.phase === 'lobby') ov.innerHTML = players.find(p => p.id === uid()) ? lobbyView() : joinHereView();
  else if (!(G.ids || []).includes(uid())) ov.innerHTML = `<div class="panel narrow"><h2>A heist is under way.</h2><p class="mute">You can join the next one.</p><button id="leave2">Back</button></div>`;
  else if (inGame) ov.innerHTML = '';
  else if (G.phase === 'tally') ov.innerHTML = tallyView();
  else if (G.phase === 'over') ov.innerHTML = overView();
  ov.style.display = ov.innerHTML ? '' : 'none';
}
function homeView() {
  return `<div class="home"><div class="homecard">
    <h1>Smash<span class="amp">&amp;</span>Grab</h1>
    <p class="lead">Rob a mansion with your friends. Crack the vault together, shove each other for the loot, and don't get left behind when the van leaves.</p>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}
    <div class="stack"><input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('sg_name') || ls.get('tt_name') || '')}" autocomplete="off">
      <button class="go" id="create">Plan a heist</button>
      <div class="row"><input id="cd" maxlength="4" placeholder="CODE" autocomplete="off"><button id="join">Join</button></div>
      ${S.mode === 'local' ? `<p class="mute">Test mode: open more tabs or add bots in the lobby.</p>` : ''}</div></div></div>`;
}
function joinHereView() {
  return `<div class="panel narrow stack"><h2>Join the crew in ${esc(code)}</h2><input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('sg_name') || '')}"><button class="go" id="joinhere">Join</button></div>`;
}
const CONTROLS = `<div class="ctrl"><div><kbd>W A S D</kbd> move</div><div><kbd>Shift</kbd> sprint (guards hear it)</div><div><kbd>E</kbd> grab · hold at a safe with a friend</div><div><kbd>F</kbd> shove (they drop loot)</div><div><kbd>H</kbd> honk at the van</div></div>`;
function lobbyView() {
  const n = Math.min(6, players.length);
  return `<div class="panel lobby stack"><div class="row between"><div><h2>The crew</h2><p class="mute">Room code <b class="ink">${esc(code)}</b>. 2–6 thieves; bots can fill in.</p></div></div>
    <div class="crew">${players.map((p, k) => `<div class="cm ${k >= 6 ? 'extra' : ''}"><span class="bean" style="--c:${COLORS[k % COLORS.length]}"></span><b>${esc(p.name)}</b>${p.bot ? '<i class="tag">bot</i>' : p.id === G.hostId ? '<i class="tag">host</i>' : ''}${p.bot && isHost() ? `<button class="ghost x" data-kick="${p.id}">✕</button>` : ''}</div>`).join('')}
      ${isHost() && players.length < 6 ? `<button class="cm add" id="addbot">+ Add a bot</button>` : ''}</div>
    <div class="rules"><div class="rc"><span>💰</span><b>Grab loot</b><small>Bigger bag, slower thief.</small></div><div class="rc"><span>🔐</span><b>Crack the vault</b><small>Two thieves hold E at the safe. Then it's every thief for themselves.</small></div><div class="rc"><span>🔦</span><b>Dodge guards</b><small>Caught? You drop your whole bag.</small></div><div class="rc"><span>🚐</span><b>Bank at the van</b><small>When the clock hits 0, anyone not at the van loses their bag.</small></div></div>
    ${CONTROLS}
    <div class="row between"><span class="mute">3 heists · ${HEIST_LEN >= 60 ? Math.round(HEIST_LEN / 6) / 10 + " min" : HEIST_LEN + "s"} each · most money wins</span>${isHost() ? `<button class="go" id="begin" ${n >= 2 ? '' : 'disabled'}>${n >= 2 ? 'Start the heist' : 'Need 2+ thieves'}</button>` : `<span class="mute">Waiting for ${esc(nameOf(G.hostId))}…</span>`}</div></div>`;
}
function tallyView() {
  const L = G.last || {};
  const rows = (G.ids || []).map(id => ({ id, ...L[id], tot: G.totals?.[id] || 0 })).sort((a, b) => b.tot - a.tot);
  return `<div class="panel tally stack"><h2>Heist ${G.heist} done</h2>
    <div class="tl">${rows.map((r, i) => `<div class="tr" style="animation-delay:${i * 120}ms"><span class="bean" style="--c:${colOf(r.id)}"></span><b>${esc(nameOf(r.id))}</b>
      <span class="gain">+${money(r.bank || 0)}</span>${r.lost ? `<span class="lost">left ${money(r.lost)} behind</span>` : ''}${r.busts ? `<span class="mute">🚨×${r.busts}</span>` : ''}<span class="tot">${money(r.tot)}</span></div>`).join('')}</div>
    ${TAKE()}${isHost() ? `<div class="row end"><button class="go" id="nextheist">${G.heist >= T.heists ? 'Final results' : 'Next heist'}</button></div>` : `<p class="mute">Waiting for the host…</p>`}</div>`;
}
function overView() {
  const rows = (G.ids || []).map(id => ({ id, tot: G.totals?.[id] || 0 })).sort((a, b) => b.tot - a.tot);
  return `<div class="panel tally stack"><h1 class="win">${esc(nameOf(rows[0].id))} is the kingpin!</h1>
    <div class="podium">${rows.map((r, i) => `<div class="pd p${i}" style="animation-delay:${i * 150}ms">${i === 0 ? '<div class="crown">👑</div>' : ''}<span class="bean big" style="--c:${colOf(r.id)}"></span><b>${esc(nameOf(r.id))}</b><span>${money(r.tot)}</span></div>`).join('')}</div>
    ${isHost() ? `<div class="row end"><button class="go" id="again">Play again</button><button id="tolobby">Lobby</button></div>` : ''}</div>`;
}

addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  unlockAudio();
  const nameIn = () => { const n = ($('#nm')?.value || '').trim().slice(0, 16); if (!n) { errMsg = 'Type your name first.'; renderUI(); return null; } ls.set('sg_name', n); return n; };
  const id = b.id;
  if (id === 'mute') { toggleMute(); renderUI(); }
  else if (id === 'leave' || id === 'leave2') leave();
  else if (id === 'create') { const n = nameIn(); if (n) createRoom(n); }
  else if (id === 'join') { const n = nameIn(), c = ($('#cd').value || '').trim().toUpperCase(); if (n && c.length === 4) joinRoom(c, n); }
  else if (id === 'joinhere') { const n = nameIn(); if (n) S.set(`rooms/${code}/pub/players/${uid()}`, { name: n, joined: S.now() }); }
  else if (id === 'addbot' && isHost()) { const k = players.filter(p => p.bot).length; S.set(`rooms/${code}/pub/players/bot${Math.random().toString(36).slice(2, 7)}`, { name: BOT_NAMES[k % BOT_NAMES.length], joined: S.now(), bot: true }); }
  else if (b.dataset.kick && isHost()) S.remove(`rooms/${code}/pub/players/${b.dataset.kick}`);
  else if ((id === 'begin' || id === 'again') && isHost()) hostBegin();
  else if (id === 'nextheist' && isHost()) hostNextHeist();
  else if (id === 'tolobby' && isHost()) S.update(`rooms/${code}/pub`, { game: { phase: 'lobby', hostId: uid() } });
  else if (id === 'takeover') { S.set(`rooms/${code}/pub/game/hostId`, uid()); }
  else if (id === 'tgrab') tryGrab();
  else if (id === 'tshove') act('shove');
});

/* ============ boot ============ */
(async () => {
  document.body.prepend(canvas);
  try { S = await makeStore('sg'); } catch (e) { $('#overlay').innerHTML = `<p class="err">Could not connect: ${esc(e?.message || e)}</p>`; return; }
  window.SG = { act, get G() { return G; }, get W() { return W; }, get H() { return H; }, get M() { return M; }, get me() { return me; }, S, T, keys };
  const rc = (Q.get('room') || '').toUpperCase();
  if (/^[A-Z]{4}$/.test(rc)) enter(rc); else renderUI();
  requestAnimationFrame(frame);
  setInterval(() => { if (code && G && (G.ids || []).includes(uid())) S.set(`rooms/${code}/pub/seen/${uid()}`, S.now()); if (G?.phase === 'tally' || G?.phase === 'intro') renderUI(); }, 4000);
})();
