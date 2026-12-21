import { makeStore, newRoomCode, esc, shuffle, ls, Q, sfx, unlockAudio, isMuted, toggleMute } from '../kit/party.js';

// ---------- settings ----------
const FAST = Q.has('fast');
const T = FAST ? { pack: 8, tip: 5, crate: 4, end: 6 } : { pack: 45, tip: 20, crate: 20, end: 30 };
// 0-2 are legal goods, 3-5 are contraband
export const GOODS = [
  { n: 'Tea', i: '🍵', v: 2 }, { n: 'Tools', i: '🔧', v: 3 }, { n: 'Silk', i: '🧣', v: 4 },
  { n: 'Fireworks', i: '🎆', v: 6 }, { n: 'Parrots', i: '🦜', v: 7 }, { n: 'Fake crowns', i: '👑', v: 9 },
];
const COUNTS = [36, 30, 24, 14, 10, 6];
const HAND = 6, MAXPACK = 5, START = 20, FINE = 2, TIP = 2, BONUS = [6, 3];
// Order of the day: one per round, round 1 is always the quiet shift
const LAWS = [
  { id: 'calm', n: 'Quiet shift', i: '☕', t: 'Nothing unusual today.' },
  { id: 'ban0', n: 'Tea ban', i: '🍵', ban: 0, t: 'Tea is contraband this round.' },
  { id: 'ban1', n: 'Tools ban', i: '🔧', ban: 1, t: 'Tools are contraband this round.' },
  { id: 'ban2', n: 'Silk ban', i: '🧣', ban: 2, t: 'Silk is contraband this round.' },
  { id: 'double', n: 'Crackdown', i: '⚖️', t: 'All fines are doubled.' },
  { id: 'cap', n: 'Tight purses', i: '👛', t: 'Bribes are capped at 3 coins.' },
  { id: 'quota', n: 'Quota day', i: '📋', t: 'The inspector must open at least one crate.' },
  { id: 'lazy', n: 'Short-staffed', i: '😴', t: 'The inspector can open 2 crates at most.' },
  { id: 'hazard', n: 'Reward posted', i: '👀', t: 'Correct tips pay double.' },
];
const AV_COLORS = ['#ffd23f', '#ff8fa3', '#9bf6ff', '#caffbf', '#ffc6ff', '#fdffb6', '#bdb2ff', '#ffadad'];

const $ = s => document.querySelector(s);
let S, code = null, pub = null, G = null, players = [], unsub = [], errMsg = '', loaded = false;
const lastK = {};
let myK = 0, sel = [], decl = null, selKey = '', lastSeen = {};

// ---------- derived ----------
const me = () => S.uid;
const isHost = () => G && G.hostId === me();
const arr = v => Array.isArray(v) ? v : (v ? Object.values(v) : []);
const P = id => players.find(p => p.id === id);
const nameOf = id => P(id)?.name || G?.names?.[id] || '?';
const orderOf = g => arr(g?.order);
const inspOf = g => { const o = orderOf(g); return o.length ? o[(g.r || 0) % o.length] : null; };
const shipOf = g => orderOf(g).filter(id => id !== inspOf(g));
const lawOf = g => LAWS.find(l => l.id === arr(g?.laws)[g.r || 0]) || LAWS[0];
const fineOf = l => l.id === 'double' ? FINE * 2 : FINE;
const capOf = l => l.id === 'cap' ? 3 : 99;
const isBad = (c, d, l) => c !== d || c === l.ban;
const role = () => !G || !orderOf(G).includes(me()) ? 'watch' : inspOf(G) === me() ? 'insp' : 'ship';
const hand = id => arr(G?.hands?.[id]);
const coins = id => G?.coins?.[id] || 0;
const stallOf = (g, id) => { const s = g?.stall?.[id] || {}; return GOODS.map((_, i) => s[i] || 0); };
const left = () => Math.max(0, Math.ceil(((G?.deadline || 0) - S.now()) / 1000));
const av = id => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0; return AV_COLORS[Math.abs(h) % AV_COLORS.length]; };
const chip = (id, extra = '') => `<span class="pchip ${id === me() ? 'me' : ''} ${extra}"><span class="av" style="background:${av(id)}">${esc((nameOf(id)[0] || '?').toUpperCase())}</span>${esc(nameOf(id))}</span>`;
const offer = (g, id) => Math.max(0, Math.min(pub?.bribe?.[id] || 0, capOf(lawOf(g)), g.coins?.[id] || 0));

