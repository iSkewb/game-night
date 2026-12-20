import { makeStore, newRoomCode, esc, shuffle, ls, Q, sfx, unlockAudio, isMuted, toggleMute } from '../kit/party.js';
import { DECK } from './deck.js';

// ---------- settings ----------
const FAST = Q.has('fast');
const SKIPS = 3;
const TEAM_NAMES = ['Chatterboxes', 'Motormouths'];
const TC = ['a', 'b'];
const AV_COLORS = ['#ffd23f', '#ff8fa3', '#9bf6ff', '#caffbf', '#ffc6ff', '#fdffb6', '#bdb2ff', '#ffadad'];

const $ = s => document.querySelector(s);
let S, code = null, pub = null, G = null, players = [], unsub = [], errMsg = '', loaded = false;
const lastK = {}; // host: last action key handled per player
let myK = 0, pendingPos = null, lastSeen = { card: null, sab: null, logLen: 0, phase: null }, tickT = null;

// ---------- derived state ----------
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
const card = pos => DECK[G.deck[pos]];
const left = () => Math.max(0, Math.ceil(((G?.deadline || 0) - S.now()) / 1000));
const hist = () => G?.hist || [];
function scores() {
  const s = [0, 0];
  hist().forEach(h => (h.log || []).forEach(e => { if (e.r === 'got') s[h.team]++; if (e.r === 'buzz') s[h.team]--; }));
  if (G?.phase === 'turn') (G.log || []).forEach(e => { if (e.r === 'got') s[giverTeam()]++; if (e.r === 'buzz') s[giverTeam()]--; });
  return s;
}
const av = id => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0; return AV_COLORS[Math.abs(h) % AV_COLORS.length]; };
const chip = (id, extra = '') => `<span class="pchip ${id === me() ? 'me' : ''} ${extra}"><span class="av" style="background:${av(id)}">${esc((nameOf(id)[0] || '?').toUpperCase())}</span>${esc(nameOf(id))}</span>`;
const NO = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="none" stroke="#e63946" stroke-width="3"/><path d="M5.5 18.5 18.5 5.5" stroke="#e63946" stroke-width="3"/></svg>`;

// ---------- actions (every player, host included, writes pub/act/<uid>; the host applies them) ----------
function act(a, extra = {}) {
  unlockAudio();
  myK = Math.max(myK + 1, Date.now());
  return S.set(`rooms/${code}/pub/act/${me()}`, { k: myK, a, ...extra });
}
let wq = Promise.resolve();
const hostWrite = upd => (wq = wq.then(() => S.update(`rooms/${code}/pub`, upd)).catch(e => { errMsg = 'Could not save: ' + (e?.message || e); render(); }));
const setGame = g => { G = g; return hostWrite({ game: g }); };

function dealDeck() {
  let seen = []; try { seen = JSON.parse(ls.get('tt_seen') || '[]'); } catch (e) {}
  const s = new Set(seen), fresh = shuffle(DECK.map((_, i) => i).filter(i => !s.has(i))), old = shuffle(seen.filter(i => i < DECK.length));
  return fresh.concat(old);
}
function markSeen(i) {
  let seen = []; try { seen = JSON.parse(ls.get('tt_seen') || '[]'); } catch (e) {}
  seen = seen.filter(x => x !== i); seen.push(i); ls.set('tt_seen', JSON.stringify(seen.slice(-DECK.length + 20)));
}

function hostHandle() {
  if (!isHost() || !G) return;
  const acts = pub?.act || {};
  for (const [uid, A] of Object.entries(acts)) {
    if (!A || A.k === lastK[uid]) continue;
    lastK[uid] = A.k;
    apply(uid, A);
  }
  // keep every player on a team
  if (G.phase !== 'over') {
    const missing = players.filter(p => teamOf(p.id) == null);
    if (missing.length) {
      const teams = { ...(G.teams || {}) };
      missing.forEach(p => { const n0 = Object.values(teams).filter(t => t === 0).length, n1 = Object.values(teams).filter(t => t === 1).length; teams[p.id] = n0 <= n1 ? 0 : 1; });
      setGame({ ...G, teams });
    }
  }
}

function apply(uid, A) {
  const g = { ...G };
  const t = g.teams?.[uid];
  const gv = giverOf(g), gt = (g.turn + g.first) % 2;
  switch (A.a) {
    case 'team': if (g.phase === 'lobby' && (A.t === 0 || A.t === 1)) setGame({ ...g, teams: { ...g.teams, [uid]: A.t } }); break;
    case 'shuffle': if (uid === g.hostId && g.phase === 'lobby') {
      const ids = shuffle(players.map(p => p.id)), teams = {}; ids.forEach((id, i) => { teams[id] = i % 2; }); setGame({ ...g, teams });
    } break;
    case 'cfg': if (uid === g.hostId && g.phase === 'lobby') setGame({ ...g, cfg: { ...g.cfg, ...A.cfg } }); break;
    case 'begin': if (uid === g.hostId && (g.phase === 'lobby' || g.phase === 'over')) {
      const n = [0, 1].map(x => players.filter(p => g.teams?.[p.id] === x).length);
      if (Math.min(...n) < 2) break;
      const each = g.cfg?.each || 2;
      setGame({ ...g, phase: 'ready', turn: 0, first: Math.random() < .5 ? 0 : 1, gi: [0, 0], total: each * Math.max(...n) * 2, hist: [], log: [],
        deck: dealDeck(), ptr: 0, card: -1, names: Object.fromEntries(players.map(p => [p.id, p.name])), gid: Math.random().toString(36).slice(2, 8) });
    } break;
    case 'start': if (g.phase === 'ready' && uid === gv && A.turn === g.turn) {
      const secs = FAST ? 15 : (g.cfg?.secs || 60);
      markSeen(g.deck[g.ptr]);
      setGame({ ...g, phase: 'turn', deadline: S.now() + secs * 1000, card: g.ptr, ptr: g.ptr + 1, log: [], skips: 0, sab: null });
    } break;
    case 'got': case 'skip': if (g.phase === 'turn' && uid === gv && A.pos === g.card) {
      if (A.a === 'skip' && (g.skips || 0) >= SKIPS) break;
      nextCard(g, { c: g.deck[g.card], r: A.a }, A.a === 'skip' ? { skips: (g.skips || 0) + 1 } : {});
    } break;
    case 'buzz': if (g.phase === 'turn' && t != null && t !== gt && A.pos === g.card) nextCard(g, { c: g.deck[g.card], r: 'buzz', by: uid }); break;
    case 'sab': if (g.phase === 'turn' && t != null && t !== gt && A.pos === g.card && !g.sab && card(g.card)?.sab?.[A.w]) setGame({ ...g, sab: { pos: g.card, w: A.w, by: uid } }); break;
    case 'fix': if (uid === g.hostId && g.phase === 'recap') {
      const h = (g.hist || []).map(x => ({ ...x, log: (x.log || []).slice() })), last = h[h.length - 1];
      if (last && last.log[A.i] && ['got', 'buzz', 'skip'].includes(A.r)) { last.log[A.i] = { ...last.log[A.i], r: A.r }; setGame({ ...g, hist: h }); }
    } break;
    case 'next': if (g.phase === 'recap' && A.turn === g.turn) {
      const turn = g.turn + 1;
      setGame({ ...g, phase: turn >= g.total ? 'over' : 'ready', turn, log: [], sab: null });
    } break;
    case 'lobby': if (uid === g.hostId && g.phase === 'over') setGame({ ...g, phase: 'lobby', hist: [], log: [] }); break;
  }
}
function nextCard(g, entry, extra = {}) {
  const log = [...(g.log || []), entry];
  if (g.ptr >= g.deck.length) { g.deck = g.deck.concat(dealDeck()); }
  markSeen(g.deck[g.ptr]);
  setGame({ ...g, ...extra, log, card: g.ptr, ptr: g.ptr + 1 });
}
function hostTick() {
  if (!isHost() || !G || G.phase !== 'turn' || S.now() < G.deadline) return;
  const gt = giverTeam(), gv = giver();
  const log = [...(G.log || []), { c: G.deck[G.card], r: 'time' }];
  const gi = [...(G.gi || [0, 0])]; gi[gt]++;
  setGame({ ...G, phase: 'recap', hist: [...hist(), { team: gt, giver: gv, log }], log: [], gi, deadline: 0 });
}

// ---------- rooms ----------
async function createRoom(name) {
  const c = await newRoomCode(S);
  await S.set(`rooms/${c}`, {
    meta: { created: S.now(), game: 'tongue-tied' },
    pub: { game: { phase: 'lobby', hostId: me(), teams: { [me()]: 0 }, cfg: { each: 2, secs: 60 } }, players: { [me()]: { name, joined: S.now() } } },
  });
  enter(c);
}
async function joinRoom(c, name) {
  const m = await S.get(`rooms/${c}/meta`);
  if (!m) { errMsg = `No room called ${c}.`; render(); return; }
  if (m.game !== 'tongue-tied') { errMsg = `${c} is a room for a different game.`; render(); return; }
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

// ---------- sounds and flashes on state changes ----------
function react() {
  if (!G) return;
  const L = G.log || [];
  if (G.phase === 'turn' && lastSeen.phase === 'turn' && L.length > lastSeen.logLen) {
    const r = L[L.length - 1].r;
    if (r === 'got') { sfx.ding(); flash('#3ddc84'); } else if (r === 'buzz') { sfx.buzz(); flash('#e63946'); } else sfx.skip();
  }
  if (G.phase === 'turn' && lastSeen.phase !== 'turn') sfx.pop();
  if (G.phase === 'recap' && lastSeen.phase === 'turn') sfx.gong();
  if (G.phase === 'over' && lastSeen.phase !== 'over' && lastSeen.phase) { sfx.fanfare(); confetti(); }
  if (G.sab && JSON.stringify(G.sab) !== lastSeen.sab) sfx.zap();
  if (G.card !== lastSeen.card) pendingPos = null;
  lastSeen = { card: G.card, sab: JSON.stringify(G.sab || null), logLen: L.length, phase: G.phase };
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

// ---------- rendering ----------
function render() {
  $('#hdr').innerHTML = `${code ? `<span class="code" title="Room code">${esc(code)}</span>` : ''}
    <button class="ghost" id="mute" title="Sound on/off">${isMuted() ? 'Sound off' : 'Sound on'}</button>
    ${code ? `<button class="ghost" id="leave">Leave</button>` : `<a href="../guides/tongue-tied.html" style="color:var(--mute);font-weight:800">How to play</a>`}`;
  const app = $('#app');
  if (!code) app.innerHTML = homeView();
  else if (!loaded) app.innerHTML = `<p class="mute">Joining ${esc(code)}…</p>`;
  else if (!G) app.innerHTML = `<div class="panel"><h2>That room is gone.</h2><p><button id="leave2">Back</button></p></div>`;
  else if (!P(me()) && G.phase === 'lobby') app.innerHTML = joinHereView();
  else app.innerHTML = G.phase === 'lobby' ? lobbyView() : gameView();
  updateTimer();
}

function homeView() {
  const nm = ls.get('tt_name') || '';
  return `<div class="home"><div>
    <h1>Say it.<br>Just not <span style="color:var(--a)">like that.</span></h1>
    <p class="lead">Two teams on Discord. Get your team to say the word without using the banned ones.</p>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}
    <div class="stack" style="max-width:460px">
      <input id="nm" maxlength="16" placeholder="Your name" value="${esc(nm)}" autocomplete="off">
      <button class="go" id="create">Create a room</button>
      <div class="row"><input id="cd" maxlength="4" placeholder="CODE" autocomplete="off"><button id="join">Join</button></div>
      ${S.mode === 'local' ? `<p class="mute">Test mode: open more tabs to add players.</p>` : ''}
    </div></div>
    <div class="democard">${cardHTML({ word: 'Pizza', banned: ['cheese', 'slice', 'Italian', 'pepperoni', 'delivery'] }, 0, 'crust')}</div></div>`;
}
function joinHereView() {
  return `<div class="panel stack" style="max-width:460px;margin:40px auto"><h2>Join room ${esc(code)}</h2>
    <input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('tt_name') || '')}"><button class="go" id="joinhere">Join</button></div>`;
}
function cardHTML(c, team, sabWord, fresh) {
  return `<div class="tcard t${TC[team]} ${fresh ? 'cardin' : ''}"><div class="word">${esc(c.word)}</div>
    <ul>${c.banned.map(w => `<li>${NO}${esc(w)}</li>`).join('')}${sabWord ? `<li class="sab">${NO}${esc(sabWord)}</li>` : ''}</ul></div>`;
}
function teamPanel(t, opts = {}) {
  const live = G.phase === 'ready' || G.phase === 'turn', sc = scores()[t], on = live && giverTeam() === t;
  const list = teamList(t);
  return `<div class="team t${TC[t]} ${on ? 'on' : ''}">
    <h3><span>${TEAM_NAMES[t]}</span>${G.phase === 'lobby' ? '' : `<span class="score">${sc}</span>`}</h3>
    <ul class="chips">${list.map(p => `<li>${chip(p.id, live && giver() === p.id ? 'giver' : '')}</li>`).join('') || '<li class="mute">Nobody yet</li>'}</ul>
    ${opts.join && teamOf(me()) !== t ? `<p style="margin:12px 0 0"><button class="ghost" data-team="${t}">Switch to this team</button></p>` : ''}</div>`;
}
function lobbyView() {
  const n = [teamList(0).length, teamList(1).length], ok = Math.min(...n) >= 2;
  const cfg = G.cfg || {}, seg = (k, vals, lab) => `<div class="seg">${vals.map(v => `<button data-cfg="${k}" data-v="${v}" class="${(cfg[k] || 0) == v ? 'on' : ''}" ${isHost() ? '' : 'disabled'}>${lab(v)}</button>`).join('')}</div>`;
  return `<div class="stack" style="max-width:900px;margin:0 auto;gap:22px">
    <div class="row" style="justify-content:space-between"><div><h2 style="font-size:40px">Pick your team</h2>
      <p class="mute" style="margin:6px 0 0">Share code <b style="color:var(--ink)">${esc(code)}</b> with your Discord. You need 2+ on each team.</p></div>
      ${isHost() ? `<button class="ghost" id="shuffle">Shuffle teams</button>` : ''}</div>
    <div class="lobbyteams">${teamPanel(0, { join: true })}${teamPanel(1, { join: true })}</div>
    <div class="panel row" style="justify-content:space-between;gap:16px">
      <div class="row">${seg('each', [1, 2, 3], v => v + (v === 1 ? ' turn' : ' turns'))}<span class="mute">each</span></div>
      <div class="row">${seg('secs', [45, 60, 90], v => v + 's')}<span class="mute">per turn</span></div>
      ${isHost() ? `<button class="go" id="begin" ${ok ? '' : 'disabled'}>Start game</button>` : `<span class="mute">Waiting for ${esc(nameOf(G.hostId))} to start</span>`}
    </div></div>`;
}
function dotsHTML() {
  return `<div class="dots" title="Turns">${Array.from({ length: G.total || 0 }, (_, i) => `<i class="${i < G.turn || (i === G.turn && G.phase === 'recap') ? 'd' + TC[(i + G.first) % 2] : ''} ${i === G.turn && G.phase !== 'over' ? 'now' : ''}"></i>`).join('')}</div>`;
}
function gameView() {
  let stage = '';
  if (G.phase === 'ready') stage = readyView();
  else if (G.phase === 'turn') stage = turnView();
  else if (G.phase === 'recap') stage = recapView();
  else if (G.phase === 'over') stage = overView();
  return `<div class="game"><section class="stage panel">${stage}</section>
    <aside class="side">${teamPanel(0)}${teamPanel(1)}<div class="panel">${dotsHTML()}</div>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}</aside></div>`;
}
const MOUTH = `<svg class="mouth" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="var(--gold)"/><circle cx="34" cy="36" r="6" fill="#1b1036"/><circle cx="66" cy="36" r="6" fill="#1b1036"/><path d="M26 58 Q50 54 74 58" stroke="#1b1036" stroke-width="5" fill="none" stroke-linecap="round"/><g class="jaw"><path d="M30 60 Q50 86 70 60 Z" fill="#1b1036"/><path d="M40 70 Q50 80 60 70" fill="#ff8fa3"/></g></svg>`;
function readyView() {
  const gv = giver(), t = giverTeam(), r = role();
  return `<div><p class="mute disp" style="font-size:22px">Turn ${G.turn + 1} of ${G.total}</p>
    <div style="margin:18px 0">${chip(gv, 'giver')}</div>
    <div class="biglabel" style="color:var(--${TC[t]})">${r === 'giver' ? 'You\'re up!' : esc(nameOf(gv)) + ' is up'}</div>
    <p class="mute" style="font-size:20px">${r === 'giver' ? 'Your team guesses out loud. Don\'t say any banned word.' : r === 'guess' ? 'Get ready to shout guesses.' : r === 'defend' ? 'You\'ll see the card. Buzz if they slip.' : ''}</p>
    ${r === 'giver' ? `<div class="actions"><button class="go" id="start">Start turn<kbd>Space</kbd></button></div>` : ''}</div>`;
}
function timerHTML() {
  return `<div class="timer" id="timer"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" stroke="var(--line)" stroke-width="10" fill="none"/><circle id="ring" cx="60" cy="60" r="52" stroke="var(--gold)" stroke-width="10" fill="none" stroke-linecap="round" stroke-dasharray="326.7"/></svg><div class="n" id="tn"></div></div>`;
}
function tallyHTML(log) { return `<div class="tally">${(log || []).map(e => `<span class="${e.r}">${e.r === 'got' ? '+' : e.r === 'buzz' ? '−' : '·'}</span>`).join('')}</div>`; }
function turnView() {
  const r = role(), c = card(G.card), t = giverTeam(), sabW = G.sab && G.sab.pos === G.card ? c.sab[G.sab.w] : null;
  const wait = pendingPos === G.card;
  const top = `<div class="turnbar">${timerHTML()}<div>${chip(giver(), 'giver')}${tallyHTML(G.log)}</div></div>`;
  const fresh = lastRenderedCard !== G.card; lastRenderedCard = G.card;
  if (r === 'giver') return `<div>${top}${cardHTML(c, t, sabW, fresh)}
    <div class="actions"><button class="ghost" id="skip" ${wait || (G.skips || 0) >= SKIPS ? 'disabled' : ''} style="min-height:64px">Skip (${SKIPS - (G.skips || 0)})<kbd>S</kbd></button>
    <button class="got" id="got" ${wait ? 'disabled' : ''}>Got it!<kbd>Space</kbd></button></div></div>`;
  if (r === 'defend') return `<div>${top}${cardHTML(c, t, sabW, fresh)}
    <button class="buzzer" id="buzz" ${wait ? 'disabled' : ''}>BUZZ<br><kbd style="color:#fff">B</kbd></button>
    ${!G.sab ? `<div class="sabbox"><p class="mute" style="margin:0 0 8px">Sabotage: ban one more word (once per turn)</p><div class="row">${c.sab.map((w, i) => `<button data-sab="${i}">+ ${esc(w)}</button>`).join('')}</div></div>` : ''}</div>`;
  // guessers and spectators never see the card
  const got = (G.log || []).filter(e => e.r === 'got').map(e => DECK[e.c].word);
  return `<div>${top}${MOUTH}<div class="biglabel">${r === 'guess' ? 'Shout your guesses!' : 'Listen in…'}</div>
    ${got.length ? `<div class="recap">${got.map(w => `<div class="rc got">${esc(w)}</div>`).join('')}</div>` : ''}</div>`;
}
let lastRenderedCard = null;
function recapView() {
  const h = hist()[hist().length - 1]; if (!h) return '';
  const d = h.log.reduce((s, e) => s + (e.r === 'got' ? 1 : e.r === 'buzz' ? -1 : 0), 0);
  const nextIsLast = G.turn + 1 >= G.total;
  return `<div style="width:100%"><div>${chip(h.giver)}</div>
    <div class="delta" style="color:var(--${TC[h.team]})">${d >= 0 ? '+' : '−'}${Math.abs(d)}</div>
    <div class="recap">${h.log.map((e, i) => `<div class="rc ${e.r}" style="animation-delay:${i * 70}ms">${esc(DECK[e.c].word)}<small>${e.r === 'got' ? 'got it' : e.r === 'buzz' ? 'buzzed' + (e.by ? ' by ' + esc(nameOf(e.by)) : '') : e.r === 'skip' ? 'skipped' : 'time'}</small>
      ${isHost() && e.r !== 'time' ? `<button data-fix="${i}" data-r="${e.r === 'got' ? 'buzz' : e.r === 'buzz' ? 'skip' : 'got'}" title="Change result">↻</button>` : ''}</div>`).join('')}</div>
    ${isHost() ? `<p class="mute" style="font-size:14px">Bad call? Click ↻ on a card to change it.</p>` : ''}
    <div class="actions"><button class="go" id="next">${nextIsLast ? 'Final scores' : 'Next turn'}<kbd>Enter</kbd></button></div></div>`;
}
function overView() {
  const s = scores(), win = s[0] === s[1] ? -1 : s[0] > s[1] ? 0 : 1;
  const giv = {}, buz = {};
  hist().forEach(h => h.log.forEach(e => { if (e.r === 'got') giv[h.giver] = (giv[h.giver] || 0) + 1; if (e.r === 'buzz' && e.by) buz[e.by] = (buz[e.by] || 0) + 1; }));
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0];
  const bg = top(giv), bb = top(buz);
  return `<div class="over"><svg class="crown" viewBox="0 0 100 70"><path d="M8 60 L14 18 L34 40 L50 8 L66 40 L86 18 L92 60Z" fill="var(--gold)" stroke="#2a1d00" stroke-width="4" stroke-linejoin="round"/></svg>
    <div class="biglabel" style="color:${win < 0 ? 'var(--gold)' : 'var(--' + TC[win] + ')'}">${win < 0 ? 'It\'s a tie!' : TEAM_NAMES[win] + ' win!'}</div>
    <div class="delta">${s[0]} – ${s[1]}</div>
    <div class="stats">${bg ? `<div class="stat">Best clue-giver<b>${esc(nameOf(bg[0]))} · ${bg[1]}</b></div>` : ''}${bb ? `<div class="stat">Sharpest buzzer<b>${esc(nameOf(bb[0]))} · ${bb[1]}</b></div>` : ''}</div>
    ${isHost() ? `<div class="actions"><button class="go" id="again">Play again</button><button id="tolobby">Change teams</button></div>` : ''}</div>`;
}
function updateTimer() {
  const el = document.getElementById('timer'); if (!el || !G) return;
  const total = FAST ? 15 : (G.cfg?.secs || 60), l = left();
  document.getElementById('tn').textContent = l;
  document.getElementById('ring').style.strokeDashoffset = 326.7 * (1 - l / total);
  el.classList.toggle('low', l <= 10);
}

