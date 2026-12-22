import { makeStore, newRoomCode, esc, shuffle, ls, Q, sfx, unlockAudio, isMuted, toggleMute } from '../kit/party.js';
import { N, ROUNDS, PTS, PIECES, DIE_A, DIE_B, WILD, GOALS, sidesOf, groupsOf, termAt, nb, makeCity, canPlace, legalRots, roadworksOk, analyze, goalMet, goalProgress, goalPoints, hasTrack } from './logic.js';

// ---------- settings ----------
const FAST = Q.has('fast');
const T = FAST ? { rw: 6, roll: 1.2 } : { rw: 25, roll: 2.2 };
const buildTime = g => FAST ? 12 : (g?.cfg?.bt || 60);
const SPECIALS = [
  { id: 'hub', n: 'Hub', t: 'Tram and metro, all four ways' },
  { id: 'wild', n: 'Any piece', t: 'An extra piece of your choice' },
  { id: 'dozer', n: 'Clear', t: 'Bulldoze one roadworks square off your map' },
];
const SEAT_COLORS = ['#d9a441', '#6fb0a6', '#cf6f5f', '#9a92d8', '#86b06f', '#d38fb6'];
const MARK_NAME = { stadium: 'Stadium', market: 'Market', park: 'Park', museum: 'Museum' };
const goalOf = id => GOALS.find(g => g.id === id);

const $ = s => document.querySelector(s);
let S, code = null, pub = null, G = null, players = [], unsub = [], errMsg = '', loaded = false;
const lastK = {};
let myK = 0, lastSeen = {}, enteredAt = 0, toast = null, hl = null, overAnim = null;
const HOST_GONE = 12000;
// my board for this game: { g, cells: { c12: { p, r, rd, d, q } }, sp: { hub: round }, dz: { workKey: 1 } }
let myB = null, myGid = null, stack = [];
let sel = null, rot = 0, hover = -1, drag = null, wildOpen = false, rollPending = false;

// ---------- derived ----------
const me = () => S.uid;
const isHost = () => G && G.hostId === me();
const arr = v => Array.isArray(v) ? v : (v ? Object.values(v) : []);
const P = id => players.find(p => p.id === id);
const nameOf = id => P(id)?.name || G?.names?.[id] || '?';
const orderOf = g => arr(g?.order);
const left = () => Math.max(0, Math.ceil(((G?.deadline || 0) - S.now()) / 1000));
const colorOf = id => SEAT_COLORS[Math.max(0, orderOf(G).indexOf(id)) % SEAT_COLORS.length];
const role = () => !G || !orderOf(G).includes(me()) ? 'watch' : 'play';
// Roadworks go to the next player for the first half of the game, then the other way.
const rwTarget = (g, id) => { const o = orderOf(g), i = o.indexOf(id), n = o.length; return o[(i + (g.r < 3 ? 1 : n - 1)) % n]; };
const rwFrom = (g, id) => orderOf(g).find(x => rwTarget(g, x) === id);
const freshB = g => ({ g: g.gid, cells: {}, sp: {}, dz: {} });

// A player's whole map: their own pieces plus roadworks that neighbours dropped on it.
function compose(b, g, id) {
  const out = {};
  Object.entries(b?.cells || {}).forEach(([k, v]) => { out[+k.slice(1)] = v; });
  arr(g?.works).forEach(w => { if (w.to === id && !b?.dz?.[w.k] && !out[w.cell]) out[w.cell] = { p: 'rb', r: 0, rw: 1, k: w.k, from: w.from }; });
  return out;
}
const boardB = id => id === me() && myB && G?.phase === 'build' ? myB : (pub?.b?.[id]?.g === G?.gid ? pub.b[id] : null);
const boardOf = id => compose(boardB(id), G, id);
function scoreOf(id, board = boardOf(id)) {
  const A = analyze(G.city, board), goal = goalPoints(arr(G.goals).map(x => ({ ...x, w1: arr(x.w1), w2: arr(x.w2) })), id);
  return { A, ...A.pts, goal, total: A.pts.base + goal };
}

// ---------- actions ----------
function act(a, extra = {}) {
  unlockAudio();
  myK = Math.max(myK + 1, Date.now());
  return S.set(`rooms/${code}/pub/act/${me()}`, { k: myK, a, ...extra });
}
let wq = Promise.resolve();
const hostWrite = upd => (wq = wq.then(() => S.update(`rooms/${code}/pub`, upd)).catch(e => { errMsg = 'Could not save: ' + (e?.message || e); render(); }));
const setGame = (g, extra = {}) => { G = g; return hostWrite({ game: g, ...extra }); };
const dl = s => ({ deadline: S.now() + s * 1000, span: s });
const roll = () => [0, 1, 2].map(() => DIE_A[Math.floor(Math.random() * 6)]).concat([DIE_B[Math.floor(Math.random() * 6)]]);

function begin(g) {
  const ids = shuffle(players.map(p => p.id)).slice(0, 6);
  if (ids.length < 2) return;
  const city = makeCity(Math.floor(Math.random() * 2 ** 31));
  setGame({
    phase: 'build', hostId: g.hostId, cfg: g.cfg || {}, order: ids, names: Object.fromEntries(players.map(p => [p.id, p.name])),
    r: 0, dice: roll(), city, goals: city.goals.map(id => ({ id })), works: [], gid: Math.random().toString(36).slice(2, 8),
    ...dl(buildTime(g) + T.roll),
  }, { b: null, done: null, rw: null });
}
// After each build: award goals, then roadworks (or the end).
function endBuild(g) {
  const ids = orderOf(g);
  const boards = Object.fromEntries(ids.map(id => [id, compose(pub?.b?.[id]?.g === g.gid ? pub.b[id] : null, g, id)]));
  const An = Object.fromEntries(ids.map(id => [id, analyze(g.city, boards[id])]));
  const goals = arr(g.goals).map(x => {
    const w1 = arr(x.w1), w2 = arr(x.w2);
    const met = ids.filter(id => !w1.includes(id) && !w2.includes(id) && goalMet(x.id, g.city, boards[id], An[id]));
    if (!met.length || w2.length) return { ...x, w1, w2 };
    if (!w1.length) return { ...x, w1: met, r1: g.r };
    if (x.r1 !== g.r) return { ...x, w1, w2: met, r2: g.r };
    return { ...x, w1, w2 };
  });
  const ng = { ...g, goals };
  if (g.r >= ROUNDS - 1) {
    const final = Object.fromEntries(ids.map(id => { const p = An[id].pts, gp = goalPoints(goals, id); return [id, { station: p.station, mark: p.mark, line: p.line, dead: p.dead, goal: gp, total: p.base + gp }]; }));
    setGame({ ...ng, phase: 'over', final, deadline: 0 });
  } else setGame({ ...ng, phase: 'rw', ...dl(T.rw) }, { rw: null });
}
function endRoadworks(g) {
  const ids = orderOf(g), works = arr(g.works).slice();
  ids.forEach(from => {
    const to = rwTarget(g, from), board = compose(pub?.b?.[to]?.g === g.gid ? pub.b[to] : null, { ...g, works }, to);
    const pick = pub?.rw?.[from];
    let cell = pick && pick.g === g.gid && pick.r === g.r && roadworksOk(g.city, board, pick.cell) ? pick.cell : -1;
    if (cell < 0) {
      const ok = []; for (let c = 0; c < N * N; c++) if (roadworksOk(g.city, board, c)) ok.push(c);
      cell = ok.length ? ok[Math.floor(Math.random() * ok.length)] : -1;
    }
    if (cell >= 0) works.push({ k: `${g.r}_${from}`, from, to, cell, r: g.r });
  });
  setGame({ ...g, works, r: g.r + 1, dice: roll(), phase: 'build', ...dl(buildTime(g) + T.roll) }, { done: null, rw: null });
}

