import { makeStore, newRoomCode, esc, shuffle, ls, Q, sfx, unlockAudio, isMuted, toggleMute } from '../kit/party.js';

// ---------- settings ----------
const FAST = Q.has('fast');
const T = FAST
  ? { twist: 5, bid: 6, trib: 6, turn: 4, trick: .9, reveal: 1.2, end: 6 }
  : { twist: 25, bid: 30, trib: 25, turn: 20, trick: 1.8, reveal: 2.8, end: 30 };
const CARDS = 8;               // cards per hand, so 8 tricks
const HIT = 10, PER = 2, MISS = 2; // exact bid: 10 + 2 per trick; miss: -2 per trick off
export const SUITS = ['Swords', 'Cups', 'Coins', 'Staves', 'Roses'];
const J = 100; // the Jester card
const suit = c => c >= J ? -1 : c >> 4, rank = c => c & 15;
const mk = (s, r) => s * 16 + r;
// Twist cards. Hand 1 is always played straight. Glyphs are set in the display font.
export const TWISTS = [
  { id: 'upside', n: 'Upside Down', t: 'The lowest card wins each trick.', g: '↓' },
  { id: 'nocrown', n: 'No Crown', t: 'No trump suit this hand.', g: '∅' },
  { id: 'usurper', n: 'Usurper', t: 'Trump becomes the suit led in trick 5.', g: '⇄' },
  { id: 'blind', n: 'Blind Faith', t: 'Bid before you see your cards.', g: '?' },
  { id: 'tribute', n: 'Tribute', t: 'After bidding, pass 2 cards to the left.', g: '←' },
  { id: 'heavy', n: 'Heavy Crown', t: 'The last trick counts as two.', g: '2' },
  { id: 'jester', n: 'Jester', t: 'Everyone gets a Jester. Play it any time. It never wins.', g: 'J' },
  { id: 'revolt', n: "Pauper's Revolt", t: '1s are the highest card, above 13.', g: '1' },
  { id: 'double', n: 'Double or Nothing', t: 'Exact bids score double. Misses cost double.', g: '×2' },
];
const PLAIN = { id: 'plain', n: 'Fair Play', t: 'No twist on the first hand.', g: '=' };
const SEAT_COLORS = ['#d9a441', '#6fb0a6', '#cf6f5f', '#9a92d8', '#86b06f', '#d38fb6'];

const $ = s => document.querySelector(s);
let S, code = null, pub = null, G = null, players = [], unsub = [], errMsg = '', loaded = false;
const lastK = {};
const seenCards = new Set();
let myK = 0, tribSel = [], selKey = '', lastSeen = {}, sentPlay = '';

// ---------- derived ----------
const me = () => S.uid;
const isHost = () => G && G.hostId === me();
const arr = v => Array.isArray(v) ? v : (v ? Object.values(v) : []);
const P = id => players.find(p => p.id === id);
const nameOf = id => P(id)?.name || G?.names?.[id] || '?';
const orderOf = g => arr(g?.order);
const twistOf = id => TWISTS.find(t => t.id === id) || PLAIN;
const hand = (g, id) => arr(g?.hands?.[id]);
const trick = g => arr(g?.trick);
const left = () => Math.max(0, Math.ceil(((G?.deadline || 0) - S.now()) / 1000));
const nextOf = (g, id) => { const o = orderOf(g); return o[(o.indexOf(id) + 1) % o.length]; };
const colorOf = id => SEAT_COLORS[Math.max(0, orderOf(G).indexOf(id)) % SEAT_COLORS.length];
const maxBid = g => CARDS + (g.twist === 'heavy' ? 1 : 0);
const role = () => !G || !orderOf(G).includes(me()) ? 'watch' : 'play';
const sortHand = h => h.slice().sort((a, b) => a - b);

