import { makeStore, newRoomCode, esc, ls, Q, sfx, unlockAudio, isMuted, toggleMute } from '../kit/party.js';
import { BAL, START, CARDS, CITIES, PORT, FARM, MON, ROWS, N, FIRST, row, col, kids, flowPaths, silts, newGame, season, isNear, turnOrder, setupOrder, shipOptions, cost, apply, endRound, finalScore, ranking, stageVP } from './rules.js';
import { botPlan, botMove, botSetup } from './bot.js';

// ---------- settings ----------
const FAST = Q.has('fast');
const PACE = { quick: { n: 'Quick', c: 45, t: 20 }, normal: { n: 'Normal', c: 90, t: 40 }, off: { n: 'No clock', c: 0, t: 0 } };
const paceOf = g => FAST ? { c: 20, t: 12 } : PACE[g?.cfg?.pace] || PACE.normal;
const BOT_WAIT = FAST ? 150 : 1300, REVEAL_WAIT = 6000, HOST_GONE = 12000, AWAY = 75000, MAX = 4;
const STEP = FAST ? 20 : 120, GAP = FAST ? 100 : 620, SHOW = FAST ? 250 : 1000; // river animation, ms
const COLORS = ['#e2543f', '#f0bd2e', '#9a63d3', '#f3ecdd'];
const DARK = ['#fff', '#2a1f05', '#fff', '#2b2620'];
const BOTS = ['Heron', 'Otter', 'Pike'];
const ROMAN = ['I', 'II', 'III'];
const INFO = {
  dig: ['Dig', '1 near, 4 far', 'Lower a hex. The river follows.'],
  levee: ['Levee', '1 near, 4 far', 'Raise a hex. The river turns away.'],
  port: ['Port', '2, 3, 4', 'Earns coins for every water on it.'],
  farm: ['Farm', '2, 3', 'Stores floods. Pays 3 VP when dry.'],
  monument: ['Monument', '2, 3, 4', 'Pays at the end. Best beside the river.'],
  ship: ['Ship', 'tolls', 'Score your ports on the way to the sea.'],
  market: ['Market', 'free', 'Take 3 coins.'],
  overseer: ['Overseer', '2 + order', 'Use one of your resting orders again.'],
};
const CITY = {
  dredge: ['Dredgers', 'Near digs and levees are free. A second level still costs 2.'],
  mill: ['Millwrights', 'Every farm costs 1 coin.'],
  stilt: ['Stilt Town', 'A single water never harms your monuments.'],
  toll: ['Tollkeepers', 'Rivals pay you 2 per port. Start with 3 more coins.'],
  ferry: ['Ferryfolk', 'Pay no tolls. Can ship from a dry port.'],
  court: ['Night Court', 'Your slot I order never rests.'],
};

const $ = s => document.querySelector(s);
let S, code = null, pub = null, G = null, players = [], unsub = [], errMsg = '', loaded = false;
const lastK = {};
let myK = 0, enteredAt = 0, plan = [], ui = {}, hoverHex = -1, forecast = true, seen = {}, flowAt = 0, flowTimer = null, sentSq = -1, openGive = -1, showRoute = null;
let botPlans = {}, waitAt = 0, waitKey = '';

// ---------- derived ----------
const me = () => S.uid;
const isHost = () => G && G.hostId === me();
const P = id => players.find(p => p.id === id);
const isBot = id => String(id).startsWith('bot');
const seatOf = id => (G?.order || []).indexOf(id);
const mySeat = () => seatOf(me());
const nm = p => G?.names?.[p] || '?';
const left = () => Math.max(0, Math.ceil(((G?.deadline || 0) - S.now()) / 1000));
const away = id => { const h = pub?.hb?.[id]; return S.now() - enteredAt > 15000 && (!h || S.now() - h > AWAY); };
const committed = id => { const c = pub?.com?.[id]; return !!c && c.g === G.gid && c.r === G.s.r; };
// Whose decision is it, and with which order?
function current(g = G) {
  if (g?.phase === 'setup') { const [p, c] = setupOrder(g.s.n, g.s.start)[g.su]; return { p, c, free: 1 }; }
  if (g?.phase === 'act' && g.cards[g.slot]) { const p = g.ord[g.ti]; return { p, c: g.cards[g.slot][p] || null }; }
  return null;
}
const myTurn = () => { const c = current(); return c && c.p === mySeat() && sentSq !== G.sq ? c : null; };
const legalFree = (s, i) => i >= FIRST && i < N && !s.typ[i];

// ---------- secrecy: orders are published as salted fingerprints, then opened one slot at a time ----------
function print53(str) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909); b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const salt = () => Array.from(crypto.getRandomValues(new Uint32Array(3)), x => x.toString(36)).join('');
const secKey = () => `delta_${code}_${me()}`;
const mySecret = () => { try { const x = JSON.parse(ls.get(secKey())); return x && x.g === G.gid && x.r === G.s.r ? x : null; } catch (e) { return null; } };
function lockIn() {
  if (G?.phase !== 'commit' || plan.length !== 3 || mySeat() < 0 || committed(me())) return;
  const o = plan.map(c => [c, salt()]);
  ls.set(secKey(), JSON.stringify({ g: G.gid, r: G.s.r, o }));
  S.set(`rooms/${code}/pub/com/${me()}`, { g: G.gid, r: G.s.r, h: o.map(x => print53(x.join(':'))) });
  sfx.ding();
}
function openOrders() {
  if (G?.phase !== 'act' || !committed(me())) return;
  const x = mySecret(), r = pub?.rev?.[me()], have = r && r.g === G.gid && r.r === G.s.r ? r.o.length : 0;
  if (x && have <= G.slot) S.set(`rooms/${code}/pub/rev/${me()}`, { g: G.gid, r: G.s.r, o: x.o.slice(0, G.slot + 1) });
}
// Host: the order a player opened for this slot, once it matches the fingerprint. undefined = not opened yet.
function opened(id) {
  const c = pub?.com?.[id], r = pub?.rev?.[id];
  if (!r || r.g !== G.gid || r.r !== G.s.r || !r.o?.[G.slot]) return undefined;
  const [card, sl] = r.o[G.slot], p = seatOf(id), used = G.cards.map(k => k?.[p]);
  return print53(`${card}:${sl}`) === c?.h?.[G.slot] && CARDS.includes(card) && !G.s.rest[p].includes(card) && !used.includes(card) ? card : null;
}

// ---------- actions and the host ----------
function act(a, extra = {}) {
  unlockAudio(); myK = Math.max(myK + 1, Date.now());
  return S.set(`rooms/${code}/pub/act/${me()}`, { k: myK, a, ...extra });
}
let wq = Promise.resolve(), saving = 0; // saves still on their way: until they land, the host's own copy is newer than the room's
const hostWrite = upd => { const room = code; saving++; return (wq = wq.then(() => S.update(`rooms/${room}/pub`, upd)).catch(e => { errMsg = 'Could not save: ' + (e?.message || e); render(); }).finally(() => { saving--; })); };
const HEAD = ['phase', 'hostId', 'cfg', 'deadline', 'span'];
const pack = g => { const h = {}, b = {}; Object.entries(g).forEach(([k, v]) => { (HEAD.includes(k) ? h : b)[k] = v; }); return { ...h, j: JSON.stringify(b) }; };
const unpack = x => { if (!x) return null; const { j, ...h } = x; return { ...h, ...(j ? JSON.parse(j) : {}) }; };
// The state is changed in place by the host, then written whole.
const setGame = (g, extra = {}) => { G = g; const r = hostWrite({ game: pack(g), ...extra }); react(); render(); return r; };
const clock = s => ({ deadline: s ? S.now() + s * 1000 : 0, span: s });