function hostHandle() {
  if (!isHost() || !G) return;
  for (const [uid, A] of Object.entries(pub?.act || {})) {
    if (!A || A.k === lastK[uid]) continue;
    lastK[uid] = A.k;
    const g = G;
    if (uid !== g.hostId) continue;
    if (A.a === 'cfg' && g.phase === 'lobby') setGame({ ...g, cfg: { ...g.cfg, ...A.cfg } });
    else if (A.a === 'begin' && (g.phase === 'lobby' || g.phase === 'over')) begin(g);
    else if (A.a === 'lobby' && g.phase === 'over') setGame({ phase: 'lobby', hostId: g.hostId, cfg: g.cfg || {} });
  }
  hostStep();
}
function hostStep() {
  if (!isHost() || !G) return;
  const g = G, now = S.now(), ids = orderOf(g);
  if (g.phase === 'build') {
    const D = pub?.done || {};
    if (ids.every(id => D[id]?.g === g.gid && D[id]?.r === g.r) || now > g.deadline + 1500) endBuild(g);
  } else if (g.phase === 'rw') {
    const R = pub?.rw || {};
    if (ids.every(id => R[id]?.g === g.gid && R[id]?.r === g.r && R[id]?.ok) || now > g.deadline + 1500) endRoadworks(g);
  }
}

// ---------- rooms ----------
async function createRoom(name) {
  const c = await newRoomCode(S);
  await S.set(`rooms/${c}`, {
    meta: { created: S.now(), game: 'crosstown' },
    pub: { game: { phase: 'lobby', hostId: me(), cfg: {} }, players: { [me()]: { name, joined: S.now() } } },
  });
  enter(c);
}
async function joinRoom(c, name) {
  const m = await S.get(`rooms/${c}/meta`);
  if (!m) { errMsg = `No room called ${c}.`; render(); return; }
  if (m.game !== 'crosstown') { errMsg = `${c} is a room for a different game.`; render(); return; }
  await S.set(`rooms/${c}/pub/players/${me()}`, { name, joined: S.now() });
  enter(c);
}
function enter(c) {
  code = c; loaded = false; errMsg = '';
  const q = new URLSearchParams(location.search); q.set('room', c); history.replaceState(null, '', location.pathname + '?' + q);
  unsub.forEach(u => u()); unsub = [];
  let seeded = false; enteredAt = S.now();
  unsub.push(S.on(`rooms/${c}/pub`, v => {
    pub = v; loaded = true; G = v?.game || null;
    // Commands already in the room when we arrive are old: never replay them (a reloading host would restart the game).
    if (!seeded) { seeded = true; seedActs(); }
    players = Object.entries(v?.players || {}).map(([id, p]) => ({ id, ...p })).sort((a, b) => a.joined - b.joined);
    hostHandle(); react(); render();
  }, e => { errMsg = 'Connection problem: ' + (e?.message || e); render(); }));
  render();
}
function seedActs() { Object.entries(pub?.act || {}).forEach(([u, A]) => { if (A) lastK[u] = A.k; }); }
// Everyone pings every few seconds. If the host has gone quiet, the first live player in seat order takes over the clock.
function beat() { if (code && loaded && P(me())) S.set(`rooms/${code}/pub/hb/${me()}`, S.now()); }
function checkHost() {
  if (!G || !code || isHost() || S.now() - enteredAt < HOST_GONE) return;
  const hb = pub?.hb || {}, alive = id => hb[id] && S.now() - hb[id] < HOST_GONE;
  if (alive(G.hostId)) return;
  const seats = orderOf(G).length ? orderOf(G) : players.map(p => p.id);
  const next = seats.find(alive);
  if (next !== me()) return;
  seedActs();
  S.set(`rooms/${code}/pub/game/hostId`, me());
}
function leave() {
  if (code && G?.phase === 'lobby') S.remove(`rooms/${code}/pub/players/${me()}`);
  unsub.forEach(u => u()); unsub = []; code = null; pub = null; G = null;
  history.replaceState(null, '', location.pathname + (Q.has('local') ? '?local' + (FAST ? '&fast' : '') : ''));
  render();
}

// ---------- local state and sounds ----------
function react() {
  if (!G) return;
  if (G.gid && G.gid !== myGid) {
    myGid = G.gid; stack = []; sel = null;
    const b = pub?.b?.[me()];
    myB = b?.g === G.gid ? { g: b.g, cells: { ...(b.cells || {}) }, sp: { ...(b.sp || {}) }, dz: { ...(b.dz || {}) } } : freshB(G);
  }
  const key = G.phase + G.r;
  if (key !== lastSeen.key) {
    if (G.phase === 'build') { stack = []; sel = null; wildOpen = false; rollPending = true; sfx.skip(); if (G.r === 0) window.scrollTo(0, 0); }
    else if (G.phase === 'rw') { sel = null; sfx.zap(); }
    else if (G.phase === 'over') { sfx.fanfare(); window.scrollTo(0, 0); }
    const g1 = arr(G.goals).filter(x => arr(x.w1).length + arr(x.w2).length).length;
    if (lastSeen.goals != null && g1 > lastSeen.goals) {
      const mine = arr(G.goals).some(x => (arr(x.w1).includes(me()) && x.r1 === G.r - (G.phase === 'build' ? 1 : 0)) || (arr(x.w2).includes(me()) && x.r2 === G.r - (G.phase === 'build' ? 1 : 0)));
      (mine ? sfx.fanfare : sfx.ding)();
      const rr = G.phase === 'build' ? G.r - 1 : G.r;
      const items = [];
      arr(G.goals).forEach(x => {
        if (x.r1 === rr) items.push({ ids: arr(x.w1), pts: PTS.first, n: goalOf(x.id).n });
        if (x.r2 === rr) items.push({ ids: arr(x.w2), pts: PTS.second, n: goalOf(x.id).n });
      });
      if (items.length) {
        toast = { until: Date.now() + 6000, html: items.map(it => `<span class="ti">${it.ids.map(avatar).join('')}<b>+${it.pts}</b>${esc(it.n)}</span>`).join('') };
        setTimeout(render, 6100);
      }
    }
    lastSeen = { key, goals: g1 };
  }
}
const saveB = () => { if (code && myB) S.set(`rooms/${code}/pub/b/${me()}`, myB); };
const unDone = () => { if (pub?.done?.[me()]?.r === G.r) S.remove(`rooms/${code}/pub/done/${me()}`); };