// Which cards may be played: follow the led suit if you can. A Jester can always be played.
export function legal(h, tr) {
  const lead = tr.find(p => p.c !== J);
  if (!lead) return h.slice();
  const s = suit(lead.c), follow = h.filter(c => suit(c) === s);
  return follow.length ? h.filter(c => c === J || suit(c) === s) : h.slice();
}
// Who takes the trick. Jesters never win. Trump beats the led suit.
export function winner(tr, trump, tw) {
  const real = tr.filter(p => p.c !== J);
  if (!real.length) return tr[0].id;
  const led = suit(real[0].c);
  const val = c => { let r = rank(c); if (tw === 'revolt' && r === 1) r = 14; return tw === 'upside' ? -r : r; };
  const trumps = trump >= 0 ? real.filter(p => suit(p.c) === trump) : [];
  const pool = trumps.length ? trumps : real.filter(p => suit(p.c) === led);
  return pool.reduce((a, b) => val(b.c) > val(a.c) ? b : a).id;
}
export function handPoints(bid, got, tw) {
  const x = tw === 'double' ? 2 : 1;
  return (bid === got ? HIT + PER * got : -MISS * Math.abs(bid - got)) * x;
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
const CLEAR = { pick: null, bids: null, plays: null, trib: null };
const dl = s => ({ deadline: S.now() + s * 1000, span: s });

function begin(g) {
  const ids = shuffle(players.map(p => p.id)).slice(0, 6);
  if (ids.length < 3) return;
  const nh = g.cfg?.nh || 8;
  startHand({
    hostId: g.hostId, cfg: { nh }, nh, order: ids, names: Object.fromEntries(players.map(p => [p.id, p.name])),
    h: 0, pool: shuffle(TWISTS.map(t => t.id)), scores: Object.fromEntries(ids.map(id => [id, 0])), hist: [],
    gid: Math.random().toString(36).slice(2, 8),
  });
}
function startHand(g) {
  const base = { ...g, bids: null, tricks: null, trick: null, won: null, last: null, tribIn: null, usurped: null, hands: null, picker: null, twistOpts: null };
  if (g.h === 0) return deal({ ...base, twist: 'plain' });
  const ids = orderOf(g), low = Math.min(...ids.map(id => g.scores?.[id] || 0));
  const tied = ids.filter(id => (g.scores?.[id] || 0) === low);
  const picker = tied[Math.floor(Math.random() * tied.length)];
  setGame({ ...base, phase: 'twist', twist: null, twistOpts: arr(g.pool).slice(0, 2), picker, ...dl(T.twist) }, CLEAR);
}
function chooseTwist(g, id) {
  deal({ ...g, twist: id, pool: arr(g.pool).filter(x => x !== id) });
}
function deal(g) {
  const ids = orderOf(g), ns = ids.length >= 5 ? 5 : 4;
  const deck = shuffle(Array.from({ length: ns * 13 }, (_, i) => mk(Math.floor(i / 13), i % 13 + 1)));
  const hands = {};
  ids.forEach(id => {
    const h = deck.splice(0, CARDS);
    if (g.twist === 'jester') h[Math.floor(Math.random() * h.length)] = J;
    hands[id] = sortHand(h);
  });
  const trumpCard = deck[0];
  setGame({
    ...g, phase: 'bid', hands, trumpCard, trump: g.twist === 'nocrown' ? -1 : suit(trumpCard),
    tricks: Object.fromEntries(ids.map(id => [id, 0])), trick: [], t: 0, ...dl(T.bid),
  }, CLEAR);
}
function startPlay(g) {
  const o = orderOf(g), lead = o[g.h % o.length];
  setGame({ ...g, phase: 'play', t: 0, trick: [], turn: lead, lead, ...dl(T.turn) });
}
function playCard(g, id, c) {
  const h = hand(g, id).slice(), i = h.indexOf(c);
  if (i < 0) return;
  h.splice(i, 1);
  const tr = trick(g).concat([{ id, c }]);
  let ng = { ...g, hands: { ...g.hands, [id]: h }, trick: tr };
  // Usurper: the first real card led in trick 5 names the new trump
  if (g.twist === 'usurper' && g.t === 4 && !g.usurped && c !== J) ng = { ...ng, trump: suit(c), usurped: 1 };
  const n = orderOf(g).length;
  if (tr.length >= n) {
    const w = winner(tr, ng.trump, g.twist), worth = g.twist === 'heavy' && g.t === CARDS - 1 ? 2 : 1;
    setGame({ ...ng, phase: 'trick', won: w, turn: null, tricks: { ...g.tricks, [w]: (g.tricks?.[w] || 0) + worth }, ...dl(T.trick) });
  } else setGame({ ...ng, turn: nextOf(g, id), ...dl(T.turn) });
}
function scoreHand(g) {
  const last = {}, scores = { ...g.scores };
  orderOf(g).forEach(id => {
    const bid = g.bids?.[id] ?? 0, got = g.tricks?.[id] || 0, pts = handPoints(bid, got, g.twist);
    last[id] = { bid, got, pts }; scores[id] = (scores[id] || 0) + pts;
  });
  const hist = arr(g.hist).concat([{ tw: g.twist, r: last }]);
  setGame({ ...g, phase: 'handEnd', last, scores, hist, ...dl(T.end) });
}
function nextHand(g) {
  if (g.h + 1 >= g.nh) setGame({ ...g, phase: 'over', deadline: 0 });
  else startHand({ ...g, h: g.h + 1 });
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
    case 'next': if (g.phase === 'handEnd' && A.h === g.h && uid === g.hostId) nextHand(g); break;
    case 'lobby': if (uid === g.hostId && g.phase === 'over') setGame({ phase: 'lobby', hostId: g.hostId, cfg: g.cfg || {} }); break;
  }
}
// Moves the game along when everyone has acted or the clock runs out. Safe to call as often as we like.
function hostStep() {
  if (!isHost() || !G) return;
  const g = G, now = S.now(), ids = orderOf(g);
  if (g.phase === 'twist') {
    const p = pub?.pick?.[g.picker], opts = arr(g.twistOpts);
    if (p && p.h === g.h && opts.includes(p.id)) chooseTwist(g, p.id);
    else if (now > g.deadline + 1500) chooseTwist(g, opts[Math.floor(Math.random() * opts.length)]);
  } else if (g.phase === 'bid') {
    const B = pub?.bids || {}, ok = id => B[id] && B[id].h === g.h && Number.isInteger(B[id].b) && B[id].b >= 0 && B[id].b <= maxBid(g);
    if (ids.every(ok) || now > g.deadline + 1500) {
      const guess = Math.round(CARDS / ids.length);
      const bids = Object.fromEntries(ids.map(id => [id, ok(id) ? B[id].b : guess]));
      const auto = ids.filter(id => !ok(id));
      setGame({ ...g, phase: 'reveal', bids, autoBid: auto.length ? auto : null, ...dl(T.reveal) });
    }
  } else if (g.phase === 'reveal') {
    if (now > g.deadline) {
      if (g.twist === 'tribute') setGame({ ...g, phase: 'trib', ...dl(T.trib) });
      else startPlay(g);
    }
  } else if (g.phase === 'trib') {
    const R = pub?.trib || {};
    const ok = id => { const x = R[id]; if (!x || x.h !== g.h) return false; const c = arr(x.c), h = hand(g, id); return c.length === 2 && c[0] !== c[1] && c.every(v => h.includes(v)); };
    if (ids.every(ok) || now > g.deadline + 1500) {
      const out = Object.fromEntries(ids.map(id => [id, ok(id) ? arr(R[id].c) : shuffle(hand(g, id)).slice(0, 2)]));
      const hands = {}, tribIn = {};
      ids.forEach(id => {
        const from = ids[(ids.indexOf(id) - 1 + ids.length) % ids.length];
        tribIn[id] = out[from];
        hands[id] = sortHand(hand(g, id).filter(c => !out[id].includes(c)).concat(out[from]));
      });
      startPlay({ ...g, hands, tribIn });
    }
  } else if (g.phase === 'play') {
    const p = pub?.plays?.[g.turn], tr = trick(g), lg = legal(hand(g, g.turn), tr);
    if (p && p.h === g.h && p.t === g.t && lg.includes(p.c)) playCard(g, g.turn, p.c);
    else if (now > g.deadline + 1000) playCard(g, g.turn, lg[Math.floor(Math.random() * lg.length)]);
  } else if (g.phase === 'trick') {
    if (now > g.deadline) {
      if (g.t + 1 >= CARDS) scoreHand(g);
      else setGame({ ...g, phase: 'play', t: g.t + 1, trick: [], turn: g.won, lead: g.won, ...dl(T.turn) });
    }
  } else if (g.phase === 'handEnd') {
    if (now > g.deadline) nextHand(g);
  }
}