export function finalScores(g) {
  const ids = orderOf(g), out = {};
  ids.forEach(id => { const st = stallOf(g, id); out[id] = { coins: g.coins?.[id] || 0, goods: st.reduce((s, n, t) => s + n * GOODS[t].v, 0), bonus: 0, tags: [] }; });
  [0, 1, 2].forEach(t => {
    const cs = ids.map(id => stallOf(g, id)[t]), top = Math.max(...cs);
    if (top <= 0) return;
    const firsts = ids.filter((_, i) => cs[i] === top);
    firsts.forEach(id => { out[id].bonus += BONUS[0]; out[id].tags.push({ t, pts: BONUS[0] }); });
    if (firsts.length === 1) {
      const sec = Math.max(...cs.filter(c => c < top), 0);
      if (sec > 0) ids.filter((_, i) => cs[i] === sec).forEach(id => { out[id].bonus += BONUS[1]; out[id].tags.push({ t, pts: BONUS[1] }); });
    }
  });
  ids.forEach(id => { out[id].total = out[id].coins + out[id].goods + out[id].bonus; });
  return out;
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
const freshDeck = () => shuffle(COUNTS.flatMap((n, t) => Array(n).fill(t)));

function begin(g) {
  const ids = shuffle(players.map(p => p.id)).slice(0, 6);
  if (ids.length < 3) return;
  const laps = g.cfg?.laps || (ids.length <= 4 ? 2 : 1), total = ids.length * laps;
  const deck = freshDeck(), hands = {}, stall = {}, cn = {};
  ids.forEach(id => { hands[id] = deck.splice(0, HAND); stall[id] = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }; cn[id] = START; });
  const rest = shuffle(LAWS.slice(1).map(l => l.id));
  const laws = Array.from({ length: total }, (_, i) => i === 0 ? 'calm' : rest[(i - 1) % rest.length]);
  startRound({ phase: 'pack', hostId: g.hostId, cfg: { laps }, order: ids, names: Object.fromEntries(players.map(p => [p.id, p.name])), total, laws, deck, disc: [], hands, stall, coins: cn, r: 0, gid: Math.random().toString(36).slice(2, 8) });
}
function startRound(g) {
  const { crate, pk, res, tipBy, tipWin, ...rest } = g;
  setGame({ ...rest, phase: 'pack', c0: { ...g.coins }, deadline: S.now() + T.pack * 1000, span: T.pack }, { packs: null, tips: null, bribe: null, judge: null });
}
function validPack(g, id, p) {
  if (!p || p.r !== g.r) return false;
  const c = arr(p.c), l = lawOf(g);
  if (c.length < 1 || c.length > MAXPACK || ![0, 1, 2].includes(p.d) || p.d === l.ban) return false;
  const h = arr(g.hands?.[id]).slice();
  return c.every(x => { const i = h.indexOf(x); if (i < 0) return false; h.splice(i, 1); return true; });
}
function autoPack(g, id) {
  const h = arr(g.hands?.[id]), l = lawOf(g), c = h[0];
  return { c: [c], d: c <= 2 && c !== l.ban ? c : [0, 1, 2].find(x => x !== l.ban) };
}
function resolve(g, id, v) {
  const l = lawOf(g), I = inspOf(g), cards = arr(g.pk?.[id]), d = g.crate[id].d;
  const res = { ...(g.res || {}) }, cn = { ...g.coins }, disc = arr(g.disc).slice();
  if (res[id]) return null;
  const opened = Object.values(res).filter(x => x.v === 'open').length;
  const pending = shipOf(g).filter(x => !res[x]).length;
  if (v === 'open' && l.id === 'lazy' && opened >= 2) return null;
  if (v !== 'open' && l.id === 'quota' && !opened && pending === 1) v = 'open';
  let b = 0;
  if (v === 'bribe') { b = offer(g, id); if (b <= 0) v = 'pass'; }
  const bad = cards.filter(c => isBad(c, d, l));
  let pay = 0, keep = cards;
  if (v === 'bribe') { cn[id] -= b; cn[I] += b; }
  if (v === 'open') {
    const f = fineOf(l);
    if (!bad.length) { pay = Math.min(f * cards.length, cn[I]); cn[I] -= pay; cn[id] += pay; }
    else { pay = -Math.min(f * bad.length, cn[id]); cn[id] += pay; cn[I] -= pay; keep = cards.filter(c => !isBad(c, d, l)); disc.push(...bad); }
  }
  const st = stallOf(g, id); keep.forEach(c => st[c]++);
  res[id] = { v, b, pay, n: cards.length, bad: v === 'open' ? bad.length : 0, ...(v === 'open' ? { cards } : {}) };
  return { ...g, res, coins: cn, disc, stall: { ...g.stall, [id]: Object.fromEntries(st.map((n, i) => [i, n])) } };
}
function settle(g) {
  const l = lawOf(g), cn = { ...g.coins }, tipWin = {};
  Object.entries(g.tipBy || {}).forEach(([by, to]) => {
    const r = g.res?.[to];
    if (r && r.v === 'open' && r.bad > 0) { const p = l.id === 'hazard' ? TIP * 2 : TIP; cn[by] += p; tipWin[by] = p; }
  });
  return { ...g, coins: cn, tipWin, phase: 'roundEnd', deadline: S.now() + T.end * 1000, span: T.end };
}
function nextRound(g) {
  if (g.r + 1 >= g.total) { setGame({ ...g, phase: 'over', deadline: 0 }); return; }
  let deck = arr(g.deck).slice(), disc = arr(g.disc).slice();
  const hands = {};
  orderOf(g).forEach(id => {
    const h = arr(g.hands?.[id]).slice();
    while (h.length < HAND) {
      if (!deck.length) { deck = disc.length ? shuffle(disc) : freshDeck(); disc = []; }
      h.push(deck.pop());
    }
    hands[id] = h;
  });
  startRound({ ...g, r: g.r + 1, hands, deck, disc });
}

