import { makeStore, newRoomCode, esc, shuffle, ls, Q, sfx, unlockAudio, isMuted, toggleMute } from '../kit/party.js';
import { DECK } from './deck.js';

// ---------- settings ----------
const FAST = Q.has('fast');
const DEAL = 8, MAX_OWN = 2;
const TEAM_NAMES = ['Hotshots', 'Big Shots'];
const TC = ['a', 'b'];
const AV_COLORS = ['#ffd23f', '#ff8fa3', '#9bf6ff', '#caffbf', '#ffc6ff', '#fdffb6', '#bdb2ff', '#ffadad'];
const R3 = { sketch: 'Draw it', sounds: 'Sounds only', charades: 'Act it out' };
const RULE = (r, mode) => r === 1 ? ['Say anything', 'Any words except the name itself.']
  : r === 2 ? ['One word only', 'Exactly one word per card. Make it count.']
  : mode === 'sounds' ? ['Sounds only', 'Hums, noises and sound effects. No words at all.']
  : mode === 'charades' ? ['Act it out', 'Cameras on. Gestures and faces, no words or sounds.']
  : ['Draw it', 'Sketch it on the pad. No letters, numbers or talking.'];

const $ = s => document.querySelector(s);
let S, code = null, pub = null, G = null, players = [], unsub = [], errMsg = '', loaded = false, lastCore = '';
const lastK = {};
let myK = 0, pendingPos = null, lastSeen = {}, myPick = { ids: [], own: [] };

// ---------- derived ----------
const me = () => S.uid;
const isHost = () => G && G.hostId === me();
const P = id => players.find(p => p.id === id);
const nameOf = id => P(id)?.name || G?.names?.[id] || '?';
const teamOf = id => G?.teams?.[id];
const teamList = t => players.filter(p => teamOf(p.id) === t);
const giverTeam = () => G ? (G.turn + G.first) % 2 : 0;
const giverOf = g => { const t = (g.turn + g.first) % 2, l = players.filter(p => g.teams?.[p.id] === t); return l.length ? l[(g.gi?.[t] || 0) % l.length].id : null; };
const giver = () => G && giverOf(G);
const role = () => {
  if (!G || teamOf(me()) == null) return 'watch';
  if (giver() === me()) return 'giver';
  return teamOf(me()) === giverTeam() ? 'guess' : 'defend';
};
const left = () => Math.max(0, Math.ceil(((G?.deadline || 0) - S.now()) / 1000));
const arr = v => Array.isArray(v) ? v : (v ? Object.values(v) : []);
const hist = () => arr(G?.hist);
const pool = () => arr(G?.pool);
const pile = () => arr(G?.pile);
function scores(round) {
  const s = [0, 0];
  hist().forEach(h => { if (round && h.round !== round) return; arr(h.log).forEach(e => { if (e.r === 'got') s[h.team] += pool()[e.p].pts; }); });
  if (G?.phase === 'turn' && (!round || round === G.round)) arr(G.log).forEach(e => { if (e.r === 'got') s[giverTeam()] += pool()[e.p].pts; });
  return s;
}
const av = id => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0; return AV_COLORS[Math.abs(h) % AV_COLORS.length]; };
const chip = (id, extra = '') => `<span class="pchip ${id === me() ? 'me' : ''} ${extra}"><span class="av" style="background:${av(id)}">${esc((nameOf(id)[0] || '?').toUpperCase())}</span>${esc(nameOf(id))}</span>`;
const dotsPts = n => `<span class="pts" title="${n} point${n > 1 ? 's' : ''}">${'●'.repeat(n)}</span>`;
const cardKey = () => `${G.round}_${G.turn}_${G.cur}_${G.ckey || 0}`;

// ---------- actions ----------
function act(a, extra = {}) {
  unlockAudio();
  myK = Math.max(myK + 1, Date.now());
  return S.set(`rooms/${code}/pub/act/${me()}`, { k: myK, a, ...extra });
}
let wq = Promise.resolve();
const hostWrite = upd => (wq = wq.then(() => S.update(`rooms/${code}/pub`, upd)).catch(e => { errMsg = 'Could not save: ' + (e?.message || e); render(); }));
const setGame = (g, extra = {}) => { G = g; return hostWrite({ game: g, ...extra }); };

