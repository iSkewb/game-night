// Season Mode page: standings race, nightly results, catch-up points, badges, rivalries, hall of fame.
// Saves to the Herd Mind Firebase project under season/v1 (rules: season/database.rules.json).
// If those rules are not published yet, it falls back to this browser's storage and says so.
// ?local = test in several tabs of one browser with no internet.
import { makeStore, localStore, esc, Q, sfx } from '../kit/party.js';
import { GAMES, GAME, BADGES, compute, basePoints, nightKey, FINALE_X, TEAM_WIN, TEAM_LOSE, COOP_WIN, COOP_LOSE } from './core.js';

const ROOT = 'season/v1';
const $ = id => document.getElementById(id);
const COLORS = ['#c8102e', '#1f4fb5', '#17803d', '#1b1b1b', '#6b2fa3', '#e07a10', '#0f8f8f', '#d4589a', '#8a5a17'];
const EMOJI = ['🦊', '🐙', '🦉', '🐸', '🦈', '🐝', '🦄', '🐺', '🐢', '🦀', '🌵', '🍄', '🎩', '👾', '🚀', '🎲', '🐉', '🦖', '🍕', '👑'];
let S = null, data = {}, C = null, openPid = null, L = null, toastT = 0;

/* ---------- store ---------- */
async function connect() {
  if (Q.has('local')) return makeStore('season');
  try {
    const s = await Promise.race([makeStore('season'), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 9000))]);
    await s.get(ROOT + '/cur'); // throws permission_denied until the season rules are published
    return s;
  } catch (e) {
    const n = $('note'); n.hidden = false;
    n.innerHTML = /permission/i.test(String(e && e.message || e))
      ? 'Saving on <b>this computer only</b> for now. To share the season with everyone, add the <code>season</code> block from <code>season/database.rules.json</code> to the Herd Mind Firebase rules.'
      : 'Could not reach the online season, so this is saving on <b>this computer only</b>.';
    return localStore('season_offline');
  }
}

/* ---------- small pieces ---------- */
const P = pid => (C && C.P[pid]) || (data.players || {})[pid] || { name: '?', color: '#777', emoji: '❔' };
function chip(pid, style = '') {
  const x = P(pid) || {};
  return `<span class="chip ${x.rim || ''}" style="--c:${esc(x.color || '#777')};${style}" title="${esc(x.name || '?')}">${esc(x.emoji || '❔')}${x.titles ? `<span class="tr">${'🏆'.repeat(Math.min(x.titles, 3))}</span>` : ''}</span>`;
}
const badgeIcons = x => x.badges.map(b => b.k === 'crown' ? `<span title="${esc(BADGES.crown.name)}: ${esc(GAME[b.g].name)}">👑${GAME[b.g].icon}</span>` : `<span title="${esc(BADGES[b.k].name)}">${BADGES[b.k].icon}</span>`).join('');
const nightLabel = k => new Date(k + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
function toast(html, undo) {
  const t = $('toast'); t.hidden = false; t.innerHTML = `<span>${html}</span>${undo ? '<button id="undo">Undo</button>' : ''}`;
  if (undo) $('undo').onclick = () => { undo(); t.hidden = true; };
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 6000);
}