function hostHandle() {
  if (!isHost() || !G) return;
  const acts = pub?.act || {};
  for (const [uid, A] of Object.entries(acts)) {
    if (!A || A.k === lastK[uid]) continue;
    lastK[uid] = A.k;
    apply(uid, A);
  }
  hostStep();
}
function apply(uid, A) {
  const g = G;
  switch (A.a) {
    case 'cfg': if (uid === g.hostId && g.phase === 'lobby') setGame({ ...g, cfg: { ...g.cfg, ...A.cfg } }); break;
    case 'begin': if (uid === g.hostId && (g.phase === 'lobby' || g.phase === 'over')) begin(g); break;
    case 'next': if (g.phase === 'roundEnd' && A.r === g.r && (uid === g.hostId || uid === inspOf(g))) nextRound(g); break;
    case 'lobby': if (uid === g.hostId && g.phase === 'over') setGame({ phase: 'lobby', hostId: g.hostId, cfg: g.cfg || {} }); break;
  }
}
// Moves the round along when everyone has acted or the clock runs out. Safe to call as often as we like.
function hostStep() {
  if (!isHost() || !G) return;
  const g = G, now = S.now(), sh = shipOf(g);
  if (g.phase === 'pack') {
    const packs = pub?.packs || {};
    if (sh.every(id => validPack(g, id, packs[id])) || now > g.deadline + 2500) {
      const hands = { ...g.hands }, crate = {}, pk = {};
      sh.forEach(id => {
        const p = validPack(g, id, packs[id]) ? packs[id] : autoPack(g, id), h = arr(hands[id]).slice();
        arr(p.c).forEach(c => h.splice(h.indexOf(c), 1));
        hands[id] = h; pk[id] = arr(p.c); crate[id] = { n: arr(p.c).length, d: p.d };
      });
      setGame({ ...g, phase: 'tip', hands, crate, pk, deadline: now + T.tip * 1000, span: T.tip });
    }
  } else if (g.phase === 'tip') {
    const tips = pub?.tips || {};
    if (sh.every(id => tips[id] != null) || now > g.deadline) {
      const tipBy = {};
      sh.forEach(id => { const t = tips[id]; if (t && t !== id && sh.includes(t)) tipBy[id] = t; });
      const span = T.crate * sh.length;
      setGame({ ...g, phase: 'inspect', tipBy, deadline: now + span * 1000, span });
    }
  } else if (g.phase === 'inspect') {
    let ng = g, changed = false;
    const J = pub?.judge || {};
    sh.forEach(id => { const j = J[id]; if (j && j.r === g.r && !ng.res?.[id]) { const x = resolve(ng, id, j.v); if (x) { ng = x; changed = true; } } });
    if (now > ng.deadline) {
      const pend = sh.filter(id => !ng.res?.[id]);
      if (lawOf(ng).id === 'quota' && pend.length && !Object.values(ng.res || {}).some(x => x.v === 'open')) ng = resolve(ng, pend[Math.floor(Math.random() * pend.length)], 'open') || ng;
      pend.forEach(id => { if (!ng.res?.[id]) ng = resolve(ng, id, 'pass') || ng; });
      changed = true;
    }
    if (sh.every(id => ng.res?.[id])) { ng = settle(ng); changed = true; }
    if (changed) setGame(ng);
  } else if (g.phase === 'roundEnd') {
    if (now > g.deadline) nextRound(g);
  }
}

