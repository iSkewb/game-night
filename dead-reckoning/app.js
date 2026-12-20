import { makeStore, newRoomCode, esc, ls, Q, sfx, unlockAudio, isMuted, toggleMute } from '../kit/party.js';
import { BAL, HZ, newGame, startRound, resolve, viewHaz, rng } from './engine.js';
import { botPlan } from './bots.js';

// ---------- constants ----------
const GAME = 'dead-reckoning';
const FAST = Q.has('fast');
const AV = ['#ffb020', '#2fe0c0', '#ff6b8b', '#8fa8ff', '#b7f06a', '#f59bff', '#ffd34d', '#6fd3ff'];
const BOT_NAMES = ['Bolt', 'Rivet', 'Sprocket', 'Widget', 'Gizmo'];
const BOT_STYLES = ['smart', 'fair', 'smart', 'hero', 'smart'];
const ROOM = { engine: 'Engines', reactor: 'Reactor', bridge: 'Bridge', hull: 'Airlock', cargo: 'Cargo bay', air: 'Life support' };
const ROOM_ORDER = ['engine', 'reactor', 'bridge', 'hull', 'cargo', 'air'];
const FAIL = {
  fire: { tag: '+🔥', tip: 'If it fails: 1 hull damage and another fire next round' },
  breach: { tag: '', tip: 'If it fails: 2 hull damage' },
  leak: { tag: '−1 chip', tip: 'If it fails: 1 hull damage and everyone gets 1 fewer chip next round' },
  surge: { tag: '+1 all', tip: 'If it fails: 1 hull damage and every hazard needs 1 more next round' },
};
const REVEAL_STEP = 1100; // ms per hazard in the reveal

const $ = s => document.querySelector(s);
let S, code = null, pub = null, G = null, players = [], sec = null, unsub = [], hostUnsub = [], errMsg = '', loaded = false;
let HG = null, plans = {}, seen = {}, hostGoneShown = false;                // host only: full engine state and the plans players sent
let my = { r: 0, plan: [], sel: null, scan: null };
let showHelp = false;
let revealStart = { r: 0, t: 0 }, lastPhase = null, lastRound = 0, overSeen = false, timerAuto = 0;

// ---------- derived ----------
const me = () => S.uid;
const isHost = () => G && G.hostId === me();
const nameOf = id => G?.names?.[id] || players.find(p => p.id === id)?.name || '?';
const humans = () => (G?.ids || []).filter(id => !G.bots?.[id]);
// players whose tab went quiet for 20s+ aren't waited for
const present = () => humans().filter(id => id === me() || !seen[id] || S.now() - seen[id] < 20000);
const av = id => { const i = (G?.ids || players.map(p => p.id)).indexOf(id); if (i >= 0) return AV[i % AV.length]; let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0; return AV[Math.abs(h) % AV.length]; };
const avatar = (id, cls = '') => `<span class="av ${cls}" style="--c:${av(id)}">${esc((nameOf(id)[0] || '?').toUpperCase())}</span>`;
const left = () => G?.deadline ? Math.max(0, Math.ceil((G.deadline - S.now()) / 1000)) : null;
const seated = () => G?.ids?.includes(me());
const sum = a => a.reduce((x, y) => x + y, 0);
const chip = (v, cls = '', attrs = '') => `<span class="chip v${v} ${cls}" ${attrs}><b>${v}</b><i>${'•'.repeat(v)}</i></span>`;
const hullBar = (h, m, hit = 0) => `<div class="hull" title="Hull: ${h} of ${m}">${Array.from({ length: m }, (_, i) => `<span class="${i < h ? 'on' : ''} ${i >= h && i < h + hit ? 'hit' : ''}"></span>`).join('')}</div>`;

