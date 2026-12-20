// Lob Squad, Phase 1: hot-seat on one keyboard and mouse.
import { W, H, T, WEAPONS, WEAPON_ORDER, newGame, step, fire, aimPath, teamOf } from './world.js?v=1';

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
let parts = [], texts = [];
let dpr = 1;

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
};

// ---------- setup screen ----------
const setup = { n: 4, teams: false, names: CNAMES.slice(), team: [0, 1, 0, 1, 0, 1] };
try { Object.assign(setup, JSON.parse(localStorage.getItem('lob_setup') || '{}')); } catch (e) {}

function helmetSVG(col, size = 34, dim = false) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" style="opacity:${dim ? 0.3 : 1}"><path d="M6 23a14 14 0 0 1 28 0z" fill="${col}" stroke="#222" stroke-width="2.5"/><rect x="9" y="23" width="22" height="12" rx="3" fill="#fff" stroke="#222" stroke-width="2.5"/><circle cx="17" cy="29" r="1.8" fill="#222"/><circle cx="24" cy="29" r="1.8" fill="#222"/></svg>`;
}
const pColor = i => setup.teams ? TEAMS[setup.team[i]] : COLORS[i];

function showSetup() {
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
    <p class="hint">One keyboard and mouse, pass it round. Online rooms are coming next.</p>
  </div>`;
  o.querySelectorAll('.tog').forEach(b => b.onclick = () => { setup.teams = b.dataset.m === 'teams'; showSetup(); });
  o.querySelectorAll('.hel').forEach(b => b.onclick = () => { if (setup.teams) { const i = +b.dataset.i; setup.team[i] = (setup.team[i] + 1) % (setup.n >= 6 ? 3 : 2); showSetup(); } });
  o.querySelectorAll('input').forEach(inp => inp.oninput = () => { setup.names[+inp.dataset.i] = inp.value; });
  $('minus').onclick = () => { setup.n--; showSetup(); };
  $('plus').onclick = () => { setup.n++; showSetup(); };
  $('go').onclick = start;
}

function start() {
  audio();
  const players = [];
  for (let i = 0; i < setup.n; i++) players.push({ name: (setup.names[i] || CNAMES[i]).trim() || CNAMES[i], color: pColor(i), team: setup.teams ? setup.team[i] : i });
  if (setup.teams && new Set(players.map(p => p.team)).size < 2) { alertBox('Put players on at least two teams.'); return; }
  try { localStorage.setItem('lob_setup', JSON.stringify(setup)); } catch (e) {}
  const seed = Q.has('seed') ? +Q.get('seed') : (Math.random() * 1e9) | 0;
  G = newGame({ seed, players, teams: setup.teams, fast: Q.has('fast') });
  window.LS.G = G;
  paintTerrain();
  parts = []; texts = [];
  const u = G.units[G.active]; cam.x = u.x; cam.y = u.y;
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
function paintTerrain() {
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
    if ((top && top <= 2) || edge) { r = 74; g = 46; b = 22; }
    else if (top && top <= 8) { r = 238; g = 205; b = 150; }
    else {
      const flute = (x % 9) < 2 ? -16 : (x % 9) === 4 ? 8 : 0;
      const n = (hash(x >> 1, y >> 1) - 0.5) * 18;
      r = 198 + flute + n; g = 146 + flute + n; b = 88 + flute * 0.6 + n;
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
    if (k % 2) { tctx.fillStyle = 'rgba(255,245,200,.55)'; tctx.fillRect(-40, -9, 80, 18); }
    else { tctx.fillStyle = ['#ff8fab', '#8ecae6', '#ffd166'][k % 3]; tctx.beginPath(); tctx.arc(0, 0, 11, 0, 7); tctx.fill(); tctx.fillStyle = '#fff8'; tctx.beginPath(); tctx.arc(-3, -3, 4, 0, 7); tctx.fill(); }
    tctx.restore();
  }
  for (const [x, y, R] of G.craters) carveArt(x, y, R);
}
function carveArt(x, y, R) {
  tctx.save();
  tctx.globalCompositeOperation = 'destination-out';
  tctx.beginPath(); tctx.arc(x, y, R, 0, 7); tctx.fill();
  tctx.globalCompositeOperation = 'source-atop';
  tctx.strokeStyle = 'rgba(70,38,14,.75)'; tctx.lineWidth = 12; tctx.beginPath(); tctx.arc(x, y, R + 5, 0, 7); tctx.stroke();
  tctx.strokeStyle = '#2e1a0b'; tctx.lineWidth = 3; tctx.beginPath(); tctx.arc(x, y, R + 1, 0, 7); tctx.stroke();
  tctx.restore();
}
function makeBg() {
  const t = document.createElement('canvas'); t.width = t.height = 64;
  const g = t.getContext('2d');
  g.fillStyle = '#fbf1e1'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(214,72,72,.13)'; g.fillRect(0, 0, 32, 64); g.fillRect(0, 0, 64, 32);
  g.fillStyle = 'rgba(214,72,72,.10)'; g.fillRect(0, 0, 32, 32);
  bgPat = cx.createPattern(t, 'repeat');
}

// ---------- input ----------
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (!keys[k] && (k === 'w' || k === 'arrowup' || k === ' ')) hopQueued = true;
  keys[k] = true;
  const n = +e.key;
  if (n >= 1 && n <= WEAPON_ORDER.length) pickWeapon(WEAPON_ORDER[n - 1]);
  if (k === 'q') pickWeapon(WEAPON_ORDER[(WEAPON_ORDER.indexOf(weapon) + 1) % WEAPON_ORDER.length]);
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
  if (e.button === 0 && G.phase === 'aim') { charging = true; charge = 0; }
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
  if (!G || G.phase !== 'aim') return;
  if (fire(G, weapon, aimAng, charge)) { cam.manual = false; }
  charge = 0;
}
function pickWeapon(k) { weapon = k; buildWeapons(); }

// ---------- HUD ----------
function buildWeapons() {
  $('weapons').innerHTML = WEAPON_ORDER.map((k, i) => `<button class="wp ${k === weapon ? 'on' : ''}" data-k="${k}" title="${WEAPONS[k].name}"><span>${WEAPONS[k].icon}</span><kbd>${i + 1}</kbd><i>∞</i></button>`).join('');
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
      <div class="nm">${g.pis.map(i => esc(G.players[i].name)).join(' + ')}</div>
      <div class="hb"><i style="width:${hp / max * 100}%;background:${g.color}"></i></div></div>`;
  }).join('');
}
let lastSquads = '', lastTick = 99, bannerT = 0;
function hud() {
  const u = G.units[G.active], P = G.players[u.pi];
  const f = G.phase === 'aim' ? Math.max(0, G.timer / G.turnSec) : 0;
  $('fuseIn').style.width = (f * 100) + '%';
  $('fuseIn').style.background = P.color;
  $('spark').style.left = `calc(${f * 100}% - 10px)`;
  $('spark').style.opacity = f > 0 ? 1 : 0;
  $('fuse').classList.toggle('low', G.phase === 'aim' && G.timer < 5);
  const s = squadsHTML(); if (s !== lastSquads) { $('squads').innerHTML = s; lastSquads = s; }
  const wnd = G.wind / T.windMax, aw = Math.abs(wnd);
  $('pinG').style.animationDuration = aw < 0.02 ? '0s' : (0.15 / aw) + 's';
  $('pinG').style.animationDirection = wnd < 0 ? 'reverse' : 'normal';
  const chev = aw < 0.02 ? '–' : '➤'.repeat(Math.max(1, Math.round(aw * 3)));
  $('windArrow').textContent = chev;
  $('windArrow').style.transform = wnd < 0 ? 'scaleX(-1)' : 'none';
  if (G.phase === 'aim') { const tk = Math.ceil(G.timer); if (tk <= 5 && tk !== lastTick) SFX.tick(); lastTick = tk; }
  const b = $('banner'); bannerT -= 1 / 60; b.classList.toggle('show', bannerT > 0);
}
function showBanner(pi) {
  const P = G.players[pi];
  $('banner').innerHTML = `${helmetSVG(P.color, 64)}<div>${esc(P.name)}</div>`;
  $('banner').style.setProperty('--c', P.color);
  bannerT = 1.4;
}
$('mute').onclick = () => { muted = !muted; $('mute').textContent = muted ? '🔇' : '🔊'; };
$('help').onclick = () => { $('keys').hidden = !$('keys').hidden; };
$('keys').innerHTML = `<div><kbd>A</kbd><kbd>D</kbd> 🚶</div><div><kbd>W</kbd> ⤴ <kbd>W</kbd><kbd>W</kbd> ↶</div><div>🖱️ 🎯 · hold = 💪</div><div><kbd>1</kbd><kbd>2</kbd> / <kbd>Q</kbd> 🎒</div><div>🖱️ right-drag ✋ · wheel 🔍</div>`;

