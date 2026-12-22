// Lob Squad, Phase 1: hot-seat on one keyboard and mouse.
import { W, H, T, WEAPONS, WEAPON_ORDER, newGame, step, fire, action, setPlan, aimPath, teamOf, exportState, importState, carveCrater } from './world.js?v=4';
import { makeStore, newRoomCode } from '../kit/party.js';

const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const cv = $('cv'), cx = cv.getContext('2d');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const COLORS = ['#e63946', '#3a86ff', '#2bb24c', '#f4b400', '#9b5de5', '#fb8500'];
const CNAMES = ['Red', 'Blue', 'Green', 'Gold', 'Purple', 'Orange'];
const TEAMS = ['#e63946', '#3a86ff', '#2bb24c'];

let G = null, terr = null, tctx = null, bgPat = null;
let weapon = 'rocket', charge = 0, charging = false, aimAng = -0.8;
const keys = {}; let hopQueued = false;
const mouse = { x: 0, y: 0, wx: 0, wy: 0 };
const cam = { x: W / 2, y: H / 2, z: 1, user: 1, manual: false, shake: 0, hold: 0, hx: 0, hy: 0 };
let parts = [], texts = [], slowT = 0;
let dpr = 1;
// online
let mode = null;                  // 'local' (one screen) | 'online'
let S = null, code = null, game = null, players = [], st = null, pendSt = null, seen = {}, unsub = [], errMsg = '';
let takeover = -1, outEv = [], evSeq = 0, lastEvIn = -1, liveAcc = 0, applied = 0, endShown = false;
const view = { w: 'rocket', a: -0.8, ch: 0 };   // what the active player is doing, for watchers
const uid = () => S?.uid;
const isHost = () => mode === 'online' && game && game.hostId === uid();
let planSent = -1, plansIn = {};
const ownerUid = () => G && (G.volley ? game?.hostId : G.players[G.units[G.active]?.pi]?.uid);
const myPi = () => !G ? -1 : mode === 'local' ? (G.units[G.active]?.pi ?? -1) : G.players.findIndex(p => p.uid === uid());
// The squaddie I'm aiming with: the active one, or in Volley my own one for this round.
const aimUnit = () => !G ? null : G.volley ? G.units[G.vu[myPi()]] : G.units[G.active];
const canControl = () => {
  if (!G || G.phase === 'over') return mode === 'local';
  if (mode === 'local') return true;
  if (mode !== 'online') return false;
  if (G.volley) { const u = aimUnit(); return G.phase === 'plan' && !!u && u.alive && planSent !== G.turnNo; }
  return ownerUid() === uid();
};
const simulating = () => mode === 'local' || (mode === 'online' && G && (G.volley ? isHost() : ownerUid() === uid())) || (G && takeover === G.turnNo);
const avail = () => WEAPON_ORDER.filter(k => !(G?.volley && WEAPONS[k].tool) && (WEAPONS[k].ammo !== 0 || ammoOf(k) > 0));
const ammoOf = k => { const pi = myPi(); return pi >= 0 && G ? G.ammo[pi][k] : -1; };
const FAST = Q.has('fast');

// ---------- sound ----------
let ac = null, muted = false;
function audio() { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } return ac; }
function noise(dur, freq, vol = 0.5, type = 'lowpass') {
  const a = audio(); if (!a || muted) return;
  const n = a.sampleRate * dur | 0, b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const s = a.createBufferSource(); s.buffer = b;
  const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = a.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(a.destination); s.start();
}
function tone(f0, f1, dur, vol = 0.2, type = 'sine') {
  const a = audio(); if (!a || muted) return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur);
}
const SFX = {
  boom: R => { noise(0.6, 600 + R * 4, 0.7); tone(120, 40, 0.4, 0.4); },
  fire: k => k === 'rocket' ? noise(0.35, 2500, 0.25, 'bandpass') : tone(300, 500, 0.12, 0.15, 'triangle'),
  boing: () => tone(220, 520, 0.18, 0.12, 'triangle'),
  hop: () => tone(400, 700, 0.08, 0.08, 'square'),
  land: () => noise(0.12, 300, 0.3),
  die: () => { noise(0.25, 4000, 0.25, 'highpass'); tone(600, 200, 0.3, 0.12, 'sawtooth'); },
  tick: () => tone(1200, 1100, 0.04, 0.06, 'square'),
  turn: () => { tone(520, 780, 0.12, 0.1, 'triangle'); setTimeout(() => tone(780, 1040, 0.12, 0.1, 'triangle'), 110); },
  shred: () => noise(0.5, 180, 0.35),
  kazoo: () => tone(330, 180, 0.5, 0.12, 'sawtooth'),
  click: () => tone(1800, 900, 0.05, 0.08, 'square'),
  punch: () => { noise(0.15, 900, 0.4); tone(160, 60, 0.2, 0.3); },
  whoosh: () => noise(0.6, 1200, 0.3, 'bandpass'),
  snip: () => { tone(2400, 1200, 0.06, 0.08, 'square'); setTimeout(() => tone(2400, 1200, 0.06, 0.08, 'square'), 90); },
  tape: () => noise(0.35, 3000, 0.2, 'highpass'),
  poof: () => { tone(900, 300, 0.25, 0.12, 'triangle'); noise(0.2, 2000, 0.15); },
  loot: () => [660, 880, 1320].forEach((f, i) => setTimeout(() => tone(f, f * 1.01, 0.12, 0.1, 'triangle'), i * 70)),
  beep: () => { tone(1500, 1500, 0.08, 0.1, 'square'); setTimeout(() => tone(1500, 1500, 0.08, 0.1, 'square'), 160); },
  splat: () => noise(0.18, 500, 0.35),
  lock: () => { tone(500, 500, 0.06, 0.12, 'square'); setTimeout(() => tone(800, 800, 0.1, 0.12, 'square'), 70); },
  glitter: () => [1200, 1500, 1800, 2100, 2400].forEach((f, i) => setTimeout(() => tone(f, f * 1.2, 0.2, 0.06, 'sine'), i * 50)),
};

// ---------- music: a short bouncy loop, scheduled ahead with WebAudio ----------
let musicOn = localStorage.getItem('lob_music') !== '0', mStep = 0, mNext = 0;
const BASS = [45, 0, 52, 0, 45, 0, 52, 47, 41, 0, 48, 0, 43, 0, 50, 47];
const MEL = [69, 0, 72, 74, 76, 0, 74, 72, 65, 0, 69, 72, 67, 71, 74, 0, 69, 72, 0, 76, 79, 76, 74, 0, 65, 69, 72, 0, 71, 0, 67, 0];
const mtof = m => 440 * 2 ** ((m - 69) / 12);
function note(f, t, dur, vol, type) {
  const a = ac, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
setInterval(() => {
  if (!ac || muted || !musicOn || !G || $('hud').hidden || document.hidden) { if (ac) mNext = ac.currentTime + 0.1; return; }
  const beat = 60 / 112 / 2;
  if (mNext < ac.currentTime) mNext = ac.currentTime + 0.05;
  while (mNext < ac.currentTime + 0.25) {
    const b = BASS[mStep % 16], m = MEL[mStep % 32];
    if (b) note(mtof(b), mNext, beat * 1.6, 0.05, 'triangle');
    if (m) note(mtof(m), mNext, beat * 0.9, 0.025, 'square');
    if (mStep % 4 === 2) note(2400, mNext, 0.03, 0.012, 'square');
    mStep++; mNext += beat;
  }
}, 60);

// ---------- setup screen ----------
const setup = { n: 4, teams: false, names: CNAMES.slice(), team: [0, 1, 0, 1, 0, 1] };
try { Object.assign(setup, JSON.parse(localStorage.getItem('lob_setup') || '{}')); } catch (e) {}

function helmetSVG(col, size = 34, dim = false) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" style="opacity:${dim ? 0.3 : 1}"><path d="M6 23a14 14 0 0 1 28 0z" fill="${col}" stroke="#222" stroke-width="2.5"/><rect x="9" y="23" width="22" height="12" rx="3" fill="#fff" stroke="#222" stroke-width="2.5"/><circle cx="17" cy="29" r="1.8" fill="#222"/><circle cx="24" cy="29" r="1.8" fill="#222"/></svg>`;
}
const pColor = i => setup.teams ? TEAMS[setup.team[i]] : COLORS[i];

function showHome() {
  mode = null; G = null; terr = null;
  $('hud').hidden = true;
  const o = $('overlay'); o.hidden = false; o.classList.remove('dim');
  o.innerHTML = `<div class="card">
    <h1>Lob Squad</h1>
    ${errMsg ? `<p class="err">${esc(errMsg)}</p>` : ''}
    <input id="nm" class="big" maxlength="12" placeholder="Your name" value="${esc(localStorage.getItem('lob_name') || '')}" autocomplete="off">
    <button id="create" class="go">🌐 New room</button>
    <div class="row"><input id="cd" class="big code" maxlength="4" placeholder="CODE" autocomplete="off"><button id="join">Join ▶</button></div>
    <button id="same" class="ghost">🖥️ One screen, pass the mouse</button>
  </div>`;
  const nameIn = () => { const n = $('nm').value.trim().slice(0, 12); if (!n) { errMsg = 'Type your name first.'; showHome(); return null; } localStorage.setItem('lob_name', n); errMsg = ''; return n; };
  $('create').onclick = async () => { const n = nameIn(); if (n) { await ensureStore(); if (S) createRoom(n); } };
  $('join').onclick = async () => { const n = nameIn(), c = $('cd').value.trim().toUpperCase(); if (n && c.length === 4) { await ensureStore(); if (S) joinRoom(c, n); } };
  $('cd').onkeydown = e => { if (e.key === 'Enter') $('join').click(); };
  $('same').onclick = () => { errMsg = ''; showSetup(); };
}