/* ---------- render ---------- */
function render() {
  C = compute(data);
  if (!C.cur) { $('head').innerHTML = sign('Season Mode', 'Start a season'); $('app').innerHTML = ''; if (!$('modal').dataset.kind) openSetup(); renderHall(); return; }
  const lamps = Array.from({ length: C.len }, (_, i) => {
    const n = i + 1, fin = n === C.len, done = n <= C.nights.length && !(n === C.todayIdx), now = n === C.todayIdx && !C.over;
    return `<div class="lamp ${done ? 'done' : ''} ${now ? 'now' : ''} ${fin ? 'fin' : ''}"><i>${fin ? '🏆' : ''}</i>${fin ? 'FINALE' : n}</div>`;
  }).join('');
  const sub = C.over ? 'Season over' : C.finaleTonight ? `Finale night · points ×${FINALE_X}` : `Night ${C.todayIdx} of ${C.len}`;
  $('head').innerHTML = sign(C.cur.name, sub) + `<div class="lamps">${lamps}</div>`;

  const max = Math.max(1, ...C.standings.map(x => x.pts));
  const lanes = C.standings.map((x, i) => {
    const f = x.pts / max, rf = x.pts ? x.rain / x.pts : 0;
    const lane = `<div class="lane ${i === 0 && x.pts ? 'first' : ''} ${openPid === x.pid ? 'open' : ''}" data-pid="${esc(x.pid)}">
      <span class="pos">${i + 1}</span>
      <div class="who"><b>${esc(x.name)}</b><span class="bd">${badgeIcons(x)}</span></div>
      <div class="road"><span class="fill" style="width:calc(23px + (100% - 82px) * ${f})">${x.rain ? `<span class="rc" style="width:${(rf * 100).toFixed(1)}%"></span>` : ''}</span>
        ${chip(x.pid, `left:calc(3px + (100% - 82px) * ${f})`)}</div>
      <span class="pts">${x.pts}<small>${x.wins} win${x.wins === 1 ? '' : 's'}</small></span>
    </div>`;
    return lane + (openPid === x.pid ? detail(x) : '');
  }).join('') || '<p class="empty">Add players to start the race.</p>';

  const tonight = C.nightInfo.find(n => n.key === C.today);
  const prev = [...C.nightInfo].reverse().find(n => n.key !== C.today);
  const side = `
    <div class="panel">
      ${C.over ? `<button class="big" id="crown">🏆 Crown the champion</button>` : `<button class="big" id="log">Log a game</button>`}
      <h2 style="margin-top:16px">Tonight ${C.finaleTonight && !C.over ? `<span class="fx">×${FINALE_X}</span>` : ''}</h2>
      ${tonight ? tonight.results.slice().reverse().map(r => resultRow(r, true)).join('') : `<p class="empty">No games yet. Log each game when it ends.</p>`}
      ${C.finaleDone && !C.over ? `<p style="margin:12px 0 0"><button class="link" id="crown">Finale over? Crown the champion</button></p>` : ''}
    </div>
    ${prev ? `<div class="panel"><h2>Previously on… <small>Night ${prev.num} · ${esc(nightLabel(prev.key))}</small></h2>
      ${prev.mvps.length ? `<div class="recap">${prev.mvps.map(p => chip(p)).join('')}<div><span class="t">Night MVP</span><b>${prev.mvps.map(p => esc(P(p).name)).join(' & ')}</b><span class="muted">${prev.high} points</span></div></div>` : ''}
      ${prev.results.map(r => resultRow(r, false)).join('')}
      ${prev.missed.length ? `<p class="hint">☔ Missed it: ${prev.missed.map(p => esc(P(p).name)).join(', ')} (got ${prev.low} catch-up points)</p>` : ''}
    </div>` : ''}`;

  $('app').innerHTML = `<div class="cols">
    <div class="panel"><h2>Standings <small>${C.results.length} games · ${C.nights.length} night${C.nights.length === 1 ? '' : 's'}</small></h2>
      <div class="track">${lanes}</div>
      <div class="legend"><span><span class="sw" style="background:rgba(242,199,92,.75)"></span>points</span>
        <span><span class="sw" style="background:repeating-linear-gradient(45deg,rgba(248,240,221,.75) 0 4px,transparent 4px 8px)"></span>catch-up for a missed night</span>
        <span>Click a name for badges and rivals</span>
        <span style="margin-left:auto"><button class="link" id="howpts">How points work</button> · <button class="link" id="roster">Players</button></span></div>
    </div>
    <div class="side">${side}</div>
  </div><div id="hallbox"></div>`;
  renderHall();
}
const sign = (t, s) => `<div class="sign"><h1>${esc(t)}</h1><div class="sub">${esc(s)}</div></div>`;

