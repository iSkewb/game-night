// Playing together over the internet, through the same free rooms the other Game Night games use.
// Everyone moves their own possum. The host writes the Chief's script; every screen acts it out on the shared beat.
import { makeStore, newRoomCode } from '../../kit/party.js';
import { GY, BEAT, newWorld, RINGS } from './world.js';
import { newPlayer } from './player.js';
const GAME = 'fit-to-be-tied'; let S = null, app = null, unsub = []; export const st = { code: null, name: '', players: [], game: null };
const store = async () => S ||= await makeStore('fbt'); export const uid = () => S?.uid; export const now = () => S ? S.now() : Date.now(); export const isHost = () => !!S && st.game?.hostId === S.uid;
export function init(a) { app = a; st.name = localStorage.getItem('fbt_name') || ''; addEventListener('pagehide', () => { if (st.code && st.game?.phase === 'lobby') S.remove(`rooms/${st.code}/pub/players/${uid()}`); }); }
const fail = m => { st.code = null; app.ui('title', m); }, P = p => `rooms/${st.code}/pub/${p}`;
export async function make() { try { await store(); const c = await newRoomCode(S); await S.set(`rooms/${c}`, { meta: { created: S.now(), game: GAME }, pub: { game: { phase: 'lobby', hostId: uid() }, players: { [uid()]: { name: st.name, kid: app.S.kid, joined: S.now() } } } }); enter(c); } catch (e) { console.warn(e); fail('Could not open a room. Check your connection and try again.'); } }
export async function join(c) { try { await store(); const m = await S.get(`rooms/${c}/meta`); if (!m) return fail('No room has that code.'); if (m.game !== GAME) return fail('That code belongs to another game.'); const g = await S.get(`rooms/${c}/pub/game`), pl = await S.get(`rooms/${c}/pub/players`) || {}; const mine = pl[uid()]; if (!mine && g?.phase !== 'lobby') return fail('That room has already started. Ask them to go back to the room.'); if (!mine && Object.keys(pl).length >= 4) return fail('That room is full (four players).');
    const taken = Object.entries(pl).filter(([k]) => k !== uid()).map(([, p]) => p.kid); if (taken.includes(app.S.kid)) app.S.kid = [0, 1, 2, 3].find(k => !taken.includes(k)); await S.set(`rooms/${c}/pub/players/${uid()}`, { name: st.name, kid: app.S.kid, joined: mine?.joined || S.now() }); enter(c); } catch (e) { console.warn(e); fail('Could not reach that room. Check your connection and try again.'); } }