// ---------- input ----------
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  unlockAudio();
  const id = b.id;
  const nameIn = () => { const n = ($('#nm')?.value || '').trim().slice(0, 16); if (!n) { errMsg = 'Type your name first.'; render(); return null; } ls.set('tt_name', n); return n; };
  if (id === 'mute') { toggleMute(); render(); }
  else if (id === 'leave' || id === 'leave2') leave();
  else if (id === 'create') { const n = nameIn(); if (n) createRoom(n); }
  else if (id === 'join') { const n = nameIn(), c = ($('#cd').value || '').trim().toUpperCase(); if (n && c.length === 4) joinRoom(c, n); }
  else if (id === 'joinhere') { const n = nameIn(); if (n) S.set(`rooms/${code}/pub/players/${me()}`, { name: n, joined: S.now() }); }
  else if (b.dataset.team) act('team', { t: +b.dataset.team });
  else if (id === 'shuffle') act('shuffle');
  else if (b.dataset.cfg) act('cfg', { cfg: { [b.dataset.cfg]: +b.dataset.v } });
  else if (id === 'begin' || id === 'again') act('begin');
  else if (id === 'tolobby') act('lobby');
  else doGameKey(id, b);
});
function doGameKey(id, b) {
  if (!G) return;
  if (id === 'start' && G.phase === 'ready' && role() === 'giver') act('start', { turn: G.turn });
  else if ((id === 'got' || id === 'skip' || id === 'buzz') && G.phase === 'turn' && pendingPos !== G.card) {
    if (id === 'skip' && (G.skips || 0) >= SKIPS) return;
    pendingPos = G.card; act(id, { pos: G.card }); render();
  }
  else if (b?.dataset.sab && G.phase === 'turn' && !G.sab) act('sab', { pos: G.card, w: +b.dataset.sab });
  else if (b?.dataset.fix) act('fix', { i: +b.dataset.fix, r: b.dataset.r });
  else if (id === 'next' && G.phase === 'recap') act('next', { turn: G.turn });
}
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') { if (e.target.id === 'cd') $('#join')?.click(); else if (e.target.id === 'nm') ($('#joinhere') || $('#create'))?.click(); } return; }
  if (!G || e.repeat) return;
  const k = e.key.toLowerCase(), r = role();
  let id = null;
  if (G.phase === 'ready' && r === 'giver' && (k === ' ' || k === 'enter')) id = 'start';
  else if (G.phase === 'turn' && r === 'giver' && (k === ' ' || k === 'enter' || k === 'arrowright')) id = 'got';
  else if (G.phase === 'turn' && r === 'giver' && (k === 's' || k === 'arrowdown')) id = 'skip';
  else if (G.phase === 'turn' && r === 'defend' && (k === 'b' || k === ' ')) id = 'buzz';
  else if (G.phase === 'recap' && k === 'enter') id = 'next';
  if (id) { e.preventDefault(); unlockAudio(); doGameKey(id); }
});

// ---------- boot ----------
(async () => {
  try { S = await makeStore('tt'); } catch (e) { $('#app').innerHTML = `<p class="err">Could not connect: ${esc(e?.message || e)}</p>`; return; }
  window.TT = { get G() { return G; }, get S() { return S; }, DECK };
  const rc = (Q.get('room') || '').toUpperCase();
  if (/^[A-Z]{4}$/.test(rc)) enter(rc); else render();
  let lastSec = -1;
  setInterval(() => {
    hostTick(); updateTimer();
    if (G?.phase === 'turn') { const l = left(); if (l !== lastSec) { lastSec = l; if (l <= 5 && l > 0) sfx.tick(); } }
  }, 200);
})();