// ---------- host: game flow ----------
async function hostSave() {
  await S.set(`rooms/${code}/full`, JSON.stringify({ HG, styles: hostStyles }));
}
let hostStyles = {};
function publicGame(base) {
  const g = { ...G, ...base };
  if (!HG) return g;
  const last = HG.hist[HG.hist.length - 1];
  Object.assign(g, {
    phase: HG.over ? 'over' : HG.phase, round: HG.round, rounds: HG.rounds, hull: HG.hull, hullMax: HG.hullMax,
    haz: HG.haz.map(h => ({ t: h.t, room: h.room, lo: h.lo, hi: h.hi })), now: HG.now || null,
    // everyone's chips are public (where they go is not), so claims can be checked against the reveal
    hands: Object.fromEntries(HG.ids.map(id => [id, (HG.phase === 'reveal' || HG.over) && last ? last.hands[id] : HG.hands[id]])),
    last: last ? { round: last.round, dmg: last.dmg, hull: last.hull, haz: last.haz.map(h => ({ t: h.t, room: h.room, lo: h.lo, hi: h.hi, need: h.need, chips: h.chips, got: h.got, ok: h.ok, dmg: h.dmg })) } : null,
    revealed: HG.hist.map(h => sum(h.haz.map(z => z.got))),
  });
  if (HG.over) {
    g.over = { ...HG.over, vault: HG.vault, repair: HG.repair,
      log: HG.hist.map(h => ({ haz: h.haz.map(z => ({ t: z.t, ok: z.ok, need: z.need, got: z.got })), place: Object.fromEntries(HG.ids.map(id => [id, h.hands[id].map((v, i) => [v, h.place[id][i]])])) })) };
  } else g.over = null;
  return g;
}
async function hostPublish(extra = {}) {
  G = publicGame(extra);
  const upd = { game: G };
  await S.update(`rooms/${code}/pub`, upd);
  // private info for each human
  await Promise.all(HG.ids.filter(id => !G.bots?.[id]).map(id => {
    const last = HG.hist[HG.hist.length - 1];
    let scan = null;
    if (last && last.scans[id]) { const t = last.scans[id]; scan = { r: last.round, tgt: t, chips: last.hands[t].map((v, i) => [v, last.place[t][i]]) }; }
    return S.set(`rooms/${code}/sec/${id}`, { r: HG.round, hand: HG.hands[id], intel: { k: HG.intel[id], need: HG.haz[HG.intel[id]]?.need ?? null }, vault: HG.vault[id], repair: HG.repair[id], scans: HG.scans[id], scan });
  }));
  await hostSave();
}
async function hostBegin() {
  const seats = players.slice(0, 6).map(p => p.id);
  if (seats.length < 3) return;
  const bots = {}; hostStyles = {};
  let b = 0; players.forEach(p => { if (p.bot) { bots[p.id] = 1; hostStyles[p.id] = BOT_STYLES[b++ % BOT_STYLES.length]; } });
  HG = newGame(seats, (Math.random() * 2 ** 31) | 0);
  plans = {};
  await S.set(`rooms/${code}/plan`, null);
  await S.update(`rooms/${code}/pub`, { lock: null, ready: null });
  await hostPublish({ ids: seats, bots, names: Object.fromEntries(players.map(p => [p.id, p.name])), deadline: deadlineFor(), seed: HG.seed });
}
const deadlineFor = () => { const s = FAST ? 20 : (G?.cfg?.secs || 0); return s ? S.now() + s * 1000 : 0; };
let resolving = false;
async function hostResolve() {
  if (resolving || !HG || HG.phase !== 'plan') return;
  resolving = true;
  try {
    const p = {}, scans = {};
    const r = rng(HG.rs ^ 0x9e3779b9);
    HG.ids.forEach(id => {
      if (G.bots?.[id]) p[id] = botPlan(HG, id, hostStyles[id] || 'smart', r).plan;
      else { const pl = plans[id]; if (pl && pl.r === HG.round) { p[id] = pl.plan || []; if (pl.scan) scans[id] = pl.scan; } }
    });
    HG = resolve(HG, p, scans);
    await hostPublish({ deadline: 0 });
  } finally { resolving = false; }
}
async function hostAdvance() {
  if (!HG || HG.phase !== 'reveal') return;
  HG = startRound(HG);
  await hostPublish({ deadline: deadlineFor() });
}
function hostTick() {
  if (!isHost() || !HG) return;
  const lock = pub?.lock || {}, ready = pub?.ready || {};
  if (HG.phase === 'plan' && G.phase === 'plan') {
    const all = present().every(id => lock[id] === HG.round && plans[id]?.r === HG.round);
    const late = G.deadline && S.now() > G.deadline + 2500;
    if (all || late) hostResolve();
  } else if (HG.phase === 'reveal' && G.phase === 'reveal') {
    const animDone = Date.now() - revealStart.t > (G.last?.haz.length || 0) * REVEAL_STEP + 1500;
    if (animDone && present().every(id => ready[id] === HG.round)) hostAdvance();
  }
}