// What is still in my hand this round
const usedDice = () => new Set(Object.values(myB?.cells || {}).filter(c => c.rd === G.r && typeof c.d === 'number').map(c => c.d));
const spUsedNow = () => Object.values(myB?.sp || {}).includes(G.r);
function selPiece() {
  if (!sel) return null;
  if (sel.kind === 'die') return G.dice[sel.i];
  if (sel.kind === 'hub') return 'hub';
  if (sel.kind === 'wild') return sel.p || null;
  return null;
}
function trayLeft() {
  const used = usedDice();
  return arr(G.dice).map((p, i) => ({ p, i })).filter(x => !used.has(x.i));
}
// Best rotation for this square: the one chosen if it fits, else the next one that fits.
function fitRot(board, cell, p) {
  const ok = legalRots(G.city, board, cell, p);
  if (!ok.length) return null;
  for (let k = 0; k < 4; k++) { const r = (rot + k) % 4; if (ok.includes(r)) return r; }
  return ok[0];
}
function place(cell) {
  const p = selPiece(); if (!p || G.phase !== 'build' || role() !== 'play') return false;
  const board = boardOf(me()), r = fitRot(board, cell, p);
  if (r == null) { sfx.buzz(); return false; }
  const d = sel.kind === 'die' ? sel.i : sel.kind;
  myB.cells['c' + cell] = { p, r, rd: G.r, d };
  if (sel.kind !== 'die') myB.sp[sel.kind] = G.r;
  stack.push({ t: 'place', cell, kind: sel.kind });
  rot = r; sfx.pop();
  const rest = trayLeft();
  sel = sel.kind === 'die' && rest.length ? { kind: 'die', i: rest[0].i } : null;
  unDone(); saveB(); render();
  return true;
}
function doze(cell) {
  const w = boardOf(me())[cell];
  if (!w?.rw || myB.sp.dozer != null || spUsedNow()) return;
  myB.dz[w.k] = 1; myB.sp.dozer = G.r; stack.push({ t: 'doze', k: w.k }); sel = null; sfx.zap(); unDone(); saveB(); render();
}
function undo() {
  const a = stack.pop(); if (!a || G.phase !== 'build') return;
  if (a.t === 'place') { delete myB.cells['c' + a.cell]; if (a.kind !== 'die') delete myB.sp[a.kind]; }
  else { delete myB.dz[a.k]; delete myB.sp.dozer; }
  sfx.skip(); unDone(); saveB(); render();
}

// ---------- drawing the city ----------
const COL = { tram: '#2f7a55', tram2: '#1f5a3d', metro: '#b8372f', ink: '#2b2620', paper: '#efe6cf' };
const MID = [[50, 0], [100, 50], [50, 100], [0, 50]];
function trackPath(sides) {
  if (sides.length === 2 && (sides[0] + sides[1]) % 2 === 1) { const [a, b] = sides.map(s => MID[s]); return `M${a[0]} ${a[1]}Q50 50 ${b[0]} ${b[1]}`; }
  return sides.map(s => `M50 50L${MID[s][0]} ${MID[s][1]}`).join('');
}
const lineSVG = (d, type) => type === 1
  ? `<path d="${d}" class="tr-sl"/><path d="${d}" class="tr"/>`
  : `<path d="${d}" class="me"/><path d="${d}" class="me-c"/>`;