// ---------- rooms ----------
async function createRoom(name) {
  const c = await newRoomCode(S);
  await S.set(`rooms/${c}`, {
    meta: { created: S.now(), game: 'nothing-to-declare' },
    pub: { game: { phase: 'lobby', hostId: me(), cfg: {} }, players: { [me()]: { name, joined: S.now() } } },
  });
  enter(c);
}
async function joinRoom(c, name) {
  const m = await S.get(`rooms/${c}/meta`);
  if (!m) { errMsg = `No room called ${c}.`; render(); return; }
  if (m.game !== 'nothing-to-declare') { errMsg = `${c} is a room for a different game.`; render(); return; }
  await S.set(`rooms/${c}/pub/players/${me()}`, { name, joined: S.now() });
  enter(c);
}
function enter(c) {
  code = c; loaded = false; errMsg = '';
  const q = new URLSearchParams(location.search); q.set('room', c); history.replaceState(null, '', location.pathname + '?' + q);
  unsub.forEach(u => u()); unsub = [];
  unsub.push(S.on(`rooms/${c}/pub`, v => {
    pub = v; loaded = true; G = v?.game || null;
    players = Object.entries(v?.players || {}).map(([id, p]) => ({ id, ...p })).sort((a, b) => a.joined - b.joined);
    hostHandle(); react(); render();
  }, e => { errMsg = 'Connection problem: ' + (e?.message || e); render(); }));
  render();
}
function leave() {
  if (code && G?.phase === 'lobby') S.remove(`rooms/${code}/pub/players/${me()}`);
  unsub.forEach(u => u()); unsub = []; code = null; pub = null; G = null;
  history.replaceState(null, '', location.pathname + (Q.has('local') ? '?local' + (FAST ? '&fast' : '') : ''));
  render();
}

// ---------- sounds and local state ----------
function react() {
  if (!G) return;
  const key = `${G.gid}_${G.r}`;
  if (key !== selKey) { selKey = key; sel = []; decl = null; }
  const nres = Object.keys(G.res || {}).length;
  if (G.phase !== lastSeen.phase) {
    if (G.phase === 'pack' || G.phase === 'over') window.scrollTo(0, 0);
    if (G.phase === 'pack') sfx.pop();
    else if (G.phase === 'tip') sfx.skip();
    else if (G.phase === 'inspect') sfx.gong();
    else if (G.phase === 'over') { sfx.fanfare(); confetti(); }
  }
  if (nres > (lastSeen.nres || 0) && lastSeen.key === key) {
    const fresh = Object.entries(G.res).find(([id]) => !lastSeen.ids?.includes(id))?.[1];
    if (fresh?.v === 'open') { if (fresh.bad) { sfx.buzz(); flash('#e63946'); } else { sfx.ding(); flash('#3ddc84'); } }
    else if (fresh?.v === 'bribe') sfx.zap(); else sfx.pop();
  }
  lastSeen = { phase: G.phase, nres, key, ids: Object.keys(G.res || {}) };
}
function flash(c) { const d = document.createElement('div'); d.className = 'flash'; d.style.background = c; document.body.appendChild(d); setTimeout(() => d.remove(), 600); }
function confetti() {
  const cols = ['#ffd23f', '#ff6b5b', '#2ec4b6', '#fff8ec', '#bdb2ff'];
  for (let i = 0; i < 90; i++) {
    const d = document.createElement('div'); d.className = 'conf';
    d.style.left = Math.random() * 100 + 'vw'; d.style.background = cols[i % cols.length];
    d.style.animationDuration = 2 + Math.random() * 2.5 + 's'; d.style.animationDelay = Math.random() * .8 + 's';
    document.body.appendChild(d); setTimeout(() => d.remove(), 5500);
  }
}
function seal() {
  if (!G || G.phase !== 'pack' || role() !== 'ship' || pub?.packs?.[me()]) return;
  const h = hand(me()), c = sel.map(i => h[i]).filter(x => x != null), l = lawOf(G);
  if (!c.length) return;
  const d = decl != null && decl !== l.ban ? decl : (c.find(x => x <= 2 && x !== l.ban) ?? [0, 1, 2].find(x => x !== l.ban));
  S.set(`rooms/${code}/pub/packs/${me()}`, { c, d, r: G.r });
}

// ---------- rendering ----------
const goodCard = (t, opts = {}) => `<div class="gc g${t} ${t > 2 ? 'contra' : ''} ${opts.sel ? 'sel' : ''} ${opts.small ? 'small' : ''} ${opts.banned ? 'banned' : ''}" ${opts.data || ''}>
  <span class="val">${GOODS[t].v}</span><span class="ic">${GOODS[t].i}</span><span class="nm">${GOODS[t].n}</span></div>`;
const coin = n => `<span class="coin">${n}</span>`;