function begin(g) {
  const hum = players.slice(0, MAX), nb = Math.min(g.cfg?.bots || 0, MAX - hum.length);
  const seats = [...hum.map(p => ({ id: p.id, name: p.name })), ...BOTS.slice(0, nb).map((n, i) => ({ id: 'bot' + i, name: n }))];
  if (seats.length < 2) return;
  const cs = CITIES.slice().sort(() => Math.random() - .5);
  const s = newGame(seats.length, g.cfg?.city ? cs : null); s.start = Math.floor(Math.random() * s.n);
  botPlans = {};
  setGame({ phase: 'setup', hostId: g.hostId, cfg: g.cfg || {}, gid: Math.random().toString(36).slice(2, 8), order: seats.map(x => x.id), names: seats.map(x => x.name),
    s, su: 0, sq: 1, slot: 0, ti: 0, ord: [], cards: [], last: null, ...clock(paceOf(g).t) }, { com: null, rev: null });
}
function doMove(mv) { // host: mv is a checked move, or null to cash the order
  const g = G, cur = current(), s = g.s; let vp = 0;
  if (g.phase === 'setup') {
    apply(s, cur.p, { c: cur.c, i: mv.i }, 0);
    const done = ++g.su >= s.n * 2;
    return setGame({ ...g, sq: g.sq + 1, last: { p: cur.p, mv: { c: cur.c, i: mv.i } }, phase: done ? 'commit' : 'setup', ...clock(done ? paceOf(g).c : paceOf(g).t) });
  }
  if (mv) vp = apply(s, cur.p, mv)?.vp || 0; else s.co[cur.p] += BAL.cash;
  g.last = { p: cur.p, mv, card: cur.c, vp }; g.sq++;
  if (++g.ti >= s.n) { g.ti = 0; g.slot++; }
  if (g.slot < 3) return setGame({ ...g, ...clock(paceOf(g).t) });
  g.slot = 2; // keep the last orders on show while the river runs
  const fl = endRound(s, s.vp.map((_, p) => g.cards.map(k => k[p])));
  setGame({ ...g, fl, phase: 'flow', ...clock(flowLength(s.paths.length) / 1000 + .4) });
}
function hostHandle() {
  if (!isHost() || !G) return;
  for (const [uid, A] of Object.entries(pub?.act || {})) {
    if (!A || A.k === lastK[uid]) continue;
    lastK[uid] = A.k;
    const g = G, p = seatOf(uid);
    if (A.a === 'do') {
      const cur = current(); if (!cur || cur.p !== p || A.g !== g.gid || A.sq !== g.sq) continue;
      let mv = null; try { mv = JSON.parse(A.mv); } catch (e) { continue; }
      if (cur.free) { if (mv && legalFree(g.s, mv.i)) doMove(mv); }
      else if (!mv) doMove(null);
      else if ((mv.via ? cur.c === 'overseer' : mv.c === cur.c) && cost(g.s, p, mv) != null) doMove(mv);
    } else if (A.a === 'give' && p >= 0 && ['commit', 'act'].includes(g.phase) && A.g === g.gid) {
      const to = +A.to; if (to !== p && to >= 0 && to < g.s.n && g.s.co[p] >= 1) { g.s.co[p]--; g.s.co[to]++; g.gift = { p, to, n: (g.gift?.p === p && g.gift?.to === to && g.gift.sq === g.sq ? g.gift.n : 0) + 1, sq: g.sq }; setGame({ ...g }); }
    } else if (uid !== g.hostId) continue;
    else if (A.a === 'cfg' && g.phase === 'lobby') setGame({ ...g, cfg: { ...g.cfg, ...A.cfg } });
    else if (A.a === 'begin' && (g.phase === 'lobby' || g.phase === 'over')) begin(g);
    else if (A.a === 'lobby' && g.phase === 'over') setGame({ phase: 'lobby', hostId: g.hostId, cfg: g.cfg || {}, deadline: 0, span: 0 });
  }
  hostStep();
}
const waited = (key, ms) => { if (waitKey !== key) { waitKey = key; waitAt = Date.now(); } return Date.now() - waitAt >= ms; };
function hostStep() {
  if (!isHost() || !G || !S) return;
  const g = G, late = g.deadline && S.now() > g.deadline + 1200, cur = current();
  if (g.phase === 'setup') {
    const id = g.order[cur.p];
    if (isBot(id) || away(id) ? waited('u' + g.sq, BOT_WAIT) : late) doMove(botSetup(g.s, cur.p, cur.c));
  } else if (g.phase === 'commit') {
    if (g.order.every(id => isBot(id) || committed(id) || away(id)) ? waited('c' + g.gid + g.s.r, 500) : late) {
      const auto = g.order.map((id, p) => p).filter(p => !committed(g.order[p]));
      botPlans = { k: g.gid + g.s.r }; auto.forEach(p => { botPlans[p] = botPlan(g.s, p); });
      setGame({ ...g, phase: 'act', auto, slot: 0, ti: 0, cards: [], ord: turnOrder(g.s), sq: g.sq + 1, ...clock(paceOf(g).t) });
    }
  } else if (g.phase === 'act') {
    if (!cur) { // open this slot
      const got = g.order.map((id, p) => {
        if (!g.auto.includes(p)) return opened(id);
        return botPlans.k === g.gid + g.s.r && botPlans[p] ? botPlans[p][g.slot] : botPlan(g.s, p, g.cards.map(k => k[p]), 1)[0];
      });
      if (got.every(c => c !== undefined) || waited('r' + g.sq, REVEAL_WAIT)) { g.cards = [...g.cards.slice(0, g.slot), got.map(c => c || null)]; setGame({ ...g, ...clock(paceOf(g).t) }); }
      return;
    }
    const id = g.order[cur.p];
    if (!cur.c) doMove(null);
    else if (isBot(id) || g.auto.includes(cur.p) || away(id)) { if (waited('a' + g.sq, BOT_WAIT)) doMove(botMove(g.s, cur.p, cur.c)); }
    else if (late) doMove(null);
  } else if (g.phase === 'flow' && S.now() > g.deadline) {
    if (g.s.r > BAL.rounds) setGame({ ...g, phase: 'over', final: finalScore(g.s), deadline: 0 });
    else setGame({ ...g, phase: 'commit', cards: [], slot: 0, last: null, gift: null, sq: g.sq + 1, ...clock(paceOf(g).c) });
  }
}