// One tile, drawn in a 100x100 box.
function tileSVG(p, r, o = {}) {
  const P0 = PIECES[p];
  if (P0.rw) return `<g class="rwk"><rect x="9" y="9" width="82" height="82" rx="6" fill="url(#haz)" opacity=".9"/><rect x="9" y="9" width="82" height="82" rx="6" fill="none" stroke="${COL.ink}" stroke-width="3"/><use href="#i-cone" x="27" y="22" width="46" height="46"/></g>`;
  const s = sidesOf(p, r), gs = groupsOf(p, r);
  let out = '';
  const over = p === 'ov';
  [2, 1].forEach(type => gs.forEach(g => {
    const mine = g.filter(i => s[i] === type);
    if (!mine.length) return;
    const pure = mine.length === g.length;
    const d = pure ? trackPath(mine) : mine.map(i => `M50 50L${MID[i][0]} ${MID[i][1]}`).join('');
    if (over && type === 1) out += `<path d="${d}" stroke="${COL.paper}" stroke-width="26" fill="none"/>`;
    out += lineSVG(d, type);
  }));
  if (P0.st) out += `<circle cx="50" cy="50" r="13" fill="#f7f0de" stroke="${COL.ink}" stroke-width="5"/>`;
  if (o.bridge) {
    const v = s[0] ? 1 : 0; // runs north-south
    out = (v ? `<path d="M30 6v88M70 6v88"` : `<path d="M6 30h88M6 70h88"`) + ` stroke="${COL.ink}" stroke-width="5" stroke-linecap="round"/>` + out;
  }
  return out;
}
const mkName = m => MARK_NAME[m] || m;
function termSVG(t, mini, lit) {
  const [x, y] = t.side === 0 ? [t.i * 100 + 50, -20] : t.side === 2 ? [t.i * 100 + 50, 720] : t.side === 1 ? [720, t.i * 100 + 50] : [-20, t.i * 100 + 50];
  const c = t.t === 1 ? COL.tram : COL.metro;
  return `<g class="term" transform="translate(${x} ${y})"><rect x="-19" y="-19" width="38" height="38" rx="${t.t === 1 ? 6 : 19}" fill="${c}" stroke="${COL.ink}" stroke-width="3"/>${lit ? `<rect x="-26" y="-26" width="52" height="52" rx="${t.t === 1 ? 10 : 26}" class="tlit"/>` : ''}${mini ? '' : `<use href="#i-${t.t === 1 ? 'tram' : 'metro'}" x="-13" y="-13" width="26" height="26" color="#f7f0de"/>`}</g>`;
}
// The whole map. o: { mini, hints:Set, dead:[], lit:Set(cells), lastRound, center }
function boardSVG(city, board, o = {}) {
  let h = `<rect x="-6" y="-6" width="712" height="712" rx="10" fill="${COL.paper}" stroke="#b9ab89" stroke-width="3"/>`;
  for (let i = 1; i < N; i++) h += `<path d="M${i * 100} 0V700M0 ${i * 100}H700" stroke="#2b262012" stroke-width="2"/>`;
  city.river.forEach(c => { const x = c % N * 100, y = Math.floor(c / N) * 100; h += `<rect x="${x - 1}" y="${y - 1}" width="102" height="102" fill="#7fb0c4"/><rect x="${x}" y="${y}" width="100" height="100" fill="url(#waves)"/>`; });
  if (o.center) h += `<rect x="200" y="200" width="300" height="300" fill="none" stroke="#a37d2c" stroke-width="4" stroke-dasharray="14 10" rx="4"/>`;
  Object.entries(city.marks).forEach(([c, m]) => {
    c = +c; const x = c % N * 100, y = Math.floor(c / N) * 100, on = board[c] && hasTrack(board[c].p);
    h += on ? `<circle cx="${x + 82}" cy="${y + 18}" r="16" fill="#f7f0de" stroke="#a37d2c" stroke-width="3"/><use href="#m-${m}" x="${x + 70}" y="${y + 6}" width="24" height="24" color="#7a5a1c"/>`
      : `<rect x="${x + 8}" y="${y + 8}" width="84" height="84" rx="10" fill="#e3d6b4"/><use href="#m-${m}" x="${x + 18}" y="${y + 16}" width="64" height="64" color="#6d5a3a"/>`;
  });
  city.terms.forEach(t => { h += termSVG(t, o.mini, o.big && o.big.terms.has(t.k)); });
  Object.entries(board).forEach(([c, b]) => {
    c = +c; const x = c % N * 100, y = Math.floor(c / N) * 100;
    const fresh = o.lastRound != null && b.rd === o.lastRound && !b.rw;
    h += `<g transform="translate(${x} ${y})" class="${fresh ? 'fresh' : ''}">${fresh && !o.mini ? '<rect x="3" y="3" width="94" height="94" rx="6" class="newbg"/>' : ''}${tileSVG(b.p, b.r, { bridge: city.river.includes(c) && !b.rw })}</g>`;
  });
  if (o.hints) o.hints.forEach(c => { h += `<circle cx="${c % N * 100 + 50}" cy="${Math.floor(c / N) * 100 + 50}" r="9" class="hint"/>`; });
  if (o.dead) o.dead.forEach(({ cell, side }) => {
    const x = cell % N * 100 + MID[side][0], y = Math.floor(cell / N) * 100 + MID[side][1];
    const hz = side % 2 === 0;
    h += `<path d="M${x - (hz ? 14 : 0)} ${y - (hz ? 0 : 14)}L${x + (hz ? 14 : 0)} ${y + (hz ? 0 : 14)}" class="deadm"/>`;
  });
  if (o.lit) o.lit.forEach(c => { h += `<rect x="${c % N * 100 + 4}" y="${Math.floor(c / N) * 100 + 4}" width="92" height="92" rx="6" class="lit"/>`; });
  return `<svg class="city ${o.mini ? 'mini' : ''}" viewBox="-42 -42 784 784" ${o.id ? `id="${o.id}"` : ''}>${h}${o.id ? `<g id="${o.id}-hl"></g><g id="${o.id}-ghost"></g>` : ''}</svg>`;
}
const pieceIcon = (p, r = 0, cls = '') => `<svg class="pc ${cls}" viewBox="-6 -6 112 112"><rect x="-4" y="-4" width="108" height="108" rx="12" class="pcbg"/>${tileSVG(p, r)}</svg>`;
const avatar = id => `<span class="av" style="--c:${colorOf(id)}">${esc((nameOf(id)[0] || '?').toUpperCase())}</span>`;