function showSetup() {
  mode = null;
  $('hud').hidden = true;
  const o = $('overlay'); o.hidden = false; o.classList.remove('dim');
  const rows = [];
  for (let i = 0; i < setup.n; i++) rows.push(`<div class="pl">
      <button class="hel" data-i="${i}" title="${setup.teams ? 'Switch team' : ''}">${helmetSVG(pColor(i), 40)}</button>
      <input data-i="${i}" maxlength="12" value="${esc(setup.names[i])}">
    </div>`);
  o.innerHTML = `<div class="card">
    <h1>Lob Squad</h1>
    <div class="row mode">
      <button class="tog ${setup.teams ? '' : 'on'}" data-m="ffa">⚔️ Free-for-all</button>
      <button class="tog ${setup.teams ? 'on' : ''}" data-m="teams">🤝 Teams</button>
    </div>
    <div class="pls">${rows.join('')}</div>
    <div class="row">
      <button id="minus" class="ghost" ${setup.n <= 2 ? 'disabled' : ''}>−</button>
      <span class="cnt">${setup.n} 👤 · ${setup.n <= 2 ? 4 : setup.n <= 4 ? 3 : 2} squaddies each</span>
      <button id="plus" class="ghost" ${setup.n >= 6 ? 'disabled' : ''}>+</button>
    </div>
    ${setup.teams ? '<p class="hint">Tap a helmet to switch team</p>' : ''}
    <button id="go" class="go">Deploy ▶</button>
    <button id="back" class="ghost">◀</button>
  </div>`;
  o.querySelectorAll('.tog').forEach(b => b.onclick = () => { setup.teams = b.dataset.m === 'teams'; showSetup(); });
  o.querySelectorAll('.hel').forEach(b => b.onclick = () => { if (setup.teams) { const i = +b.dataset.i; setup.team[i] = (setup.team[i] + 1) % (setup.n >= 6 ? 3 : 2); showSetup(); } });
  o.querySelectorAll('input').forEach(inp => inp.oninput = () => { setup.names[+inp.dataset.i] = inp.value; });
  $('minus').onclick = () => { setup.n--; showSetup(); };
  $('plus').onclick = () => { setup.n++; showSetup(); };
  $('go').onclick = start;
  $('back').onclick = showHome;
}

function start() {
  audio();
  const players = [];
  for (let i = 0; i < setup.n; i++) players.push({ name: (setup.names[i] || CNAMES[i]).trim() || CNAMES[i], color: pColor(i), team: setup.teams ? setup.team[i] : i });
  if (setup.teams && new Set(players.map(p => p.team)).size < 2) { alertBox('Put players on at least two teams.'); return; }
  try { localStorage.setItem('lob_setup', JSON.stringify(setup)); } catch (e) {}
  const seed = Q.has('seed') ? +Q.get('seed') : (Math.random() * 1e9) | 0;
  mode = 'local';
  G = newGame({ seed, players, teams: setup.teams, fast: FAST });
  beginView();
}
function beginView() {
  applied = 0; endShown = false;
  paintTerrain(); syncCraters();
  parts = []; texts = [];
  const u = G.units[G.active]; cam.x = u.x; cam.y = u.y; cam.manual = false;
  $('overlay').hidden = true; $('hud').hidden = false;
  buildWeapons();
}
function alertBox(msg) {
  let el = document.querySelector('.card .err');
  if (!el) { el = document.createElement('p'); el.className = 'err'; document.querySelector('.card').appendChild(el); }
  el.textContent = msg;
}