function resultRow(r, del) {
  const g = GAME[r.g] || GAME.other;
  let row = '';
  if (r.mode === 'rank') row = (r.order || []).map((p, i) => `<span class="place">${chip(p)}<span class="n">${i + 1}</span></span>`).join('');
  else if (r.mode === 'team') row = [...(r.win || []), ...(r.played || []).filter(p => !(r.win || []).includes(p))]
    .map(p => `<span class="${(r.win || []).includes(p) ? '' : 'lost'}">${chip(p)}</span>`).join('');
  else row = (r.played || []).map(p => `<span class="${r.ok ? '' : 'lost'}">${chip(p)}</span>`).join('') + `<span class="tag">${r.ok ? 'ESCAPED' : 'LOST'}</span>`;
  return `<div class="res"><span class="gi" title="${esc(g.name)}">${g.icon}</span><div class="row">${row}</div>${del ? `<button class="x" data-del="${esc(r.id)}" title="Remove this result">✕</button>` : ''}</div>`;
}

function detail(x) {
  const bl = x.badges.length ? x.badges.map(b => `<span class="badge" title="${esc(BADGES[b.k].desc)}">${BADGES[b.k].icon} ${esc(BADGES[b.k].name)}${b.g ? ' · ' + esc(GAME[b.g].name) : ''}${b.night ? ' · night ' + b.night : ''}</span>`).join('') : '<span class="muted">None yet</span>';
  const vs = (lbl, v) => v ? `<div class="vs">${chip(v.pid, '--s:34px')}<span><span class="muted">${lbl}</span> ${esc(P(v.pid).name)} <span class="rec">${v.won}–${v.lost}</span></span></div>` : '';
  const wins = Object.entries(x.gameWins).sort((a, b) => b[1] - a[1]).map(([g, n]) => `<span class="badge">${GAME[g].icon} ×${n}</span>`).join('') || '<span class="muted">No wins yet</span>';
  const next = [[30, 'bronze'], [60, 'silver'], [100, 'gold']].find(([n]) => x.pts < n);
  return `<div class="detail">
    <div><h4>Badges</h4><div class="blist">${bl}</div></div>
    <div><h4>Rivals</h4>${vs('Nemesis', x.nemesis)}${vs('Favourite target', x.victim)}${!x.nemesis && !x.victim ? '<span class="muted">Even with everyone so far</span>' : ''}</div>
    <div><h4>Wins</h4><div class="blist">${wins}</div></div>
    <div><h4>Chip</h4>${next ? `<span class="muted">${next[0] - x.pts} more points for a ${next[1]} rim</span>` : '<span>Gold rim unlocked</span>'}${x.rain ? `<br><span class="muted">${x.rain} catch-up points from missed nights</span>` : ''}${x.titles ? `<br>🏆 ${x.titles} season title${x.titles > 1 ? 's' : ''}` : ''}</div>
  </div>`;
}

function renderHall() {
  const box = $('hallbox') || (() => { const d = document.createElement('div'); d.id = 'hallbox'; $('app').appendChild(d); return d; })();
  const hall = C.hall;
  box.innerHTML = hall.length ? `<div class="panel hall"><h2>Hall of fame</h2><div class="shelf">${hall.slice().reverse().map(h => { const c = (h.rows || [])[0] || {};
    return `<div class="trophy"><span class="cup">🏆</span><span class="chip" style="--c:${esc(c.color || '#777')};--s:52px">${esc(c.emoji || '❔')}</span><b>${esc(c.name || '?')}</b><span>${esc(h.name)} · ${c.pts ?? 0} pts</span></div>`; }).join('')}</div></div>` : '';
}