// ---------- views ----------
function render() {
  $('#hdr').innerHTML = `${code ? `<span class="code" title="Room code">${esc(code)}</span>` : ''}
    <button class="ghost" id="mute">${isMuted() ? 'Sound off' : 'Sound on'}</button>
    <a href="../guides/crosstown.html" target="_blank" class="howto">How to play</a>
    ${code ? `<button class="ghost" id="leave">Leave</button>` : ''}`;
  const app = $('#app');
  if (!code) app.innerHTML = homeView();
  else if (!loaded) app.innerHTML = `<p class="mute">Joining ${esc(code)}…</p>`;
  else if (!G) app.innerHTML = `<div class="panel"><h2>That room is gone.</h2><p><button id="leave2">Back</button></p></div>`;
  else if (!P(me()) && G.phase === 'lobby') app.innerHTML = joinHereView();
  else app.innerHTML = G.phase === 'lobby' ? lobbyView() : G.phase === 'over' ? overView() : gameView();
  if (G?.phase === 'build' && document.querySelector('.dice')) rollPending = false;
  if (toast && document.querySelector('.toast')) toast.shown = true;
  updateTimer(); drawGhost(); drawHL();
}
const DEMO = (() => {
  const city = { river: [17, 24, 31], terms: [{ side: 3, i: 2, t: 1, k: 0 }, { side: 0, i: 4, t: 2, k: 1 }, { side: 1, i: 5, t: 2, k: 2 }], marks: { 23: 'stadium', 40: 'park' } };
  const b = { 14: { p: 'ts', r: 1 }, 15: { p: 'tc', r: 2 }, 22: { p: 'tt', r: 0 }, 23: { p: 'it', r: 3 }, 4: { p: 'ms', r: 0 }, 11: { p: 'ms', r: 0 }, 18: { p: 'mc', r: 3 }, 16: { p: 'ms', r: 1 }, 17: { p: 'ms', r: 1 }, 29: { p: 'ts', r: 0 }, 36: { p: 'tc', r: 0 }, 37: { p: 'ts', r: 1 }, 38: { p: 'rb', r: 0, rw: 1 } };
  return boardSVG(city, b, {});
})();
function homeView() {
  return `<div class="home"><div>
    <p class="kicker">A route-building game for 2 to 6</p>
    <h1>One city.<br>Same dice.<br><em>Better map.</em></h1>
    <p class="lead">Everyone lays tram and metro lines on their own copy of the city, at the same time. Then you close a square on your neighbour's.</p>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}
    <div class="stack" style="max-width:440px">
      <input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('tt_name') || '')}" autocomplete="off">
      <button class="go" id="create">Create a room</button>
      <div class="row"><input id="cd" maxlength="4" placeholder="CODE" autocomplete="off"><button id="join">Join</button></div>
      ${S.mode === 'local' ? `<p class="mute">Test mode: open more tabs to add players.</p>` : ''}
    </div></div>
    <div class="demo">${DEMO}</div></div>`;
}
function joinHereView() {
  return `<div class="panel stack" style="max-width:440px;margin:40px auto"><h2>Join room ${esc(code)}</h2>
    <input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('tt_name') || '')}"><button class="go" id="joinhere">Join</button></div>`;
}
function lobbyView() {
  const n = players.length, ok = n >= 2, bt = G.cfg?.bt || 60;
  const dice = ['tc', 'mt', 'ts', 'it'];
  return `<div class="lobby">
    <div><p class="kicker">Room ${esc(code)}</p><h2 class="big">Take your seats</h2>
      <p class="mute">Share the code on Discord. 2 to 6 players.</p></div>
    <div class="seatsrow">${players.map((p, i) => `<div class="lseat"><span class="av" style="--c:${SEAT_COLORS[i % 6]}">${esc((p.name[0] || '?').toUpperCase())}</span>${esc(p.name)}${p.id === me() ? '<small>you</small>' : ''}</div>`).join('')}
      ${n > 6 ? `<p class="mute">Only 6 can play. The rest watch.</p>` : ''}</div>
    <div class="how3">
      <div><div class="dicerow">${dice.map(p => `<span class="die sm">${pieceIcon(p)}</span>`).join('')}</div><b>Roll</b><span>Four dice show track. Everyone gets the same pieces.</span></div>
      <div><div class="dicerow"><span class="die sm">${pieceIcon('tc', 1)}</span><svg class="arrow" viewBox="0 0 40 20"><path d="M2 10h30M24 3l8 7-8 7" fill="none" stroke="currentColor" stroke-width="3"/></svg><span class="die sm map">${pieceIcon('ts', 1)}</span></div><b>Build</b><span>Lay them on your map. Every piece must join your track or a station.</span></div>
      <div><div class="dicerow"><span class="die sm">${pieceIcon('rb')}</span></div><b>Roadworks</b><span>Close one empty square on a neighbour's map.</span></div>
    </div>
    <div class="scoredemo">
      <span><svg class="si" viewBox="0 0 24 24"><use href="#i-tram" color="${COL.tram}"/></svg>Stations on your biggest network <b>${PTS.station} each</b></span>
      <span><svg class="si" viewBox="0 0 40 40"><use href="#m-stadium" color="#d8c79c"/></svg>Landmarks with track <b>${PTS.mark} each</b></span>
      <span><svg class="si" viewBox="0 0 40 40"><use href="#i-line" color="#d8c79c"/></svg>Longest line <b>1 a square</b></span>
      <span><svg class="si" viewBox="0 0 40 40"><use href="#i-dead" color="#d8c79c"/></svg>Dead ends <b>−1</b></span>
      <span><svg class="si" viewBox="0 0 40 40"><use href="#i-flag" color="#d8c79c"/></svg>Goals <b>${PTS.first} first, ${PTS.second} second</b></span>
    </div>
    <div class="lbar">
      <div class="row"><span class="mute">Build time</span><div class="seg">${[45, 60, 90].map(v => `<button data-cfg="bt" data-v="${v}" class="${bt === v ? 'on' : ''}" ${isHost() ? '' : 'disabled'}>${v}s</button>`).join('')}</div>
        <span class="mute">7 rounds, about ${Math.round((7 * (bt + 30)) / 60)} minutes</span></div>
      ${isHost() ? `<button class="go" id="begin" ${ok ? '' : 'disabled'}>${ok ? 'Build the city' : 'Need 2 players'}</button>` : `<span class="mute">Waiting for ${esc(nameOf(G.hostId))} to start</span>`}
    </div></div>`;
}