// ---------- terrain art ----------
function hash(x, y) { let h = x * 374761393 + y * 668265263; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
// Three tabletop themes, picked from the map seed so every browser agrees.
const FOAM = [[255, 143, 171], [142, 202, 230], [255, 209, 102], [123, 211, 137], [178, 148, 230]];
const THEMES = {
  kitchen: { edge: [74, 46, 22], top: [238, 205, 150], char: 'rgba(70,38,14,.75)', line: '#2e1a0b', vig: 'rgba(60,30,20,.35)',
    base: (x, y, n) => { const f = (x % 9) < 2 ? -16 : (x % 9) === 4 ? 8 : 0; return [198 + f + n, 146 + f + n, 88 + f * 0.6 + n]; } },
  toybox: { edge: [38, 34, 72], top: null, char: 'rgba(30,26,60,.55)', line: '#1d1b3a', vig: 'rgba(10,10,40,.45)',
    base: (x, y, n) => { const c = FOAM[(((x / 110) | 0) + ((y / 110) | 0) * 2) % 5], seam = x % 110 < 2 || y % 110 < 2 ? -40 : 0, d = n * 0.5 + seam; return [c[0] + d, c[1] + d, c[2] + d]; } },
  workbench: { edge: [80, 52, 26], top: [236, 204, 150], char: 'rgba(40,24,10,.7)', line: '#2a1a0c', vig: 'rgba(40,25,10,.35)',
    base: (x, y, n) => { const g = Math.sin((y + 14 * Math.sin(x * 0.012) + 6 * Math.sin(x * 0.05)) * 0.22) * 10, ply = y % 34 < 2 ? -30 : 0; return [210 + g + n + ply, 168 + g + n + ply, 112 + g * 0.7 + n + ply]; } },
};
const themeId = () => ['kitchen', 'toybox', 'workbench'][(G?.seed >>> 0) % 3];
let TH = THEMES.kitchen;
function paintTerrain() {
  TH = THEMES[themeId()]; bgPat = null;
  terr = document.createElement('canvas'); terr.width = W; terr.height = H;
  tctx = terr.getContext('2d');
  const img = tctx.createImageData(W, H), d = img.data, m = G.mask;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!m[i]) continue;
    let top = 0;
    for (let k = 1; k <= 8; k++) if (y - k < 0 || !m[i - k * W]) { top = k; break; }
    const edge = (x > 0 && !m[i - 1]) || (x < W - 1 && !m[i + 1]) || (y < H - 1 && !m[i + W]) ||
      (x > 1 && !m[i - 2]) || (x < W - 2 && !m[i + 2]) || (y < H - 2 && !m[i + 2 * W]);
    let r, g, b;
    if ((top && top <= 2) || edge) [r, g, b] = TH.edge;
    else {
      [r, g, b] = TH.base(x, y, (hash(x >> 1, y >> 1) - 0.5) * 18);
      if (top && top <= 8) { if (TH.top) [r, g, b] = TH.top; else { r += 45; g += 45; b += 45; } }
    }
    const o = i * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
  }
  tctx.putImageData(img, 0, 0);
  // stickers and tape for flavour
  const rr = (k) => hash(G.seed % 9973, k);
  for (let k = 0; k < 7; k++) {
    const x = 100 + rr(k) * (W - 200);
    let y = 0; while (y < H && !m[(y | 0) * W + (x | 0)]) y++;
    if (y >= H - 80) continue;
    tctx.save(); tctx.globalCompositeOperation = 'source-atop'; tctx.translate(x, y + 30 + rr(k + 50) * 60); tctx.rotate((rr(k + 9) - 0.5) * 0.6);
    const th = themeId();
    if (th === 'kitchen') {
      if (k % 2) { tctx.fillStyle = 'rgba(255,245,200,.55)'; tctx.fillRect(-40, -9, 80, 18); }
      else { tctx.fillStyle = ['#ff8fab', '#8ecae6', '#ffd166'][k % 3]; tctx.beginPath(); tctx.arc(0, 0, 11, 0, 7); tctx.fill(); tctx.fillStyle = '#fff8'; tctx.beginPath(); tctx.arc(-3, -3, 4, 0, 7); tctx.fill(); }
    } else if (th === 'toybox') {
      tctx.fillStyle = '#fff9'; tctx.beginPath(); for (let i = 0; i < 10; i++) { const rr2 = i % 2 ? 6 : 14, a = i * Math.PI / 5 - Math.PI / 2; tctx.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2); } tctx.closePath(); tctx.fill();
    } else {
      if (k % 2) { tctx.fillStyle = '#9aa0a6'; tctx.beginPath(); tctx.arc(0, 0, 6, 0, 7); tctx.fill(); tctx.strokeStyle = '#555'; tctx.lineWidth = 2; tctx.beginPath(); tctx.moveTo(-4, 0); tctx.lineTo(4, 0); tctx.stroke(); }
      else { tctx.strokeStyle = 'rgba(60,60,60,.35)'; tctx.lineWidth = 1.5; tctx.beginPath(); tctx.moveTo(-30, 0); tctx.lineTo(30, 0); for (let i = -30; i <= 30; i += 10) { tctx.moveTo(i, 0); tctx.lineTo(i, -5); } tctx.stroke(); }
    }
    tctx.restore();
  }
}
// Carve any craters this browser hasn't drawn yet (mask + art). Carving the mask twice is harmless.
function syncCraters() {
  for (; applied < G.craters.length; applied++) { const c = G.craters[applied]; carveCrater(G, c); if (c[0] === 't') tapeArt(c[1], c[2], c[3], c[4]); else carveArt(c[0], c[1], c[2], c[3]); }
}
function tapeArt(x1, y1, x2, y2) {
  tctx.save(); tctx.lineCap = 'butt';
  tctx.strokeStyle = '#7a5c1e'; tctx.lineWidth = 10; tctx.beginPath(); tctx.moveTo(x1, y1); tctx.lineTo(x2, y2); tctx.stroke();
  tctx.strokeStyle = 'rgba(255,233,150,.97)'; tctx.lineWidth = 7.5; tctx.beginPath(); tctx.moveTo(x1, y1); tctx.lineTo(x2, y2); tctx.stroke();
  tctx.strokeStyle = 'rgba(255,255,255,.5)'; tctx.lineWidth = 2; tctx.beginPath(); tctx.moveTo(x1, y1 - 1.5); tctx.lineTo(x2, y2 - 1.5); tctx.stroke();
  tctx.restore();
}
function carveArt(x, y, R, clean) {
  tctx.save();
  tctx.globalCompositeOperation = 'destination-out';
  tctx.beginPath(); tctx.arc(x, y, R, 0, 7); tctx.fill();
  tctx.globalCompositeOperation = 'source-atop';
  if (clean) { tctx.strokeStyle = TH.line; tctx.lineWidth = 3; tctx.beginPath(); tctx.arc(x, y, R + 1, 0, 7); tctx.stroke(); tctx.restore(); return; }
  tctx.strokeStyle = TH.char; tctx.lineWidth = 12; tctx.beginPath(); tctx.arc(x, y, R + 5, 0, 7); tctx.stroke();
  tctx.strokeStyle = TH.line; tctx.lineWidth = 3; tctx.beginPath(); tctx.arc(x, y, R + 1, 0, 7); tctx.stroke();
  tctx.restore();
}
function makeBg() {
  const th = themeId(), t = document.createElement('canvas'), g = t.getContext('2d');
  if (th === 'toybox') {
    t.width = t.height = 120;
    g.fillStyle = '#34377d'; g.fillRect(0, 0, 120, 120);
    g.fillStyle = 'rgba(255,255,255,.10)'; for (const [x, y, r] of [[20, 30, 3], [80, 15, 2], [60, 70, 4], [100, 95, 2], [30, 100, 2]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(255,209,102,.18)'; g.lineWidth = 2; g.beginPath(); g.moveTo(60, 60); g.arc(60, 70, 10, -Math.PI / 2, 1.5); g.stroke();
  } else if (th === 'workbench') {
    t.width = t.height = 36;
    g.fillStyle = '#c99c62'; g.fillRect(0, 0, 36, 36);
    g.fillStyle = 'rgba(60,35,10,.45)'; g.beginPath(); g.arc(18, 18, 3.5, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, 0, 36, 1);
  } else {
    t.width = t.height = 64;
    g.fillStyle = '#fbf1e1'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(214,72,72,.13)'; g.fillRect(0, 0, 32, 64); g.fillRect(0, 0, 64, 32);
    g.fillStyle = 'rgba(214,72,72,.10)'; g.fillRect(0, 0, 32, 32);
  }
  bgPat = cx.createPattern(t, 'repeat');
}

// ---------- input ----------
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (!keys[k] && (k === 'w' || k === 'arrowup' || k === ' ') && canControl()) hopQueued = true;
  keys[k] = true;
  if (G && /^[0-9]$/.test(e.key)) { const list = avail(), i = e.key === '0' ? 9 : +e.key - 1; if (list[i]) pickWeapon(list[i]); }
  if (G && k === 'q') { const list = avail().filter(w => ammoOf(w) !== 0); pickWeapon(list[(list.indexOf(weapon) + 1) % list.length]); }
  if (['arrowup', 'arrowdown', ' ', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
cv.addEventListener('contextmenu', e => e.preventDefault());
let drag = null;
cv.addEventListener('pointerdown', e => {
  audio();
  if (!G) return;
  if (e.button === 2 || e.button === 1) { drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y }; cam.manual = true; return; }
  if (e.button !== 0 || !canControl()) return;
  if (!G.volley && G.phase === 'retreat') { action(G, 'dive'); return; }
  if (G.phase !== (G.volley ? 'plan' : 'aim') || ammoOf(weapon) === 0) return;
  if (WEAPONS[weapon].charge) { charging = true; charge = 0; } else { charge = 1; release(); }
});
addEventListener('pointerup', e => {
  if (drag && (e.button === 2 || e.button === 1)) { drag = null; return; }
  if (e.button === 0 && charging) release();
});
addEventListener('pointermove', e => {
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (drag) { cam.x = drag.cx - (e.clientX - drag.x) / cam.z; cam.y = drag.cy - (e.clientY - drag.y) / cam.z; }
});
cv.addEventListener('wheel', e => { e.preventDefault(); cam.user = Math.max(0.45, Math.min(1.8, cam.user * (e.deltaY > 0 ? 0.9 : 1.1))); }, { passive: false });

function release() {
  charging = false;
  if (!G || !canControl()) { charge = 0; return; }
  const tx = Math.round(mouse.wx), ty = Math.round(mouse.wy);
  if (G.volley) {
    if (G.phase === 'plan') {
      const plan = { k: weapon, a: +aimAng.toFixed(4), p: +charge.toFixed(3), tx, ty };
      planSent = G.turnNo; SFX.lock();
      if (mode === 'online') S.set(`rooms/${code}/pub/plan/${uid()}`, { n: G.turnNo, sd: G.seed, ...plan });
    }
  } else if (G.phase === 'aim' && fire(G, weapon, aimAng, charge, tx, ty)) cam.manual = false;
  charge = 0;
}
function pickWeapon(k) { if (k && ammoOf(k) !== 0) { weapon = k; buildWeapons(); } }

// ---------- HUD ----------
let wSig = '';
function buildWeapons() {
  if (!G) return;
  if (ammoOf(weapon) === 0 || (G.volley && WEAPONS[weapon].tool)) weapon = 'rocket';
  const list = avail();
  const sig = weapon + '|' + list.map(ammoOf).join(',');
  if (sig === wSig) return; wSig = sig;
  $('weapons').innerHTML = list.map((k, i) => { const a = ammoOf(k);
    return `<button class="wp ${k === weapon ? 'on' : ''} ${a === 0 ? 'empty' : ''} ${WEAPONS[k].tool ? 'tool' : ''}" data-k="${k}" title="${WEAPONS[k].name}"><span>${WEAPONS[k].icon}</span>${i < 10 ? `<kbd>${(i + 1) % 10}</kbd>` : ''}<i>${a < 0 ? '∞' : a}</i></button>`; }).join('');
  $('weapons').querySelectorAll('.wp').forEach(b => b.onclick = () => pickWeapon(b.dataset.k));
}
function squadsHTML() {
  const groups = [];
  if (G.teams) {
    const ts = [...new Set(G.players.map(p => p.team))];
    for (const t of ts) groups.push({ color: TEAMS[t], pis: G.players.map((p, i) => i).filter(i => G.players[i].team === t) });
  } else G.players.forEach((p, i) => groups.push({ color: p.color, pis: [i] }));
  const act = G.units[G.active]?.pi;
  return groups.map(g => {
    const us = G.units.filter(u => g.pis.includes(u.pi));
    const hp = us.reduce((s, u) => s + u.hp, 0), max = us.length * T.hp;
    const out = hp <= 0;
    return `<div class="sq ${g.pis.includes(act) ? 'act' : ''} ${out ? 'out' : ''}">
      <div class="hels">${us.map(u => helmetSVG(g.color, 20, !u.alive)).join('')}</div>
      <div class="nm">${g.pis.map(i => esc(G.players[i].name) + (G.volley && G.phase === 'plan' && G.vu[i] >= 0 ? (G.plans[i] ? ' ✅' : ' ⏳') : '')).join(' + ')}</div>
      <div class="hb"><i style="width:${Math.min(100, hp / max * 100)}%;background:${g.color}"></i></div></div>`;
  }).join('');
}
let lastSquads = '', lastTick = 99, bannerT = 0;
function hud() {
  const u = G.units[G.active], P = G.players[u.pi];
  const f = G.phase === 'aim' || G.phase === 'plan' ? Math.max(0, Math.min(1, G.timer / G.turnSec)) : 0;
  $('weapons').style.visibility = canControl() ? 'visible' : 'hidden';
  if (canControl()) buildWeapons();
  $('roomTag').textContent = mode === 'online' ? code : '';
  $('roomTag').hidden = mode !== 'online';
  $('fuseIn').style.width = (f * 100) + '%';
  $('fuseIn').style.background = G.volley ? '#f4b400' : P.color;
  $('spark').style.left = `calc(${f * 100}% - 10px)`;
  $('spark').style.opacity = f > 0 ? 1 : 0;
  $('fuse').classList.toggle('low', (G.phase === 'aim' || G.phase === 'plan') && G.timer < 5);
  const s = squadsHTML(); if (s !== lastSquads) { $('squads').innerHTML = s; lastSquads = s; }
  const wnd = G.wind / T.windMax, aw = Math.abs(wnd);
  $('pinG').style.animationDuration = aw < 0.02 ? '0s' : (0.15 / aw) + 's';
  $('pinG').style.animationDirection = wnd < 0 ? 'reverse' : 'normal';
  const chev = aw < 0.02 ? '–' : '➤'.repeat(Math.max(1, Math.round(aw * 3)));
  $('windArrow').textContent = chev;
  $('windArrow').style.transform = wnd < 0 ? 'scaleX(-1)' : 'none';
  if (G.phase === 'aim' || (G.phase === 'plan' && canControl())) { const tk = Math.ceil(G.timer); if (tk <= 5 && tk !== lastTick) SFX.tick(); lastTick = tk; }
  const b = $('banner'); bannerT -= 1 / 60; b.classList.toggle('show', bannerT > 0);
}
function showBanner(pi, t = 1.4) {
  const P = G.players[pi];
  $('banner').innerHTML = `${helmetSVG(P.color, 64)}<div>${esc(P.name)}</div>`;
  $('banner').style.setProperty('--c', P.color);
  bannerT = t;
}
function volleyBanner() { $('banner').innerHTML = '<div class="vb">⚡</div><div>Volley!</div>'; bannerT = 1.4; }
$('mute').onclick = () => { muted = !muted; $('mute').textContent = muted ? '🔇' : '🔊'; };
$('music').onclick = () => { musicOn = !musicOn; localStorage.setItem('lob_music', musicOn ? '1' : '0'); $('music').style.opacity = musicOn ? 1 : 0.4; };
$('music').style.opacity = musicOn ? 1 : 0.4;
$('help').onclick = () => { $('keys').hidden = !$('keys').hidden; };
$('keys').innerHTML = `<a class="glink" href="../guides/lob-squad.html" target="_blank">📖 How to play</a><div><kbd>A</kbd><kbd>D</kbd> 🚶</div><div><kbd>W</kbd> ⤴ <kbd>W</kbd><kbd>W</kbd> ↶</div><div>🖱️ 🎯 · hold = 💪</div><div><kbd>1</kbd>…<kbd>0</kbd> / <kbd>Q</kbd> 🎒</div><div>✈️ 🖱️ = dive</div><div>🖱️ right-drag ✋ · wheel 🔍</div>`;

// ---------- particles ----------
function burst(x, y, n, colors, sp = 300, life = 1, size = 4, grav = 700) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, s = sp * (0.3 + Math.random() * 0.7);
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - sp * 0.3, life: life * (0.6 + Math.random() * 0.6), max: life, c: colors[(Math.random() * colors.length) | 0], s: size * (0.6 + Math.random() * 0.8), g: grav, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12 });
  }
}
function handleEvents(list = G.ev, local = true) {
  if (local && mode === 'online') for (const e of list) if (e.t !== 'turn' && e.t !== 'over' && e.t !== 'round' && (e.t !== 'land' || e.v > 300)) outEv.push([evSeq++, e]);
  if (outEv.length > 40) outEv.splice(0, outEv.length - 40);
  for (const e of list) {
    if (e.t === 'boom') {
      syncCraters(); SFX.boom(e.R);
      burst(e.x, e.y, 26, ['#c8925a', '#8a5a2b', '#eecd96'], 380, 1.2, 5);
      burst(e.x, e.y, 14, ['#fff3', '#ddd5', '#bbb4'], 120, 1.0, 16, -60);
      parts.push({ x: e.x, y: e.y, flash: true, r: e.R * 1.6, life: 0.18, max: 0.18 });
      cam.shake = Math.min(18, cam.shake + e.R / 4); cam.hold = 0.7; cam.hx = e.x; cam.hy = e.y;
    } else if (e.t === 'dmg') {
      texts.push({ x: e.x, y: e.y - 24, n: e.n, c: G.players[e.pi].color, life: 1.4 });
      if (e.n >= 8) texts.push({ x: e.x + 16, y: e.y - 40, e: e.n >= 35 ? '😵' : e.n >= 18 ? '😖' : '😬', life: 1.1 });
      if (e.n >= 40) slowT = Math.max(slowT, 0.5);
    } else if (e.t === 'die') {
      texts.push({ x: e.x, y: e.y - 30, e: e.how === 'shred' ? '🎉' : '💀', life: 1.6 });
      slowT = 0.9;
      burst(e.x, e.y, 40, COLORS.concat(['#fff']), 340, 1.6, 5, 300); SFX.die();
      if (e.how === 'shred') SFX.shred();
    } else if (e.t === 'turn') {
      if (mode === 'local') { showBanner(e.pi); SFX.turn(); }
      cam.manual = false; charge = 0; charging = false;
    } else if (e.t === 'fire') { SFX.fire(e.k); }
    else if (e.t === 'boing') SFX.boing();
    else if (e.t === 'hop' || e.t === 'flip') SFX.hop();
    else if (e.t === 'land' && e.v > 300) { SFX.land(); burst(e.x, e.y + 8, 6, ['#d9b07a'], 80, 0.4, 3); }
    else if (e.t === 'shredrise') SFX.shred();
    else if (e.t === 'staple') { SFX.click(); setTimeout(SFX.click, 70); setTimeout(SFX.click, 140); for (const sg of e.segs) parts.push({ line: sg, life: 0.18, max: 0.18 }); }
    else if (e.t === 'punch') { SFX.punch(); burst(e.x, e.y, e.hit ? 16 : 6, ['#ffd166', '#fff', '#e63946'], 260, 0.4, 5, 0); if (e.hit) cam.shake += 6; }
    else if (e.t === 'fan') { SFX.whoosh(); for (let i = 0; i < 26; i++) { const a = e.a + (Math.random() - 0.5) * 1.1, sp = 300 + Math.random() * 300; parts.push({ x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.7, max: 0.7, c: '#ffffffcc', s: 10, g: 0, rot: a, vr: 0 }); } }
    else if (e.t === 'snip') SFX.snip();
    else if (e.t === 'tape') { SFX.tape(); syncCraters(); }
    else if (e.t === 'kite' || e.t === 'dive') SFX.whoosh();
    else if (e.t === 'place') SFX.click();
    else if (e.t === 'fold') { SFX.poof(); burst(e.x, e.y, 20, COLORS, 200, 0.7, 4, 0); burst(e.x2, e.y2, 20, COLORS, 200, 0.7, 4, 0); cam.hold = 0.6; cam.hx = e.x2; cam.hy = e.y2; }
    else if (e.t === 'loot') { SFX.loot(); texts.push({ x: e.x, y: e.y - 30, s: e.k === 'hp' ? '+25 ❤️' : '+' + WEAPONS[e.k].icon, c: '#fff', life: 1.8 }); }
    else if (e.t === 'crate') SFX.whoosh();
    else if (e.t === 'cratepop') { burst(e.x, e.y, 14, ['#c8925a', '#8a5a2b'], 200, 0.8, 5); }
    else if (e.t === 'beep') SFX.beep();
    else if (e.t === 'splat') SFX.splat();
    else if (e.t === 'glitter') { SFX.glitter(); for (let i = 0; i < 160; i++) parts.push({ x: cam.x + (Math.random() - 0.5) * innerWidth / cam.z, y: cam.y - innerHeight / 2 / cam.z - Math.random() * 200, vx: (Math.random() - 0.5) * 60, vy: 60 + Math.random() * 120, life: 2.5, max: 2.5, c: COLORS[i % 6], s: 5, g: 40, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10 }); }
    else if (e.t === 'round') { volleyBanner(); SFX.turn(); planSent = -1; charge = 0; charging = false; cam.manual = false; }
    else if (e.t === 'resolve') SFX.lock();
    else if (e.t === 'shooter') showBanner(e.pi, 0.9);
  }
  if (local) G.ev.length = 0;
}