/* ---------- log a game ---------- */
function tonightPresent() { const n = C.nightInfo.find(x => x.key === C.today); return n ? [...new Set(n.results.flatMap(r => r.played || []))] : []; }
const activeIds = () => Object.keys(data.players || {}).filter(p => !data.players[p].out);
function openLog(g) {
  const present = tonightPresent();
  L = { g: g && GAME[g] ? g : null, played: new Set(present.length ? present : activeIds()), order: [], win: new Set(), ok: null };
  showModal('log');
}
function logValid() {
  if (!L.g || L.played.size < 1) return false;
  const m = GAME[L.g].mode;
  if (m === 'rank') return L.played.size >= 2 && L.order.length === L.played.size;
  if (m === 'team') return L.win.size > 0 && L.win.size < L.played.size;
  return L.ok !== null;
}
function logResult() {
  const m = GAME[L.g].mode, r = { t: Date.now(), night: nightKey(), g: L.g, mode: m, played: [...L.played] };
  if (m === 'rank') r.order = L.order.slice(); else if (m === 'team') r.win = [...L.win]; else r.ok = L.ok;
  return r;
}
function renderLog() {
  const g = L.g && GAME[L.g], mult = C.finaleTonight ? FINALE_X : 1;
  const ids = Object.keys(data.players || {}).filter(p => !data.players[p].out || L.played.has(p));
  const gain = g && logValid() ? basePoints(logResult()) : {};
  const tiles = GAMES.filter(x => !x.hidden || L.g === x.g).map(x => `<button class="tile ${L.g === x.g ? 'on' : ''}" data-g="${x.g}"><span class="e">${x.icon}</span>${esc(x.name)}${x.w ? `<small>×${x.w} points</small>` : x.mode === 'team' ? '<small>teams</small>' : x.mode === 'coop' ? '<small>co-op</small>' : ''}</button>`).join('');
  let res = '';
  if (g) {
    const played = ids.filter(p => L.played.has(p));
    if (g.mode === 'rank') {
      const n = played.length;
      const slots = Array.from({ length: n }, (_, i) => { const p = L.order[i]; const pts = (n - i) * (g.w || 1) * mult;
        return `<div class="slot ${p ? 'taken' : ''}" data-slot="${i}"><span class="n">${i + 1}</span>${p ? chip(p) : '<span class="chip" style="--c:#0b3a22;opacity:.3"></span>'}<span class="gain">+${pts}</span></div>`; }).join('');
      res = `<h3>3 · Tap players in finishing order</h3><div class="podium">${slots}</div>
        <div class="pick">${played.filter(p => !L.order.includes(p)).map(p => `<button class="pchip" data-place="${esc(p)}">${chip(p)}${esc(P(p).name)}</button>`).join('') || '<span class="hint">All placed. Tap a slot to take someone back.</span>'}</div>`;
    } else if (g.mode === 'team') {
      res = `<h3>3 · Tap the winning team</h3><div class="pick">${played.map(p => `<button class="pchip ${L.win.has(p) ? 'on' : ''}" data-win="${esc(p)}">${chip(p)}${esc(P(p).name)}<span class="gain">+${(L.win.has(p) ? TEAM_WIN : TEAM_LOSE) * (g.w || 1) * mult}</span></button>`).join('')}</div>`;
    } else {
      res = `<h3>3 · How did it go?</h3><div class="coop"><button data-ok="1" class="${L.ok === true ? 'on' : ''}">🗝️ Escaped <small>+${COOP_WIN * mult} each</small></button><button data-ok="0" class="${L.ok === false ? 'on' : ''}">💀 Caught <small>+${COOP_LOSE * mult} each</small></button></div>`;
    }
  }
  return `<div class="sheet"><div class="top"><h2>Log a game ${mult > 1 ? `<span class="fx">FINALE ×${mult}</span>` : ''}</h2><button class="close" data-close>✕</button></div>
    <h3>1 · Which game?</h3><div class="tiles">${tiles}</div>
    ${g ? `<h3>2 · Who played?</h3><div class="pick">${ids.map(p => `<button class="pchip ${L.played.has(p) ? 'on' : 'off'}" data-play="${esc(p)}">${chip(p)}${esc(P(p).name)}</button>`).join('')}<button class="pchip" data-addp><span class="chip" style="--c:#0b3a22">＋</span>New</button></div>` : ''}
    ${res}
    <div class="foot"><span class="hint">${g ? '' : 'Pick the game you just finished.'}</span><button class="big" id="save" ${logValid() ? '' : 'disabled'}>Bank it</button></div></div>`;
}