function dealHands(ids) {
  let seen = []; try { seen = JSON.parse(ls.get('nd_seen') || '[]'); } catch (e) {}
  const s = new Set(seen);
  const order = shuffle(DECK.map((_, i) => i).filter(i => !s.has(i))).concat(shuffle(seen.filter(i => i < DECK.length)));
  const hands = {}; ids.forEach((id, n) => { hands[id] = order.slice(n * DEAL, n * DEAL + DEAL); });
  return hands;
}
function markSeen(list) {
  let seen = []; try { seen = JSON.parse(ls.get('nd_seen') || '[]'); } catch (e) {}
  seen = seen.filter(x => !list.includes(x)).concat(list); ls.set('nd_seen', JSON.stringify(seen.slice(-(DECK.length - 60))));
}
function buildPool(g) {
  const keep = g.cfg?.keep || 5, cards = [], used = [];
  Object.entries(g.hands || {}).forEach(([uid, hand]) => {
    const pk = pub?.picks?.[uid] || {};
    const own = arr(pk.own).filter(o => o && o.name).slice(0, MAX_OWN);
    let ids = arr(pk.ids).filter(i => arr(hand).includes(i)).slice(0, keep - own.length);
    if (ids.length + own.length < keep) ids = ids.concat(shuffle(arr(hand).filter(i => !ids.includes(i))).slice(0, keep - own.length - ids.length));
    ids.forEach(i => { cards.push({ name: DECK[i].name, hint: DECK[i].hint, pts: DECK[i].pts, by: uid }); used.push(i); });
    own.forEach(o => cards.push({ name: String(o.name).slice(0, 40), hint: String(o.hint || '').slice(0, 90), pts: 3, by: uid, own: 1 }));
  });
  markSeen(used);
  return cards;
}

function hostHandle() {
  if (!isHost() || !G) return;
  const acts = pub?.act || {};
  for (const [uid, A] of Object.entries(acts)) {
    if (!A || A.k === lastK[uid]) continue;
    lastK[uid] = A.k;
    apply(uid, A);
  }
  if (G.phase === 'lobby') {
    const missing = players.filter(p => teamOf(p.id) == null);
    if (missing.length) {
      const teams = { ...(G.teams || {}) };
      missing.forEach(p => { const n0 = Object.values(teams).filter(t => t === 0).length, n1 = Object.values(teams).filter(t => t === 1).length; teams[p.id] = n0 <= n1 ? 0 : 1; });
      setGame({ ...G, teams });
    }
  }
}
function startTurnState(g, secs) {
  const pl = arr(g.pile).slice(), cur = pl.pop();
  return { ...g, phase: 'turn', deadline: S.now() + secs * 1000, pile: pl, cur, log: [], ckey: (g.ckey || 0) + 1 };
}
function apply(uid, A) {
  const g = { ...G }, t = g.teams?.[uid], gv = giverOf(g), gt = (g.turn + g.first) % 2;
  switch (A.a) {
    case 'team': if (g.phase === 'lobby' && (A.t === 0 || A.t === 1)) setGame({ ...g, teams: { ...g.teams, [uid]: A.t } }); break;
    case 'shuffle': if (uid === g.hostId && g.phase === 'lobby') { const teams = {}; shuffle(players.map(p => p.id)).forEach((id, i) => { teams[id] = i % 2; }); setGame({ ...g, teams }); } break;
    case 'cfg': if (uid === g.hostId && g.phase === 'lobby') setGame({ ...g, cfg: { ...g.cfg, ...A.cfg } }); break;
    case 'begin': if (uid === g.hostId && (g.phase === 'lobby' || g.phase === 'over')) {
      const ids = players.filter(p => g.teams?.[p.id] != null).map(p => p.id);
      const n = [0, 1].map(x => ids.filter(id => g.teams[id] === x).length);
      if (Math.min(...n) < 2) break;
      setGame({ ...g, phase: 'draft', hands: dealHands(ids), names: Object.fromEntries(players.map(p => [p.id, p.name])), hist: [], pool: [], gid: Math.random().toString(36).slice(2, 8) }, { picks: null, sketch: null });
    } break;
    case 'deal': if (uid === g.hostId && g.phase === 'draft') {
      const cards = buildPool(g);
      setGame({ ...g, phase: 'roundIntro', pool: cards, round: 1, turn: 0, first: Math.random() < .5 ? 0 : 1, gi: [0, 0], carry: 0, hist: [], log: [] });
    } break;
    case 'round': if (g.phase === 'roundIntro' && A.round === g.round) setGame({ ...g, phase: 'ready', pile: shuffle(pool().map((_, i) => i)) }); break;
    case 'start': if (g.phase === 'ready' && uid === gv && A.turn === g.turn) {
      const secs = g.carry > 0 ? g.carry : (FAST ? 15 : (g.cfg?.secs || 60));
      setGame({ ...startTurnState(g, secs), carry: 0 }, { sketch: null });
    } break;
    case 'got': case 'skip': case 'foul': {
      if (g.phase !== 'turn' || A.pos !== g.ckey) break;
      if ((A.a === 'got' || A.a === 'skip') && uid !== gv) break;
      if (A.a === 'foul' && (t == null || t === gt)) break;
      const log = [...arr(g.log), { p: g.cur, r: A.a, ...(A.a === 'foul' ? { by: uid } : {}) }];
      let pl = pile().slice();
      if (A.a === 'skip') { if (!pl.length) break; pl.unshift(g.cur); }
      if (A.a === 'foul') pl.unshift(g.cur);
      if (!pl.length) { // pile empty: round over, the giver keeps the time left for next round
        const carry = Math.max(5, left());
        const gi = [...arr(g.gi)];
        const h = [...hist(), { team: gt, giver: gv, round: g.round, log }];
        setGame({ ...g, phase: g.round >= 3 ? 'over' : 'roundIntro', round: g.round >= 3 ? 3 : g.round + 1, hist: h, log: [], pile: [], cur: -1, carry: g.round >= 3 ? 0 : carry, gi, deadline: 0 }, { sketch: null });
        break;
      }
      const cur = pl.pop();
      setGame({ ...g, log, pile: pl, cur, ckey: (g.ckey || 0) + 1 }, { sketch: null });
    } break;
    case 'undo': if (uid === g.hostId && g.phase === 'recap') {
      const h = hist().map(x => ({ ...x, log: arr(x.log).slice() })), last = h[h.length - 1];
      const e = last?.log[A.i];
      if (e && e.r === 'got') { last.log[A.i] = { ...e, r: 'undo' }; setGame({ ...g, hist: h, pile: [e.p, ...pile()] }); }
    } break;
    case 'next': if (g.phase === 'recap' && A.turn === g.turn) setGame({ ...g, phase: 'ready', turn: g.turn + 1, log: [] }); break;
    case 'lobby': if (uid === g.hostId && g.phase === 'over') setGame({ ...g, phase: 'lobby', hist: [], pool: [] }); break;
  }
}
function hostTick() {
  if (!isHost() || !G || G.phase !== 'turn' || S.now() < G.deadline) return;
  const gt = giverTeam(), gv = giver();
  const log = [...arr(G.log), { p: G.cur, r: 'time' }];
  const gi = [...arr(G.gi)]; gi[gt]++;
  setGame({ ...G, phase: 'recap', hist: [...hist(), { team: gt, giver: gv, round: G.round, log }], pile: [G.cur, ...pile()], cur: -1, log: [], gi, deadline: 0 });
}
// When a round ends mid-turn the same giver continues next round with the time left, so their team's turn counter is not advanced.