// ---------- camera + draw ----------
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  cv.style.width = innerWidth + 'px'; cv.style.height = innerHeight + 'px';
}
addEventListener('resize', resize);

function updateCam(dt) {
  cam.z = Math.max(0.45, Math.min(1.6, innerHeight / 620)) * cam.user;
  let tx, ty;
  const p = G.proj[0], u = G.volley && G.phase === 'plan' ? (aimUnit() || G.units[G.active]) : G.units[G.active];
  if (p) { tx = p.x; ty = p.y; }
  else if (cam.hold > 0) { tx = cam.hx; ty = cam.hy; }
  else if (u) { tx = u.x; ty = u.y - 40; }
  cam.hold -= dt;
  if (!cam.manual && tx != null) { const k = Math.min(1, dt * (p ? 6 : 3)); cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; }
  const hw = innerWidth / 2 / cam.z, hh = innerHeight / 2 / cam.z;
  cam.x = Math.max(Math.min(hw - 200, W / 2), Math.min(Math.max(W - hw + 200, W / 2), cam.x));
  cam.y = Math.max(Math.min(hh - 150, H / 2), Math.min(Math.max(G.shredY + 120 - hh, H / 2), cam.y));
  cam.shake *= Math.exp(-dt * 8);
}

function draw(now) {
  const w = innerWidth, h = innerHeight;
  cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // tablecloth backdrop with parallax
  if (!bgPat) makeBg();
  cx.save();
  const bz = cam.z * 0.7;
  cx.translate(w / 2, h / 2); cx.scale(bz, bz); cx.translate(-cam.x * 0.6, -cam.y * 0.6);
  cx.fillStyle = bgPat; cx.fillRect(cam.x * 0.6 - w / bz, cam.y * 0.6 - h / bz, 2 * w / bz, 2 * h / bz);
  cx.restore();
  const vg = cx.createRadialGradient(w / 2, h * 0.45, h * 0.2, w / 2, h / 2, h);
  vg.addColorStop(0, 'rgba(255,240,220,0)'); vg.addColorStop(1, TH.vig);
  cx.fillStyle = vg; cx.fillRect(0, 0, w, h);

  const sx = (Math.random() - 0.5) * cam.shake, sy = (Math.random() - 0.5) * cam.shake;
  cx.save();
  cx.translate(w / 2 + sx, h / 2 + sy); cx.scale(cam.z, cam.z); cx.translate(-cam.x, -cam.y);
  // terrain shadow + terrain
  cx.globalAlpha = 0.22; cx.drawImage(terr, 7, 9); cx.globalAlpha = 1;
  cx.drawImage(terr, 0, 0);

  // aim arc
  const me = canControl();
  const u = me ? aimUnit() : G.units[G.active];
  const dW = me ? weapon : view.w, dA = me ? aimAng : view.a, dC = me ? (charging ? charge : 0) : view.ch;
  drawObjs(now);
  if (u && u.alive && (G.phase === 'aim' || (G.phase === 'plan' && me))) {
    const pts = aimPath(G, dW, dA, dC > 0 ? Math.max(dC, 0.08) : 0.6, u.id);
    const kd = WEAPONS[dW]?.kind;
    cx.setLineDash([6, 6]); cx.strokeStyle = '#222a'; cx.lineWidth = 2;
    if (kd === 'staple') { cx.beginPath(); cx.moveTo(u.x, u.y - 2); cx.lineTo(u.x + Math.cos(dA) * 260, u.y - 2 + Math.sin(dA) * 260); cx.stroke(); }
    if (kd === 'drop' && me) { cx.beginPath(); cx.moveTo(mouse.wx, mouse.wy - 600); cx.lineTo(mouse.wx, mouse.wy); cx.stroke(); }
    if (kd === 'fold' && me) { cx.beginPath(); cx.arc(mouse.wx, mouse.wy, T.r, 0, 7); cx.stroke(); }
    if (kd === 'tape') { cx.beginPath(); cx.moveTo(u.x + Math.cos(dA) * 16, u.y + 6 + Math.sin(dA) * 16); cx.lineTo(u.x + Math.cos(dA) * 126, u.y + 6 + Math.sin(dA) * 126); cx.stroke(); }
    if (kd === 'fan') { cx.beginPath(); cx.moveTo(u.x, u.y); cx.arc(u.x, u.y, 300, dA - 0.6, dA + 0.6); cx.closePath(); cx.stroke(); }
    if (kd === 'dig') { cx.beginPath(); cx.moveTo(u.x, u.y - 2); cx.lineTo(u.x + Math.cos(dA) * 100, u.y - 2 + Math.sin(dA) * 100); cx.stroke(); }
    cx.setLineDash([]);
    cx.fillStyle = '#fff';
    cx.strokeStyle = '#222'; cx.lineWidth = 1.5;
    pts.forEach(([x, y], i) => { cx.globalAlpha = 1 - i / (pts.length + 2); cx.beginPath(); cx.arc(x, y, 3.2, 0, 7); cx.fill(); cx.stroke(); });
    cx.globalAlpha = 1;
    // crosshair at mouse
    if (me) cx.strokeStyle = G.players[u.pi].color; cx.lineWidth = 2.5;
    if (me) { cx.beginPath(); cx.arc(mouse.wx, mouse.wy, 9, 0, 7); cx.moveTo(mouse.wx - 14, mouse.wy); cx.lineTo(mouse.wx - 5, mouse.wy); cx.moveTo(mouse.wx + 5, mouse.wy); cx.lineTo(mouse.wx + 14, mouse.wy); cx.stroke(); }
  }

  const actId = G.volley ? (G.phase === 'plan' ? (me ? aimUnit()?.id : -1) : G.active) : G.active;
  for (const v of G.units) if (v.alive) drawUnit(v, v.id === actId, now);
  if (G.volley && G.phase === 'plan') {
    cx.font = '16px sans-serif'; cx.textAlign = 'center';
    G.vu.forEach((id, pi) => { const v = G.units[id]; if (v && v.alive && G.plans[pi]) cx.fillText('✅', v.x, v.y - 32); });
  }
  for (const p of G.proj) drawProj(p, now);

  // particles
  for (const p of parts) {
    if (p.line) { cx.globalAlpha = p.life / p.max; cx.strokeStyle = '#fff'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(p.line[0], p.line[1]); cx.lineTo(p.line[2], p.line[3]); cx.stroke(); continue; }
    if (p.flash) { cx.globalAlpha = p.life / p.max; cx.fillStyle = '#fff6d0'; cx.beginPath(); cx.arc(p.x, p.y, p.r * (1.2 - p.life / p.max * 0.4), 0, 7); cx.fill(); continue; }
    cx.globalAlpha = Math.max(0, Math.min(1, p.life / p.max * 1.5));
    cx.fillStyle = p.c;
    cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.66); cx.restore();
  }
  cx.globalAlpha = 1;

  drawShredder(now);

  // damage numbers
  cx.textAlign = 'center'; cx.font = '28px "Lilita One", sans-serif'; cx.lineWidth = 5; cx.strokeStyle = '#222';
  for (const t of texts) {
    cx.globalAlpha = Math.min(1, t.life); cx.fillStyle = t.c;
    if (t.e) { cx.font = '24px sans-serif'; cx.fillText(t.e, t.x, t.y); cx.font = '28px "Lilita One", sans-serif'; continue; }
    const str = t.s || '-' + t.n;
    cx.strokeText(str, t.x, t.y); cx.fillText(str, t.x, t.y);
  }
  cx.globalAlpha = 1;
  cx.restore();

  // power meter near cursor
  if (charging && me) {
    cx.fillStyle = '#0006'; cx.fillRect(mouse.x + 18, mouse.y - 30, 12, 60);
    const c = charge; cx.fillStyle = c < 0.5 ? '#ffd166' : c < 0.85 ? '#fb8500' : '#e63946';
    cx.fillRect(mouse.x + 20, mouse.y + 28 - 56 * c, 8, 56 * c);
  }
}