function scoreRows(sc, live) {
  const st = sc.A.big ? sc.A.big.terms.size : 0;
  const row = (k, icon, label, n, pts, cls = '') => `<div class="${cls}" ${live ? `data-hl="${k}"` : ''}>${icon}<span class="lb">${label}</span><span class="n">${n}</span><b>${pts}</b></div>`;
  return `<div class="srows ${live ? 'live' : ''}">
    ${row('station', `<svg class="si" viewBox="0 0 24 24"><use href="#i-tram" color="${COL.tram}"/></svg>`, 'Stations', st, sc.station)}
    ${row('mark', '<svg class="si" viewBox="0 0 40 40"><use href="#m-stadium" color="currentColor"/></svg>', 'Landmarks', sc.A.marksOn.length, sc.mark)}
    ${row('line', '<svg class="si" viewBox="0 0 40 40"><use href="#i-line" color="currentColor"/></svg>', 'Longest line', sc.A.line.length, sc.line)}
    ${row('dead', '<svg class="si" viewBox="0 0 40 40"><use href="#i-dead" color="currentColor"/></svg>', 'Dead ends', sc.A.dead.length, sc.dead, sc.dead ? 'neg' : '')}
    ${row('goal', '<svg class="si" viewBox="0 0 40 40"><use href="#i-flag" color="currentColor"/></svg>', 'Goals', '', sc.goal)}
  </div>`;
}
const progHTML = ([h, n]) => n <= 1 ? '' : `<div class="prog" title="${h} of ${n}">${Array.from({ length: n }, (_, i) => `<i class="${i < h ? 'on' : ''}"></i>`).join('')}</div>`;
function goalsHTML(myBoard, myA) {
  return `<div class="goals">${arr(G.goals).map(x => {
    const gd = goalOf(x.id), w1 = arr(x.w1), w2 = arr(x.w2);
    const done = role() === 'play' && myBoard && goalMet(x.id, G.city, myBoard, myA);
    const won = w1.includes(me()) || w2.includes(me());
    const open = !w1.length ? PTS.first : !w2.length ? PTS.second : 0;
    return `<div class="goal ${won ? 'won' : done ? 'met' : ''} ${!open && !won ? 'closed' : ''}">
      <div class="gv">${open ? `<b>${open}</b>` : `<svg viewBox="0 0 40 40"><use href="#i-flag"/></svg>`}</div>
      <div class="gt"><b>${esc(gd.n)}</b><span>${esc(gd.t)}</span>
      ${myBoard && !won && open ? progHTML(goalProgress(x.id, G.city, myBoard, myA)) : ''}
      ${w1.length || w2.length ? `<div class="gw">${w1.map(id => avatar(id)).join('')}${w2.length ? `<i></i>${w2.map(id => avatar(id)).join('')}` : ''}</div>` : ''}</div></div>`;
  }).join('')}</div>`;
}
function peekHTML() {
  const ids = orderOf(G);
  return `<div class="peek">${ids.map(id => {
    const sc = scoreOf(id), done = G.phase === 'build' ? pub?.done?.[id]?.r === G.r && pub.done[id].g === G.gid : G.phase === 'rw' ? pub?.rw?.[id]?.ok && pub.rw[id].r === G.r : false;
    const tgt = G.phase === 'rw' && role() === 'play' && rwTarget(G, me()) === id;
    return `<div class="pk ${id === me() ? 'me' : ''} ${tgt ? 'tgt' : ''}" data-peek="${id}">${boardSVG(G.city, boardOf(id), { mini: 1, lastRound: G.phase === 'build' ? G.r : null })}
      <div class="pkn">${avatar(id)}<span>${esc(nameOf(id))}</span><b>${sc.total}</b>${done ? '<i class="ok"></i>' : ''}</div></div>`;
  }).join('')}</div>`;
}
function trayHTML() {
  if (role() !== 'play') return `<p class="mute">You are watching.</p>`;
  const used = usedDice(), build = G.phase === 'build';
  const dice = arr(G.dice).map((p, i) => {
    const u = used.has(i), on = sel?.kind === 'die' && sel.i === i;
    return `<button class="die ${i === 3 ? 'odd' : ''} ${u ? 'used' : ''} ${on ? 'on' : ''}" data-die="${i}" ${u || !build ? 'disabled' : ''} style="--i:${i}">${pieceIcon(p, on ? rot : 0)}<kbd>${i + 1}</kbd></button>`;
  }).join('');
  const spNow = spUsedNow();
  const specials = SPECIALS.map(sp => {
    const u = myB?.sp?.[sp.id] != null, on = sel?.kind === sp.id;
    const pic = sp.id === 'hub' ? pieceIcon('hub', 0) : sp.id === 'wild' ? `<svg class="pc" viewBox="0 0 40 40"><use href="#i-star"/></svg>` : `<svg class="pc" viewBox="0 0 40 40"><use href="#i-dozer"/></svg>`;
    return `<button class="spc ${u ? 'used' : ''} ${on ? 'on' : ''}" data-sp="${sp.id}" ${u || !build || (spNow && !on) ? 'disabled' : ''} title="${esc(sp.t)}">${pic}<span>${esc(sp.n)}</span></button>`;
  }).join('');
  const wild = sel?.kind === 'wild' && wildOpen ? `<div class="wildpick">${WILD.map(p => `<button class="die xs ${sel.p === p ? 'on' : ''}" data-wild="${p}">${pieceIcon(p)}</button>`).join('')}</div>` : '';
  const left = trayLeft().length;
  return `<div class="tray">
    <p class="kicker">Your pieces</p>
    <div class="dice ${G.phase === 'build' && rollPending ? 'rolling' : ''}">${dice}</div>
    <p class="kicker sp">Specials <small>one a round</small></p>
    <div class="spcs">${specials}</div>${wild}
    ${build ? `<div class="trayctl"><button class="ghost" id="rot" ${selPiece() ? '' : 'disabled'}>Turn<kbd>R</kbd></button><button class="ghost" id="undo" ${stack.length ? '' : 'disabled'}>Undo<kbd>Z</kbd></button></div>
    <button class="go done" id="done" ${pub?.done?.[me()]?.r === G.r && pub.done[me()].g === G.gid ? 'disabled' : ''}>${pub?.done?.[me()]?.r === G.r && pub.done[me()].g === G.gid ? 'Waiting for others' : `Done<kbd>Enter</kbd>${left ? `<small>${left} unused</small>` : ''}`}</button>` : ''}
  </div>`;
}
function gameView() {
  const play = role() === 'play';
  const rw = G.phase === 'rw';
  const tgt = rw && play ? rwTarget(G, me()) : null;
  const myBoard = play ? boardOf(me()) : null;
  const myA = myBoard ? analyze(G.city, myBoard) : null;
  let main, banner, incoming = '';
  if (rw && tgt) {
    const tb = boardOf(tgt), pick = pub?.rw?.[me()];
    const picked = pick?.r === G.r && pick.g === G.gid ? pick.cell : -1;
    const ok = new Set(); for (let c = 0; c < N * N; c++) if (roadworksOk(G.city, tb, c)) ok.add(c);
    main = boardSVG(G.city, tb, { id: 'bd', lit: picked >= 0 ? [picked] : null, center: G.city.goals.includes('center') });
    const from = rwFrom(G, me());
    banner = `<div class="banner rw"><svg viewBox="0 0 40 40"><use href="#i-cone"/></svg><div><b>Close one square on ${esc(nameOf(tgt))}'s map</b><span>Block a square they need. Not the river or a landmark.</span></div></div>`;
    const inc = pub?.rw?.[from], ic = inc?.g === G.gid && inc.r === G.r ? inc.cell : -1;
    const mine = { ...myBoard }; if (ic >= 0 && !mine[ic]) mine[ic] = { p: 'rb', r: 0, rw: 1 };
    incoming = `<div class="incoming"><p class="kicker">${avatar(from)} ${esc(nameOf(from))} is aiming at your map</p>${boardSVG(G.city, mine, { mini: 1, lit: ic >= 0 ? [ic] : null })}</div>`;
  } else if (play) {
    const p = selPiece();
    const hints = p && G.phase === 'build' ? new Set([...Array(N * N).keys()].filter(c => legalRots(G.city, myBoard, c, p).length)) : sel?.kind === 'dozer' ? new Set(Object.keys(myBoard).map(Number).filter(c => myBoard[c].rw)) : null;
    main = boardSVG(G.city, myBoard, { id: 'bd', hints, dead: myA.dead, lastRound: G.r, center: G.city.goals.includes('center'), big: myA.big });
    banner = G.phase === 'rw' ? `<div class="banner"><div><b>Roadworks</b></div></div>` : '';
  } else {
    main = `<p class="mute center">Watching. Every map is in the strip above.</p>`;
  }
  const sc = myBoard ? scoreOf(me(), myBoard) : null;
  return `<div class="ct">
    <div class="topbar">
      <div class="rnd"><p class="kicker">Round</p><b>${G.r + 1}<small>/${ROUNDS}</small></b></div>
      ${peekHTML()}
      ${toast && Date.now() < toast.until ? `<div class="toast ${toast.shown ? '' : 'anim'}">${toast.html}</div>` : ''}
      <div class="clock"><div class="tbar"><i id="tb"></i></div><span id="tn"></span></div>
    </div>
    <div class="cols">
      <div class="left">${trayHTML()}</div>
      <div class="boardwrap ${rw ? 'rwmode' : ''}">${banner}<div class="bd">${main}</div></div>
      <div class="side">
        ${incoming}
        ${sc ? `<div class="score"><p class="kicker">Your map</p><div class="tot">${sc.total}</div>${scoreRows(sc, !rw)}</div>` : ''}
        <p class="kicker">Goals</p>${goalsHTML(myBoard, myA)}
      </div>
    </div>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}
  </div>`;
}
function overView() {
  const ids = orderOf(G).slice().sort((a, b) => (G.final?.[b]?.total || 0) - (G.final?.[a]?.total || 0));
  const top = G.final?.[ids[0]]?.total || 0, champs = ids.filter(id => (G.final?.[id]?.total || 0) === top);
  const anim = overAnim !== G.gid; overAnim = G.gid; // entry animation once, not on every redraw
  return `<div class="over ${anim ? 'anim' : ''}"><p class="kicker">After ${ROUNDS} rounds</p><h2 class="big">${esc(champs.map(nameOf).join(' and '))} ${champs.length > 1 ? 'share the best map' : 'built the best map'}</h2>
    <div class="finals">${ids.map((id, i) => {
      const f = G.final?.[id] || {}, board = boardOf(id), A = analyze(G.city, board);
      return `<div class="final ${f.total === top ? 'win' : ''}" style="animation-delay:${i * 120}ms">
        <div class="fh"><span class="rk">${i + 1}</span>${avatar(id)}<span class="nm">${esc(nameOf(id))}</span><b>${f.total ?? 0}</b></div>
        ${boardSVG(G.city, board, { mini: 1, dead: A.dead, big: A.big, lit: A.big ? [...A.big.cells] : null })}
        ${scoreRows({ A, ...f })}</div>`;
    }).join('')}</div>
    <p class="mute center">Lit squares are each player's biggest network.</p>
    ${isHost() ? `<div class="row center"><button class="go" id="again">Play again</button><button id="tolobby">Back to lobby</button></div>` : ''}</div>`;
}
function updateTimer() {
  if (!G || !['build', 'rw'].includes(G.phase)) return;
  const l = left(), span = G.span || 30, w = Math.min(100, l / span * 100) + '%';
  const b = document.getElementById('tb');
  if (b) { b.style.width = w; b.parentElement.classList.toggle('low', l <= 5); document.getElementById('tn').textContent = l + 's'; }
}