// ---------- rooms ----------
async function createRoom(name) {
  const c = await newRoomCode(S);
  await S.set(`rooms/${c}`, {
    meta: { created: S.now(), game: 'name-drop' },
    pub: { game: { phase: 'lobby', hostId: me(), teams: { [me()]: 0 }, cfg: { keep: 5, secs: 60, r3: 'sketch' } }, players: { [me()]: { name, joined: S.now() } } },
  });
  enter(c);
}
async function joinRoom(c, name) {
  const m = await S.get(`rooms/${c}/meta`);
  if (!m) { errMsg = `No room called ${c}.`; render(); return; }
  if (m.game !== 'name-drop') { errMsg = `${c} is a room for a different game.`; render(); return; }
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
    hostHandle(); react();
    // a sketch stroke alone only redraws the pad, so the page doesn't flicker while someone draws
    const core = JSON.stringify({ ...v, sketch: null, act: null });
    if (core === lastCore && document.getElementById('pad')) drawPad(); else { lastCore = core; render(); }
  }, e => { errMsg = 'Connection problem: ' + (e?.message || e); render(); }));
  render();
}
function leave() {
  if (code && G?.phase === 'lobby') S.remove(`rooms/${code}/pub/players/${me()}`);
  unsub.forEach(u => u()); unsub = []; code = null; pub = null; G = null; lastCore = '';
  history.replaceState(null, '', location.pathname + (Q.has('local') ? '?local' + (FAST ? '&fast' : '') : ''));
  render();
}