// ---------- rooms ----------
async function createRoom(name) {
  const c = await newRoomCode(S);
  await S.set(`rooms/${c}`, {
    meta: { created: S.now(), game: GAME },
    pub: { game: { phase: 'lobby', hostId: me(), cfg: { secs: 90 } }, players: { [me()]: { name, joined: S.now() } } },
  });
  enter(c);
}
async function joinRoom(c, name) {
  const m = await S.get(`rooms/${c}/meta`);
  if (!m) { errMsg = `No room called ${c}.`; render(); return; }
  if (m.game !== GAME) { errMsg = `${c} is a room for a different game.`; render(); return; }
  const g = await S.get(`rooms/${c}/pub/game`);
  if (g && g.phase !== 'lobby' && !(g.ids || []).includes(me())) { errMsg = `That game already started. Ask the host to start a new one.`; }
  else await S.set(`rooms/${c}/pub/players/${me()}`, { name, joined: S.now() });
  enter(c);
}
function enter(c) {
  code = c; loaded = false; errMsg = errMsg || '';
  const q = new URLSearchParams(location.search); q.set('room', c); history.replaceState(null, '', location.pathname + '?' + q);
  unsub.forEach(u => u && u()); unsub = [];
  unsub.push(S.on(`rooms/${c}/pub`, v => {
    pub = v; loaded = true; G = v?.game || null;
    players = Object.entries(v?.players || {}).map(([id, p]) => ({ id, ...p })).sort((a, b) => a.joined - b.joined);
    onUpdate();
  }, e => { errMsg = 'Connection problem: ' + (e?.message || e); render(); }));
  unsub.push(S.on(`rooms/${c}/sec/${me()}`, v => { sec = v; render(); }));
  unsub.push(S.on(`rooms/${c}/seen`, v => { seen = v || {}; }));
  render();
}
function becomeHostWiring() {
  if (hostUnsub.length || !isHost()) return;
  hostUnsub.push(S.on(`rooms/${code}/plan`, v => { plans = v || {}; hostTick(); }));
  if (!HG && G?.phase !== 'lobby') S.get(`rooms/${code}/full`).then(f => { if (f) { const x = JSON.parse(f); HG = x.HG; hostStyles = x.styles || {}; } });
}
function leave() {
  if (code && G?.phase === 'lobby') S.remove(`rooms/${code}/pub/players/${me()}`);
  unsub.forEach(u => u && u()); unsub = []; hostUnsub.forEach(u => u && u()); hostUnsub = [];
  code = null; pub = null; G = null; HG = null; sec = null;
  history.replaceState(null, '', location.pathname + (Q.has('local') ? '?local' + (FAST ? '&fast' : '') : ''));
  render();
}

// ---------- reacting to updates ----------
function onUpdate() {
  if (isHost()) becomeHostWiring();
  if (G && G.round !== my.r && G.phase === 'plan') { my = { r: G.round, plan: [], sel: null, scan: null }; }
  if (G?.phase === 'reveal' && G.last && revealStart.r !== G.last.round) { revealStart = { r: G.last.round, t: Date.now() }; playReveal(); }
  if (G?.phase === 'over' && lastPhase && lastPhase !== 'over') {
    if (G.last && revealStart.r !== G.last.round) { revealStart = { r: G.last.round, t: Date.now() }; playReveal(); }
  }
  if (G?.phase === 'plan' && lastPhase && lastPhase !== 'plan') sfx.pop();
  lastPhase = G?.phase; lastRound = G?.round;
  hostTick();
  render();
}
function playReveal() {
  const hz = G.last?.haz || [];
  hz.forEach((h, i) => setTimeout(() => { if (h.ok) sfx.ding(); else { sfx.buzz(); shake(); } }, i * REVEAL_STEP + 700));
  setTimeout(() => { if (G?.phase === 'over') { if (G.over?.how === 'survived') sfx.fanfare(); else sfx.gong(); } }, hz.length * REVEAL_STEP + 900);
}
function shake() { document.body.classList.remove('shake'); void document.body.offsetWidth; document.body.classList.add('shake'); }
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 2600); }

// ---------- player actions ----------
const hand = () => (sec && sec.r === G?.round ? sec.hand : []) || [];
const myLocked = () => pub?.lock?.[me()] === G?.round;
function place(i, t) {
  if (myLocked() || G?.phase !== 'plan') return;
  my.plan[i] = t; my.sel = null; sfx.pop(); render();
}
async function lockIn() {
  if (G?.phase !== 'plan') return;
  const plan = hand().map((_, i) => my.plan[i] ?? -1);
  await S.set(`rooms/${code}/plan/${me()}`, { r: G.round, plan, scan: my.scan || null });
  await S.set(`rooms/${code}/pub/lock/${me()}`, G.round);
}
async function unlock() { if (G?.phase === 'plan') await S.set(`rooms/${code}/pub/lock/${me()}`, 0); }

// ---------- rendering ----------
function render() {
  $('#hdr').innerHTML = `${code ? `<span class="code" title="Room code">${esc(code)}</span>` : ''}
    ${code && G && G.phase !== 'lobby' ? `<button class="ghost" id="help" title="Rules">?</button>` : ''}
    <button class="ghost" id="mute" title="Sound">${isMuted() ? '🔇' : '🔊'}</button>
    ${code ? `<button class="ghost" id="leave">Leave</button>` : `<a class="lnk" href="../guides/dead-reckoning.html">How to play</a>`}`;
  const app = $('#app');
  if (!code) app.innerHTML = homeView();
  else if (!loaded) app.innerHTML = `<p class="mute">Joining ${esc(code)}…</p>`;
  else if (!G) app.innerHTML = `<div class="panel narrow"><h2>That room is gone.</h2><p><button id="leave2">Back</button></p></div>`;
  else if (G.phase === 'lobby') app.innerHTML = players.find(p => p.id === me()) ? lobbyView() : joinHereView();
  else if (!seated()) app.innerHTML = `<div class="panel narrow"><h2>This game is under way.</h2><p class="mute">${errMsg ? esc(errMsg) : 'You can watch the next one from the lobby.'}</p><p><button id="leave2">Back</button></p></div>`;
  else app.innerHTML = G.phase === 'over' && Date.now() - revealStart.t > (G.last?.haz.length || 0) * REVEAL_STEP + 2200 ? overView() : gameView();
  if (G?.phase === 'over' && !overSeen) { overSeen = true; setTimeout(render, (G.last?.haz.length || 0) * REVEAL_STEP + 2300); }
  if (G?.phase !== 'over') overSeen = false;
  updateTimer();
}