function render() {
  $('#hdr').innerHTML = `${code ? `<span class="code" title="Room code">${esc(code)}</span>` : ''}
    <button class="ghost" id="mute">${isMuted() ? 'Sound off' : 'Sound on'}</button>
    <a href="../guides/nothing-to-declare.html" target="_blank" class="howto">How to play</a>
    ${code ? `<button class="ghost" id="leave">Leave</button>` : ''}`;
  const app = $('#app');
  if (!code) app.innerHTML = homeView();
  else if (!loaded) app.innerHTML = `<p class="mute">Joining ${esc(code)}…</p>`;
  else if (!G) app.innerHTML = `<div class="panel"><h2>That room is gone.</h2><p><button id="leave2">Back</button></p></div>`;
  else if (!P(me()) && G.phase === 'lobby') app.innerHTML = joinHereView();
  else app.innerHTML = G.phase === 'lobby' ? lobbyView() : G.phase === 'over' ? overView() : gameView();
  updateTimer();
}
function homeView() {
  return `<div class="home"><div>
    <h1>Pack a crate.<br>Lie about it.<br><span style="color:var(--gold)">Bribe the inspector.</span></h1>
    <p class="lead">A smuggling card game for 3 to 6, played out loud. Richest smuggler wins.</p>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}
    <div class="stack" style="max-width:460px">
      <input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('tt_name') || '')}" autocomplete="off">
      <button class="go" id="create">Create a room</button>
      <div class="row"><input id="cd" maxlength="4" placeholder="CODE" autocomplete="off"><button id="join">Join</button></div>
      ${S.mode === 'local' ? `<p class="mute">Test mode: open more tabs to add players.</p>` : ''}
    </div></div>
    <div class="demo"><div class="crate demo1"><div class="lid"><b>4 ×</b> ${GOODS[0].i}</div><div class="stamp ok">CLEARED</div></div>
      <div class="fan">${[0, 4, 5].map(t => goodCard(t)).join('')}</div></div></div>`;
}
function joinHereView() {
  return `<div class="panel stack" style="max-width:460px;margin:40px auto"><h2>Join room ${esc(code)}</h2>
    <input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('tt_name') || '')}"><button class="go" id="joinhere">Join</button></div>`;
}
function lobbyView() {
  const n = players.length, ok = n >= 3, laps = G.cfg?.laps || (n <= 4 ? 2 : 1);
  return `<div class="stack" style="max-width:900px;margin:0 auto;gap:22px">
    <div><h2 style="font-size:40px">Who's on the dock?</h2>
      <p class="mute" style="margin:6px 0 0">Share code <b style="color:var(--ink)">${esc(code)}</b> on Discord. 3 to 6 players.</p></div>
    <div class="panel"><div class="row">${players.map(p => chip(p.id)).join('')}</div>
      ${n > 6 ? `<p class="mute" style="margin:10px 0 0">Only 6 can play. The rest watch.</p>` : ''}</div>
    <div class="steps">
      <div class="panel"><div class="big">📦</div><b>Pack</b><span>Put 1 to 5 cards in your crate and say it's all one legal good.</span></div>
      <div class="panel"><div class="big">🗣️</div><b>Talk</b><span>Convince the inspector. Slide over a bribe if you have to.</span></div>
      <div class="panel"><div class="big">🔍</div><b>Open?</b><span>Caught lying, you pay. Opened while honest, the inspector pays you.</span></div>
    </div>
    <div class="panel row" style="justify-content:space-between">
      <div class="row"><span class="mute">Turns as inspector, each:</span><div class="seg">${[1, 2].map(v => `<button data-cfg="laps" data-v="${v}" class="${laps === v ? 'on' : ''}" ${isHost() ? '' : 'disabled'}>${v}</button>`).join('')}</div>
        <span class="mute">${Math.min(n, 6) * laps} rounds</span></div>
      ${isHost() ? `<button class="go" id="begin" ${ok ? '' : 'disabled'}>${ok ? 'Open the dock' : 'Need 3 players'}</button>` : `<span class="mute">Waiting for ${esc(nameOf(G.hostId))} to start</span>`}
    </div></div>`;
}
function sideHTML() {
  const I = inspOf(G), end = G.phase === 'roundEnd';
  return orderOf(G).map(id => {
    const st = stallOf(G, id), hid = st[3] + st[4] + st[5], d = end ? coins(id) - (G.c0?.[id] ?? coins(id)) : 0;
    return `<div class="stall ${id === I ? 'insp' : ''}">
      <div class="row top">${chip(id)}${id === I ? '<span class="badge">🔍 Inspector</span>' : ''}<span class="sp"></span>${d ? `<span class="delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${d}</span>` : ''}${coin(coins(id))}</div>
      <div class="goods">${[0, 1, 2].map(t => `<span class="${st[t] ? '' : 'zero'}">${GOODS[t].i}<b>${st[t]}</b></span>`).join('')}<span class="hid ${hid ? '' : 'zero'}" title="Hidden goods that got through">❓<b>${hid}</b></span></div></div>`;
  }).join('');
}
function crateHTML(id) {
  const ph = G.phase, c = G.crate?.[id], r = G.res?.[id], mine = id === me(), rl = role(), l = lawOf(G);
  const tipN = Object.values(G.tipBy || {}).filter(t => t === id).length;
  const myTip = pub?.tips?.[me()];
  let body = '', foot = '';
  if (ph === 'pack') body = `<div class="lid wait">${pub?.packs?.[id] ? 'Sealed' : 'Packing…'}</div>`;
  else body = `<div class="lid"><b>${c.n} ×</b> ${GOODS[c.d].i}<small>${GOODS[c.d].n}</small></div>`;
  if (ph === 'tip' && rl === 'ship' && !mine && myTip == null) foot = `<button class="tipbtn" data-tip="${id}">👀 Tip off</button>`;
  if (ph === 'tip' && myTip === id) foot = `<div class="tok">👀 Your tip</div>`;
  if (ph === 'inspect' || ph === 'roundEnd') {
    const b = r ? r.b : offer(G, id);
    const toks = `${tipN ? `<span class="tok" title="Tips against this crate">${'👀'.repeat(tipN)}</span>` : ''}${b ? `<span class="tok bribe" title="Bribe">${coin(b)}</span>` : ''}`;
    if (r) {
      const stamp = r.v === 'open' ? (r.bad ? `<div class="stamp bad">BUSTED</div>` : `<div class="stamp ok">HONEST</div>`) : `<div class="stamp ${r.v === 'bribe' ? 'paid' : 'ok'}">${r.v === 'bribe' ? 'BRIBED' : 'CLEARED'}</div>`;
      const cards = r.v === 'open' ? `<div class="mini">${arr(r.cards).map(t => goodCard(t, { small: true, banned: isBad(t, c.d, l) })).join('')}</div>` : '';
      const pay = r.v === 'open' ? `<div class="payline ${r.pay >= 0 ? 'up' : 'down'}">${r.pay >= 0 ? `Inspector pays ${coin(r.pay)}` : `Fine ${coin(-r.pay)}`}</div>` : '';
      body += stamp + cards + pay; foot = toks;
    } else {
      foot = toks;
      if (mine && rl === 'ship') foot += `<div class="bribebox"><button data-bribe="-1" ${b <= 0 ? 'disabled' : ''}>−</button><span>Bribe ${coin(b)}</span><button data-bribe="1" ${b >= Math.min(coins(id), capOf(l)) ? 'disabled' : ''}>+</button></div>`;
      if (rl === 'insp') {
        const opened = Object.values(G.res || {}).filter(x => x.v === 'open').length, pend = shipOf(G).filter(x => !G.res?.[x]).length;
        const noOpen = l.id === 'lazy' && opened >= 2, must = l.id === 'quota' && !opened && pend === 1;
        foot += `<div class="judge"><button class="ok" data-judge="${id}:pass" ${must ? 'disabled' : ''}>Wave through</button>
          ${b ? `<button class="paid" data-judge="${id}:bribe" ${must ? 'disabled' : ''}>Take ${coin(b)}</button>` : ''}
          <button class="bad" data-judge="${id}:open" ${noOpen ? 'disabled' : ''}>Open it</button></div>`;
      }
    }
  }
  return `<div class="crate ${mine ? 'mine' : ''} ${r ? 'done ' + r.v : ''} ${ph === 'pack' && pub?.packs?.[id] ? 'sealed' : ''}">
    <div class="who">${chip(id)}</div><div class="box">${body}</div><div class="foot">${foot}</div></div>`;
}
function promptHTML() {
  const ph = G.phase, rl = role(), I = inspOf(G), nm = esc(nameOf(I));
  if (ph === 'pack') return rl === 'ship' ? (pub?.packs?.[me()] ? ['Crate sealed', 'Waiting for the others.'] : ['Pack your crate', 'Pick 1 to 5 cards, then choose what you will claim is inside.'])
    : rl === 'insp' ? ['You are the inspector', 'The shippers are packing. Get suspicious.'] : ['Packing…', ''];
  if (ph === 'tip') return rl === 'ship' ? (pub?.tips?.[me()] != null ? ['Tip sent', 'Waiting for the others.'] : ['Tip off the inspector?', 'Point at one crate you think is dirty. If it gets opened and busted, you earn coins.'])
    : ['Tips are coming in', 'Shippers are quietly pointing at each other.'];
  if (ph === 'inspect') return rl === 'insp' ? ['Inspect the crates', 'Grill them out loud. Wave through, take a bribe, or open it.']
    : rl === 'ship' ? (G.res?.[me()] ? ['You are through', `Watch ${nm} deal with the rest.`] : [`Talk your way past ${nm}`, 'Swear it is all legal. Add a bribe if you are nervous.']) : [`${nm} is inspecting`, ''];
  return ['Shift over', G.r + 1 >= G.total ? 'That was the last round.' : `Next inspector: ${esc(nameOf(orderOf(G)[(G.r + 1) % orderOf(G).length]))}`];
}
function mineHTML() {
  const ph = G.phase, rl = role(), h = hand(me()), l = lawOf(G);
  if (rl === 'watch') return '';
  if (ph === 'pack' && rl === 'ship' && !pub?.packs?.[me()]) {
    const n = sel.length;
    return `<div class="packbar"><div class="decl"><span class="mute">I will say it is</span>
        ${[0, 1, 2].map(t => `<button data-decl="${t}" class="${decl === t ? 'on' : ''}" ${t === l.ban ? 'disabled title="Banned this round"' : ''}>${GOODS[t].i} ${GOODS[t].n}</button>`).join('')}</div>
      <div class="say">${n && decl != null ? `“${n} ${GOODS[decl].n}, nothing else.”` : '&nbsp;'}</div>
      <button class="go" id="seal" ${n && decl != null ? '' : 'disabled'}>Seal crate (${n}/${MAXPACK})</button></div>
      <div class="handrow">${h.map((t, i) => goodCard(t, { sel: sel.includes(i), data: `data-card="${i}"`, banned: t === l.ban })).join('')}</div>`;
  }
  const pk = arr(G.pk?.[me()]);
  return `<div class="handwrap">${pk.length ? `<div><div class="lbl">In your crate</div><div class="handrow small">${pk.map(t => goodCard(t, { small: true })).join('')}</div></div>` : ''}
    <div><div class="lbl">Your hand</div><div class="handrow small">${h.map(t => goodCard(t, { small: true })).join('') || '<span class="mute">Empty</span>'}</div></div></div>`;
}
function gameView() {
  const l = lawOf(G), [h, sub] = promptHTML(), sh = shipOf(G), ph = G.phase;
  const canNext = ph === 'roundEnd' && (isHost() || role() === 'insp');
  const tips = ph === 'roundEnd' ? Object.entries(G.tipBy || {}).map(([by, to]) => `<span class="tipres ${G.tipWin?.[by] ? 'hit' : ''}">${chip(by)} 👀 ${chip(to)} ${G.tipWin?.[by] ? '+' + G.tipWin[by] : '✗'}</span>`).join('') : '';
  return `<div class="ntd"><section class="main">
    <div class="topbar"><div class="round"><small>Round</small><b>${G.r + 1}<i>/${G.total}</i></b></div>
      <div class="law" title="Order of the day"><span class="li">${l.i}</span><div><b>${l.n}</b><span>${l.t}</span></div></div>
      <div class="clock"><div class="tbar"><i id="tb"></i></div><span id="tn"></span></div></div>
    <div class="prompt"><h2>${h}</h2>${sub ? `<p>${sub}</p>` : ''}</div>
    <div class="dock n${sh.length}">${sh.map(crateHTML).join('')}</div>
    ${ph === 'tip' && role() === 'ship' && pub?.tips?.[me()] == null ? `<div class="center"><button class="ghost" id="notip">No tip</button></div>` : ''}
    ${tips ? `<div class="tiprow">${tips}</div>` : ''}
    ${canNext ? `<div class="center"><button class="go" id="next">${G.r + 1 >= G.total ? 'Final scores' : 'Next round'}<kbd>Enter</kbd></button></div>` : ''}
    <div class="minebox">${mineHTML()}</div>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}
  </section><aside class="side">${sideHTML()}</aside></div>`;
}
function overView() {
  const sc = finalScores(G), ids = orderOf(G).slice().sort((a, b) => sc[b].total - sc[a].total), top = sc[ids[0]].total;
  return `<div class="over"><div class="biglabel" style="color:var(--gold)">${esc(ids.filter(id => sc[id].total === top).map(nameOf).join(' and '))} ${ids.filter(id => sc[id].total === top).length > 1 ? 'tie' : 'wins'}!</div>
    <div class="finals">${ids.map((id, i) => { const st = stallOf(G, id), s = sc[id]; return `<div class="final ${s.total === top ? 'win' : ''}" style="animation-delay:${i * 120}ms">
      <div class="rank">${i + 1}</div><div class="fwho">${chip(id)}<div class="fgoods">${st.map((n, t) => n ? `<span class="${t > 2 ? 'contra' : ''}">${GOODS[t].i}<b>${n}</b></span>` : '').join('')}</div>
        <div class="ftags">${s.tags.map(x => `<span>Most ${GOODS[x.t].n}${x.pts === BONUS[1] ? ' (2nd)' : ''} +${x.pts}</span>`).join('')}</div></div>
      <div class="fnum"><span>${coin(s.coins)}</span><span>📦 ${s.goods}</span><span>⭐ ${s.bonus}</span></div><div class="ftotal">${s.total}</div></div>`; }).join('')}</div>
    ${isHost() ? `<div class="actions"><button class="go" id="again">Play again</button><button id="tolobby">Back to lobby</button></div>` : ''}</div>`;
}
function updateTimer() {
  const b = document.getElementById('tb'); if (!b || !G) return;
  const l = left(), span = G.span || 30;
  b.style.width = Math.min(100, l / span * 100) + '%';
  b.parentElement.classList.toggle('low', l <= 5);
  document.getElementById('tn').textContent = l + 's';
}

// ---------- input ----------
document.addEventListener('click', e => {
  const b = e.target.closest('button, .gc[data-card]'); if (!b || b.disabled) return;
  unlockAudio();
  const id = b.id, d = b.dataset;
  const nameIn = () => { const n = ($('#nm')?.value || '').trim().slice(0, 16); if (!n) { errMsg = 'Type your name first.'; render(); return null; } ls.set('tt_name', n); return n; };
  if (d.card) {
    const i = +d.card;
    if (sel.includes(i)) sel = sel.filter(x => x !== i); else if (sel.length < MAXPACK) sel.push(i);
    sfx.tick(); render(); return;
  }
  if (d.decl) { decl = +d.decl; render(); return; }
  if (id === 'mute') { toggleMute(); render(); }
  else if (id === 'leave' || id === 'leave2') leave();
  else if (id === 'create') { const n = nameIn(); if (n) createRoom(n); }
  else if (id === 'join') { const n = nameIn(), c = ($('#cd').value || '').trim().toUpperCase(); if (n && c.length === 4) joinRoom(c, n); }
  else if (id === 'joinhere') { const n = nameIn(); if (n) S.set(`rooms/${code}/pub/players/${me()}`, { name: n, joined: S.now() }); }
  else if (d.cfg) act('cfg', { cfg: { [d.cfg]: +d.v } });
  else if (id === 'begin' || id === 'again') act('begin');
  else if (id === 'tolobby') act('lobby');
  else if (id === 'seal') seal();
  else if (d.tip && G?.phase === 'tip') S.set(`rooms/${code}/pub/tips/${me()}`, d.tip);
  else if (id === 'notip' && G?.phase === 'tip') S.set(`rooms/${code}/pub/tips/${me()}`, 'none');
  else if (d.bribe && G?.phase === 'inspect') { const n = Math.max(0, Math.min(offer(G, me()) + +d.bribe, coins(me()), capOf(lawOf(G)))); S.set(`rooms/${code}/pub/bribe/${me()}`, n); }
  else if (d.judge && G?.phase === 'inspect' && role() === 'insp') { const [t, v] = d.judge.split(':'); S.set(`rooms/${code}/pub/judge/${t}`, { v, r: G.r }); }
  else if (id === 'next' && G?.phase === 'roundEnd') act('next', { r: G.r });
});
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') {
    if (e.key === 'Enter') { if (e.target.id === 'cd') $('#join')?.click(); else if (e.target.id === 'nm') ($('#joinhere') || $('#create'))?.click(); }
    return;
  }
  if (e.key === 'Enter' && !e.repeat) ($('#next') || $('#seal'))?.click();
});

// ---------- boot ----------
(async () => {
  try { S = await makeStore('ntd'); } catch (e) { $('#app').innerHTML = `<p class="err">Could not connect: ${esc(e?.message || e)}</p>`; return; }
  window.NTD = { get G() { return G; }, get S() { return S; }, get pub() { return pub; }, get code() { return code; }, finalScores, GOODS };
  const rc = (Q.get('room') || '').toUpperCase();
  if (/^[A-Z]{4}$/.test(rc)) enter(rc); else render();
  let lastSec = -1;
  setInterval(() => {
    hostStep(); updateTimer();
    if (!G || !['pack', 'tip', 'inspect'].includes(G.phase)) return;
    const l = left();
    if (l !== lastSec) { lastSec = l; if (l <= 5 && l > 0) sfx.tick(); }
    if (G.phase === 'pack' && l <= 0 && sel.length) seal();
  }, 250);
})();