// ---------- sounds ----------
function react() {
  if (!G) return;
  const L = arr(G.log);
  if (G.phase === 'turn' && lastSeen.phase === 'turn' && L.length > (lastSeen.logLen || 0)) {
    const r = L[L.length - 1].r;
    if (r === 'got') { sfx.ding(); flash('#3ddc84'); } else if (r === 'foul') { sfx.buzz(); flash('#e63946'); } else sfx.skip();
  }
  if (G.phase === 'turn' && lastSeen.phase !== 'turn') sfx.pop();
  if (G.phase === 'recap' && lastSeen.phase === 'turn') sfx.gong();
  if (G.phase === 'roundIntro' && lastSeen.phase === 'turn') { sfx.ding(); sfx.gong(); }
  if (G.phase === 'over' && lastSeen.phase && lastSeen.phase !== 'over') { sfx.fanfare(); confetti(); }
  if (G.ckey !== lastSeen.ckey) { pendingPos = null; strokes = []; curStroke = null; }
  if (G.phase === 'draft' && lastSeen.phase !== 'draft') myPick = { ids: [], own: [] };
  lastSeen = { ckey: G.ckey, logLen: L.length, phase: G.phase };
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

// ---------- sketch pad (round 3) ----------
const PW = 1000, PH = 625;
let strokes = [], curStroke = null, sendT = 0;
function padStrokes() {
  const sk = pub?.sketch?.[cardKey()];
  return role() === 'giver' ? strokes.concat(curStroke ? [curStroke] : []) : arr(sk).map(arr);
}
function drawPad() {
  const c = document.getElementById('pad'); if (!c) return;
  const x = c.getContext('2d');
  x.fillStyle = '#fff8ec'; x.fillRect(0, 0, PW, PH);
  x.strokeStyle = '#22163f'; x.lineWidth = 9; x.lineCap = 'round'; x.lineJoin = 'round';
  padStrokes().forEach(s => {
    if (s.length < 2) return;
    x.beginPath(); x.moveTo(s[0], s[1]);
    if (s.length === 2) x.lineTo(s[0] + .1, s[1]);
    for (let i = 2; i < s.length; i += 2) x.lineTo(s[i], s[i + 1]);
    x.stroke();
  });
}
function padPoint(e) { const c = document.getElementById('pad'), r = c.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * PW), Math.round((e.clientY - r.top) / r.height * PH)]; }
function sendStroke(final) {
  const now = Date.now(); if (!final && now - sendT < 90) return; sendT = now;
  const i = strokes.length, s = curStroke; if (!s) return;
  S.set(`rooms/${code}/pub/sketch/${cardKey()}/${i}`, s.slice());
}
document.addEventListener('pointerdown', e => {
  if (e.target.id !== 'pad' || role() !== 'giver' || G?.phase !== 'turn') return;
  e.preventDefault(); e.target.setPointerCapture?.(e.pointerId);
  curStroke = padPoint(e); drawPad(); sendStroke(true);
});
document.addEventListener('pointermove', e => {
  if (!curStroke || e.target.id !== 'pad') return;
  const [px, py] = padPoint(e), n = curStroke.length;
  if (Math.abs(px - curStroke[n - 2]) + Math.abs(py - curStroke[n - 1]) < 4) return;
  curStroke.push(px, py); drawPad(); sendStroke(false);
});
const endStroke = () => { if (!curStroke) return; sendStroke(true); strokes.push(curStroke); curStroke = null; };
document.addEventListener('pointerup', endStroke);
document.addEventListener('pointercancel', endStroke);