// ---------- the ghost piece under the mouse ----------
function drawGhost() {
  const g = document.getElementById('bd-ghost'); if (!g) return;
  if (hover < 0 || !G || role() !== 'play') { g.innerHTML = ''; return; }
  const x = hover % N * 100, y = Math.floor(hover / N) * 100;
  if (G.phase === 'rw') {
    const tb = boardOf(rwTarget(G, me()));
    g.innerHTML = roadworksOk(G.city, tb, hover) ? `<g transform="translate(${x} ${y})" opacity=".75">${tileSVG('rb', 0)}</g>` : `<rect x="${x + 4}" y="${y + 4}" width="92" height="92" rx="6" class="bad"/>`;
    return;
  }
  if (G.phase !== 'build') { g.innerHTML = ''; return; }
  const board = boardOf(me());
  if (sel?.kind === 'dozer') { g.innerHTML = board[hover]?.rw ? `<rect x="${x + 4}" y="${y + 4}" width="92" height="92" rx="6" class="good"/>` : ''; return; }
  const p = selPiece();
  if (!p) { g.innerHTML = ''; return; }
  if (board[hover]) { g.innerHTML = ''; return; }
  const r = fitRot(board, hover, p);
  g.innerHTML = r == null
    ? `<g transform="translate(${x} ${y})" opacity=".35">${tileSVG(p, rot)}</g><rect x="${x + 4}" y="${y + 4}" width="92" height="92" rx="6" class="bad"/>`
    : `<rect x="${x + 4}" y="${y + 4}" width="92" height="92" rx="6" class="good"/><g transform="translate(${x} ${y})" opacity=".85">${tileSVG(p, r, { bridge: G.city.river.includes(hover) })}</g>${deltaBadge(board, hover, p, r, x, y)}`;
}
// The points this placement would add or cost right now, shown on the ghost.
function deltaBadge(board, cell, p, r, x, y) {
  const before = analyze(G.city, board).pts.base;
  const after = analyze(G.city, { ...board, [cell]: { p, r } }).pts.base;
  const d = after - before;
  if (!d) return '';
  const bx = Math.min(x + 86, 690), by = Math.max(y + 14, 10);
  return `<g class="delta ${d > 0 ? 'up' : 'down'}" transform="translate(${bx} ${by})"><circle r="24"/><text y="9" text-anchor="middle">${d > 0 ? '+' : '−'}${Math.abs(d)}</text></g>`;
}
// Hovering a score row lights up what it counts on your map.
function drawHL() {
  const g = document.getElementById('bd-hl'); if (!g) return;
  if (!hl || G?.phase !== 'build' || role() !== 'play') { g.innerHTML = ''; return; }
  const A = analyze(G.city, boardOf(me()));
  const box = c => `<rect x="${c % N * 100 + 4}" y="${Math.floor(c / N) * 100 + 4}" width="92" height="92" rx="6" class="hlc"/>`;
  let h = '';
  if (hl === 'station' && A.big) A.big.cells.forEach(c => { h += box(c); });
  if (hl === 'mark') A.marksOn.forEach(c => { h += box(c); });
  if (hl === 'line') A.line.forEach(c => { h += box(c); });
  if (hl === 'dead') A.dead.forEach(({ cell, side }) => { h += `<circle cx="${cell % N * 100 + MID[side][0]}" cy="${Math.floor(cell / N) * 100 + MID[side][1]}" r="22" class="hld"/>`; });
  g.innerHTML = h;
}
function cellAt(ev) {
  const svg = document.getElementById('bd'); if (!svg) return -1;
  const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
  const m = svg.getScreenCTM(); if (!m) return -1;
  const q = pt.matrixTransform(m.inverse());
  const c = Math.floor(q.x / 100), r = Math.floor(q.y / 100);
  return c < 0 || r < 0 || c >= N || r >= N ? -1 : r * N + c;
}
function turn(dir = 1) {
  const p = selPiece(); if (!p) return;
  const board = G.phase === 'build' ? boardOf(me()) : null;
  const ok = board && hover >= 0 && !board[hover] ? legalRots(G.city, board, hover, p) : [];
  if (ok.length > 1) { const cur = fitRot(board, hover, p); const i = ok.indexOf(cur); rot = ok[(i + dir + ok.length) % ok.length]; }
  else rot = (rot + dir + 4) % 4;
  sfx.tick();
  const dz = document.querySelector('.die.on .pc'); if (dz) dz.outerHTML = pieceIcon(p, rot);
  drawGhost(); moveDrag();
}