// ---------- particles ----------
function burst(x, y, n, colors, sp = 300, life = 1, size = 4, grav = 700) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, s = sp * (0.3 + Math.random() * 0.7);
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - sp * 0.3, life: life * (0.6 + Math.random() * 0.6), max: life, c: colors[(Math.random() * colors.length) | 0], s: size * (0.6 + Math.random() * 0.8), g: grav, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12 });
  }
}
function handleEvents() {
  for (const e of G.ev) {
    if (e.t === 'boom') {
      carveArt(e.x, e.y, e.R); SFX.boom(e.R);
      burst(e.x, e.y, 26, ['#c8925a', '#8a5a2b', '#eecd96'], 380, 1.2, 5);
      burst(e.x, e.y, 14, ['#fff3', '#ddd5', '#bbb4'], 120, 1.0, 16, -60);
      parts.push({ x: e.x, y: e.y, flash: true, r: e.R * 1.6, life: 0.18, max: 0.18 });
      cam.shake = Math.min(18, cam.shake + e.R / 4); cam.hold = 0.7; cam.hx = e.x; cam.hy = e.y;
    } else if (e.t === 'dmg') {
      texts.push({ x: e.x, y: e.y - 24, n: e.n, c: G.players[e.pi].color, life: 1.4 });
    } else if (e.t === 'die') {
      burst(e.x, e.y, 40, COLORS.concat(['#fff']), 340, 1.6, 5, 300); SFX.die();
      if (e.how === 'shred') SFX.shred();
    } else if (e.t === 'turn') {
      showBanner(e.pi); SFX.turn(); cam.manual = false; charge = 0; charging = false;
    } else if (e.t === 'fire') { SFX.fire(e.k); }
    else if (e.t === 'boing') SFX.boing();
    else if (e.t === 'hop' || e.t === 'flip') SFX.hop();
    else if (e.t === 'land' && e.v > 300) { SFX.land(); burst(e.x, e.y + 8, 6, ['#d9b07a'], 80, 0.4, 3); }
    else if (e.t === 'shredrise') SFX.shred();
    else if (e.t === 'over') setTimeout(showEnd, 1600);
  }
  G.ev.length = 0;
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
  const p = G.proj[0], u = G.units[G.active];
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
  vg.addColorStop(0, 'rgba(255,240,220,0)'); vg.addColorStop(1, 'rgba(60,30,20,.35)');
  cx.fillStyle = vg; cx.fillRect(0, 0, w, h);

  const sx = (Math.random() - 0.5) * cam.shake, sy = (Math.random() - 0.5) * cam.shake;
  cx.save();
  cx.translate(w / 2 + sx, h / 2 + sy); cx.scale(cam.z, cam.z); cx.translate(-cam.x, -cam.y);
  // terrain shadow + terrain
  cx.globalAlpha = 0.22; cx.drawImage(terr, 7, 9); cx.globalAlpha = 1;
  cx.drawImage(terr, 0, 0);

  // aim arc
  const u = G.units[G.active];
  if (u && u.alive && G.phase === 'aim') {
    const pts = aimPath(G, weapon, aimAng, charging ? Math.max(charge, 0.08) : 0.6);
    cx.fillStyle = '#fff';
    cx.strokeStyle = '#222'; cx.lineWidth = 1.5;
    pts.forEach(([x, y], i) => { cx.globalAlpha = 1 - i / (pts.length + 2); cx.beginPath(); cx.arc(x, y, 3.2, 0, 7); cx.fill(); cx.stroke(); });
    cx.globalAlpha = 1;
    // crosshair at mouse
    cx.strokeStyle = G.players[u.pi].color; cx.lineWidth = 2.5;
    cx.beginPath(); cx.arc(mouse.wx, mouse.wy, 9, 0, 7); cx.moveTo(mouse.wx - 14, mouse.wy); cx.lineTo(mouse.wx - 5, mouse.wy); cx.moveTo(mouse.wx + 5, mouse.wy); cx.lineTo(mouse.wx + 14, mouse.wy); cx.stroke();
  }

  for (const v of G.units) if (v.alive) drawUnit(v, v.id === G.active, now);
  for (const p of G.proj) drawProj(p, now);

  // particles
  for (const p of parts) {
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
    cx.strokeText('-' + t.n, t.x, t.y); cx.fillText('-' + t.n, t.x, t.y);
  }
  cx.globalAlpha = 1;
  cx.restore();

  // power meter near cursor
  if (charging) {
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
  const walking = active && !u.air && (keys.a || keys.d || keys.arrowleft || keys.arrowright) && (G.phase === 'aim' || G.phase === 'retreat');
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
  if (active && G.phase === 'aim') {
    cx.strokeStyle = '#333'; cx.lineWidth = 4;
    cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(Math.cos(aimAng) * 15, Math.sin(aimAng) * 15); cx.stroke();
  }
  cx.restore();
  // health bar
  const bw = 26, bx = u.x - bw / 2, by = u.y - 24;
  cx.fillStyle = '#222'; rr(bx - 1.5, by - 1.5, bw + 3, 7, 3); cx.fill();
  cx.fillStyle = col; rr(bx, by, bw * u.hp / T.hp, 4, 2); cx.fill();
  if (active && G.phase === 'aim') {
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
  } else {
    const fuseLeft = WEAPONS.ball.fuse - p.t, blink = fuseLeft < 1 && Math.floor(now / 80) % 2;
    cx.fillStyle = blink ? '#fff' : '#fb8500'; cx.beginPath(); cx.arc(0, 0, 6, 0, 7); cx.fill(); cx.stroke();
    cx.beginPath(); cx.moveTo(-6, 0); cx.lineTo(6, 0); cx.moveTo(0, -6); cx.lineTo(0, 6); cx.stroke();
    // fuse ring
    cx.strokeStyle = '#fff'; cx.lineWidth = 2.5; cx.beginPath(); cx.arc(0, 0, 10, -Math.PI / 2, -Math.PI / 2 + 6.283 * Math.max(0, fuseLeft) / WEAPONS.ball.fuse); cx.stroke();
  }
  cx.restore();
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
    <div class="row"><button id="again" class="go">↻ Rematch</button><button id="menu" class="ghost">☰</button></div>
  </div>`;
  if (G.winner != null) SFX.turn(); else SFX.kazoo();
  $('again').onclick = start;
  $('menu').onclick = () => { G = null; showSetup(); };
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
    if (u && u.alive && G.phase === 'aim') aimAng = Math.atan2(mouse.wy - (u.y - 2), mouse.wx - u.x);
    if (charging) { charge = Math.min(1, charge + dt / 1.1); if (charge >= 1) release(); }
    const dir = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
    acc += dt;
    const fs = 1 / 120; let first = true;
    while (acc >= fs) {
      step(G, fs, { dir, hop: first && hopQueued, face: G.phase === 'aim' ? (Math.cos(aimAng) >= 0 ? 1 : -1) : 0 });
      if (first) hopQueued = false;
      first = false; acc -= fs;
      if (G.ev.length) handleEvents();
    }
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

window.LS = { G: null, fire: (k, a, p) => fire(G, k, a, p), step: (n = 1) => { for (let i = 0; i < n; i++) step(G, 1 / 120, null); handleEvents(); }, cam };
resize();
showSetup();
requestAnimationFrame(frame);