function homeView() {
  return `<div class="home"><div>
    <h1>The ship is dying.<br><span class="amb">Who's really fixing it?</span></h1>
    <p class="lead">Split your power between the hazards and your own locker. Chips flip face up shuffled, so nobody knows who gave what. If the ship holds, the richest wins. If it breaks, the biggest hero does.</p>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}
    <div class="stack" style="max-width:460px">
      <input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('dr_name') || ls.get('tt_name') || '')}" autocomplete="off">
      <button class="go" id="create">Create a room</button>
      <div class="row"><input id="cd" maxlength="4" placeholder="CODE" autocomplete="off"><button id="join">Join</button></div>
      ${S.mode === 'local' ? `<p class="mute">Test mode: open more tabs or add bots in the lobby.</p>` : ''}
    </div></div>
    <div class="demo">${demoHaz()}</div></div>`;
}
function demoHaz() {
  return `<div class="hz demo1"><div class="ic">🔥</div><div class="need">5–8</div><div class="chips">${chip(3)}${chip(2)}${chip(0)}</div></div>
    <div class="hz demo2 fail"><div class="ic">💥</div><div class="need">7</div><div class="chips">${chip(1)}${chip(2)}</div><div class="stamp">✖</div></div>
    <div class="locker demo3"><div class="ic">📦</div><div class="chips">${chip(3)}${chip(3)}</div></div>`;
}
function joinHereView() {
  return `<div class="panel stack narrow"><h2>Join room ${esc(code)}</h2>
    <input id="nm" maxlength="16" placeholder="Your name" value="${esc(ls.get('dr_name') || ls.get('tt_name') || '')}"><button class="go" id="joinhere">Join</button></div>`;
}
const RULES3 = () => `<div class="how">
  <div class="hcard"><div class="big">${chip(3)}${chip(1)}</div><b>1 · Split your chips</b><span>🔧 on hazards, or 📦 into your own locker</span></div>
  <div class="hcard"><div class="big">🔀</div><b>2 · Flip, shuffled</b><span>Everyone sees what each hazard got. Nobody sees who gave it.</span></div>
  <div class="hcard"><div class="big">🛸 / 💥</div><b>3 · How it ends</b><span><b>Ship holds:</b> most 📦 wins, but the lowest 🔧 is out.<br><b>Ship breaks:</b> most 🔧 wins.</span></div></div>`;
function lobbyView() {
  const cfg = G.cfg || {}, n = Math.min(6, players.length), ok = n >= 3;
  const seg = (k, vals, lab) => `<div class="seg">${vals.map(v => `<button data-cfg="${k}" data-v="${v}" class="${(cfg[k] ?? 0) == v ? 'on' : ''}" ${isHost() ? '' : 'disabled'}>${lab(v)}</button>`).join('')}</div>`;
  return `<div class="stack lobby">
    <div class="row between"><div><h2>Crew manifest</h2><p class="mute">Share code <b class="ink">${esc(code)}</b> on Discord. 4–6 is best; bots can fill seats.</p></div></div>
    <div class="crewgrid">${players.map((p, i) => `<div class="crewcard ${i >= 6 ? 'extra' : ''}">${avatar(p.id)}<b>${esc(p.name)}</b>${p.bot ? `<span class="tag">bot</span>${isHost() ? `<button class="ghost x" data-kick="${p.id}" title="Remove">✕</button>` : ''}` : p.id === G.hostId ? '<span class="tag">host</span>' : ''}</div>`).join('')}
      ${isHost() && players.length < 6 ? `<button class="crewcard add" id="addbot">+ Add a bot</button>` : ''}</div>
    ${RULES3()}
    <div class="panel row between">
      <div class="row"><span class="mute">Time to plan</span>${seg('secs', [60, 90, 120, 0], v => v ? v + 's' : 'No limit')}</div>
      ${isHost() ? `<button class="go" id="begin" ${ok ? '' : 'disabled'}>${ok ? 'Launch' : 'Need 3+ crew'}</button>` : `<span class="mute">Waiting for ${esc(nameOf(G.hostId))} to launch</span>`}
    </div></div>`;
}