function drawUnit(u, active, now) {
  const col = G.players[u.pi].color;
  const t = now / 1000;
  cx.save(); cx.translate(u.x, u.y);
  // paper drop shadow
  cx.fillStyle = 'rgba(0,0,0,.18)'; cx.beginPath(); cx.ellipse(3, 10, 9, 3, 0, 0, 7); cx.fill();
  const walking = active && !u.air && (canControl() ? (keys.a || keys.d || keys.arrowleft || keys.arrowright) : Math.abs((u.tx ?? u.x) - u.x) > 0.3) && (G.phase === 'aim' || G.phase === 'retreat');
  const sw = walking ? Math.sin(t * 16) * 3 : 0;
  cx.strokeStyle = '#222'; cx.lineWidth = 2.2; cx.lineCap = 'round';
  cx.beginPath(); cx.moveTo(-3, 4); cx.lineTo(-3 + sw, 10); cx.moveTo(3, 4); cx.lineTo(3 - sw, 10); cx.stroke();
  const spin = u.air && u.flipped ? -u.face * Math.min(6.283, (u.hopT) * 14) : 0;
  cx.rotate(spin);
  // body
  cx.fillStyle = '#fff'; cx.lineWidth = 2;
  rr(-7, -4, 14, 10, 3); cx.fill(); cx.stroke();
  // helmet
  cx.fillStyle = col; cx.beginPath(); cx.arc(0, -4, 8.5, Math.PI, 0); cx.closePath(); cx.fill(); cx.stroke();
  cx.beginPath(); cx.moveTo(-10 * (u.face > 0 ? 0.6 : 1), -4); cx.lineTo(10 * (u.face > 0 ? 1 : 0.6), -4); cx.stroke();
  // eyes
  cx.fillStyle = '#222';
  cx.beginPath(); cx.arc(u.face * 2 - 2, 0, 1.3, 0, 7); cx.arc(u.face * 2 + 3, 0, 1.3, 0, 7); cx.fill();
  cx.rotate(-spin);
  // launcher
  if (active && (G.phase === 'aim' || G.phase === 'plan')) {
    cx.strokeStyle = '#333'; cx.lineWidth = 4;
    cx.beginPath(); cx.moveTo(0, 0); const da = canControl() ? aimAng : view.a; cx.lineTo(Math.cos(da) * 15, Math.sin(da) * 15); cx.stroke();
  }
  cx.restore();
  if (u.kite > 0 && u.air) {
    cx.strokeStyle = '#555'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(u.x, u.y - 4); cx.lineTo(u.x - u.face * 6, u.y - 34); cx.stroke();
    cx.save(); cx.translate(u.x - u.face * 6, u.y - 44); cx.rotate(Math.sin(t * 5) * 0.15);
    cx.fillStyle = '#ff8fab'; cx.strokeStyle = '#222'; cx.lineWidth = 1.5;
    cx.beginPath(); cx.moveTo(0, -12); cx.lineTo(9, 0); cx.lineTo(0, 12); cx.lineTo(-9, 0); cx.closePath(); cx.fill(); cx.stroke();
    cx.beginPath(); cx.moveTo(0, -12); cx.lineTo(0, 12); cx.moveTo(-9, 0); cx.lineTo(9, 0); cx.stroke();
    cx.restore();
  }
  // health bar
  const bw = 26, bx = u.x - bw / 2, by = u.y - 24;
  cx.fillStyle = '#222'; rr(bx - 1.5, by - 1.5, bw + 3, 7, 3); cx.fill();
  cx.fillStyle = col; rr(bx, by, bw * Math.min(1, u.hp / T.hp), 4, 2); cx.fill();
  if (active && (G.phase === 'aim' || G.phase === 'plan')) {
    const yb = by - 12 + Math.sin(t * 6) * 3;
    cx.fillStyle = '#fff'; cx.strokeStyle = '#222'; cx.lineWidth = 2;
    cx.beginPath(); cx.moveTo(u.x - 7, yb - 8); cx.lineTo(u.x + 7, yb - 8); cx.lineTo(u.x, yb); cx.closePath(); cx.fill(); cx.stroke();
  }
}
function rr(x, y, w, h, r) { cx.beginPath(); cx.roundRect ? cx.roundRect(x, y, Math.max(0, w), h, r) : cx.rect(x, y, Math.max(0, w), h); }