// ---------- rooms ----------
async function createRoom(name) {
  const c = await newRoomCode(S);
  await S.set(`rooms/${c}`, {
    meta: { created: S.now(), game: 'crooked-crown' },
    pub: { game: { phase: 'lobby', hostId: me(), cfg: {} }, players: { [me()]: { name, joined: S.now() } } },
  });
  enter(c);
}
async function joinRoom(c, name) {
  const m = await S.get(`rooms/${c}/meta`);
  if (!m) { errMsg = `No room called ${c}.`; render(); return; }
  if (m.game !== 'crooked-crown') { errMsg = `${c} is a room for a different game.`; render(); return; }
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
  const key = `${G.gid}_${G.h}`;
  if (key !== selKey) { selKey = key; tribSel = []; }
  const nt = trick(G).length;
  if (G.phase !== lastSeen.phase) {
    if (G.phase === 'twist' || G.phase === 'over') window.scrollTo(0, 0);
    if (G.phase === 'bid') sfx.skip();
    else if (G.phase === 'reveal') sfx.gong();
    else if (G.phase === 'trick') { if (G.won === me()) sfx.ding(); else sfx.pop(); }
    else if (G.phase === 'handEnd') { const l = G.last?.[me()]; if (l) (l.bid === l.got ? sfx.fanfare : sfx.buzz)(); }
    else if (G.phase === 'over') { sfx.fanfare(); }
  }
  if (G.phase === 'play' && nt > (lastSeen.nt || 0) && lastSeen.phase === 'play') sfx.tick();
  if (G.phase === 'play' && G.turn === me() && lastSeen.turn !== me()) sfx.zap();
  lastSeen = { phase: G.phase, nt, turn: G.turn };
}