// ---------- rendering ----------
function render() {
  $('#hdr').innerHTML = `${code ? `<span class="code" title="Room code">${esc(code)}</span>` : ''}
    <button class="ghost" id="mute">${isMuted() ? 'Sound off' : 'Sound on'}</button>
    ${code ? `<button class="ghost" id="leave">Leave</button>` : `<a href="../guides/name-drop.html" style="color:var(--mute);font-weight:800">How to play</a>`}`;
  const app = $('#app');
  if (!code) app.innerHTML = homeView();
  else if (!loaded) app.innerHTML = `<p class="mute">Joining ${esc(code)}…</p>`;
  else if (!G) app.innerHTML = `<div class="panel"><h2>That room is gone.</h2><p><button id="leave2">Back</button></p></div>`;
  else if (!P(me()) && G.phase === 'lobby') app.innerHTML = joinHereView();
  else app.innerHTML = G.phase === 'lobby' ? lobbyView() : G.phase === 'draft' ? draftView() : gameView();
  drawPad(); updateTimer();
}
function homeView() {
  return `<div class="home"><div>
    <h1>One pile.<br>Three rounds.<br><span style="color:var(--a)">Fewer words.</span></h1>
    <p class="lead">Draft a pile of famous names, then clue the same pile three times: talk, one word, then draw.</p>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}
    <div class="stack" style="max-width:460px">
      <input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('tt_name') || '')}" autocomplete="off">
      <button class="go" id="create">Create a room</button>
      <div class="row"><input id="cd" maxlength="4" placeholder="CODE" autocomplete="off"><button id="join">Join</button></div>
      ${S.mode === 'local' ? `<p class="mute">Test mode: open more tabs to add players.</p>` : ''}
    </div></div>
    <div class="democard">${nameCard({ name: 'Bob Ross', hint: 'Calm painter with an afro and "happy little trees"', pts: 1 })}</div></div>`;
}
function joinHereView() {
  return `<div class="panel stack" style="max-width:460px;margin:40px auto"><h2>Join room ${esc(code)}</h2>
    <input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('tt_name') || '')}"><button class="go" id="joinhere">Join</button></div>`;
}
function nameCard(c, opts = {}) {
  return `<div class="ncard ${opts.sel ? 'sel' : ''} ${opts.fresh ? 'cardin' : ''} ${opts.small ? 'small' : ''}" ${opts.data || ''}>
    ${dotsPts(c.pts)}<div class="nm">${esc(c.name)}</div>${c.hint && !opts.noHint ? `<div class="hint">${esc(c.hint)}</div>` : ''}${c.own ? '<div class="own">written in</div>' : ''}</div>`;
}
function teamPanel(t, opts = {}) {
  const live = G.phase === 'ready' || G.phase === 'turn', sc = scores()[t], on = live && giverTeam() === t;
  return `<div class="team t${TC[t]} ${on ? 'on' : ''}">
    <h3><span>${TEAM_NAMES[t]}</span>${G.phase === 'lobby' || G.phase === 'draft' ? '' : `<span class="score">${sc}</span>`}</h3>
    <ul class="chips">${teamList(t).map(p => `<li>${chip(p.id, live && giver() === p.id ? 'giver' : '')}</li>`).join('') || '<li class="mute">Nobody yet</li>'}</ul>
    ${opts.join && teamOf(me()) !== t ? `<p style="margin:12px 0 0"><button class="ghost" data-team="${t}">Switch to this team</button></p>` : ''}</div>`;
}
function lobbyView() {
  const ok = Math.min(teamList(0).length, teamList(1).length) >= 2, cfg = G.cfg || {};
  const seg = (k, vals, lab) => `<div class="seg">${vals.map(v => `<button data-cfg="${k}" data-v="${v}" class="${cfg[k] == v ? 'on' : ''}" ${isHost() ? '' : 'disabled'}>${lab(v)}</button>`).join('')}</div>`;
  return `<div class="stack" style="max-width:960px;margin:0 auto;gap:22px">
    <div class="row" style="justify-content:space-between"><div><h2 style="font-size:40px">Pick your team</h2>
      <p class="mute" style="margin:6px 0 0">Share code <b style="color:var(--ink)">${esc(code)}</b> with your Discord. You need 2+ on each team.</p></div>
      ${isHost() ? `<button class="ghost" id="shuffle">Shuffle teams</button>` : ''}</div>
    <div class="lobbyteams">${teamPanel(0, { join: true })}${teamPanel(1, { join: true })}</div>
    <div class="panel stack">
      <div class="row" style="gap:22px">
        <div class="row">${seg('keep', [3, 4, 5], v => v)}<span class="mute">cards each</span></div>
        <div class="row">${seg('secs', [45, 60, 90], v => v + 's')}<span class="mute">per turn</span></div>
        <div class="row"><span class="mute">Round 3:</span>${seg('r3', ['sketch', 'sounds', 'charades'], v => R3[v])}</div>
      </div>
      <div class="row" style="justify-content:flex-end">${isHost() ? `<button class="go" id="begin" ${ok ? '' : 'disabled'}>Deal the cards</button>` : `<span class="mute">Waiting for ${esc(nameOf(G.hostId))} to start</span>`}</div>
    </div></div>`;
}
function draftView() {
  const keep = G.cfg?.keep || 5, hand = arr(G.hands?.[me()]);
  const locked = pub?.picks?.[me()];
  const done = Object.keys(G.hands || {}).filter(id => pub?.picks?.[id]);
  const waiting = `<div class="row" style="justify-content:center;margin-top:16px">${Object.keys(G.hands || {}).map(id => chip(id, done.includes(id) ? 'done' : 'wait')).join('')}</div>
    ${isHost() ? `<div class="actions"><button class="go" id="deal" ${done.length ? '' : 'disabled'}>${done.length < Object.keys(G.hands || {}).length ? 'Start without the rest' : 'Start round 1'}</button></div>
      ${done.length < Object.keys(G.hands || {}).length ? '<p class="mute" style="text-align:center;font-size:14px">Anyone not locked in gets random picks.</p>' : ''}` : ''}`;
  if (!hand.length) return `<div class="panel" style="text-align:center"><div class="biglabel">Drafting…</div>${waiting}</div>`;
  if (locked) return `<div class="panel" style="text-align:center"><div class="biglabel">Locked in!</div><p class="mute">Your cards go into the shared pile. Waiting for everyone.</p>${waiting}</div>`;
  const n = myPick.ids.length + myPick.own.length;
  return `<div class="stack" style="gap:18px"><div class="row" style="justify-content:space-between">
      <div><h2 style="font-size:38px">Keep ${keep} for the pile</h2><p class="mute" style="margin:4px 0 0">Pick names you think your friends will know. Dots are points.</p></div>
      <div class="row"><span class="disp" style="font-size:30px">${n}/${keep}</span><button class="go" id="lock" ${n === keep ? '' : 'disabled'}>Lock in</button></div></div>
    <div class="hand">${hand.map(i => nameCard(DECK[i], { sel: myPick.ids.includes(i), data: `data-pick="${i}"` })).join('')}
      ${myPick.own.map((o, j) => nameCard({ ...o, pts: 3, own: 1 }, { sel: true, data: `data-unown="${j}"` })).join('')}</div>
    ${myPick.own.length < MAX_OWN ? `<div class="panel row" style="gap:10px"><span class="disp" style="font-size:20px">Write your own</span>
      <input id="ownN" maxlength="40" placeholder="A friend, an inside joke, anyone" style="flex:1 1 220px"><input id="ownH" maxlength="90" placeholder="Hint (optional)" style="flex:2 1 260px">
      <button id="addown" ${n < keep ? '' : 'disabled'}>Add</button></div>` : ''}
    ${waiting}</div>`;
}
function dotsHTML() {
  return `<div class="rounds">${[1, 2, 3].map(r => `<div class="rd ${r === G.round ? 'now' : r < G.round || G.phase === 'over' ? 'past' : ''}"><b>${r}</b>${RULE(r, G.cfg?.r3)[0]}</div>`).join('')}</div>
    ${G.pool && G.phase !== 'over' ? `<p class="mute" style="text-align:center;margin:10px 0 0">${G.phase === 'roundIntro' ? pool().length : pile().length + (G.phase === 'turn' ? 1 : 0)} of ${pool().length} left in the pile</p>` : ''}`;
}
function gameView() {
  const stage = { roundIntro: introView, ready: readyView, turn: turnView, recap: recapView, over: overView }[G.phase]?.() || '';
  return `<div class="game"><section class="stage panel">${stage}</section>
    <aside class="side">${teamPanel(0)}${teamPanel(1)}<div class="panel">${dotsHTML()}</div>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}</aside></div>`;
}
function introView() {
  const [t, d] = RULE(G.round, G.cfg?.r3), prev = G.round > 1 ? scores(G.round - 1) : null;
  return `<div><p class="mute disp" style="font-size:24px">Round ${G.round} of 3</p>
    <div class="biglabel" style="font-size:clamp(48px,7vw,84px);color:var(--gold)">${t}</div>
    <p style="font-size:22px">${d}</p>
    ${prev ? `<p class="mute">Last round: <b style="color:var(--a)">${prev[0]}</b> to <b style="color:var(--b)">${prev[1]}</b>. Same pile, all ${pool().length} cards back in.</p>` : `<p class="mute">All ${pool().length} cards are in the pile. Remember them, they come back twice.</p>`}
    ${G.carry ? `<p>${chip(giver(), 'giver')} keeps going with <b>${G.carry}s</b> left.</p>` : ''}
    <div class="actions"><button class="go" id="round">Let's go<kbd>Enter</kbd></button></div></div>`;
}
const MOUTH = `<svg class="mouth" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="var(--gold)"/><circle cx="34" cy="36" r="6" fill="#1b1036"/><circle cx="66" cy="36" r="6" fill="#1b1036"/><g class="jaw"><path d="M30 60 Q50 86 70 60 Z" fill="#1b1036"/><path d="M40 70 Q50 80 60 70" fill="#ff8fa3"/></g></svg>`;
function readyView() {
  const gv = giver(), t = giverTeam(), r = role(), [rt] = RULE(G.round, G.cfg?.r3);
  return `<div><p class="mute disp" style="font-size:22px">Round ${G.round} · ${rt}</p>
    <div style="margin:18px 0">${chip(gv, 'giver')}</div>
    <div class="biglabel" style="color:var(--${TC[t]})">${r === 'giver' ? 'You\'re up!' : esc(nameOf(gv)) + ' is up'}</div>
    <p class="mute" style="font-size:20px">${r === 'giver' ? RULE(G.round, G.cfg?.r3)[1] : r === 'guess' ? 'Get ready to shout guesses.' : r === 'defend' ? 'You\'ll see the card. Call a foul if they break the rule.' : ''}
    ${G.carry ? `<br>Bonus time from last round: <b>${G.carry}s</b>` : ''}</p>
    ${r === 'giver' ? `<div class="actions"><button class="go" id="start">Start turn<kbd>Space</kbd></button></div>` : ''}</div>`;
}
function timerHTML() {
  return `<div class="timer" id="timer"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" stroke="var(--line)" stroke-width="10" fill="none"/><circle id="ring" cx="60" cy="60" r="52" stroke="var(--gold)" stroke-width="10" fill="none" stroke-linecap="round" stroke-dasharray="326.7"/></svg><div class="n" id="tn"></div></div>`;
}
const tallyHTML = log => `<div class="tally">${arr(log).map(e => `<span class="${e.r === 'foul' ? 'buzz' : e.r}">${e.r === 'got' ? '+' : e.r === 'foul' ? '!' : '·'}</span>`).join('')}</div>`;
let lastCardShown = null;
function turnView() {
  const r = role(), c = pool()[G.cur], wait = pendingPos === G.ckey, sk = G.round === 3 && G.cfg?.r3 === 'sketch';
  const [rt] = RULE(G.round, G.cfg?.r3);
  const fresh = lastCardShown !== G.ckey; lastCardShown = G.ckey;
  const top = `<div class="turnbar">${timerHTML()}<div>${chip(giver(), 'giver')}<div class="rulechip">${rt}</div>${tallyHTML(G.log)}</div></div>`;
  const pad = sk ? `<canvas id="pad" width="${PW}" height="${PH}" class="${r === 'giver' ? 'draw' : ''}"></canvas>` : '';
  if (r === 'giver') return `<div style="width:100%">${top}<div class="${sk ? 'skrow' : ''}">${nameCard(c, { fresh, noHint: G.round > 1 && !c.own })}${pad}</div>
    <div class="actions">${sk ? `<button class="ghost" id="clear">Clear pad</button>` : ''}<button class="ghost" id="skip" ${wait || !pile().length ? 'disabled' : ''} style="min-height:64px">Skip<kbd>S</kbd></button>
    <button class="got" id="got" ${wait ? 'disabled' : ''}>Got it!<kbd>Space</kbd></button></div></div>`;
  if (r === 'defend') return `<div style="width:100%">${top}<div class="${sk ? 'skrow' : ''}">${nameCard(c, { fresh, small: sk })}${pad}</div>
    <div class="actions"><button class="buzzer foul" id="foul" ${wait ? 'disabled' : ''}>FOUL<kbd style="color:#fff">F</kbd></button></div>
    <p class="mute" style="font-size:14px">Foul sends the card back into the pile. No points.</p></div>`;
  const got = arr(G.log).filter(e => e.r === 'got').map(e => pool()[e.p].name);
  return `<div style="width:100%">${top}${sk ? pad : MOUTH + `<div class="biglabel">${r === 'guess' ? 'Shout your guesses!' : 'Listen in…'}</div>`}
    ${got.length ? `<div class="recap">${got.map(w => `<div class="rc got">${esc(w)}</div>`).join('')}</div>` : ''}</div>`;
}
function recapView() {
  const h = hist()[hist().length - 1]; if (!h) return '';
  const d = arr(h.log).reduce((s, e) => s + (e.r === 'got' ? pool()[e.p].pts : 0), 0);
  const lab = e => e.r === 'got' ? 'got it' : e.r === 'foul' ? 'foul' + (e.by ? ' by ' + esc(nameOf(e.by)) : '') : e.r === 'skip' ? 'skipped' : e.r === 'undo' ? 'taken back' : 'time';
  return `<div style="width:100%"><div>${chip(h.giver)}</div>
    <div class="delta" style="color:var(--${TC[h.team]})">+${d}</div>
    <div class="recap">${arr(h.log).map((e, i) => `<div class="rc ${e.r === 'foul' || e.r === 'undo' ? 'buzz' : e.r}" style="animation-delay:${i * 70}ms">${esc(pool()[e.p].name)}<small>${lab(e)}${e.r === 'got' ? ' · ' + pool()[e.p].pts : ''}</small>
      ${isHost() && e.r === 'got' ? `<button data-undo="${i}" title="Take it back: it goes back in the pile">↩</button>` : ''}</div>`).join('')}</div>
    ${isHost() ? `<p class="mute" style="font-size:14px">Rule broken? Click ↩ to put that card back in the pile.</p>` : ''}
    <div class="actions"><button class="go" id="next">Next turn<kbd>Enter</kbd></button></div></div>`;
}
function overView() {
  const s = scores(), win = s[0] === s[1] ? -1 : s[0] > s[1] ? 0 : 1, rs = [1, 2, 3].map(r => scores(r));
  const giv = {}; hist().forEach(h => arr(h.log).forEach(e => { if (e.r === 'got') giv[h.giver] = (giv[h.giver] || 0) + pool()[e.p].pts; }));
  const bg = Object.entries(giv).sort((a, b) => b[1] - a[1])[0];
  return `<div class="over"><svg class="crown" viewBox="0 0 100 70"><path d="M8 60 L14 18 L34 40 L50 8 L66 40 L86 18 L92 60Z" fill="var(--gold)" stroke="#2a1d00" stroke-width="4" stroke-linejoin="round"/></svg>
    <div class="biglabel" style="color:${win < 0 ? 'var(--gold)' : 'var(--' + TC[win] + ')'}">${win < 0 ? 'It\'s a tie!' : TEAM_NAMES[win] + ' win!'}</div>
    <div class="delta">${s[0]} – ${s[1]}</div>
    <div class="stats">${rs.map((x, i) => `<div class="stat">Round ${i + 1}<b><span style="color:var(--a)">${x[0]}</span> – <span style="color:var(--b)">${x[1]}</span></b></div>`).join('')}
    ${bg ? `<div class="stat">Best clue-giver<b>${esc(nameOf(bg[0]))} · ${bg[1]}</b></div>` : ''}</div>
    ${isHost() ? `<div class="actions"><button class="go" id="again">Play again</button><button id="tolobby">Change teams</button></div>` : ''}</div>`;
}
function updateTimer() {
  const el = document.getElementById('timer'); if (!el || !G || G.phase !== 'turn') return;
  const total = Math.max(1, Math.round((G.deadline - (G.tstart || 0)) / 1000)) || 60, l = left();
  const full = Math.max(l, FAST ? 15 : (G.cfg?.secs || 60));
  document.getElementById('tn').textContent = l;
  document.getElementById('ring').style.strokeDashoffset = 326.7 * (1 - l / full);
  el.classList.toggle('low', l <= 10);
}