function statusRow() {
  const L = G.now || {};
  const fx = [L.spread ? `<span class="fx" title="Last round's fire spread">🔥 spread</span>` : '', L.gasp ? `<span class="fx" title="Air leak: everyone has 1 fewer chip">💨 −1 chip</span>` : '', L.surge ? `<span class="fx" title="Power surge: every hazard needs 1 more">⚡ +1 need</span>` : ''].join('');
  return `<div class="status">
    <div class="rounds" title="Round ${G.round} of ${G.rounds}">${Array.from({ length: G.rounds }, (_, i) => `<span class="${i + 1 < G.round ? 'past' : i + 1 === G.round ? 'now' : ''}">${i + 1}</span>`).join('')}</div>
    ${hullBar(G.phase === 'reveal' && G.last ? G.last.hull : G.hull, G.hullMax)}
    <div class="fxrow">${fx}</div>
    <div class="timer" id="timer"></div></div>`;
}
function gameView() {
  const tip = G.phase === 'plan' && G.round === 1 && !myLocked() ? `<div class="tip">Drag each chip onto a hazard (🔧 repair) or into your 📦 locker. Everyone can see your chips. Nobody sees where they go.</div>` : '';
  return `${showHelp ? `<div class="helpbox">${RULES3()}<p class="mute small">Failed hazards: ▮ = hull damage. 🔥 spreads a new fire, 💨 costs everyone a chip next round, ⚡ adds +1 to every hazard next round. 👁 number = your scanner's exact reading.</p></div>` : ''}<div class="game"><section class="deck">${statusRow()}${tip}${shipView()}${G.phase === 'plan' ? trayView() : revealFoot()}</section>
    <aside class="rail">${meCard()}${crewList()}${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}</aside></div>`;
}
function shipSvg() {
  return `<svg class="shipsvg" viewBox="0 0 1000 470" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="hullg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#26335c"/><stop offset="1" stop-color="#151d38"/></linearGradient></defs>
    <path d="M40 120 L120 40 H760 Q900 60 975 235 Q900 410 760 430 H120 L40 350 Z" fill="url(#hullg)" stroke="#3d4f8a" stroke-width="5"/>
    <path d="M40 170 L0 190 V280 L40 300" fill="#1a2444" stroke="#3d4f8a" stroke-width="4"/>
    <g class="flame"><path d="M0 205 L-30 235 L0 265" fill="#ffb020"/></g>
    <circle cx="905" cy="235" r="20" fill="#9fd8ff" opacity=".35"/>
    ${[200, 300, 400, 500, 600, 700].map(x => `<circle cx="${x}" cy="452" r="3" fill="#3d4f8a"/>`).join('')}
  </svg>`;
}
function shipView() {
  const reveal = G.phase !== 'plan' && G.last;
  const list = reveal ? G.last.haz : G.haz;
  const byRoom = {}; list.forEach((h, k) => { (byRoom[h.room] ||= []).push(k); });
  const el = Date.now() - revealStart.t;
  return `<div class="ship">${shipSvg()}<div class="rooms">${ROOM_ORDER.map(rm => `<div class="room r-${rm} ${byRoom[rm] ? 'alert' : ''}"><span class="rname">${ROOM[rm]}</span>
      <div class="hzs">${(byRoom[rm] || []).map(k => reveal ? hazReveal(list[k], k, el) : hazPlan(list[k], k)).join('')}</div></div>`).join('')}</div></div>`;
}
function needLabel(h, k) {
  const intel = sec && sec.r === G.round && sec.intel?.k === k ? sec.intel.need : null;
  return intel != null ? `<div class="need intel" title="Your scanner reads exactly ${intel}">👁 ${intel}</div>` : `<div class="need" title="Needs somewhere from ${h.lo} to ${h.hi}">${h.lo}–${h.hi}</div>`;
}
function failTag(t) { const d = HZ[t].dmg; return `<div class="fail" title="${FAIL[t].tip}"><span class="dmg">${'▮'.repeat(d)}</span>${FAIL[t].tag ? `<span>${FAIL[t].tag}</span>` : ''}</div>`; }
function hazPlan(h, k) {
  const mine = hand().map((v, i) => [v, i]).filter(([, i]) => my.plan[i] === k);
  const drop = my.sel != null && !myLocked();
  return `<div class="hz t-${h.t} ${drop ? 'drop' : ''}" data-hz="${k}" title="${HZ[h.t].name}. ${FAIL[h.t].tip}">
    <div class="ic">${HZ[h.t].icon}</div>${needLabel(h, k)}${failTag(h.t)}
    <div class="chips">${mine.map(([v, i]) => chip(v, 'mine', `data-back="${i}" title="Take back"`)).join('')}</div></div>`;
}
function hazReveal(h, k, el) {
  const d = k * REVEAL_STEP - el, done = d + 800 < 0;
  return `<div class="hz t-${h.t} rev ${h.ok ? 'ok' : 'fail'} ${done ? 'done' : ''}" style="--d:${d}ms">
    <div class="ic">${HZ[h.t].icon}</div><div class="need">${h.got}<small>/${h.need}</small></div>
    <div class="chips">${(h.chips || []).map((v, i) => chip(v, 'pop', `style="animation-delay:${d + i * 90}ms"`)).join('') || '<span class="mute none">nothing</span>'}</div>
    <div class="stamp" style="animation-delay:${d + 700}ms">${h.ok ? '✔' : '✖'}${!h.ok ? `<small>−${h.dmg}</small>` : ''}</div></div>`;
}
function trayView() {
  const h = hand(), locked = myLocked();
  const inHand = h.map((v, i) => [v, i]).filter(([, i]) => my.plan[i] == null);
  const vault = h.map((v, i) => [v, i]).filter(([, i]) => my.plan[i] === -1);
  const unplaced = inHand.length;
  return `<div class="tray ${locked ? 'locked' : ''}">
    <div class="handbox"><div class="lbl">Your chips</div><div class="hand">${inHand.map(([v, i]) => chip(v, `big ${my.sel === i ? 'sel' : ''}`, `data-chip="${i}" draggable="${!locked}" title="${v === 0 ? 'A dud: worth nothing' : 'Click, then click a hazard or your locker'}"`)).join('') || `<span class="mute">All placed</span>`}</div></div>
    <div class="locker ${my.sel != null && !locked ? 'drop' : ''}" data-hz="-1" title="Your locker: chips here are your salvage"><div class="ic">📦</div><div class="chips">${vault.map(([v, i]) => chip(v, 'mine', `data-back="${i}" title="Take back"`)).join('')}</div></div>
    <div class="lockbox">${locked ? `<div class="lockedmsg">🔒 Locked</div><button class="ghost" id="unlock">Change</button>`
      : `<button class="go" id="lock">Lock in</button>${unplaced ? `<div class="mute small">${unplaced} left → 📦</div>` : ''}`}</div></div>`;
}
function revealFoot() {
  const ready = pub?.ready || {}, iReady = ready[me()] === G.round;
  const sc = sec?.scan && sec.scan.r === G.last?.round ? sec.scan : null;
  const scanHtml = sc ? `<div class="scanres">${avatar(sc.tgt)}<span>👁 ${esc(nameOf(sc.tgt))} put</span>${sc.chips.map(([v, t]) => `<span class="pl">${chip(v, 'sm')}${t < 0 ? '📦' : HZ[G.last.haz[t].t].icon}</span>`).join('')}</div>` : '';
  if (G.phase === 'over') return `<div class="tray"><div class="mute">The ship's fate is sealed…</div></div>`;
  const hit = G.last.dmg;
  return `<div class="tray reveal">${scanHtml}
    <div class="sumline">${hit ? `<b class="red">Hull −${hit}</b>` : `<b class="teal">No damage</b>`}<span class="mute">Talk it out. Who shorted the ${worstHaz()}?</span></div>
    <button class="go" id="ready" ${iReady ? 'disabled' : ''}>${iReady ? 'Waiting for crew…' : 'Next round'}</button></div>`;
}
function worstHaz() {
  const f = (G.last?.haz || []).filter(h => !h.ok).sort((a, b) => (a.got - a.need) - (b.got - b.need))[0];
  return f ? HZ[f.t].name.toLowerCase() : 'repairs';
}
function meCard() {
  const v = sec?.vault ?? 0, r = sec?.repair ?? 0;
  return `<div class="mecard"><div class="lbl">Only you can see this</div>
    <div class="tot"><div title="Your repairs so far"><span>🔧</span><b>${r}</b></div><div title="Your salvage so far"><span>📦</span><b>${v}</b></div></div>
    <div class="ends"><div class="end hold"><b>🛸 Holds</b><span>most 📦 wins<br>lowest 🔧 is out</span></div><div class="end break"><b>💥 Breaks</b><span>most 🔧 wins</span></div></div></div>`;
}
function crewList() {
  const lock = pub?.lock || {}, ready = pub?.ready || {}, canScan = G.phase === 'plan' && (sec?.scans || 0) > 0 && !myLocked();
  return `<div class="crew"><div class="lbl">Crew · everyone's chips are public ${canScan ? '<span class="mute small">· 👁 1 scan per game: see where their chips go this round</span>' : ''}</div>
    ${G.ids.map(id => {
      const bot = G.bots?.[id], st = G.phase === 'plan' ? (bot || lock[id] === G.round ? '🔒' : '…') : G.phase === 'reveal' ? (bot || ready[id] === G.round ? '✔' : '…') : '';
      return `<div class="crow ${id === me() ? 'me' : ''}">${avatar(id)}<span class="nm">${esc(nameOf(id))}${bot ? ' <i class="tag">bot</i>' : ''}</span>
        <span class="cnt" title="${G.phase === 'plan' ? 'Chips this round' : 'Chips they had'}">${(Array.isArray(G.hands?.[id]) ? G.hands[id] : []).map(v => chip(v, 'xs')).join('')}</span>
        ${id !== me() && canScan ? `<button class="ghost scan ${my.scan === id ? 'on' : ''}" data-scan="${id}" title="Scan ${esc(nameOf(id))} this round">👁</button>` : ''}
        <span class="st">${st}</span></div>`;
    }).join('')}
    ${G.revealed?.length ? `<div class="spark" title="Total repairs revealed each round">${G.revealed.map(x => `<span style="height:${Math.round(100 * x / Math.max(...G.revealed, 1))}%"><i>${x}</i></span>`).join('')}</div><div class="mute small">🔧 crew repairs per round</div>` : ''}
    ${isHost() && G.phase === 'plan' ? `<button class="ghost force" id="force" title="Anyone not locked keeps their chips in their locker">Flip now</button>` : ''}
    ${isHost() && G.phase === 'reveal' ? `<button class="ghost force" id="forcenext">Start next round</button>` : ''}
    ${hostGoneHtml()}</div>`;
}
const hostGone = () => !!(G && !isHost() && seen[G.hostId] && S.now() - seen[G.hostId] > 20000);
function hostGoneHtml() {
  if (!hostGone()) return '';
  return `<button class="ghost" id="takeover">Host left · take over</button>`;
}