/* ---------- setup / players ---------- */
let SU = null;
function openSetup() { SU = { name: `Season ${C.hall.length + 1}`, len: (C.cur && C.cur.len) || (C.hall.length && C.hall[C.hall.length - 1].len) || 6, nm: '', color: COLORS[0], emoji: EMOJI[0] }; showModal('setup'); }
function openRoster() { SU = { nm: '', color: COLORS[0], emoji: EMOJI[0] }; showModal('roster'); }
function adder() {
  const used = new Set(Object.values(data.players || {}).map(p => p.color));
  if (!SU.pickedColor) SU.color = COLORS.find(c => !used.has(c)) || COLORS[0];
  const usedE = new Set(Object.values(data.players || {}).map(p => p.emoji));
  if (!SU.pickedEmoji) SU.emoji = EMOJI.find(e => !usedE.has(e)) || EMOJI[0];
  return `<div class="adder"><div><h3 style="margin-top:0">Name</h3><input class="txt" id="pname" maxlength="14" placeholder="Friend's name" value="${esc(SU.nm)}"></div>
    <div><h3 style="margin-top:0">Chip</h3><div class="swatches">${COLORS.map(c => `<button class="sw ${SU.color === c ? 'on' : ''}" data-col="${c}" style="background:${c}"></button>`).join('')}</div>
      <div class="emo" style="margin-top:8px">${EMOJI.map(e => `<button class="${SU.emoji === e ? 'on' : ''}" data-emo="${e}">${e}</button>`).join('')}</div></div>
    <div style="align-self:center;display:flex;flex-direction:column;align-items:center;gap:8px"><span class="chip" style="--c:${SU.color};--s:64px">${SU.emoji}</span><button class="btn" id="addp">Add</button></div></div>`;
}
const rosterRow = () => `<div class="roster">${Object.entries(data.players || {}).map(([pid, p]) => `<div class="rp ${p.out ? 'out' : ''}"><span class="chip" style="--c:${esc(p.color)}">${esc(p.emoji)}</span>${esc(p.name)}<button class="rm" data-bench="${esc(pid)}" title="${p.out ? 'Bring back' : 'Bench (no catch-up points)'}">${p.out ? '↺' : '✕'}</button></div>`).join('') || '<span class="hint">No players yet.</span>'}</div>`;
function renderSetup() {
  return `<div class="sheet"><div class="top"><h2>${C.hall.length ? 'New season' : 'Start Season Mode'}</h2>${C.cur ? '<button class="close" data-close>✕</button>' : ''}</div>
    <p class="hint">Every game you finish on a game night earns points. A season runs a set number of nights, and the last one is the finale where points count double. Miss a night and you get that night's lowest score, so you can still catch up.</p>
    <h3>Season name</h3><input class="txt" id="sname" maxlength="24" value="${esc(SU.name)}">
    <h3>How many nights?</h3><div class="plaques">${[4, 6, 8].map(n => `<button class="plaque ${SU.len === n ? 'on' : ''}" data-len="${n}">${n} nights</button>`).join('')}</div>
    <h3>Players</h3>${rosterRow()}${adder()}
    <div class="foot"><span class="hint">You can add people any time from Players.</span><button class="big" id="start" ${Object.keys(data.players || {}).length >= 2 ? '' : 'disabled'}>Start ${esc(SU.name)}</button></div></div>`;
}
function renderRoster() {
  return `<div class="sheet"><div class="top"><h2>Players</h2><button class="close" data-close>✕</button></div>
    <p class="hint">✕ benches someone who has left the group, so they stop getting catch-up points. Their results stay.</p>
    ${rosterRow()}${adder()}
    ${C.cur ? `<h3>Season length</h3><div class="plaques">${[4, 6, 8].map(n => `<button class="plaque ${C.len === n ? 'on' : ''}" data-setlen="${n}">${n} nights</button>`).join('')}</div>` : ''}
    <div class="foot"><span></span><button class="big" data-close>Done</button></div></div>`;
}
function renderHow() {
  return `<div class="sheet"><div class="top"><h2>How points work</h2><button class="close" data-close>✕</button></div>
    <div class="tiles" style="grid-template-columns:repeat(auto-fill,minmax(240px,1fr))">
      <div class="tile" style="cursor:default"><span class="e">🥇</span>Ranked games<small>1 point per player you beat, +1. With 5 players: 5 / 4 / 3 / 2 / 1</small></div>
      <div class="tile" style="cursor:default"><span class="e">⚔️⚓</span>Long strategy games<small>Ironclad and Merchant Tides count ×2</small></div>
      <div class="tile" style="cursor:default"><span class="e">🤐</span>Team games<small>Winners +${TEAM_WIN}, losers +${TEAM_LOSE}</small></div>
      <div class="tile" style="cursor:default"><span class="e">🗝️</span>Co-op games<small>Everyone +${COOP_WIN} if you escape, +${COOP_LOSE} if not</small></div>
      <div class="tile" style="cursor:default"><span class="e">☔</span>Missed a night?<small>You get that night's lowest score</small></div>
      <div class="tile" style="cursor:default"><span class="e">🏆</span>Finale night<small>The last night of the season, points ×${FINALE_X}</small></div>
    </div>
    <h3>Badges</h3><div class="blist">${Object.values(BADGES).map(b => `<span class="badge">${b.icon} <b>${esc(b.name)}</b> <span class="muted">${esc(b.desc)}</span></span>`).join('')}</div>
    <h3>Chip rims</h3><p class="hint">Bronze at 30 season points, silver at 60, gold at 100. Season champions keep a 🏆 on their chip.</p>
    <div class="foot"><span></span><button class="big" data-close>Got it</button></div></div>`;
}
function renderCrown() {
  const c = C.standings[0];
  return `<div class="sheet"><div class="champ"><div class="cup">🏆</div>${c ? chip(c.pid, '--s:120px') : ''}<b>${esc(c ? c.name : 'Nobody')}</b>
    <p class="hint">${esc(C.cur.name)} champion with ${c ? c.pts : 0} points over ${C.nights.length} nights</p>
    <div class="pick" style="justify-content:center;margin-top:10px">${C.standings.slice(1, 6).map((x, i) => `<div class="pchip">${chip(x.pid)}${i + 2}. ${esc(x.name)}<span class="gain">${x.pts}</span></div>`).join('')}</div></div>
    <div class="foot"><button class="btn ghost" data-close>Not yet</button><button class="big" id="archive">Hang the trophy · start next season</button></div></div>`;
}