// ---------- rooms ----------
async function createRoom(name) {
  const c = await newRoomCode(S);
  await S.set(`rooms/${c}`, { meta: { created: S.now(), game: 'delta' }, pub: { game: { phase: 'lobby', hostId: me(), cfg: { pace: 'normal', bots: 0, city: 0 } }, players: { [me()]: { name, joined: S.now() } } } });
  enter(c);
}
async function joinRoom(c, name) {
  const m = await S.get(`rooms/${c}/meta`);
  if (!m) { errMsg = `No room called ${c}.`; render(); return; }
  if (m.game !== 'delta') { errMsg = `${c} is a room for a different game.`; render(); return; }
  await S.set(`rooms/${c}/pub/players/${me()}`, { name, joined: S.now() });
  enter(c);
}
function enter(c) {
  code = c; loaded = false; errMsg = ''; seen = {}; sentSq = -1;
  const q = new URLSearchParams(location.search); q.set('room', c); history.replaceState(null, '', location.pathname + '?' + q);
  unsub.forEach(u => u()); unsub = [];
  let seeded = false; enteredAt = S.now();
  unsub.push(S.on(`rooms/${c}/pub`, v => {
    const mine = loaded && saving && isHost() && v?.game?.hostId === me();
    pub = v; loaded = true; if (!mine) G = unpack(v?.game);
    if (!seeded) { seeded = true; seedActs(); beat(); } // commands from before we arrived are old: never replay them
    players = Object.entries(v?.players || {}).map(([id, p]) => ({ id, ...p })).sort((a, b) => a.joined - b.joined);
    hostHandle(); react(); render();
  }, e => { errMsg = 'Connection problem: ' + (e?.message || e); render(); }));
  render();
}
function seedActs() { Object.entries(pub?.act || {}).forEach(([u, A]) => { if (A) lastK[u] = A.k; }); }
function beat() { if (code && loaded && P(me())) S.set(`rooms/${code}/pub/hb/${me()}`, S.now()); }
function checkHost() { // if the host goes quiet, the first live player takes over
  if (!G || !code || isHost() || S.now() - enteredAt < HOST_GONE) return;
  const hb = pub?.hb || {}, alive = id => hb[id] && S.now() - hb[id] < HOST_GONE;
  if (alive(G.hostId)) return;
  if (players.map(p => p.id).find(alive) !== me()) return;
  seedActs(); S.set(`rooms/${code}/pub/game/hostId`, me());
}
function leave() {
  if (code && G?.phase === 'lobby') S.remove(`rooms/${code}/pub/players/${me()}`);
  unsub.forEach(u => u()); unsub = []; code = null; pub = null; G = null;
  history.replaceState(null, '', location.pathname + (Q.has('local') ? '?local' + (FAST ? '&fast' : '') : '')); render();
}

// ---------- things that happen once when the state changes ----------
function react() {
  if (!G) return;
  openOrders();
  const key = [G.gid, G.phase, G.s?.r].join();
  if (key !== seen.key) {
    if (G.phase === 'commit') { plan = []; sfx.skip(); }
    if (G.phase === 'flow') startFlow();
    if (G.phase === 'over') { sfx.fanfare(); window.scrollTo(0, 0); }
    if (G.phase === 'setup') window.scrollTo(0, 0);
    openGive = -1;
  }
  if (G.sq !== seen.sq) {
    ui = {}; hoverHex = -1; showRoute = null;
    if (G.last?.vp) sfx.ding(); else if (G.last && G.phase !== 'commit') sfx.pop();
  }
  const mine = !!myTurn();
  if (mine && !seen.mine) sfx.gong();
  seen = { key, sq: G.sq, mine };
}

// ---------- the river animation ----------
const flowLength = n => (n - 1) * GAP + 8 * STEP + SHOW + SHOW * 2.2;
function startFlow() {
  flowAt = performance.now(); clearInterval(flowTimer); let stage = '', len = flowLength(G.s.paths.length);
  flowTimer = setInterval(() => {
    const v = view();
    if (v.stage !== stage) { stage = v.stage; if (stage === 'silt' && G?.fl?.up.length) sfx.tick(); if (stage === 'harvest') sfx.ding(); render(); } else if (stage === 'run') drawBoard();
    if (G?.phase !== 'flow' || performance.now() - flowAt > len) { clearInterval(flowTimer); render(); }
  }, Math.max(40, STEP));
}
// What to draw right now. During the flow phase the board catches up with the new state step by step.
function view() {
  const s = G.s;
  if (G.phase !== 'flow') return { ...s, stage: '' };
  const b = G.fl.before, t = performance.now() - flowAt, run = (s.paths.length - 1) * GAP + 8 * STEP;
  if (t < run) {
    const W = new Array(N).fill(0), paths = s.paths.map((p, k) => p.slice(0, Math.max(0, Math.floor((t - k * GAP) / STEP) + 1))).filter(p => p.length);
    paths.forEach(p => p.forEach((h, j) => { if (j) W[h]++; }));
    return { ...s, ...b, W, paths, stage: 'run' };
  }
  if (t < run + SHOW) return { ...s, ...b, W: s.W, paths: s.paths, L: s.L, up: G.fl.up, stage: 'silt' };
  return { ...s, pops: G.fl.ev, stage: 'harvest' };
}