function drawProj(p, now) {
  cx.save(); cx.translate(p.x, p.y);
  cx.strokeStyle = '#222'; cx.lineWidth = 1.8;
  if (p.k === 'rocket') {
    cx.rotate(Math.atan2(p.vy, p.vx));
    cx.fillStyle = '#e63946'; rr(-9, -3.5, 14, 7, 2); cx.fill(); cx.stroke();
    cx.fillStyle = '#fff'; cx.beginPath(); cx.moveTo(5, -3.5); cx.lineTo(11, 0); cx.lineTo(5, 3.5); cx.closePath(); cx.fill(); cx.stroke();
    cx.strokeStyle = '#8a5a2b'; cx.beginPath(); cx.moveTo(-9, 0); cx.lineTo(-20, 0); cx.stroke();
    if (Math.random() < 0.7) parts.push({ x: p.x - Math.cos(Math.atan2(p.vy, p.vx)) * 14, y: p.y - Math.sin(Math.atan2(p.vy, p.vx)) * 14, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, life: 0.35, max: 0.35, c: Math.random() < 0.5 ? '#ffd166' : '#fb8500', s: 4, g: 0, rot: 0, vr: 0 });
  } else if (p.k === 'glue') {
    const blink = (p.fz ?? 9) < 0.8 && Math.floor(now / 80) % 2;
    cx.fillStyle = blink ? '#fff' : '#7bd389'; rr(-5, -7, 10, 13, 3); cx.fill(); cx.stroke();
    cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(0, 1, 2.5, 0, 7); cx.fill();
    cx.fillStyle = '#e63946'; cx.fillRect(-2, -10, 4, 3);
  } else if (p.k === 'plane') {
    cx.rotate(Math.atan2(p.vy, p.vx));
    cx.fillStyle = '#fff'; cx.beginPath(); cx.moveTo(12, 0); cx.lineTo(-10, -7); cx.lineTo(-6, 0); cx.lineTo(-10, 7); cx.closePath(); cx.fill(); cx.stroke();
    cx.beginPath(); cx.moveTo(12, 0); cx.lineTo(-6, 0); cx.stroke();
  } else if (p.k === 'pinata') {
    cx.rotate(p.t * 6);
    ['#ff8fab', '#ffd166', '#8ecae6', '#7bd389', '#9b5de5'].forEach((c, i) => { cx.fillStyle = c; cx.beginPath(); cx.moveTo(0, 0); cx.arc(0, 0, 9, i * 1.2566, (i + 1) * 1.2566); cx.closePath(); cx.fill(); });
    cx.beginPath(); cx.arc(0, 0, 9, 0, 7); cx.stroke();
  } else if (p.k === 'weight') {
    cx.fillStyle = '#8d99ae'; rr(-11, -9, 22, 18, 4); cx.fill(); cx.stroke();
    cx.fillStyle = '#fff6'; cx.fillRect(-7, -6, 6, 3);
  } else if (p.k === 'nuke') {
    cx.rotate(p.t * 4);
    const g = cx.createRadialGradient(0, 0, 2, 0, 0, 16); g.addColorStop(0, '#fff'); g.addColorStop(1, '#ff8fab00'); cx.fillStyle = g; cx.beginPath(); cx.arc(0, 0, 16, 0, 7); cx.fill();
    cx.fillStyle = '#f72585'; cx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 4 : 10, a = i * Math.PI / 5; cx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } cx.closePath(); cx.fill(); cx.stroke();
    if (Math.random() < 0.8) parts.push({ x: p.x, y: p.y, vx: (Math.random() - 0.5) * 80, vy: (Math.random() - 0.5) * 80, life: 0.6, max: 0.6, c: COLORS[(Math.random() * 6) | 0], s: 3, g: 60, rot: 0, vr: 5 });
  } else if (p.k === 'candy') {
    cx.fillStyle = ['#ff8fab', '#ffd166', '#8ecae6', '#7bd389', '#9b5de5'][(p.x | 0) % 5 < 0 ? 0 : (p.fuse * 10 | 0) % 5]; cx.beginPath(); cx.arc(0, 0, 4.5, 0, 7); cx.fill(); cx.stroke();
  } else {
    const fuseLeft = WEAPONS.ball.fuse - p.t, blink = fuseLeft < 1 && Math.floor(now / 80) % 2;
    cx.fillStyle = blink ? '#fff' : '#fb8500'; cx.beginPath(); cx.arc(0, 0, 6, 0, 7); cx.fill(); cx.stroke();
    cx.beginPath(); cx.moveTo(-6, 0); cx.lineTo(6, 0); cx.moveTo(0, -6); cx.lineTo(0, 6); cx.stroke();
    // fuse ring
    cx.strokeStyle = '#fff'; cx.lineWidth = 2.5; cx.beginPath(); cx.arc(0, 0, 10, -Math.PI / 2, -Math.PI / 2 + 6.283 * Math.max(0, fuseLeft) / WEAPONS.ball.fuse); cx.stroke();
  }
  cx.restore();
}

function drawObjs(now) {
  for (const o of G.objs) {
    cx.save(); cx.translate(o.x, o.y);
    cx.strokeStyle = '#222'; cx.lineWidth = 2;
    if (o.t === 'crate') {
      if (!o.rest) { cx.strokeStyle = '#555'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(-9, -8); cx.lineTo(0, -34); cx.lineTo(9, -8); cx.stroke(); cx.fillStyle = '#fff'; cx.strokeStyle = '#222'; cx.lineWidth = 1.5; cx.beginPath(); cx.arc(0, -34, 16, Math.PI, 0); cx.closePath(); cx.fill(); cx.stroke(); cx.lineWidth = 2; }
      cx.fillStyle = '#d4a373'; rr(-10, -9, 20, 18, 2); cx.fill(); cx.stroke();
      cx.fillStyle = '#e63946'; cx.fillRect(-2, -9, 4, 18); cx.fillRect(-10, -2, 20, 4);
      cx.fillStyle = '#fff'; cx.font = '900 11px Nunito'; cx.textAlign = 'center'; cx.fillText('?', 0, 4 - 10 + Math.sin(now / 200) * 1.5 - 4);
    } else if (o.t === 'mine') {
      const armed = o.placed < G.turnNo, blink = o.fuse >= 0 ? Math.floor(now / 70) % 2 : armed && Math.floor(now / 500) % 2;
      cx.fillStyle = '#adb5bd'; cx.beginPath(); cx.ellipse(0, 1, 7, 3, 0, 0, 7); cx.fill(); cx.stroke();
      cx.fillStyle = blink ? '#ffd166' : '#e63946'; cx.beginPath(); cx.arc(0, -5, 4, 0, 7); cx.fill(); cx.stroke();
    }
    cx.restore();
  }
}

function drawShredder(now) {
  const y = G.shredY, x0 = cam.x - innerWidth / cam.z, x1 = cam.x + innerWidth / cam.z;
  const off = (now / 1000 * 50) % 22;
  cx.fillStyle = '#2b2d31'; cx.fillRect(x0, y + 10, x1 - x0, 2000);
  // hazard stripe
  cx.save(); cx.beginPath(); cx.rect(x0, y + 10, x1 - x0, 12); cx.clip();
  cx.fillStyle = '#f4b400'; cx.fillRect(x0, y + 10, x1 - x0, 12);
  cx.fillStyle = '#222';
  for (let x = Math.floor(x0 / 24) * 24; x < x1; x += 24) { cx.beginPath(); cx.moveTo(x + off, y + 22); cx.lineTo(x + 12 + off, y + 10); cx.lineTo(x + 20 + off, y + 10); cx.lineTo(x + 8 + off, y + 22); cx.fill(); }
  cx.restore();
  // teeth
  cx.fillStyle = '#b9bec7'; cx.strokeStyle = '#222'; cx.lineWidth = 1.5;
  cx.beginPath();
  for (let x = Math.floor(x0 / 22) * 22 - 22; x < x1; x += 22) { const xx = x + off; cx.moveTo(xx, y + 10); cx.lineTo(xx + 11, y - 4); cx.lineTo(xx + 22, y + 10); }
  cx.fill(); cx.stroke();
  // slits
  cx.strokeStyle = '#111'; cx.lineWidth = 3;
  for (let x = Math.floor(x0 / 14) * 14; x < x1; x += 14) { cx.beginPath(); cx.moveTo(x, y + 30); cx.lineTo(x, y + 70); cx.stroke(); }
}

// ---------- end screen ----------
function showEnd() {
  const o = $('overlay'); o.hidden = false; o.classList.add('dim');
  let who, col;
  if (G.winner == null) { who = 'Nobody'; col = '#888'; }
  else if (G.teams) { const pis = G.players.map((p, i) => i).filter(i => G.players[i].team === G.winner); who = pis.map(i => G.players[i].name).join(' + '); col = TEAMS[G.winner]; }
  else { who = G.players[G.winner].name; col = G.players[G.winner].color; }
  const best = key => { let bi = -1, bv = 0; G.stats.forEach((s, i) => { if (s[key] > bv) { bv = s[key]; bi = i; } }); return bi < 0 ? null : { i: bi, v: bv }; };
  const aw = [['💥', 'dmg', ''], ['🫸', 'shoves', ''], ['🤦', 'self', '']].map(([ic, k]) => {
    const b = best(k); if (!b) return '';
    const P = G.players[b.i];
    return `<div class="aw">${ic}<div>${helmetSVG(P.color, 28)}<b>${esc(P.name)}</b></div><span>${b.v}</span></div>`;
  }).join('');
  o.innerHTML = `<div class="card end" style="--c:${col}">
    <div class="trophy">🏆</div>${helmetSVG(col, 90)}<h1>${esc(who)}</h1>
    <div class="awards">${aw}</div>
    ${mode === 'local' ? '<div class="row"><button id="again" class="go">↻ Rematch</button><button id="menu" class="ghost">☰</button></div>'
      : isHost() ? '<div class="row"><button id="again" class="go">↻ Rematch</button><button id="menu" class="ghost">Lobby</button></div>' : '<p class="hint">Waiting for the host…</p>'}
  </div>`;
  if (G.winner != null) SFX.turn(); else SFX.kazoo();
  if (mode === 'local') { $('again').onclick = start; $('menu').onclick = () => { G = null; showSetup(); }; }
  else if (isHost()) { $('again').onclick = hostStart; $('menu').onclick = () => S.update(`rooms/${code}/pub`, { game: { ...game, phase: 'lobby' }, st: null, live: null }); }
}