// ---------- input ----------
document.addEventListener('click', e => {
  const b = e.target.closest('button, .ncard[data-pick], .ncard[data-unown]'); if (!b) return;
  unlockAudio();
  const id = b.id;
  const nameIn = () => { const n = ($('#nm')?.value || '').trim().slice(0, 16); if (!n) { errMsg = 'Type your name first.'; render(); return null; } ls.set('tt_name', n); return n; };
  const keep = G?.cfg?.keep || 5;
  if (b.dataset.pick) {
    const i = +b.dataset.pick;
    if (myPick.ids.includes(i)) myPick.ids = myPick.ids.filter(x => x !== i);
    else if (myPick.ids.length + myPick.own.length < keep) myPick.ids.push(i);
    render(); return;
  }
  if (b.dataset.unown) { myPick.own.splice(+b.dataset.unown, 1); render(); return; }
  if (id === 'mute') { toggleMute(); render(); }
  else if (id === 'leave' || id === 'leave2') leave();
  else if (id === 'create') { const n = nameIn(); if (n) createRoom(n); }
  else if (id === 'join') { const n = nameIn(), c = ($('#cd').value || '').trim().toUpperCase(); if (n && c.length === 4) joinRoom(c, n); }
  else if (id === 'joinhere') { const n = nameIn(); if (n) S.set(`rooms/${code}/pub/players/${me()}`, { name: n, joined: S.now() }); }
  else if (b.dataset.team) act('team', { t: +b.dataset.team });
  else if (id === 'shuffle') act('shuffle');
  else if (b.dataset.cfg) act('cfg', { cfg: { [b.dataset.cfg]: isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v } });
  else if (id === 'begin' || id === 'again') act('begin');
  else if (id === 'tolobby') act('lobby');
  else if (id === 'addown') {
    const n = ($('#ownN').value || '').trim(), h = ($('#ownH').value || '').trim();
    if (n && myPick.own.length < MAX_OWN && myPick.ids.length + myPick.own.length < keep) { myPick.own.push({ name: n, hint: h }); render(); }
  }
  else if (id === 'lock') S.set(`rooms/${code}/pub/picks/${me()}`, { ids: myPick.ids, own: myPick.own });
  else if (id === 'deal') act('deal');
  else if (id === 'clear') { strokes = []; curStroke = null; S.set(`rooms/${code}/pub/sketch/${cardKey()}`, null); drawPad(); }
  else doGameKey(id, b);
});
function doGameKey(id, b) {
  if (!G) return;
  if (id === 'start' && G.phase === 'ready' && role() === 'giver') act('start', { turn: G.turn });
  else if (id === 'round' && G.phase === 'roundIntro') act('round', { round: G.round });
  else if ((id === 'got' || id === 'skip' || id === 'foul') && G.phase === 'turn' && pendingPos !== G.ckey) {
    if (id === 'skip' && !pile().length) return;
    pendingPos = G.ckey; act(id, { pos: G.ckey }); render();
  }
  else if (b?.dataset.undo) act('undo', { i: +b.dataset.undo });
  else if (id === 'next' && G.phase === 'recap') act('next', { turn: G.turn });
}
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') {
    if (e.key === 'Enter') { if (e.target.id === 'cd') $('#join')?.click(); else if (e.target.id === 'nm') ($('#joinhere') || $('#create'))?.click(); else if (e.target.id.startsWith('own')) $('#addown')?.click(); }
    return;
  }
  if (!G || e.repeat) return;
  const k = e.key.toLowerCase(), r = role();
  let id = null;
  if (G.phase === 'ready' && r === 'giver' && (k === ' ' || k === 'enter')) id = 'start';
  else if (G.phase === 'roundIntro' && k === 'enter') id = 'round';
  else if (G.phase === 'turn' && r === 'giver' && (k === ' ' || k === 'enter' || k === 'arrowright')) id = 'got';
  else if (G.phase === 'turn' && r === 'giver' && (k === 's' || k === 'arrowdown')) id = 'skip';
  else if (G.phase === 'turn' && r === 'defend' && k === 'f') id = 'foul';
  else if (G.phase === 'recap' && k === 'enter') id = 'next';
  if (id) { e.preventDefault(); unlockAudio(); doGameKey(id); }
});

// ---------- boot ----------
(async () => {
  try { S = await makeStore('nd'); } catch (e) { $('#app').innerHTML = `<p class="err">Could not connect: ${esc(e?.message || e)}</p>`; return; }
  window.ND = { get G() { return G; }, get S() { return S; }, get pub() { return pub; }, DECK };
  const rc = (Q.get('room') || '').toUpperCase();
  if (/^[A-Z]{4}$/.test(rc)) enter(rc); else render();
  let lastSec = -1;
  setInterval(() => {
    hostTick(); updateTimer();
    if (G?.phase === 'turn') { const l = left(); if (l !== lastSec) { lastSec = l; if (l <= 5 && l > 0) sfx.tick(); } }
  }, 200);
})();