// ---------- drawing ----------
const IC = {
  port: '<path d="M12 3a2.400 2.400 0 1 0 .01 0M12 7.800V21M7.500 10.500h9M4 14c.6 4.200 4 6.800 8 7 4-.2 7.400-2.800 8-7" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>',
  farm: '<path d="M12 22V9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 9c-2.500-2-2.500-5 0-7 2.500 2 2.500 5 0 7zM11.400 14C8 14 6 12 6 8.500c3.500 0 5.400 2 5.400 5.500zM12.600 14c3.400 0 5.400-2 5.400-5.500-3.500 0-5.400 2-5.400 5.500zM11.400 19.500C8 19.500 6 17.500 6 14c3.500 0 5.400 2 5.400 5.500zM12.600 19.500c3.400 0 5.400-2 5.400-5.500-3.500 0-5.400 2-5.400 5.500z" fill="currentColor"/>',
  monument: '<path d="M2 21h20v-4H2zM5 16h14v-4H5zM8 11h8V7H8zM10.500 6h3V3h-3z" fill="currentColor"/>',
  dig: '<path d="M12 21L5 12h4V3h6v9h4z" fill="currentColor"/>', levee: '<path d="M12 3l7 9h-4v9H9v-9H5z" fill="currentColor"/>',
  ship: '<path d="M3 16h18l-3 5H6zM11 3v11H4.500zM13 5v9h6z" fill="currentColor"/>',
  market: '<circle cx="9" cy="14" r="6" fill="none" stroke="currentColor" stroke-width="2.200"/><circle cx="16" cy="9" r="6" fill="currentColor"/>',
  overseer: '<path d="M2 12c5-8 15-8 20 0-5 8-15 8-20 0z" fill="none" stroke="currentColor" stroke-width="2.200"/><circle cx="12" cy="12" r="3.600" fill="currentColor"/>',
  drop: '<path d="M12 2C8 8 5.500 11.500 5.500 15a6.500 6.500 0 0 0 13 0C18.500 11.500 16 8 12 2z" fill="currentColor"/>',
  coin: '<circle cx="12" cy="12" r="10" fill="#e9b63a"/><circle cx="12" cy="12" r="6.500" fill="none" stroke="#8a6212" stroke-width="1.800"/>',
  back: '<path d="M12 3v5M12 8l-6 5v8M12 8l6 5v8M12 8v13" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>',
};
const ic = (k, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;
const inSvg = (k, x, y, s, c) => `<svg x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" viewBox="0 0 24 24" color="${c}">${IC[k]}</svg>`;
const coins = n => `<span class="cn">${ic('coin')}${n}</span>`;
const TOP = ['#5d8f6b', '#7ea66b', '#a7b86d', '#ccc27b', '#dfc27b', '#dcaa68', '#cf8d55', '#bd7246', '#a5593a', '#8a4531'];
const HH = 44, RS = 66, LIFT = 5;
const flat = i => [420 + (col[i] - (row[i] - 1) / 2) * 100, 62 + (row[i] - 1) * RS];
const at = (i, L) => { const [x, y] = flat(i); return [x, y - (i < FIRST ? 2 : L[i]) * LIFT]; };
const hexPath = (x, y, k = 1) => `M${x} ${y - HH * k}L${x + 50 * k} ${y - HH / 2 * k}V${y + HH / 2 * k}L${x} ${y + HH * k}L${x - 50 * k} ${y + HH / 2 * k}V${y - HH / 2 * k}Z`;
// Streams that share an edge become one wider channel.
function channels(paths, L, cls, w0, w1) {
  const e = new Map();
  paths.forEach(p => p.forEach((h, j) => { if (j) { const k = p[j - 1] * 100 + h; e.set(k, (e.get(k) || 0) + 1); } if (row[h] === ROWS) e.set(h * 100 + 99, (e.get(h * 100 + 99) || 0) + 1); }));
  let out = '';
  [...e].forEach(([k, n]) => {
    const a = Math.floor(k / 100), b = k % 100, [x1, y1] = at(a, L), [x2, y2] = b === 99 ? [x1, flat(a)[1] + 78] : at(b, L), m = (y1 + y2) / 2;
    out += `<path class="${cls}" d="M${x1} ${y1}C${x1} ${m} ${x2} ${m} ${x2} ${y2}" stroke-width="${w0 + w1 * n}"/>`;
  });
  return out;
}
const tokenSVG = (x, y, t, p, k, L) => {
  const c = COLORS[p], d = DARK[p]; let o = `<ellipse cx="${x}" cy="${y + 17}" rx="21" ry="7" fill="#0005"/><rect x="${x - 19}" y="${y - 20}" width="38" height="38" rx="9" fill="${c}" stroke="#1b1712" stroke-width="2.500"/>${inSvg(t === PORT ? 'port' : t === FARM ? 'farm' : 'monument', x, y - 1, 28, d)}`;
  if (t === FARM) for (let j = 0; j < 3; j++) o += `<circle cx="${x - 9 + j * 9}" cy="${y + 21}" r="4.200" fill="${j < k ? '#8fd14f' : '#0009'}" stroke="#1b1712" stroke-width="1.500"/>`;
  if (t === MON) for (let j = 0; j < 3; j++) o += `<rect x="${x - 14 + j * 10}" y="${y + 17}" width="8" height="8" rx="1.500" fill="${j < k ? '#fff3cf' : '#0009'}" stroke="#1b1712" stroke-width="1.500"/>`;
  return o;
};
function boardSVG(v, o = {}) {
  let land = '', top = '';
  for (let i = 0; i < N; i++) {
    const [x, y] = at(i, v.L), rock = i < FIRST, d = 14 + (rock ? 2 : v.L[i]) * LIFT, c = rock ? '#7f8b8a' : TOP[v.L[i]], wet = v.W[i] > 0, up = v.up?.includes(i);
    const legal = o.legal?.get(i), g = `<path d="M${x - 50} ${y + HH / 2}L${x} ${y + HH}V${y + HH + d}L${x - 50} ${y + HH / 2 + d}Z" fill="${c}"/><path d="M${x - 50} ${y + HH / 2}L${x} ${y + HH}V${y + HH + d}L${x - 50} ${y + HH / 2 + d}Z" fill="#0005"/><path d="M${x + 50} ${y + HH / 2}L${x} ${y + HH}V${y + HH + d}L${x + 50} ${y + HH / 2 + d}Z" fill="${c}"/><path d="M${x + 50} ${y + HH / 2}L${x} ${y + HH}V${y + HH + d}L${x + 50} ${y + HH / 2 + d}Z" fill="#0008"/>
      <path class="top" d="${hexPath(x, y)}" fill="${c}"/>${wet && !rock ? `<path d="${hexPath(x, y, .97)}" fill="#1f86a0" opacity=".42"/>` : ''}${legal ? `<path class="ok ${legal}" d="${hexPath(x, y, .9)}"/>` : ''}${o.sel === i ? `<path class="selx" d="${hexPath(x, y, .92)}"/>` : ''}${up ? `<path class="upx" d="${hexPath(x, y, .92)}"/>` : ''}`;
    land += `<g class="hx ${legal ? 'can' : ''}" data-i="${i}" ${legal ? `tabindex="0" role="button" aria-label="Row ${row[i]}, hex ${col[i] + 1}, level ${v.L[i]}${wet ? ', water ' + v.W[i] : ''}"` : ''}>${g}</g>`;
    if (rock) { if (!i) top += `<text class="lab" x="${x}" y="${y + 26}">Spring</text>`; continue; }
    const t = v.typ[i], ty = y - 9;
    if (t) top += tokenSVG(x, ty, t, v.own[i], v.k[i], v.L);
    top += `<text class="lv" x="${x - 33}" y="${y + 15}">${v.L[i]}</text>`;
    if (wet) top += `${inSvg('drop', x + 28, y + 8, 17, '#e9fbff')}<text class="wc" x="${x + 39}" y="${y + 14}">${v.W[i]}</text>`;
    if (o.last === i) top += `<path class="lastx" d="${hexPath(x, y, .95)}"/>`;
  }
  let pops = '';
  (v.pops || []).forEach(e => { const [x, y] = at(e.i, v.L); pops += `<g class="pop" transform="translate(${x} ${y - 38})"><g>${e.coins ? `<rect x="-24" y="-15" width="48" height="27" rx="13" fill="#2b2008"/>${inSvg('coin', -10, -1, 18, '')}<text x="9" y="6" fill="#ffd977">${e.coins}</text>` : e.vp ? `<rect x="-29" y="-15" width="58" height="27" rx="13" fill="#f3ecdd"/><text y="6" fill="#1f4a2a">+${e.vp} VP</text>` : e.fert ? `<rect x="-22" y="-15" width="44" height="27" rx="13" fill="#25431c"/>${inSvg('farm', -7, -1, 17, '#a5e06a')}<text x="9" y="6" fill="#c9f29c">${e.fert}</text>` : `<rect x="-24" y="-15" width="48" height="27" rx="13" fill="#7c1d14"/>${inSvg('monument', -8, -2, 17, '#fff')}<text x="10" y="6" fill="#fff">−1</text>`}</g></g>`; });
  return `<svg id="${o.id || 'demo'}" class="map" viewBox="0 0 840 ${o.id ? 622 : 640}" role="img" aria-label="The river delta"><defs><pattern id="sea" width="60" height="22" patternUnits="userSpaceOnUse"><path d="M0 12c10-9 20-9 30 0s20 9 30 0" fill="none" stroke="#7fd3df" stroke-opacity=".28" stroke-width="2.500"/></pattern></defs>
    <path d="M10 560Q420 505 830 560V640H10Z" fill="#17606d"/><path d="M10 560Q420 505 830 560V640H10Z" fill="url(#sea)"/>${land}
    <g pointer-events="none">${channels(v.paths, v.L, 'ch1', 8, 5)}${channels(v.paths, v.L, 'ch2', 3, 4)}${channels(v.paths, v.L, 'ch3', 1.5, .4)}<g id="${o.id || 'demo'}-fc"></g>${top}<g id="${o.id || 'demo'}-rt"></g>${pops}</g></svg>`;
}
// Next river, if nothing else changes. While you aim a dig or levee, it includes that change.
function drawForecast() {
  const g = document.getElementById('bd-fc'), rt = document.getElementById('bd-rt'); if (!g || !G?.s) return;
  g.innerHTML = ''; rt.innerHTML = '';
  if (showRoute) rt.innerHTML = `<polyline class="route" points="${showRoute.map(i => at(i, G.s.L).join()).join(' ')}"/>`;
  const d = season(G.s); if (!forecast || showRoute || !d || !['commit', 'act'].includes(G.phase)) return;
  const L = G.s.L.slice(), c = uiCard(), i = ui.i ?? hoverHex;
  if (['dig', 'levee'].includes(c) && i >= FIRST && myTurn() && moveCost({ i }) != null) L[i] += (c === 'dig' ? -1 : 1) * (ui.m || 1);
  const f = flowPaths(L, d.n, d.right); let h = channels(f.paths, G.s.L, 'fc', 1.5, 1.6);
  for (let j = FIRST; j < N; j++) if (f.W[j]) { const [x, y] = at(j, G.s.L), rise = silts(f.W).includes(j); h += `<g transform="translate(${x + 31} ${y - 14})"><circle r="11" fill="#0d3a44" stroke="#dff8fc" stroke-width="1.500" stroke-dasharray="3 2.500"/><text class="fw" y="5">${f.W[j]}</text>${rise ? '<path d="M-5 -14l5 -6l5 6z" fill="#ffcf7a"/>' : ''}</g>`; }
  g.innerHTML = h;
}
function legalMap() {
  const t = myTurn(); if (!t) return null;
  const s = G.s, m = new Map(), c = uiCard();
  if (t.free) { for (let i = FIRST; i < N; i++) if (!s.typ[i]) m.set(i, 'near'); return m; }
  if (!c || c === 'ship' || c === 'market' || c === 'overseer') return null;
  if (needsFrom()) { for (let i = FIRST; i < N; i++) if (s.own[i] === t.p && s.typ[i] === (c === 'port' ? PORT : FARM)) m.set(i, 'near'); return m; }
  for (let i = FIRST; i < N; i++) if (moveCost({ i }) != null) m.set(i, ['dig', 'levee'].includes(c) && !isNear(s, t.p, i) ? 'far' : 'near');
  return m;
}
const boardOpts = () => ({ id: 'bd', legal: legalMap(), sel: ui.i ?? ui.from, last: G.phase === 'act' || G.phase === 'setup' ? G.last?.mv?.i : null });
function drawBoard() { const b = $('#bdbox'); if (b && G?.s) { b.innerHTML = boardSVG(view(), boardOpts()); drawForecast(); } }

// ---------- choosing a move ----------
const uiCard = () => { const t = myTurn(); return !t ? null : t.c === 'overseer' ? ui.card || 'overseer' : t.c; };
const isVia = () => !!myTurn() && myTurn().c === 'overseer';
const needsFrom = () => { const c = uiCard(), p = mySeat(); return (c === 'port' && G.s.cnt[p][0] >= BAL.port.length || c === 'farm' && G.s.cnt[p][1] >= BAL.farm.length) && ui.from == null; };
const mkMove = (x = {}) => { const o = { c: uiCard(), ...x }; if (isVia()) o.via = 1; if (['dig', 'levee'].includes(o.c)) o.m = o.m || ui.m || 1; if (ui.from != null) o.from = ui.from; return o; };
const moveCost = x => { const t = myTurn(); return !t ? null : t.free ? (legalFree(G.s, x.i) ? 0 : null) : cost(G.s, t.p, mkMove(x)); };
function send(mv) {
  const sq = sentSq = G.sq, gid = G.gid; act('do', { g: gid, sq, mv: JSON.stringify(mv) }); render();
  setTimeout(() => { if (G?.gid === gid && G.sq === sq && sentSq === sq) { sentSq = -1; render(); } }, 5000); // no answer: let the player try again
}
function confirm() {
  const c = uiCard(); if (!c) return;
  if (c === 'market') return send(mkMove());
  const mv = c === 'ship' ? mkMove({ route: ui.route }) : mkMove({ i: ui.i });
  if ((c === 'ship' ? !ui.route : ui.i == null) || (!myTurn().free && cost(G.s, mySeat(), mv) == null)) return sfx.buzz();
  send(mv);
}
function clickHex(i) {
  const m = legalMap(); if (!m) return;
  if (!m.has(i)) { if (ui.i != null || ui.from != null) { ui.i = null; ui.from = null; render(); } return; }
  if (needsFrom()) { ui.from = i; sfx.tick(); render(); return; }
  if (ui.i === i) return confirm();
  ui.i = i; if (ui.m === 2 && moveCost({ i }) == null) ui.m = 1; sfx.tick(); render();
}

// ---------- views ----------
const avatar = p => `<span class="av" style="--c:${COLORS[p]};--t:${DARK[p]}">${esc((nm(p)[0] || '?').toUpperCase())}</span>`;
function render() {
  $('#hdr').innerHTML = `${code ? `<span class="code" title="Room code">${esc(code)}</span>` : ''}<button class="ghost" id="mute">${isMuted() ? 'Sound off' : 'Sound on'}</button><a href="../guides/delta.html" target="_blank" class="howto">How to play</a>${code ? '<button class="ghost" id="leave">Leave</button>' : ''}`;
  const app = $('#app'), keep = ['nm', 'cd'].map(id => [id, document.getElementById(id)?.value]), foc = document.activeElement?.id, fh = document.activeElement?.dataset?.i;
  if (!code) app.innerHTML = homeView();
  else if (!loaded) app.innerHTML = `<p class="mute">Joining ${esc(code)}…</p>`;
  else if (!G) app.innerHTML = '<div class="panel"><h2>That room is gone.</h2><p><button id="leave2">Back</button></p></div>';
  else if (!P(me()) && G.phase === 'lobby') app.innerHTML = `<div class="panel stack joinp"><h2>Join room ${esc(code)}</h2><input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('tt_name') || '')}"><button class="go" id="joinhere">Join</button></div>`;
  else app.innerHTML = G.phase === 'lobby' ? lobbyView() : G.phase === 'over' ? overView() : gameView();
  keep.forEach(([id, v]) => { const el = document.getElementById(id); if (el && v != null) el.value = v; });
  if (foc && document.getElementById(foc)) document.getElementById(foc).focus({ preventScroll: true });
  else if (fh != null) document.querySelector(`#bd [data-i="${fh}"]`)?.focus({ preventScroll: true });
  if (G?.s) drawBoard();
  updateTimer();
}
const DEMO = (() => {
  const L = START.slice(), f = flowPaths(L, 4, 1), v = { L, W: f.W, paths: f.paths, typ: Array(N).fill(0), own: Array(N).fill(-1), k: Array(N).fill(0) };
  silts(f.W).forEach(i => { L[i]++; });
  [[12, PORT, 0, 0], [9, FARM, 1, 2], [24, PORT, 1, 0], [16, MON, 0, 2], [31, PORT, 2, 0], [20, MON, 2, 1], [22, FARM, 0, 3]].forEach(([i, t, p, k]) => { v.typ[i] = t; v.own[i] = p; v.k[i] = k; });
  return boardSVG(v);
})();
function homeView() {
  return `<div class="home"><div>
    <h1>The river<br>won’t stay put.</h1>
    <p class="lead">Build where the water is. Better yet, build where it’s going. A strategy board game for 1 to 4.</p>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}
    <div class="stack narrow"><input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('tt_name') || '')}" autocomplete="off">
      <button class="go" id="create">Create a room</button>
      <div class="row"><input id="cd" maxlength="4" placeholder="CODE" autocomplete="off"><button id="join">Join</button></div>
      ${S.mode === 'local' ? '<p class="mute">Test mode: open more tabs to add players.</p>' : ''}</div></div>
    <div class="demo">${DEMO}</div></div>`;
}
const seg = (k, opts, cur) => `<div class="seg">${opts.map(([v, t]) => `<button data-cfg="${k}" data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}" ${isHost() ? '' : 'disabled'}>${t}</button>`).join('')}</div>`;
const bit = (lv, o = {}) => `<svg viewBox="0 0 120 110" class="bit"><path d="M10 45L60 23L110 45V${68}L60 90L10 68Z" transform="translate(0 ${-lv * 5})" fill="${TOP[lv]}"/><path d="M10 68L60 90V104L10 82ZM110 68L60 90V104L110 82Z" transform="translate(0 ${-lv * 5})" fill="#0006"/>${o.in || ''}</svg>`;
function lobbyView() {
  const n = players.length, room = Math.max(0, MAX - n), bots = Math.min(G.cfg?.bots || 0, room), tot = Math.min(n, MAX) + bots;
  return `<div class="lobby">
    <div><h2 class="big">Room ${esc(code)}</h2><p class="mute">Share the code on Discord.</p></div>
    <div class="seatsrow">${players.map((p, i) => `<div class="lseat"><span class="av" style="--c:${COLORS[i % 4]};--t:${DARK[i % 4]}">${esc((p.name[0] || '?').toUpperCase())}</span>${esc(p.name)}${p.id === me() ? '<small>you</small>' : ''}${i >= MAX ? '<small>watching</small>' : ''}</div>`).join('')}${BOTS.slice(0, bots).map((b, i) => `<div class="lseat"><span class="av" style="--c:${COLORS[(n + i) % 4]};--t:${DARK[(n + i) % 4]}">${b[0]}</span>${b}<small>computer</small></div>`).join('')}</div>
    <div class="how3">
      <div><div class="pics">${['dig', 'port', 'ship'].map(c => `<span class="mini-o">${ic(c)}</span>`).join('')}</div><b>Commit</b><span>Pick three orders in secret. They sit out next round.</span></div>
      <div><div class="pics">${bit(3)}${bit(1, { in: `<svg x="42" y="34" width="36" height="36" viewBox="0 0 24 24" color="#e9fbff">${IC.drop}</svg>` })}</div><b>Flow</b><span>Water takes the lower of the two hexes below.</span></div>
      <div><div class="pics">${bit(5, { in: '<path d="M52 24h16l-8 -12z" fill="#ffcf7a"/>' })}</div><b>Silt</b><span>Two or more water raises a hex, so the river moves on.</span></div>
    </div>
    <div class="paying"><span>${ic('port')}wet: coins</span><span>${ic('farm')}flood, then dry: 3 VP</span><span>${ic('ship')}your ports to the sea: 1, 3, 4, 5 VP</span><span>${ic('monument')}at the end, dry by the river: 7 VP a stage</span></div>
    <div class="lbar"><div class="opts"><label>Computer players ${seg('bots', Array.from({ length: room + 1 }, (_, i) => [i, i]), bots)}</label><label>Clock ${seg('pace', Object.entries(PACE).map(([k, v]) => [k, v.n]), G.cfg?.pace || 'normal')}</label><label>City powers ${seg('city', [[0, 'Off'], [1, 'On']], G.cfg?.city || 0)}</label></div>
      ${isHost() ? `<button class="go" id="begin" ${tot >= 2 ? '' : 'disabled'}>${tot >= 2 ? 'Start' : 'Add a player'}</button>` : `<span class="mute">Waiting for ${esc(P(G.hostId)?.name || 'the host')} to start</span>`}</div></div>`;
}
const seasonCard = (r, label) => { const d = season(G.s, r); return d ? `<div class="sea ${label === 'Now' ? 'now' : ''}" title="${esc(d.name)}: ${d.n} streams, ties go ${d.right ? 'right' : 'left'}"><small>${label}</small><b>${d.n}${ic('drop')}</b><svg viewBox="0 0 24 16" class="arr" style="${d.right ? '' : 'transform:scaleX(-1)'}"><path d="M2 8h17M13 2l7 6-7 6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="sr">ties go ${d.right ? 'right' : 'left'}</span></div>` : `<div class="sea off"><small>${label}</small><b>End</b></div>`; };
function playersHTML(v) {
  const s = G.s, ord = G.phase === 'act' ? G.ord : turnOrder(s), cur = current(), can = mySeat() >= 0 && ['commit', 'act'].includes(G.phase);
  return ord.map((p, j) => {
    const id = G.order[p], cards = [0, 1, 2].map(k => { const c = G.cards?.[k]?.[p], known = G.cards?.[k]; return `<i class="oc ${known ? c ? '' : 'nil' : 'bk'} ${G.phase === 'act' && k === G.slot && cur?.p === p ? 'on' : ''}" title="${known ? c ? INFO[c][0] : 'No order' : 'Hidden'}">${ic(known && c ? c : 'back')}</i>`; }).join('');
    const status = G.phase === 'commit' ? (isBot(id) || committed(id) ? '<em class="rdy">ready</em>' : '<em>choosing</em>') : cur?.p === p ? '<em class="rdy">now</em>' : '';
    return `<div class="pl ${cur?.p === p ? 'cur' : ''} ${p === mySeat() ? 'me' : ''}" style="--c:${COLORS[p]}">
      <div class="ph">${avatar(p)}<span class="nm">${esc(nm(p))}</span>${p === mySeat() ? '<em>you</em>' : ''}${status}<b class="vp">${v.vp[p]}</b></div>
      <div class="pr">${coins(v.co[p])}${can && p !== mySeat() ? `<button class="give" data-give="${p}" ${s.co[mySeat()] < 1 ? 'disabled' : ''} title="Give ${esc(nm(p))} 1 coin">Give 1</button>` : ''}<span class="ocs">${G.phase === 'act' || G.phase === 'flow' ? cards : ''}</span></div>
      ${s.rest[p].length && G.phase !== 'flow' ? `<div class="rest"><small>Resting</small>${s.rest[p].map(c => `<i title="${INFO[c][0]}">${ic(c)}</i>`).join('')}</div>` : ''}
      ${s.city[p] ? `<div class="city"><b>${CITY[s.city[p]][0]}</b> ${CITY[s.city[p]][1]}</div>` : ''}</div>`;
  }).join('');
}
const orderBtn = (c, o = {}) => `<button class="ord ${o.cls || ''}" data-ord="${c}" ${o.off ? 'disabled' : ''} title="${esc(INFO[c][2])}">${ic(c)}<b>${INFO[c][0]}</b><small>${o.note || INFO[c][1]}</small></button>`;
function lastLine() {
  const l = G.last, g = G.gift && G.gift.sq === G.sq ? `<p class="said">${avatar(G.gift.p)} gave ${G.gift.n} ${G.gift.n > 1 ? 'coins' : 'coin'} to ${avatar(G.gift.to)}</p>` : '';
  if (!l) return g;
  const c = l.mv?.c, t = !l.mv ? 'took 1 coin instead' : { dig: `dug down ${l.mv.m || 1}`, levee: `built up ${l.mv.m || 1}`, port: l.mv.from >= 0 && l.card ? 'moved a port' : 'built a port', farm: 'planted a farm', monument: 'raised a monument', ship: `shipped for ${l.vp} VP`, market: 'took 3 coins' }[c];
  return `${g}<p class="said">${avatar(l.p)} ${t}</p>`;
}
function trayHTML() {
  const s = G.s, p = mySeat();
  if (p < 0) return `<h3>Watching</h3>${lastLine()}`;
  if (G.phase === 'flow') { const st = view().stage; return `<h3>${st === 'run' ? 'The river runs' : st === 'silt' ? 'Silt settles' : 'Harvest'}</h3><p class="mute">${st === 'run' ? 'Always to the lower hex.' : st === 'silt' ? 'Two or more water raises a hex.' : 'Ports pay coins. Dry farms pay VP.'}</p>`; }
  if (G.phase === 'commit') {
    if (committed(me())) return `<h3>Locked in</h3><div class="slots">${(mySecret()?.o || []).map(([c], i) => `<div class="slot full"><small>${ROMAN[i]}</small>${ic(c)}<b>${INFO[c][0]}</b></div>`).join('')}</div><p class="mute">Waiting for the others.</p>`;
    return `<h3>Pick 3 orders</h3><div class="slots">${ROMAN.map((r, i) => plan[i] ? `<button class="slot full" data-unslot="${i}" title="Take it back"><small>${r}</small>${ic(plan[i])}<b>${INFO[plan[i]][0]}</b></button>` : `<div class="slot"><small>${r}</small></div>`).join('')}</div>
      <div class="ords">${CARDS.map(c => { const rest = s.rest[p].includes(c), used = plan.includes(c), dead = c === 'overseer' && !s.rest[p].some(x => !['overseer', 'market'].includes(x)); return orderBtn(c, { off: rest || used || dead || plan.length >= 3, cls: rest ? 'resting' : used ? 'used' : '', note: rest ? 'resting' : c === 'port' ? (s.cnt[p][0] < BAL.port.length ? `${BAL.port[s.cnt[p][0]]} coins` : `move: ${BAL.move}`) : c === 'farm' ? (s.city[p] === 'mill' ? '1 coin' : s.cnt[p][1] < BAL.farm.length ? `${BAL.farm[s.cnt[p][1]]} coins` : `move: ${BAL.move}`) : '' }); }).join('')}</div>
      <button class="go wide" id="lock" ${plan.length === 3 ? '' : 'disabled'}>Lock in</button>`;
  }
  const cur = current(), t = myTurn();
  if (!t) {
    if (!cur) return `<h3>Slot ${ROMAN[G.slot]}</h3><p class="mute">Opening orders…</p>${lastLine()}`;
    if (cur.p === p) return '<h3>Sending…</h3>';
    return `<h3>${esc(nm(cur.p))}</h3><div class="bigc">${ic(cur.c || 'back')}<b>${cur.c ? INFO[cur.c][0] : ''}</b></div>${lastLine()}`;
  }
  // my decision
  const c = uiCard(), via = isVia(); let body = '', ready = false, price = null;
  if (t.free) { body = `<p>${c === 'port' ? 'Place your free port. Wet hexes earn coins.' : 'Place your free farm. A wet hex gives it a head start.'}</p>`; ready = ui.i != null; price = 0; }
  else if (via && !ui.card) body = `<p>Use which resting order?</p><div class="ords">${s.rest[p].filter(x => !['overseer', 'market'].includes(x)).map(x => orderBtn(x)).join('') || '<p class="mute">Nothing is resting.</p>'}</div>`;
  else if (c === 'market') { body = '<p>Take 3 coins.</p>'; ready = true; price = 0; }
  else if (c === 'ship') {
    const o = shipOptions(s, p, via ? BAL.overseer : 0);
    body = o.length ? `<div class="routes">${o.slice(0, 6).map((r, j) => `<button data-route="${j}" class="${ui.route && ui.route.join() === r.route.join() ? 'on' : ''}"><b>${r.vp} VP</b><span>${r.ports} ${r.ports > 1 ? 'ports' : 'port'}${Object.entries(r.pay).map(([q, v]) => `, pay ${v} to ${avatar(+q)}`).join('')}</span></button>`).join('')}</div>` : '<p class="mute">No route you can use. Your ports are dry, or you can’t pay the tolls.</p>';
    if (ui.route) { ready = true; price = cost(s, p, mkMove({ route: ui.route })); }
  } else {
    const none = !legalMap()?.size;
    if (['dig', 'levee'].includes(c)) body = `<div class="seg"><button data-m="1" class="${ui.m === 2 ? '' : 'on'}">1 level</button><button data-m="2" class="${ui.m === 2 ? 'on' : ''}">2 levels</button></div>`;
    body += `<p class="${none ? 'mute' : ''}">${none ? 'You can’t afford this anywhere.' : needsFrom() ? `Pick the ${c} to move.` : ui.from != null ? 'Now pick where it goes.' : c === 'monument' ? 'Pick a dry hex, or add a stage to yours.' : 'Pick a hex.'}</p>`;
    if (ui.i != null) { price = moveCost({ i: ui.i }); ready = price != null; }
  }
  return `<div class="yours"><h3>${t.free ? 'Your turn' : `Your order ${ROMAN[G.slot]}`}</h3><div class="bigc">${ic(via && ui.card ? c : t.c)}<b>${via ? 'Overseer' + (ui.card ? ': ' + INFO[c][0] : '') : INFO[t.c][0]}</b></div>${body}
    <button class="go wide" id="ok" ${ready ? '' : 'disabled'}>${ready ? price ? `Do it ${coins(price)}` : 'Do it' : 'Do it'}</button>
    ${t.free ? '' : `<div class="row"><button class="ghost" id="cash">Skip, take 1 coin</button>${via && ui.card ? '<button class="ghost" id="reback">Back</button>' : ''}</div>`}</div>${lastLine()}`;
}
function gameView() {
  const v = view(), t = !!myTurn() || (G.phase === 'commit' && mySeat() >= 0 && !committed(me()));
  return `<div class="dl">
    <div class="topbar"><div class="rnd"><small>Round</small><b>${G.phase === 'setup' ? 'Setup' : `${G.phase === 'flow' ? G.s.r - 1 : G.s.r}<i>/${BAL.rounds}</i>`}</b></div>
      ${G.phase === 'flow' ? '' : seasonCard(G.s.r, 'Now') + seasonCard(G.s.r + 1, 'Next')}
      <button class="ghost ${forecast ? 'on' : ''}" id="fc" aria-pressed="${forecast}">Forecast<kbd>F</kbd></button>
      <div class="clock"><div class="tbar"><i id="tb"></i></div><span id="tn"></span></div></div>
    <div class="cols"><div class="tray ${t ? 'hot' : ''}">${trayHTML()}</div><div class="bdbox" id="bdbox"></div><div class="pls">${playersHTML(v)}</div></div>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}</div>`;
}
function overView() {
  const r = ranking(G.final), w = r[0], tie = r.filter(x => x.total === w.total && x.stages === w.stages && x.purse === w.purse);
  return `<div class="over"><h2 class="big">${esc(tie.map(x => nm(x.p)).join(' and '))} ${tie.length > 1 ? 'share' : 'wins'} the delta</h2>
    <div class="ocols"><table><thead><tr><th></th><th title="Shipping">${ic('ship')}<span>Ships</span></th><th title="Farms">${ic('farm')}<span>Farms</span></th><th title="Monuments">${ic('monument')}<span>Monuments</span></th><th title="1 VP for every 5 coins">${ic('coin')}<span>Coins</span></th><th>Total</th></tr></thead>
      <tbody>${r.map(x => `<tr class="${tie.includes(x) ? 'win' : ''}"><td class="who">${avatar(x.p)}<span>${esc(nm(x.p))}</span></td><td>${x.ship}</td><td>${x.farm}</td><td>${x.mon}</td><td>${x.coins}</td><td class="tot">${x.total}</td></tr>`).join('')}</tbody></table>
      <div class="bdbox" id="bdbox"></div></div>
    ${isHost() ? '<div class="row center"><button class="go" id="again">Play again</button><button id="tolobby">Back to lobby</button></div>' : ''}</div>`;
}
function updateTimer() {
  const b = document.getElementById('tb'); if (!b) return;
  const on = G.deadline && G.phase !== 'flow', l = left();
  b.parentElement.parentElement.style.visibility = on ? '' : 'hidden';
  b.style.width = Math.min(100, l / (G.span || 1) * 100) + '%'; b.parentElement.classList.toggle('low', l <= 5); document.getElementById('tn').textContent = l + 's';
}