// ---------- loop ----------
let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (G && terr) {
    const u = G.units[G.active];
    // aim from mouse
    mouse.wx = cam.x + (mouse.x - innerWidth / 2) / cam.z;
    mouse.wy = cam.y + (mouse.y - innerHeight / 2) / cam.z;
    const ctl = canControl();
    const au = aimUnit();
    if (ctl && au && au.alive && (G.phase === 'aim' || G.phase === 'plan')) aimAng = Math.atan2(mouse.wy - (au.y - 2), mouse.wx - au.x);
    if (charging) { charge = Math.min(1, charge + dt / 1.1); if (charge >= 1) release(); }
    if (slowT > 0) { slowT -= dt; }
    const sdt = slowT > 0 ? dt * 0.35 : dt;
    if (simulating()) {
      if (mode === 'online' && G.volley && G.phase === 'plan') applyPlans();
      const dir = ctl ? (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) : 0;
      const turn0 = G.turnNo;
      acc += sdt;
      const fs = 1 / 120; let first = true;
      while (acc >= fs && G.turnNo === turn0) {
        step(G, fs, ctl ? { dir, hop: first && hopQueued, face: G.phase === 'aim' ? (Math.cos(aimAng) >= 0 ? 1 : -1) : 0 } : null);
        if (first) hopQueued = false;
        first = false; acc -= fs;
        if (G.ev.length) handleEvents();
      }
      if (G.turnNo !== turn0) acc = 0;
      if (mode === 'online') {
        liveAcc += dt;
        if (G.turnNo !== turn0 || G.phase === 'over' && st && st.state.phase !== 'over') publishTurn();
        else if (liveAcc > 0.08) { liveAcc = 0; publishLive(); }
      }
    } else watchStep(sdt);
    if (G.phase === 'over' && !endShown) { endShown = true; setTimeout(showEnd, 1600); }
    for (const p of parts) { if (p.flash) { p.life -= dt; continue; } p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.life -= dt; }
    parts = parts.filter(p => p.life > 0);
    if (parts.length > 900) parts.splice(0, parts.length - 900);
    for (const t of texts) { t.y -= 30 * dt; t.life -= dt; }
    texts = texts.filter(t => t.life > 0);
    updateCam(dt);
    draw(now);
    hud();
  }
  requestAnimationFrame(frame);
}