let raw = {}, acts = {}, startedAt = 0, w0 = '', wAt = 0;
function enter(c) {
  leaveSubs(); st.code = c; try { history.replaceState(null, '', '?room=' + c + (location.search.includes('local') ? '&local' : '') + (location.search.includes('bot') ? '&bot' : '')); } catch (e) {} startedAt = 0; acts = {};
  unsub.push(S.on(P('game'), g => { if (!g) return; const was = st.game; st.game = g; app.S.host = g.hostId === uid(); if (g.phase === 'lobby') { if (app.S.mode === 'fight') { app.S.mode = 'title'; document.body.classList.remove('playing'); } app.ui('lobby'); } else if (g.phase === 'fight' && g.t0 !== startedAt) begin(g); }, () => fail('Lost the room.')));
  unsub.push(S.on(P('players'), v => { st.players = Object.entries(v || {}).map(([id, p]) => ({ id, ...p })).sort((a, b) => a.joined - b.joined); if (st.game?.phase === 'lobby') app.ui('lobby'); }));
  unsub.push(S.on(P('p'), v => { raw = v || {}; onPos(); })); unsub.push(S.on(P('w'), v => { if (v && v !== w0 && st.game?.phase === 'fight') { w0 = v; const o = JSON.parse(v); if (o.g !== startedAt) return; wAt = performance.now(); if (!app.S.host) app.S.w = { ...o.w }; } }));
  unsub.push(S.on(P('act'), v => { for (const id in v || {}) { if (id === uid()) continue; for (const k in v[id]) { const m = v[id][k], key = id + m.k; if (m.g !== startedAt || acts[key]) continue; acts[key] = 1; app.onAct(id, m); } } }));
}
const leaveSubs = () => { unsub.forEach(f => f && f()); unsub = []; };
export function leave() { if (st.code) { S.remove(P('players/' + uid())); if (isHost()) { const o = st.players.find(p => p.id !== uid()); if (o) S.set(P('game/hostId'), o.id); } } leaveSubs(); st.code = null; st.game = null; try { history.replaceState(null, '', location.pathname + (location.search.includes('local') ? '?local' : '')); } catch (e) {} }
export const setKid = k => { S.set(P(`players/${uid()}/kid`), k); };
export async function start() { const ids = st.players.map(p => p.id); await S.update(`rooms/${st.code}/pub`, { w: null, p: null, act: null, game: { phase: 'fight', hostId: uid(), t0: S.now() + 1800, ids, easy: app.S.easy } }); }
export const toLobby = () => S.update(`rooms/${st.code}/pub`, { game: { phase: 'lobby', hostId: uid() }, w: null, p: null, act: null });
function begin(g) {
  startedAt = g.t0; acts = {}; raw = {}; w0 = ''; wAt = performance.now(); const A = app.S, seat = Math.max(0, g.ids.indexOf(uid())); A.others = {}; g.ids.forEach((id, i) => { if (id === uid()) return; const p = st.players.find(q => q.id === id); A.others[id] = { name: p?.name || '?', kid: p?.kid ?? i % 4, p: newPlayer(300 + i * 110, g.easy ? 5 : 3), d: 0, buf: [], at: performance.now() }; });
  const me = st.players.find(q => q.id === uid()); if (me) A.kid = me.kid; app.startFight({ solo: false, host: g.hostId === uid(), t0: g.t0, uid: uid(), n: g.ids.length, easy: g.easy, seat });
}
let sendAcc = 0, wAcc = 0, seq = 0, sending = false; const r1 = v => Math.round(v);
export function act(m) { seq++; S.set(P(`act/${uid()}/${seq % 6}`), { ...m, k: startedAt % 1e6 + '_' + seq, g: startedAt }); }
export function tick(A, dt, b) {
  sendAcc += dt; wAcc += dt; const p = A.me;
  if (sendAcc > .075) { sendAcc = 0; const g = p.g; S.set(P('p/' + uid()), JSON.stringify([startedAt, r1(now() - startedAt), r1(p.x), r1(p.y), r1(p.vx), r1(p.vy), (p.face > 0 ? 1 : 0) | (p.gr ? 2 : 0) | (p.duck ? 4 : 0) | (p.roll > 0 ? 8 : 0) | (p.hang ? 16 : 0) | (p.hurt > 0 ? 32 : 0) | (p.inv > 0 ? 64 : 0) | (p.ko ? 128 : 0), p.bt, p.d, r1(p.look[0]), r1(p.look[1]), p.punches, p.pu ? r1(p.pu.len) : 0, g ? [g.k, g.ref ?? 0, g.on ? 1 : 0, r1(g.x), r1(g.y)] : 0, p.kills.join(), p.th ? [p.th.n, r1(p.th.x), r1(p.th.y), r1(p.th.vx), r1(p.th.vy)] : 0])); }
  if (A.host && (A.dirty || wAcc > .35)) { if (wAcc > .06) { wAcc = 0; A.dirty = false; const { dmg, ...w } = A.w; S.set(P('w'), JSON.stringify({ g: startedAt, w })); } }
  // if the host's machine vanishes, the next player in line picks up the script
  if (!A.host && st.game && !A.w.end) { const h = A.others[st.game.hostId], quiet = performance.now() - (h?.at || wAt) > 6000 && performance.now() - wAt > 6000; if (quiet && !act.t) { const line = st.game.ids.filter(i => i === uid() || (A.others[i] && performance.now() - A.others[i].at < 4000)); if (line[0] === uid()) { act.t = 1; delete A.others[st.game.hostId]; S.set(P('game/hostId'), uid()).finally(() => { act.t = 0; }); } } }
  for (const id in A.others) if (performance.now() - A.others[id].at > 15000) delete A.others[id];
}
function onPos() { const A = app.S; for (const id in raw) { const o = A.others[id]; if (!o || raw[id] === o.raw) continue; o.raw = raw[id]; const a = JSON.parse(raw[id]); if (a[0] !== startedAt) continue; o.at = performance.now(); o.d = Math.max(o.d, a[8]); o.buf.push(a); if (o.buf.length > 12) o.buf.shift(); for (const k of a[14].split(',')) if (k) A.dead.add(k); } }
export function stepOthers(A, dt, b, emitFor) { // draw friends a tenth of a second late, gliding between reports
  const t = now() - startedAt - 130, T = b * BEAT; for (const id in A.others) { const o = A.others[id], B = o.buf, p = o.p; if (!B.length) continue; let i = B.length - 1; while (i > 0 && B[i][1] > t) i--; const a = B[i], n = B[i + 1] || a, u = n === a ? 0 : Math.min(1, Math.max(0, (t - a[1]) / (n[1] - a[1] || 1))), ex = n === a ? Math.min(.15, Math.max(0, (t - a[1]) / 1000)) : 0, em = emitFor(id);
    const wasGr = p.gr, wasHurt = p.hurt; p.x = a[2] + (n[2] - a[2]) * u + a[4] * ex; p.y = Math.min(GY, a[3] + (n[3] - a[3]) * u + a[5] * ex); p.vx = a[4]; p.vy = a[5]; const f = a[6]; p.face = f & 1 ? 1 : -1; p.gr = !!(f & 2); p.duck = !!(f & 4); p.roll = f & 8 ? 1 : 0; p.hurt = f & 32 ? 1 : 0; p.inv = f & 64 ? 1 : 0; p.ko = f & 128 ? 1 : 0; p.bt = a[7]; p.look = [a[9] + (n[9] - a[9]) * u, a[10] + (n[10] - a[10]) * u];
    if (p.gr && !wasGr) em('land', .5); if (!p.gr && wasGr && p.vy < 0) em('jump'); if (p.hurt && !wasHurt) em('hurt', {});
    if (a[11] !== o.pn) { const dx = p.look[0] - p.x, dy = p.look[1] - (p.y - 108), l = Math.hypot(dx, dy) || 1, q = { t: T, len: a[12], ux: dx / l, uy: dy / l, side: a[11] & 1 }; if (o.pn != null) { p.pu = q; const big = a[8] - (o.pd ?? a[8]); em('punch', {}); if (big > 0) em('hit', { x: p.x + q.ux * q.len, y: p.y - 108 + q.uy * q.len, big: big > 2 && big / Math.max(1, a[11] - o.pn) > 2, ux: q.ux, uy: q.uy }); } o.pn = a[11]; o.pd = a[8]; }
    const g = a[13]; p.g = g ? { k: g[0], ref: g[1], on: !!g[2], x: g[3], y: g[4], t: p.g?.k === g[0] ? p.g.t : T } : null; p.hang = f & 16 && g ? RINGS[g[1]] : null;
    const h = a[15]; if (h && h[0] !== o.tn) { o.tn = h[0]; p.th = { x: h[1], y: h[2], vx: h[3], vy: h[4], t: T }; em('throw'); } if (p.th) { p.th.vy += 700 * dt; p.th.x += p.th.vx * dt; p.th.y += p.th.vy * dt; if (!h || T - p.th.t > 2) { em(p.th.y > GY - 60 ? 'plop' : 'thud', p.th); p.th = null; } } }
}