// ---------- rendering ----------
const pip = s => `<svg class="pip" viewBox="0 0 24 24" aria-hidden="true"><use href="#su${s}"/></svg>`;
const crownSvg = (cls = '') => `<svg class="crn ${cls}" viewBox="0 0 32 24" aria-hidden="true"><use href="#crown"/></svg>`;
function cardHTML(c, o = {}) {
  const cls = [o.cls || '', o.sel ? 'sel' : '', o.dim ? 'dim' : '', o.on ? 'on' : '', o.win ? 'win' : ''].join(' ');
  if (c == null) return `<div class="card back ${cls}"><span class="bk">${crownSvg()}</span></div>`;
  if (c === J) return `<div class="card jest ${cls}" ${o.data || ''}><span class="ix"><b>J</b></span><span class="mid"><svg viewBox="0 0 32 32"><use href="#jester"/></svg></span><span class="jl">Jester</span></div>`;
  const s = suit(c), r = rank(c), tr = G && G.trump === s;
  return `<div class="card s${s} ${tr ? 'trump' : ''} ${cls}" ${o.data || ''} title="${r} of ${SUITS[s]}${tr ? ' (trump)' : ''}">
    <span class="ix"><b>${r}</b>${pip(s)}</span><span class="mid">${pip(s)}</span><span class="ix br"><b>${r}</b>${pip(s)}</span>${tr ? crownSvg('tmark') : ''}</div>`;
}
const twistHTML = (id, o = {}) => { const t = twistOf(id); return `<div class="twist ${o.cls || ''}" ${o.data || ''}><span class="tg">${t.g}</span><b>${esc(t.n)}</b><span>${esc(t.t)}</span></div>`; };
const avatar = id => `<span class="av" style="--c:${colorOf(id)}">${esc((nameOf(id)[0] || '?').toUpperCase())}</span>`;

function render() {
  $('#hdr').innerHTML = `${code ? `<span class="code" title="Room code">${esc(code)}</span>` : ''}
    <button class="ghost" id="mute">${isMuted() ? 'Sound off' : 'Sound on'}</button>
    <a href="../guides/crooked-crown.html" target="_blank" class="howto">How to play</a>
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
  const demo = [mk(1, 12), mk(0, 7), J, mk(4, 1)];
  return `<div class="home"><div>
    <p class="kicker">A trick-taking game for 3 to 6</p>
    <h1>Call your tricks.<br>Win exactly that many.<br><em>Then the rules change.</em></h1>
    <p class="lead">Each hand, whoever is losing picks a twist that bends the rules for everyone.</p>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}
    <div class="stack" style="max-width:440px">
      <input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('tt_name') || '')}" autocomplete="off">
      <button class="go" id="create">Create a room</button>
      <div class="row"><input id="cd" maxlength="4" placeholder="CODE" autocomplete="off"><button id="join">Join</button></div>
      ${S.mode === 'local' ? `<p class="mute">Test mode: open more tabs to add players.</p>` : ''}
    </div></div>
    <div class="demo">${demo.map((c, i) => `<div class="dc" style="--i:${i}">${c === J ? cardHTML(J) : cardHTML(c)}</div>`).join('')}</div></div>`;
}
function joinHereView() {
  return `<div class="panel stack" style="max-width:440px;margin:40px auto"><h2>Join room ${esc(code)}</h2>
    <input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('tt_name') || '')}"><button class="go" id="joinhere">Join</button></div>`;
}
function lobbyView() {
  const n = players.length, ok = n >= 3, nh = G.cfg?.nh || 8;
  return `<div class="lobby">
    <div><p class="kicker">Room ${esc(code)}</p><h2 class="big">Take your seats</h2>
      <p class="mute">Share the code on Discord. 3 to 6 players.</p></div>
    <div class="seatsrow">${players.map((p, i) => `<div class="lseat"><span class="av" style="--c:${SEAT_COLORS[i % 6]}">${esc((p.name[0] || '?').toUpperCase())}</span>${esc(p.name)}${p.id === me() ? '<small>you</small>' : ''}</div>`).join('')}
      ${n > 6 ? `<p class="mute">Only 6 can play. The rest watch.</p>` : ''}</div>
    <div class="how3">
      <div>${cardHTML(mk(2, 9))}<b>Bid</b><span>Say how many tricks you will take. Everyone bids at once, in secret.</span></div>
      <div><div class="trickdemo">${cardHTML(mk(0, 4))}${cardHTML(mk(0, 11), { win: 1 })}</div><b>Play</b><span>Follow suit if you can. High card wins, trump beats everything.</span></div>
      <div>${twistHTML('upside')}<b>Twist</b><span>Whoever is in last place picks a rule twist for the next hand.</span></div>
    </div>
    <div class="lbar">
      <div class="row"><span class="mute">Hands</span><div class="seg">${[5, 8].map(v => `<button data-cfg="nh" data-v="${v}" class="${nh === v ? 'on' : ''}" ${isHost() ? '' : 'disabled'}>${v}</button>`).join('')}</div>
        <span class="mute">about ${nh === 8 ? '20 to 25' : '12 to 15'} minutes</span></div>
      ${isHost() ? `<button class="go" id="begin" ${ok ? '' : 'disabled'}>${ok ? 'Deal the cards' : 'Need 3 players'}</button>` : `<span class="mute">Waiting for ${esc(nameOf(G.hostId))} to deal</span>`}
    </div></div>`;
}