// ---------- online rooms ----------
// Rooms use the party kit (Herd Mind Firebase project, rooms/CODE; only pub/ is readable by players).
//   pub/game     lobby and match settings (host writes)
//   pub/players  who joined
//   pub/st       JSON: full sim state at the start of the current turn, written by whoever ran the last turn
//   pub/live     JSON: positions, shots, craters and events from whoever is running the current turn (~12/s)
//   pub/seen/UID heartbeats, so the host can skip a player who dropped
async function ensureStore() {
  if (S) return;
  try { S = await makeStore('lob'); }
  catch (e) { errMsg = 'Could not connect: ' + (e?.message || e); showHome(); }
}
const roomPlayers = () => players.slice(0, 6);
async function createRoom(name) {
  const c = await newRoomCode(S);
  await S.set(`rooms/${c}`, { meta: { created: S.now(), game: 'lob-squad' }, pub: { game: { phase: 'lobby', hostId: uid(), teams: false, team: {} }, players: { [uid()]: { name, joined: S.now() } } } });
  enter(c);
}
async function joinRoom(c, name) {
  const m = await S.get(`rooms/${c}/meta`);
  if (!m) { errMsg = `No room called ${c}.`; showHome(); return; }
  if (m.game !== 'lob-squad') { errMsg = `${c} is a room for a different game.`; showHome(); return; }
  const g = await S.get(`rooms/${c}/pub/game`);
  if (!g || g.phase === 'lobby' || (g.ids || []).includes(uid())) await S.set(`rooms/${c}/pub/players/${uid()}`, { name, joined: (await S.get(`rooms/${c}/pub/players/${uid()}/joined`)) || S.now() });
  enter(c);
}
function enter(c) {
  mode = 'online'; code = c; game = null; st = null; pendSt = null; G = null;
  const q = new URLSearchParams(location.search); q.set('room', c); history.replaceState(null, '', location.pathname + '?' + q);
  unsub.forEach(u => u && u()); unsub = [];
  unsub.push(S.on(`rooms/${c}/pub/game`, v => { const old = game; game = v; onGame(old); }, e => { errMsg = 'Connection problem: ' + (e?.message || e); showHome(); }));
  unsub.push(S.on(`rooms/${c}/pub/players`, v => { players = Object.entries(v || {}).map(([id, p]) => ({ id, ...p })).sort((a, b) => a.joined - b.joined); if (!game || game.phase === 'lobby') renderLobby(); }));
  unsub.push(S.on(`rooms/${c}/pub/st`, v => { if (v) { pendSt = JSON.parse(v); tryLoad(); } }));
  unsub.push(S.on(`rooms/${c}/pub/live`, v => { if (v) onLive(JSON.parse(v)); }));
  unsub.push(S.on(`rooms/${c}/pub/seen`, v => { seen = v || {}; }));
  unsub.push(S.on(`rooms/${c}/pub/plan`, v => { plansIn = v || {}; }));
  renderLobby();
}
function leaveRoom() {
  if (code && game?.phase === 'lobby') S.remove(`rooms/${code}/pub/players/${uid()}`);
  unsub.forEach(u => u && u()); unsub = [];
  code = null; game = null; st = null; G = null;
  history.replaceState(null, '', location.pathname + (Q.has('local') ? '?local' + (FAST ? '&fast' : '') : ''));
  showHome();
}
function onGame(old) {
  if (!game) { errMsg = 'That room has closed.'; leaveRoom(); return; }
  if (game.phase === 'lobby') { if (G) { G = null; terr = null; } st = null; renderLobby(); return; }
  tryLoad();
}
function renderLobby() {
  if (mode !== 'online' || (game && game.phase !== 'lobby')) return;
  $('hud').hidden = true;
  const o = $('overlay'); o.hidden = false; o.classList.remove('dim');
  if (!game) { o.innerHTML = '<div class="card"><h1>Lob Squad</h1><p class="hint">Connecting…</p></div>'; return; }
  const inRoom = players.some(p => p.id === uid());
  const ps = roomPlayers(), host = isHost(), nt = ps.length >= 6 ? 3 : 2;
  const colOf = (p, i) => game.teams ? TEAMS[(game.team || {})[p.id] ?? (i % 2)] : COLORS[i];
  o.innerHTML = `<div class="card">
    <h1>Lob Squad</h1>
    <div class="codebox">Room <b>${esc(code)}</b></div>
    <div class="row mode">
      <button class="tog ${game.teams ? '' : 'on'}" data-m="ffa" ${host ? '' : 'disabled'}>⚔️ Free-for-all</button>
      <button class="tog ${game.teams ? 'on' : ''}" data-m="teams" ${host ? '' : 'disabled'}>🤝 Teams</button>
    </div>
    <div class="row mode">
      <button class="tog ${game.volley ? '' : 'on'}" data-v="0" ${host ? '' : 'disabled'} title="Take turns">🎯 Turns</button>
      <button class="tog ${game.volley ? 'on' : ''}" data-v="1" ${host ? '' : 'disabled'} title="Everyone aims at once, then all shots fly in order">⚡ Volley</button>
    </div>
    <div class="pls">${ps.map((p, i) => `<div class="pl"><button class="hel" data-id="${p.id}" ${host && game.teams ? '' : 'disabled'}>${helmetSVG(colOf(p, i), 40)}</button><b>${esc(p.name)}</b>${p.id === game.hostId ? '<i class="tag">⭐</i>' : ''}</div>`).join('')}</div>
    <p class="hint">${ps.length} 👤 · ${ps.length <= 2 ? 4 : ps.length <= 4 ? 3 : 2} squaddies each${game.teams && host ? ' · tap a helmet to switch team' : ''}</p>
    ${!inRoom ? '<button id="joinhere" class="go">Join ▶</button>' : host ? `<button id="begin" class="go" ${ps.length >= 2 ? '' : 'disabled'}>Deploy ▶</button>` : '<p class="hint">Waiting for the host to deploy…</p>'}
    <button id="leave" class="ghost">◀</button>
  </div>`;
  o.querySelectorAll('.tog').forEach(b => b.onclick = () => { if (!host) return; if (b.dataset.m) S.update(`rooms/${code}/pub/game`, { teams: b.dataset.m === 'teams' }); else S.update(`rooms/${code}/pub/game`, { volley: b.dataset.v === '1' }); });
  o.querySelectorAll('.hel').forEach(b => b.onclick = () => {
    if (!host || !game.teams) return;
    const i = ps.findIndex(p => p.id === b.dataset.id), cur = (game.team || {})[b.dataset.id] ?? (i % 2);
    S.set(`rooms/${code}/pub/game/team/${b.dataset.id}`, (cur + 1) % nt);
  });
  if ($('begin')) $('begin').onclick = hostStart;
  if ($('joinhere')) $('joinhere').onclick = () => S.set(`rooms/${code}/pub/players/${uid()}`, { name: localStorage.getItem('lob_name') || 'Player', joined: S.now() });
  $('leave').onclick = leaveRoom;
}
function onlinePlayers(g) {
  return g.ids.map((id, i) => ({ uid: id, name: g.names[id], color: g.teams ? TEAMS[g.team[id]] : COLORS[i], team: g.teams ? g.team[id] : i }));
}
async function hostStart() {
  const ps = roomPlayers();
  if (ps.length < 2) return;
  const team = {};
  ps.forEach((p, i) => { team[p.id] = (game.team || {})[p.id] ?? (i % 2); });
  if (game.teams && new Set(Object.values(team)).size < 2) { const h = document.querySelector('.card .hint'); if (h) h.textContent = 'Put players on at least two teams.'; return; }
  const g = { phase: 'play', hostId: uid(), teams: !!game.teams, volley: !!game.volley, team, fast: FAST, seed: (Math.random() * 1e9) | 0,
    ids: ps.map(p => p.id), names: Object.fromEntries(ps.map(p => [p.id, p.name])) };
  const G0 = newGame({ seed: g.seed, players: onlinePlayers(g), teams: g.teams, fast: g.fast, volley: g.volley });
  const now = S.now();
  await S.set(`rooms/${code}/pub/live`, null);
  await S.set(`rooms/${code}/pub/st`, JSON.stringify({ n: 1, seed: g.seed, state: exportState(G0), end: now + 2500 + G0.turnSec * 1000, t0: now }));
  await S.set(`rooms/${code}/pub/game`, g);
}
// Load a turn-start state once the match settings for it have arrived.
function tryLoad() {
  if (!game || game.phase !== 'play' || !pendSt || pendSt.seed !== game.seed) return;
  const s = pendSt;
  if (st && st.seed === s.seed && s.n <= st.n && G) return;
  const fresh = !G || G.seed !== s.seed;
  if (fresh) { G = newGame({ seed: s.seed, players: onlinePlayers(game), teams: game.teams, fast: game.fast, volley: !!game.volley }); wSig = ''; }
  st = s; takeover = -1; lastEvIn = -1; outEv = []; evSeq = 0; charging = false; charge = 0;
  importState(G, s.state);
  G.timer = Math.min(G.turnSec + 3, (s.end - S.now()) / 1000);
  for (const u of G.units) { u.tx = u.x; u.ty = u.y; }
  if (fresh) beginView(); else syncCraters();
  if (G.phase !== 'over') { if (G.volley) { volleyBanner(); planSent = -1; } else showBanner(G.units[G.active].pi); SFX.turn(); cam.manual = false; }
}
function publishTurn() {
  publishLive();
  const now = S.now();
  st = { n: (st?.n || 0) + 1, seed: G.seed, state: exportState(G), end: G.phase === 'over' ? now : now + 1500 + G.turnSec * 1000, t0: now };
  G.timer = Math.min(G.turnSec + 3, (st.end - now) / 1000);
  takeover = -1; outEv = []; evSeq = 0;
  S.set(`rooms/${code}/pub/st`, JSON.stringify(st));
  if (G.phase !== 'over' && !G.volley) { showBanner(G.units[G.active].pi); SFX.turn(); }
}
const r1 = v => Math.round(v * 10) / 10;
function publishLive() {
  const L = { n: G.turnNo, sd: G.seed, ph: G.phase, tm: r1(G.timer), rt: r1(G.retreat), se: r1(G.settleT), sh: G.shredY,
    u: G.units.map(u => [r1(u.x), r1(u.y), r1(u.vx), r1(u.vy), u.hp, u.alive ? 1 : 0, u.face, u.air ? 1 : 0, u.flipped ? 1 : 0, u.lastHitBy, r1(u.kite || 0)]),
    p: G.proj.map(p => [p.k, r1(p.x), r1(p.y), r1(p.vx), r1(p.vy), +p.t.toFixed(3), p.owner, p.shooter, p.st ? 1 : 0, p.stuck ?? -1, p.dive ? 1 : 0, p.fuse ?? 0, p.fz ?? 9]),
    o: G.objs, ac: G.active, rd: G.volley ? G.plans.map(x => x ? 1 : 0) : 0,
    c: G.craters, stats: G.stats, w: G.volley ? 'rocket' : canControl() ? weapon : view.w, a: G.volley ? 0 : +aimAng.toFixed(3), ch: !G.volley && charging ? +charge.toFixed(2) : 0, ev: outEv };
  S.set(`rooms/${code}/pub/live`, JSON.stringify(L));
}
function onLive(L) {
  if (!G || mode !== 'online' || simulating() || L.sd !== G.seed || L.n !== G.turnNo) return;
  L.u.forEach((a, i) => {
    const u = G.units[i]; if (!u) return;
    [u.tx, u.ty, u.vx, u.vy, u.hp] = a; u.alive = !!a[5]; u.face = a[6]; u.air = !!a[7]; u.flipped = !!a[8]; u.lastHitBy = a[9]; u.kite = a[10] || 0;
    if (Math.hypot(u.tx - u.x, u.ty - u.y) > 120) { u.x = u.tx; u.y = u.ty; }
  });
  G.proj = L.p.map(([k, x, y, vx, vy, t, owner, shooter, st, stuck, dive, fuse, fz]) => ({ k, x, y, vx, vy, t, owner, shooter, st: !!st, stuck: stuck >= 0 ? stuck : null, dive: !!dive, fuse, fz }));
  G.objs = L.o || []; G.active = L.ac ?? G.active;
  if (G.volley && L.rd) G.plans = L.rd.map(x => x ? {} : null);
  if (L.c.length > G.craters.length) { G.craters = L.c; syncCraters(); }
  G.phase = L.ph; G.timer = L.tm; G.retreat = L.rt; G.settleT = L.se; G.shredY = L.sh; G.stats = L.stats;
  view.w = L.w; view.a = L.a; view.ch = L.ch;
  const fresh = L.ev.filter(([q]) => q > lastEvIn);
  if (fresh.length) { lastEvIn = fresh[fresh.length - 1][0]; handleEvents(fresh.map(x => x[1]), false); }
}
function applyPlans() {
  for (const [id, pl] of Object.entries(plansIn)) {
    if (!pl || pl.n !== G.turnNo || pl.sd !== G.seed) continue;
    const pi = G.players.findIndex(p => p.uid === id);
    if (pi >= 0 && !G.plans[pi]) setPlan(G, pi, pl);
  }
}
// Between live updates, slide squaddies toward their reported spots and fly shots along.
function watchStep(dt) {
  const k = Math.min(1, dt * 14);
  for (const u of G.units) if (u.tx != null) { u.x += (u.tx - u.x) * k; u.y += (u.ty - u.y) * k; }
  for (const p of G.proj) { p.t += dt; if (p.st || p.stuck != null) continue; const w = WEAPONS[p.k]; p.vx += G.wind * w.wind * dt; p.vy += T.grav * (p.dive ? 1.6 : w.grav) * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  if (G.phase === 'aim' || G.phase === 'plan') G.timer = Math.max(0, G.timer - dt);
}
// Host: if whoever owns the turn has gone quiet, run the rest of that turn here and pass it on.
setInterval(() => {
  if (mode !== 'online' || !S) return;
  if (code && game && (game.ids || []).includes(uid())) S.set(`rooms/${code}/pub/seen/${uid()}`, S.now());
  if (!isHost() || !G || !st || G.phase === 'over' || simulating()) return;
  const ow = ownerUid(), lastSeen = Math.max(seen[ow] || 0, st.t0 || 0);
  const quiet = S.now() - lastSeen > 12000;
  const late = S.now() > st.end + (T.retreatSec + 14) * 1000;
  if (quiet || late) {
    takeover = G.turnNo;
    for (const u of G.units) { if (u.tx != null) { u.x = u.tx; u.y = u.ty; } }
    G.proj = []; G.phase = 'settle'; G.settleT = 0;
  }
}, 3000);
// Anyone: if the host has gone quiet, offer to take over hosting.
setInterval(() => {
  if (mode !== 'online' || !game || isHost() || !(game.ids || []).includes(uid()) || game.phase !== 'play') { $('takeHost').hidden = true; return; }
  const h = seen[game.hostId];
  $('takeHost').hidden = !(h && S.now() - h > 15000);
}, 2000);
$('takeHost').onclick = () => { S.set(`rooms/${code}/pub/game/hostId`, uid()); $('takeHost').hidden = true; };

window.LS = { get G() { return G; }, fire: (k, a, p) => fire(G, k, a, p), step: (n = 1) => { for (let i = 0; i < n; i++) step(G, 1 / 120, null); handleEvents(); }, cam, get S() { return S; }, get st() { return st; }, get code() { return code; }, canControl, simulating };
resize();
(async () => {
  const rc = (Q.get('room') || '').toUpperCase();
  if (/^[A-Z]{4}$/.test(rc)) { await ensureStore(); if (S) enter(rc); } else showHome();
})();
requestAnimationFrame(frame);