// ---------- input ----------
document.addEventListener('pointerover', e => {
  const h = e.target.closest?.('#bd [data-i]'), i = h ? +h.dataset.i : -1, r = e.target.closest?.('[data-route]');
  if (r && myTurn()) { const o = shipOptions(G.s, mySeat(), isVia() ? BAL.overseer : 0)[+r.dataset.route]; showRoute = o?.route || null; drawForecast(); }
  else if (showRoute && !r) { showRoute = ui.route || null; drawForecast(); }
  if (i !== hoverHex) { hoverHex = i; if (['dig', 'levee'].includes(uiCard())) drawForecast(); }
});
document.addEventListener('click', e => {
  const h = e.target.closest('#bd [data-i]'); if (h) { unlockAudio(); clickHex(+h.dataset.i); return; }
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  unlockAudio(); const id = b.id, d = b.dataset;
  const nameIn = () => { const n = ($('#nm')?.value || '').trim().slice(0, 16); if (!n) { errMsg = 'Type your name first.'; render(); return null; } ls.set('tt_name', n); return n; };
  if (d.ord) {
    if (G.phase === 'commit') { if (plan.length < 3 && !plan.includes(d.ord)) { plan.push(d.ord); sfx.tick(); render(); } }
    else { ui = { card: d.ord }; sfx.tick(); render(); }
  } else if (d.unslot) { plan.splice(+d.unslot, 1); render(); }
  else if (d.m) { ui.m = +d.m; if (ui.i != null && moveCost({ i: ui.i }) == null) ui.i = null; render(); }
  else if (d.route) { ui.route = shipOptions(G.s, mySeat(), isVia() ? BAL.overseer : 0)[+d.route]?.route; showRoute = ui.route; sfx.tick(); render(); }
  else if (d.give) act('give', { g: G.gid, to: +d.give });
  else if (d.cfg) act('cfg', { cfg: { [d.cfg]: d.cfg === 'pace' ? d.v : +d.v } });
  else if (id === 'lock') lockIn();
  else if (id === 'ok') confirm();
  else if (id === 'cash') send(null);
  else if (id === 'reback') { ui = {}; showRoute = null; render(); }
  else if (id === 'fc') { forecast = !forecast; render(); }
  else if (id === 'mute') { toggleMute(); render(); }
  else if (id === 'leave' || id === 'leave2') leave();
  else if (id === 'create') { const n = nameIn(); if (n) createRoom(n); }
  else if (id === 'join') { const n = nameIn(), c = ($('#cd').value || '').trim().toUpperCase(); if (n && c.length === 4) joinRoom(c, n); }
  else if (id === 'joinhere') { const n = nameIn(); if (n) S.set(`rooms/${code}/pub/players/${me()}`, { name: n, joined: S.now() }); }
  else if (id === 'begin' || id === 'again') act('begin');
  else if (id === 'tolobby') act('lobby');
});
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') { if (e.target.id === 'cd') $('#join')?.click(); else ($('#joinhere') || $('#create'))?.click(); } return; }
  if (!G?.s || e.ctrlKey || e.metaKey || e.altKey) return;
  const h = e.target.closest?.('[data-i]');
  if ((e.key === 'Enter' || e.key === ' ') && h) { e.preventDefault(); clickHex(+h.dataset.i); }
  else if (e.key === 'f' || e.key === 'F') { forecast = !forecast; render(); }
  else if (e.key === 'Escape') { ui = ui.card ? { card: ui.card } : {}; showRoute = null; render(); }
});