// ---------- input ----------
function clickCell(cell) {
  if (cell < 0 || !G) return;
  if (G.phase === 'rw' && role() === 'play') {
    const tb = boardOf(rwTarget(G, me()));
    if (!roadworksOk(G.city, tb, cell)) { sfx.buzz(); return; }
    sfx.pop(); S.set(`rooms/${code}/pub/rw/${me()}`, { g: G.gid, r: G.r, cell, ok: 1 }); return;
  }
  if (G.phase !== 'build' || role() !== 'play') return;
  if (sel?.kind === 'dozer') { doze(cell); return; }
  if (selPiece()) place(cell);
}
function pickSel(s) {
  if (sel && s && sel.kind === s.kind && sel.i === s.i && s.kind !== 'wild') { sel = null; render(); return; }
  sel = s; if (s?.kind === 'wild') wildOpen = true; sfx.tick(); render();
}
function moveDrag(ev) {
  const el = $('#drag');
  if (!drag) { el.style.display = 'none'; return; }
  if (ev) { drag.x = ev.clientX; drag.y = ev.clientY; }
  const p = selPiece(); if (!p) { el.style.display = 'none'; return; }
  const overBoard = hover >= 0;
  el.style.display = overBoard ? 'none' : 'block';
  el.style.transform = `translate(${drag.x - 36}px, ${drag.y - 36}px)`;
  el.innerHTML = pieceIcon(p, rot);
}
document.addEventListener('pointerdown', e => {
  const d = e.target.closest('[data-die]');
  if (!d || d.disabled || e.button !== 0) return;
  unlockAudio();
  sel = { kind: 'die', i: +d.dataset.die }; drag = { x: e.clientX, y: e.clientY, moved: false };
  e.preventDefault(); render(); moveDrag(e);
});
document.addEventListener('mouseover', e => {
  const r = e.target.closest?.('[data-hl]'), k = r ? r.dataset.hl : null;
  if (k !== hl) { hl = k; drawHL(); }
});
document.addEventListener('contextmenu', e => {
  if (!e.target.closest?.('#bd, .die') || G?.phase !== 'build' || !selPiece()) return;
  e.preventDefault(); turn(-1);
});
document.addEventListener('pointermove', e => {
  const c = cellAt(e);
  if (c !== hover) { hover = c; drawGhost(); }
  if (drag) { drag.moved = true; moveDrag(e); }
});
document.addEventListener('pointerup', e => {
  if (!drag) return;
  const c = cellAt(e), d = drag; drag = null; moveDrag();
  if (c >= 0 && d.moved) clickCell(c);
});
document.addEventListener('wheel', e => {
  if (!selPiece() || cellAt(e) < 0 || G?.phase !== 'build') return;
  e.preventDefault(); turn(e.deltaY > 0 ? 1 : -1);
}, { passive: false });
document.addEventListener('click', e => {
  const bd = e.target.closest('#bd');
  if (bd) { clickCell(cellAt(e)); return; }
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  unlockAudio();
  const id = b.id, d = b.dataset;
  const nameIn = () => { const n = ($('#nm')?.value || '').trim().slice(0, 16); if (!n) { errMsg = 'Type your name first.'; render(); return null; } ls.set('tt_name', n); return n; };
  if (d.die != null) return; // handled on pointerdown
  if (d.sp) {
    if (d.sp === 'hub') pickSel({ kind: 'hub' });
    else if (d.sp === 'wild') pickSel(sel?.kind === 'wild' ? null : { kind: 'wild', p: null });
    else pickSel(sel?.kind === 'dozer' ? null : { kind: 'dozer' });
    return;
  }
  if (d.wild) { sel = { kind: 'wild', p: d.wild }; sfx.tick(); render(); return; }
  if (id === 'mute') { toggleMute(); render(); }
  else if (id === 'leave' || id === 'leave2') leave();
  else if (id === 'create') { const n = nameIn(); if (n) createRoom(n); }
  else if (id === 'join') { const n = nameIn(), c = ($('#cd').value || '').trim().toUpperCase(); if (n && c.length === 4) joinRoom(c, n); }
  else if (id === 'joinhere') { const n = nameIn(); if (n) S.set(`rooms/${code}/pub/players/${me()}`, { name: n, joined: S.now() }); }
  else if (d.cfg) act('cfg', { cfg: { [d.cfg]: +d.v } });
  else if (id === 'begin' || id === 'again') act('begin');
  else if (id === 'tolobby') act('lobby');
  else if (id === 'rot') turn(1);
  else if (id === 'undo') undo();
  else if (id === 'done' && G?.phase === 'build') { saveB(); S.set(`rooms/${code}/pub/done/${me()}`, { g: G.gid, r: G.r }); sel = null; sfx.ding(); }
});
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') {
    if (e.key === 'Enter') { if (e.target.id === 'cd') $('#join')?.click(); else if (e.target.id === 'nm') ($('#joinhere') || $('#create'))?.click(); }
    return;
  }
  if (!G || G.phase !== 'build' || role() !== 'play') return;
  const k = e.key.toLowerCase();
  if (k === 'r') turn(e.shiftKey ? -1 : 1);
  else if (k === 'z' || k === 'backspace') { e.preventDefault(); undo(); }
  else if (/^[1-4]$/.test(k)) { const i = +k - 1; if (!usedDice().has(i)) pickSel({ kind: 'die', i }); }
  else if (k === 'escape') { sel = null; render(); }
  else if (k === 'enter' && !e.repeat) $('#done')?.click();
});

// ---------- boot ----------
(async () => {
  try { S = await makeStore('ct'); } catch (e) { $('#app').innerHTML = `<p class="err">Could not connect: ${esc(e?.message || e)}</p>`; return; }
  window.CT = {
    forceRender: () => render(),
    get G() { return G; }, get S() { return S; }, get pub() { return pub; }, get code() { return code; }, get myB() { return myB; },
    boardOf, scoreOf, analyze, canPlace, legalRots,
    // test helper: place every die somewhere legal, picking the spot that scores best right now
    autoBuild() {
      if (G?.phase !== 'build') return 0;
      let n = 0;
      for (const { p, i } of trayLeft()) {
        const board = boardOf(me()); let best = null, bv = -1e9;
        for (let c = 0; c < N * N; c++) for (const r of legalRots(G.city, board, c, p)) {
          board[c] = { p, r }; const v = analyze(G.city, board).pts.base + Math.random() * .1; delete board[c];
          if (v > bv) { bv = v; best = [c, r]; }
        }
        if (best) { sel = { kind: 'die', i }; rot = best[1]; place(best[0]); n++; }
      }
      return n;
    },
    rwAny() { if (G?.phase !== 'rw') return; const tb = boardOf(rwTarget(G, me())); for (let c = 0; c < N * N; c++) if (roadworksOk(G.city, tb, c)) { clickCell(c); return c; } },
  };
  const rc = (Q.get('room') || '').toUpperCase();
  if (/^[A-Z]{4}$/.test(rc)) enter(rc); else render();
  let lastSec = -1;
  setInterval(beat, 4000);
  setInterval(checkHost, 2000);
  setInterval(() => {
    hostStep(); updateTimer();
    if (!G || !['build', 'rw'].includes(G.phase)) return;
    const l = left();
    if (l !== lastSec) { lastSec = l; if (l <= 5 && l > 0) sfx.tick(); }
  }, 250);
})();