// Seats sit round an oval table, with you at the bottom.
function seatPos(i, n, mi) {
  const k = ((i - mi) % n + n) % n, a = (90 + k * 360 / n) * Math.PI / 180;
  return { x: Math.cos(a), y: Math.sin(a) };
}
function pipsHTML(id) {
  const ph = G.phase, b = G.bids?.[id], got = G.tricks?.[id] || 0;
  const shown = b != null && !['twist', 'bid', 'reveal'].includes(ph);
  if (!shown) {
    if (ph === 'bid') return `<div class="pips"><span class="st">${pub?.bids?.[id]?.h === G.h ? 'Bid in' : 'Bidding…'}</span></div>`;
    return `<div class="pips"></div>`;
  }
  let h = '';
  for (let i = 0; i < Math.max(b, got); i++) h += `<i class="${i < got ? (i < b ? 'hit' : 'over') : ''}"></i>`;
  const state = got === b ? 'exact' : got > b ? 'bust' : '';
  return `<div class="pips ${state}"><span class="st">${got}/${b}</span>${b === 0 && got === 0 ? '<span class="zero">zero</span>' : ''}${h}</div>`;
}
function seatHTML(id, i, n, mi) {
  const p = seatPos(i, n, mi), ph = G.phase;
  const turn = ph === 'play' && G.turn === id, won = ph === 'trick' && G.won === id;
  const last = ph === 'handEnd' ? G.last?.[id] : null;
  return `<div class="seat ${id === me() ? 'me' : ''} ${turn ? 'turn' : ''} ${won ? 'won' : ''} ${G.picker === id && ph === 'twist' ? 'picker' : ''}" style="left:${50 + p.x * 45}%;top:${50 + p.y * 45}%;--c:${colorOf(id)}">
    <div class="sname">${avatar(id)}<span>${esc(nameOf(id))}</span>${ph === 'twist' && G.picker === id ? crownSvg('pk') : ''}</div>
    ${pipsHTML(id)}
    ${ph === 'reveal' ? `<div class="bigbid">${G.bids?.[id] ?? '?'}</div>` : ''}
    ${last ? `<div class="delta ${last.pts >= 0 ? 'up' : 'down'}">${last.pts >= 0 ? '+' : '−'}${Math.abs(last.pts)}</div>` : ''}
    ${turn ? `<div class="tring"><i id="tb2"></i></div>` : ''}
    ${won ? `<div class="takes">${G.twist === 'heavy' && G.t === CARDS - 1 ? 'Takes 2' : 'Takes it'}</div>` : ''}</div>`;
}
function centerHTML() {
  const ph = G.phase, ids = orderOf(G), n = ids.length, mi = Math.max(0, ids.indexOf(me()));
  if (ph === 'twist') {
    const mine = G.picker === me();
    return `<div class="cmsg"><p class="kicker">${mine ? 'You are in last place' : esc(nameOf(G.picker)) + ' is in last place'}</p>
      <h3>${mine ? 'Pick the twist for this hand' : `${esc(nameOf(G.picker))} picks the twist`}</h3>
      <div class="topts">${arr(G.twistOpts).map(id => twistHTML(id, { cls: mine ? 'pickable' : '', data: mine ? `data-twist="${id}"` : '' })).join('')}</div></div>`;
  }
  if (ph === 'bid') {
    if (role() !== 'play') return `<div class="cmsg"><h3>Everyone is bidding</h3></div>`;
    const mb = pub?.bids?.[me()], cur = mb?.h === G.h ? mb.b : null, blind = G.twist === 'blind';
    return `<div class="cmsg"><p class="kicker">${blind ? 'Blind Faith: no peeking' : 'Your bid'}</p><h3>How many tricks will you take?</h3>
      <div class="tokens">${Array.from({ length: maxBid(G) + 1 }, (_, b) => `<button class="tok ${cur === b ? 'on' : ''}" data-bid="${b}">${b}</button>`).join('')}</div>
      <p class="mute">${cur != null ? 'Locked in. You can change it until time runs out.' : 'Or press a number key.'}</p></div>`;
  }
  if (ph === 'reveal') {
    const tot = ids.reduce((s, id) => s + (G.bids?.[id] || 0), 0), avail = CARDS + (G.twist === 'heavy' ? 1 : 0);
    const d = tot - avail;
    return `<div class="cmsg"><p class="kicker">Bids are in</p><h3 class="tally">${tot}<small>bid, ${avail} tricks to win</small></h3>
      <p class="mute">${d === 0 ? 'It adds up. Someone will still slip.' : d > 0 ? `${d} too many. Someone has to come up short.` : `${-d} left over. Someone will take extra.`}</p></div>`;
  }
  if (ph === 'trib') {
    const sent = pub?.trib?.[me()]?.h === G.h;
    return `<div class="cmsg"><p class="kicker">Tribute</p><h3>${role() !== 'play' ? 'Everyone passes 2 cards left' : sent ? 'Sent. Waiting for the others.' : `Pick 2 cards to give ${esc(nameOf(nextOf(G, me())))}`}</h3>
      ${role() === 'play' && !sent ? `<button class="go" id="sendtrib" ${tribSel.length === 2 ? '' : 'disabled'}>Pass ${tribSel.length} of 2</button>` : ''}</div>`;
  }
  if (ph === 'play' || ph === 'trick') {
    const tr = trick(G);
    const cards = tr.map(pl => {
      const p = seatPos(ids.indexOf(pl.id), n, mi), win = ph === 'trick' && pl.id === G.won;
      const k = `${G.gid}_${G.h}_${G.t}_${pl.id}`, fresh = !seenCards.has(k); seenCards.add(k);
      return `<div class="played ${fresh ? 'new' : ''} ${win ? 'win' : ''} ${ph === 'trick' && !win ? 'lose' : ''}" style="left:${50 + p.x * 12}%;top:${50 + p.y * 20}%">${cardHTML(pl.c, { win })}</div>`;
    }).join('');
    const msg = !tr.length ? `<div class="tmsg soft">${G.turn === me() ? 'Your lead' : `${esc(nameOf(G.turn))} leads`}</div>` : '';
    return cards + msg;
  }
  if (ph === 'handEnd') {
    const l = G.last?.[me()];
    return `<div class="cmsg"><p class="kicker">Hand ${G.h + 1} of ${G.nh}</p>
      <h3>${l ? (l.bid === l.got ? `Exact. +${l.pts}` : `Off by ${Math.abs(l.bid - l.got)}. ${l.pts}`) : 'Hand over'}</h3>
      ${isHost() ? `<button class="go" id="next">${G.h + 1 >= G.nh ? 'Final scores' : 'Next hand'}<kbd>Enter</kbd></button>` : `<p class="mute">Next hand soon</p>`}</div>`;
  }
  return '';
}
function mineHTML() {
  if (role() !== 'play') return `<p class="mute center">You are watching.</p>`;
  const ph = G.phase, h = hand(G, me());
  if (ph === 'twist') return `<div class="hand">${Array.from({ length: CARDS }, () => cardHTML(null)).join('')}</div><p class="hint">Cards are dealt once the twist is picked.</p>`;
  const blind = ph === 'bid' && G.twist === 'blind';
  const myTurn = ph === 'play' && G.turn === me() && sentPlay !== `${G.h}_${G.t}`;
  const lg = myTurn ? legal(h, trick(G)) : [];
  const fresh = arr(G.tribIn?.[me()]);
  const cards = blind ? h.map(() => cardHTML(null)).join('') : h.map(c => {
    const o = {};
    if (myTurn) { if (lg.includes(c)) { o.on = 1; o.data = `data-play="${c}"`; } else o.dim = 1; }
    if (ph === 'trib' && pub?.trib?.[me()]?.h !== G.h) { o.data = `data-trib="${c}"`; o.sel = tribSel.includes(c); o.cls = 'pickable'; }
    if (fresh.includes(c) && (ph === 'play' || ph === 'trick') && G.t === 0) o.cls = (o.cls || '') + ' fresh';
    return cardHTML(c, o);
  }).join('');
  const hint = myTurn ? (lg.length < h.length ? 'Your turn. You must follow suit.' : 'Your turn. Play any card.') : '';
  return `<div class="hand ${myTurn ? 'live' : ''}">${cards}</div>${hint ? `<p class="hint gold">${hint}</p>` : ''}`;
}
function standingsHTML() {
  const ids = orderOf(G).slice().sort((a, b) => (G.scores?.[b] || 0) - (G.scores?.[a] || 0));
  return `<div class="stand"><p class="kicker">Standings</p>${ids.map((id, i) => {
    const hs = arr(G.hist).map(x => x.r?.[id]).filter(Boolean);
    return `<div class="srow ${id === me() ? 'me' : ''}"><span class="rk">${i + 1}</span>${avatar(id)}<span class="nm">${esc(nameOf(id))}</span>
      <span class="hd">${hs.map(r => `<i class="${r.bid === r.got ? 'hit' : ''}"></i>`).join('')}</span><b>${G.scores?.[id] || 0}</b></div>`;
  }).join('')}</div>`;
}
function gameView() {
  const ids = orderOf(G), n = ids.length, mi = Math.max(0, ids.indexOf(me()));
  const tw = G.phase === 'twist' ? null : G.twist;
  return `<div class="cc">
    <div class="strip">
      <div class="hn"><p class="kicker">Hand</p><b>${G.h + 1}<small>/${G.nh}</small></b>${G.phase === 'play' || G.phase === 'trick' ? `<span class="mute">Trick ${G.t + 1} of ${CARDS}</span>` : ''}</div>
      <div class="tr"><p class="kicker">Trump</p>${G.phase === 'twist' ? '<span class="mute">after the deal</span>' : G.trump >= 0 ? `<span class="trs s${G.trump}">${pip(G.trump)}${SUITS[G.trump]}</span>${G.usurped ? '<small class="mute">usurped</small>' : ''}` : '<span class="mute">None</span>'}</div>
      ${tw ? twistHTML(tw, { cls: 'wide' }) : `<div class="twist wide ghost"><span class="tg">?</span><b>Twist</b><span>Being picked</span></div>`}
      <div class="clock"><div class="tbar"><i id="tb"></i></div><span id="tn"></span></div>
    </div>
    <div class="mid3">
      <div class="table"><div class="felt"></div>
        ${ids.map((id, i) => seatHTML(id, i, n, mi)).join('')}
        <div class="tcenter">${centerHTML()}</div>
      </div>
      ${standingsHTML()}
    </div>
    <div class="mine">${mineHTML()}</div>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}
  </div>`;
}
function overView() {
  const ids = orderOf(G).slice().sort((a, b) => (G.scores[b] || 0) - (G.scores[a] || 0)), top = G.scores[ids[0]] || 0;
  const champs = ids.filter(id => (G.scores[id] || 0) === top);
  const hist = arr(G.hist);
  return `<div class="over"><p class="kicker">After ${G.nh} hands</p><h2 class="big">${crownSvg('ov')} ${esc(champs.map(nameOf).join(' and '))} ${champs.length > 1 ? 'share the crown' : 'takes the crown'}</h2>
    <div class="finals">${ids.map((id, i) => `<div class="final ${(G.scores[id] || 0) === top ? 'win' : ''}" style="animation-delay:${i * 110}ms">
      <span class="rk">${i + 1}</span>${avatar(id)}<span class="nm">${esc(nameOf(id))}</span>
      <span class="hrow">${hist.map(x => { const r = x.r?.[id]; return r ? `<span class="hc ${r.bid === r.got ? 'hit' : ''}" title="${esc(twistOf(x.tw).n)}: bid ${r.bid}, took ${r.got}">${r.got}<small>/${r.bid}</small></span>` : ''; }).join('')}</span>
      <b>${G.scores[id] || 0}</b></div>`).join('')}</div>
    <p class="mute center">Each box is one hand: tricks taken over tricks bid. Gold means you hit it exactly.</p>
    ${isHost() ? `<div class="row center"><button class="go" id="again">Play again</button><button id="tolobby">Back to lobby</button></div>` : ''}</div>`;
}
function updateTimer() {
  if (!G) return;
  const l = left(), span = G.span || 30, w = Math.min(100, l / span * 100) + '%';
  const b = document.getElementById('tb');
  if (b) { b.style.width = w; b.parentElement.classList.toggle('low', l <= 5 && !['trick', 'reveal'].includes(G.phase)); document.getElementById('tn').textContent = ['trick', 'reveal'].includes(G.phase) ? '' : l + 's'; }
  const b2 = document.getElementById('tb2'); if (b2) b2.style.width = w;
}