function overView() {
  const o = G.over, held = o.how === 'survived';
  const rank = o.rank;
  return `<div class="over">
    <div class="banner ${held ? 'held' : 'broke'}"><div class="big">${held ? '🛸 The ship holds' : '💥 The ship breaks apart'}</div>
      <div class="sub">${held ? 'Salvage counts. The crew checks the logs for the freeloader.' : 'The salvage drifts away. Only the heroes are remembered.'}</div></div>
    <div class="podium">${rank.map((id, i) => {
      const win = o.winners.includes(id), fl = o.freeloader?.includes(id);
      return `<div class="pod ${win ? 'win' : ''} ${fl ? 'fl' : ''}" style="animation-delay:${i * 150}ms">${win ? '<span class="crown">👑</span>' : ''}${avatar(id, 'lg')}<b>${esc(nameOf(id))}</b>
        <div class="tot"><span class="${held ? '' : 'key'}">🔧 ${o.repair[id]}</span><span class="${held ? 'key' : ''}">📦 ${o.vault[id]}</span></div>${fl ? '<div class="flstamp">FREELOADER</div>' : ''}</div>`;
    }).join('')}</div>
    <h3 class="logh">Captain's log · who really put what where</h3>
    <div class="log"><table><tr><th></th>${o.log.map((l, i) => `<th>R${i + 1}<div class="lh">${l.haz.map(h => `<span class="${h.ok ? 'ok' : 'no'}">${HZ[h.t].icon}</span>`).join('')}</div></th>`).join('')}<th>🔧</th><th>📦</th></tr>
      ${G.ids.map(id => `<tr><td class="who">${avatar(id)}${esc(nameOf(id))}</td>${o.log.map(l => `<td>${(l.place[id] || []).map(([v, t]) => `<span class="lc ${t < 0 ? 'v' : 'r'}" title="${t < 0 ? 'locker' : HZ[l.haz[t].t].name}">${v}<i>${t < 0 ? '📦' : HZ[l.haz[t].t].icon}</i></span>`).join('')}</td>`).join('')}<td class="n">${o.repair[id]}</td><td class="n">${o.vault[id]}</td></tr>`).join('')}</table></div>
    ${isHost() ? `<div class="actions"><button class="go" id="again">Play again</button><button id="tolobby">Back to lobby</button></div>` : `<p class="mute center">Waiting for the host…</p>`}</div>`;
}