// ---------- boot ----------
(async () => {
  try { S = await makeStore('delta'); } catch (e) { $('#app').innerHTML = `<p class="err">Could not connect: ${esc(e?.message || e)}</p>`; return; }
  window.DELTA = { // for tests
    get G() { return G; }, get pub() { return pub; }, get code() { return code; }, get seat() { return mySeat(); }, get turn() { return myTurn(); }, get isHost() { return isHost(); },
    auto() { // play my next decision the way a computer player would
      if (G?.phase === 'commit' && mySeat() >= 0 && !committed(me())) { plan = botPlan(G.s, mySeat()); lockIn(); return 'commit'; }
      const t = myTurn(); if (!t) return null;
      send(t.free ? botSetup(G.s, t.p, t.c) : botMove(G.s, t.p, t.c)); return t.c;
    },
  };
  const rc = (Q.get('room') || '').toUpperCase();
  if (/^[A-Z]{4}$/.test(rc)) enter(rc); else render();
  let lastSec = -1;
  setInterval(beat, 4000); setInterval(checkHost, 2000);
  setInterval(() => {
    hostStep(); updateTimer();
    if (!G?.deadline || !(myTurn() || (G.phase === 'commit' && !committed(me()) && mySeat() >= 0))) return;
    const l = left(); if (l !== lastSec) { lastSec = l; if (l <= 5 && l > 0) sfx.tick(); }
  }, 200);
})();