// ---------- input ----------
function sendBid(b) {
  if (!G || G.phase !== 'bid' || role() !== 'play' || b < 0 || b > maxBid(G)) return;
  sfx.tick(); S.set(`rooms/${code}/pub/bids/${me()}`, { h: G.h, b });
}
document.addEventListener('click', e => {
  const b = e.target.closest('button, [data-play], [data-trib], [data-twist]'); if (!b || b.disabled) return;
  unlockAudio();
  const id = b.id, d = b.dataset;
  const nameIn = () => { const n = ($('#nm')?.value || '').trim().slice(0, 16); if (!n) { errMsg = 'Type your name first.'; render(); return null; } ls.set('tt_name', n); return n; };
  if (d.play != null) {
    const c = +d.play;
    if (G?.phase !== 'play' || G.turn !== me() || !legal(hand(G, me()), trick(G)).includes(c)) return;
    sentPlay = `${G.h}_${G.t}`;
    S.set(`rooms/${code}/pub/plays/${me()}`, { h: G.h, t: G.t, c }); render(); return;
  }
  if (d.trib != null) {
    const c = +d.trib;
    if (tribSel.includes(c)) tribSel = tribSel.filter(x => x !== c); else if (tribSel.length < 2) tribSel.push(c);
    sfx.tick(); render(); return;
  }
  if (d.twist) { if (G?.phase === 'twist' && G.picker === me()) S.set(`rooms/${code}/pub/pick/${me()}`, { h: G.h, id: d.twist }); return; }
  if (d.bid != null) { sendBid(+d.bid); return; }
  if (id === 'mute') { toggleMute(); render(); }
  else if (id === 'leave' || id === 'leave2') leave();
  else if (id === 'create') { const n = nameIn(); if (n) createRoom(n); }
  else if (id === 'join') { const n = nameIn(), c = ($('#cd').value || '').trim().toUpperCase(); if (n && c.length === 4) joinRoom(c, n); }
  else if (id === 'joinhere') { const n = nameIn(); if (n) S.set(`rooms/${code}/pub/players/${me()}`, { name: n, joined: S.now() }); }
  else if (d.cfg) act('cfg', { cfg: { [d.cfg]: +d.v } });
  else if (id === 'begin' || id === 'again') act('begin');
  else if (id === 'tolobby') act('lobby');
  else if (id === 'sendtrib' && tribSel.length === 2) S.set(`rooms/${code}/pub/trib/${me()}`, { h: G.h, c: tribSel.slice() });
  else if (id === 'next' && G?.phase === 'handEnd') act('next', { h: G.h });
});
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') {
    if (e.key === 'Enter') { if (e.target.id === 'cd') $('#join')?.click(); else if (e.target.id === 'nm') ($('#joinhere') || $('#create'))?.click(); }
    return;
  }
  if (G?.phase === 'bid' && /^[0-9]$/.test(e.key)) sendBid(+e.key);
  if (e.key === 'Enter' && !e.repeat) $('#next')?.click();
});

// ---------- boot ----------
(async () => {
  try { S = await makeStore('cc'); } catch (e) { $('#app').innerHTML = `<p class="err">Could not connect: ${esc(e?.message || e)}</p>`; return; }
  window.CC = { get G() { return G; }, get S() { return S; }, get pub() { return pub; }, get code() { return code; }, legal, winner, handPoints, J };
  const rc = (Q.get('room') || '').toUpperCase();
  if (/^[A-Z]{4}$/.test(rc)) enter(rc); else render();
  let lastSec = -1;
  setInterval(() => {
    hostStep(); updateTimer();
    if (!G || !['twist', 'bid', 'trib', 'play'].includes(G.phase)) return;
    const l = left();
    if (l !== lastSec) { lastSec = l; if (l <= 5 && l > 0 && (G.phase !== 'play' || G.turn === me())) sfx.tick(); }
  }, 250);
})();