function showModal(kind) { const m = $('modal'); m.dataset.kind = kind; m.hidden = false; drawModal(); }
function drawModal() {
  const m = $('modal'), k = m.dataset.kind; if (!k) return;
  const active = document.activeElement && document.activeElement.id; const val = $('pname') && $('pname').value;
  m.innerHTML = k === 'log' ? renderLog() : k === 'setup' ? renderSetup() : k === 'roster' ? renderRoster() : k === 'how' ? renderHow() : renderCrown();
  if (val != null && $('pname')) $('pname').value = val;
  if (active && $(active)) $(active).focus();
}
function closeModal() { const m = $('modal'); m.hidden = true; m.dataset.kind = ''; m.innerHTML = ''; L = null; }

/* ---------- events ---------- */
document.addEventListener('input', e => { if (e.target.id === 'pname') SU.nm = e.target.value; if (e.target.id === 'sname') { SU.name = e.target.value; const b = $('start'); if (b) b.textContent = 'Start ' + SU.name; } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pname') $('addp').click(); if (e.key === 'Escape' && C && C.cur) closeModal(); });
document.addEventListener('click', async e => {
  const t = e.target.closest('button,[data-pid],[data-slot],.modal'); if (!t) return;
  const d = t.dataset;
  if (t.id === 'modal' && e.target === t && C.cur) return closeModal();
  if (d.close !== undefined) {
    if ($('modal').dataset.kind === 'roster' && L && L.back) { // came from "New" in Log a game: go back, with new friends ticked
      Object.keys(data.players || {}).forEach(p => { if (!L.back.has(p)) L.played.add(p); }); L.back = null; return showModal('log');
    }
    return closeModal();
  }
  if (t.id === 'log') return openLog();
  if (t.id === 'crown') return showModal('crown');
  if (t.id === 'roster') return openRoster();
  if (t.id === 'howpts') return showModal('how');
  if (d.pid && t.classList.contains('lane')) { openPid = openPid === d.pid ? null : d.pid; return render(); }
  if (d.del) {
    const r = C.results.find(x => x.id === d.del); if (!r) return;
    const { id, pts, ...raw } = r; await S.remove(`${ROOT}/res/${C.sid}/${id}`);
    return toast(`Removed ${esc((GAME[r.g] || GAME.other).name)}`, () => S.set(`${ROOT}/res/${C.sid}/${id}`, raw));
  }
  // log sheet
  if (L) {
    if (d.g) { if (L.g !== d.g) { L.g = d.g; L.order = []; L.win.clear(); L.ok = null; } return drawModal(); }
    if (d.play) { L.played.has(d.play) ? L.played.delete(d.play) : L.played.add(d.play); L.order = L.order.filter(p => L.played.has(p)); [...L.win].forEach(p => L.played.has(p) || L.win.delete(p)); return drawModal(); }
    if (d.addp !== undefined) { L.back = new Set(Object.keys(data.players || {})); openRoster(); return; }
    if (d.place) { L.order.push(d.place); sfx.pop(); return drawModal(); }
    if (d.slot !== undefined) { L.order.splice(+d.slot, 1); return drawModal(); }
    if (d.win) { L.win.has(d.win) ? L.win.delete(d.win) : L.win.add(d.win); return drawModal(); }
    if (d.ok !== undefined) { L.ok = d.ok === '1'; return drawModal(); }
    if (t.id === 'save' && logValid()) {
      const r = logResult(), rid = r.t.toString(36) + Math.random().toString(36).slice(2, 6);
      const g = GAME[r.g]; closeModal(); await S.set(`${ROOT}/res/${C.sid}/${rid}`, r); sfx.ding();
      return toast(`${g.icon} ${esc(g.name)} banked`, () => S.remove(`${ROOT}/res/${C.sid}/${rid}`));
    }
  }
  // setup / roster
  if (d.col) { SU.color = d.col; SU.pickedColor = true; return drawModal(); }
  if (d.emo) { SU.emoji = d.emo; SU.pickedEmoji = true; return drawModal(); }
  if (d.len) { SU.len = +d.len; return drawModal(); }
  if (d.setlen) { await S.update(`${ROOT}/cur`, { len: +d.setlen }); return; }
  if (t.id === 'addp') {
    const name = (SU.nm || '').trim(); if (!name) { $('pname').focus(); return; }
    const pid = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    await S.set(`${ROOT}/players/${pid}`, { name, color: SU.color, emoji: SU.emoji });
    SU.nm = ''; SU.pickedColor = SU.pickedEmoji = false;
    return;
  }
  if (d.bench) { const p = data.players[d.bench]; await S.update(`${ROOT}/players/${d.bench}`, { out: p.out ? null : true }); return; }
  if (t.id === 'start') {
    await S.set(`${ROOT}/cur`, { sid: 's' + Date.now().toString(36), name: (SU.name || 'Season').trim().slice(0, 24), len: SU.len });
    sfx.fanfare(); return closeModal();
  }
  if (t.id === 'archive') {
    const rows = C.standings.map(x => ({ pid: x.pid, name: x.name, color: x.color, emoji: x.emoji, pts: x.pts }));
    const name = C.cur.name, sid = C.sid, len = C.len; closeModal();
    await S.set(`${ROOT}/hall/${sid}`, { name, len, ended: Date.now(), rows });
    await S.set(`${ROOT}/cur`, null); sfx.fanfare(); return;
  }
});

/* ---------- start ---------- */
(async () => {
  S = await connect();
  let first = true;
  S.on(ROOT, v => {
    data = v || {}; render();
    const k = $('modal').dataset.kind;
    if (k) drawModal();
    if (first) { first = false; const g = Q.get('log'); if (g && C.cur && !C.over) openLog(g); }
  }, err => { $('note').hidden = false; $('note').textContent = 'Lost the connection to the season: ' + (err && err.message || err); });
})();