function updateTimer() {
  const el = document.getElementById('timer'); if (!el) return;
  const l = left();
  if (G?.phase !== 'plan' || l == null) { el.innerHTML = ''; return; }
  el.innerHTML = `<span class="${l <= 10 ? 'low' : ''}">⏱ ${l}s</span>`;
  // time's up: lock whatever is placed (unplaced chips go to the locker)
  if (l === 0 && !myLocked() && timerAuto !== G.round && hand().length) { timerAuto = G.round; lockIn(); }
}

// ---------- input ----------
document.addEventListener('click', e => {
  const b = e.target.closest('button, [data-chip], [data-back], [data-hz]'); if (!b) return;
  unlockAudio();
  const id = b.id;
  const nameIn = () => { const n = ($('#nm')?.value || '').trim().slice(0, 16); if (!n) { errMsg = 'Type your name first.'; render(); return null; } ls.set('dr_name', n); return n; };
  if (b.dataset.back != null) { if (!myLocked()) { my.plan[+b.dataset.back] = null; render(); } return; }
  if (b.dataset.chip != null) { if (!myLocked()) { const i = +b.dataset.chip; my.sel = my.sel === i ? null : i; render(); } return; }
  if (b.dataset.hz != null) { if (my.sel != null) place(my.sel, +b.dataset.hz); return; }
  if (id === 'mute') { toggleMute(); render(); }
  else if (id === 'leave' || id === 'leave2') leave();
  else if (id === 'create') { const n = nameIn(); if (n) createRoom(n); }
  else if (id === 'join') { const n = nameIn(), c = ($('#cd').value || '').trim().toUpperCase(); if (n && c.length === 4) joinRoom(c, n); }
  else if (id === 'joinhere') { const n = nameIn(); if (n) S.set(`rooms/${code}/pub/players/${me()}`, { name: n, joined: S.now() }); }
  else if (b.dataset.cfg && isHost()) S.set(`rooms/${code}/pub/game/cfg/${b.dataset.cfg}`, +b.dataset.v);
  else if (id === 'addbot' && isHost()) { const used = players.filter(p => p.bot).length, bid = 'bot' + Math.random().toString(36).slice(2, 7); S.set(`rooms/${code}/pub/players/${bid}`, { name: BOT_NAMES[used % BOT_NAMES.length], joined: S.now(), bot: true }); }
  else if (b.dataset.kick && isHost()) S.remove(`rooms/${code}/pub/players/${b.dataset.kick}`);
  else if (id === 'begin' && isHost()) hostBegin();
  else if (id === 'again' && isHost()) hostBegin();
  else if (id === 'tolobby' && isHost()) { HG = null; S.update(`rooms/${code}/pub`, { game: { phase: 'lobby', hostId: me(), cfg: G.cfg || { secs: 90 } }, lock: null, ready: null }); }
  else if (id === 'force' && isHost()) hostResolve();
  else if (id === 'forcenext' && isHost()) hostAdvance();
  else if (id === 'help') { showHelp = !showHelp; render(); }
  else if (id === 'lock') lockIn();
  else if (id === 'unlock') unlock();
  else if (id === 'ready') S.set(`rooms/${code}/pub/ready/${me()}`, G.round);
  else if (b.dataset.scan) { my.scan = my.scan === b.dataset.scan ? null : b.dataset.scan; render(); }
  else if (id === 'takeover') { S.set(`rooms/${code}/pub/game/hostId`, me()); toast('You are the host now'); }
});
// drag and drop chips
document.addEventListener('dragstart', e => { const c = e.target.closest?.('[data-chip]'); if (!c) return; my.sel = +c.dataset.chip; e.dataTransfer.setData('text/plain', c.dataset.chip); e.dataTransfer.effectAllowed = 'move'; document.querySelectorAll('[data-hz]').forEach(x => x.classList.add('drop')); });
document.addEventListener('dragover', e => { const t = e.target.closest?.('[data-hz]'); if (t) { e.preventDefault(); t.classList.add('over'); } });
document.addEventListener('dragleave', e => { const t = e.target.closest?.('[data-hz]'); if (t) t.classList.remove('over'); });
document.addEventListener('drop', e => { const t = e.target.closest?.('[data-hz]'); if (!t) return; e.preventDefault(); const i = +e.dataTransfer.getData('text/plain'); place(i, +t.dataset.hz); });
document.addEventListener('dragend', () => { if (my.sel != null) { my.sel = null; render(); } });
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') { if (e.target.id === 'cd') $('#join')?.click(); else ($('#joinhere') || $('#create'))?.click(); } return; }
  if (!G || e.repeat) return;
  if (G.phase === 'plan' && !myLocked()) {
    const h = hand(), free = h.map((_, i) => i).filter(i => my.plan[i] == null);
    if (/^[1-9]$/.test(e.key) && my.sel != null) { const k = +e.key - 1; if (k < G.haz.length) place(my.sel, k); }
    else if (/^[1-9]$/.test(e.key) && free.length) { my.sel = free[0]; const k = +e.key - 1; if (k < G.haz.length) place(my.sel, k); }
    else if ((e.key === 'l' || e.key === 'v' || e.key === '0') && (my.sel != null || free.length)) place(my.sel ?? free[0], -1);
    else if (e.key === 'Enter') lockIn();
  } else if (G.phase === 'reveal' && e.key === 'Enter') $('#ready')?.click();
});

// ---------- boot ----------
(async () => {
  try { S = await makeStore('dr'); } catch (e) { $('#app').innerHTML = `<p class="err">Could not connect: ${esc(e?.message || e)}</p>`; return; }
  window.DR = { get G() { return G; }, get HG() { return HG; }, get sec() { return sec; }, get pub() { return pub; }, get my() { return my; }, S, BAL };
  const rc = (Q.get('room') || '').toUpperCase();
  if (/^[A-Z]{4}$/.test(rc)) enter(rc); else render();
  setInterval(() => { hostTick(); updateTimer(); }, 400);
  setInterval(() => {
    if (code && players.find(p => p.id === me())) S.set(`rooms/${code}/seen/${me()}`, S.now());
    if (code && hostGone() !== hostGoneShown) { hostGoneShown = hostGone(); render(); }
  }, 5000);
  // re-render while the reveal animation runs so the "over" screen appears after it
  setInterval(() => { if (G?.phase === 'over' && document.querySelector('.hz.rev') && Date.now() - revealStart.t > (G.last?.haz.length || 0) * REVEAL_STEP + 2200) render(); }, 500);
})();
