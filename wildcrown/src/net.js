// Online play. One player's browser (the host) stamps everyone's orders into numbered turns; every browser then runs the same turns.
import { makeStore, newRoomCode } from '../../kit/party.js';
import { TURN } from './data.js';
const CH = 200;                       // turns per chunk of the saved log
export const VERSION = 2;             // everyone in a room must run the same rules
export class Net {
  constructor() { this.un = []; this.seq = 0; this.on = {}; this.inbox = []; this.last = {}; this.players = {}; this.seen = {}; }
  async open() { this.S ||= await makeStore('wildcrown'); this.uid = this.S.uid; return this; }
  p(x) { return `rooms/${this.code}/pub/${x}`; }
  get isHost() { return this.game && this.game.hostId === this.uid; }
  async create(me, set) { await this.open(); this.code = await newRoomCode(this.S); await this.S.set(`rooms/${this.code}`, { meta: { created: this.S.now(), game: 'wildcrown' }, pub: { game: { phase: 'lobby', hostId: this.uid, v: VERSION }, set: JSON.stringify(set), players: { [this.uid]: { ...me, joined: this.S.now() } } } }); this.listen(); }
  async join(code, me) {
    await this.open(); this.code = code.toUpperCase().trim(); const m = await this.S.get(`rooms/${this.code}/meta`); if (!m || m.game !== 'wildcrown') throw Error('No Wildcrown room has that code.');
    const g = await this.S.get(this.p('game')); if (g && g.v !== VERSION) throw Error('That room is on a different version. Everyone press Ctrl+F5, then make a new room.');
    if (!g || g.phase === 'lobby') { const old = await this.S.get(this.p('players')) || {}; if (!old[this.uid] && Object.keys(old).length >= 6) throw Error('That room is full.'); await this.S.set(this.p('players/' + this.uid), { ...(old[this.uid] || {}), ...me, joined: (old[this.uid] || {}).joined || this.S.now() }); } this.listen();
  }
  listen() {
    const S = this.S, fail = e => this.on.error && this.on.error(e); try { localStorage.setItem('wc_room', this.code); } catch (e) {}
    this.un.push(S.on(this.p('players'), v => { this.players = v || {}; this.on.lobby && this.on.lobby(); }, fail)); this.un.push(S.on(this.p('set'), v => { if (v) { this.set = JSON.parse(v); this.on.lobby && this.on.lobby(); } }, fail)); this.un.push(S.on(this.p('seen'), v => { this.seen = v || {}; }, fail));
    this.un.push(S.on(this.p('game'), v => { const o = this.game; this.game = v; if (!v) return; if (v.phase === 'play' && (!o || o.phase !== 'play' || o.gid !== v.gid)) this.on.start && this.on.start(v); else if (v.phase === 'lobby' && o && o.phase === 'play') this.on.back && this.on.back(); else if (v.phase === 'lobby') this.on.lobby && this.on.lobby(); if (o && o.hostId !== v.hostId) { const was = this.driving; this.becomeHost(); if (was && !this.isHost && this.on.lost) this.on.lost(); } }, fail));
    this.beat = setInterval(() => S.set(this.p('seen/' + this.uid), S.now()), 3000); S.set(this.p('seen/' + this.uid), S.now());
  }
  saveMe(x) { return this.S.update(this.p('players/' + this.uid), x); }
  saveSet(s) { this.set = s; return this.S.set(this.p('set'), JSON.stringify(s)); }
  start(cfg, ids) { return this.S.update(`rooms/${this.code}/pub`, { t: null, c: null, w: null, ep: null, game: { phase: 'play', hostId: this.uid, v: VERSION, gid: this.S.now(), cfg: JSON.stringify(cfg), ids: JSON.stringify(ids) } }); }
  lobby() { return this.S.update(`rooms/${this.code}/pub`, { t: null, c: null, w: null, ep: null, game: { phase: 'lobby', hostId: this.uid, v: VERSION } }); }
  /* ---------- while playing ---------- */
  async play() {
    this.turns = new Map(); this.head = -1; this.recent = []; this.last = {}; this.inbox = []; this.lastW = performance.now(); this.hashes = null; const S = this.S;
    await this.load(); const w = await S.get(this.p('w')); if (w) this.takeW(w);
    this.gun = [S.on(this.p('w'), v => { if (v && !(this.isHost && this.driving)) this.takeW(v); })]; if (this.isHost) this.becomeHost();
  }
  // The saved orders. Each entry carries the number of the host who wrote it, so late writes from a host who lost connection are ignored.
  async load() { const [log, ep] = await Promise.all([this.S.get(this.p('t')), this.S.get(this.p('ep'))]), E = Object.entries(ep || {}).map(([k, n]) => [+String(k).replace('e', ''), n]), T = new Map(); for (const c in log || {}) for (const n in log[c]) { const { e, l } = JSON.parse(log[c][n]), i = +n.slice(1); if (E.some(([k, from]) => k > e && i >= from)) continue; T.set(i, l); } this.turns = T; }
  takeW(v) { const d = JSON.parse(v), ep = this.game.ep || 0; if (d.n < this.head || d.e < ep) return; for (const [n, l] of d.l) if (!this.turns.has(n)) this.turns.set(n, l); if (this.head >= 0 && d.n - this.head > 14 && !this.fetching) { this.fetching = true; this.load().then(() => { this.fetching = false; this.head = Math.max(this.head, d.n); this.recent = d.l; }).catch(() => { this.fetching = false; }); } else if (!this.fetching) { this.head = d.n; this.recent = d.l; } this.hashes = d.h; this.lastW = performance.now(); }
  send(c) { if (!this.code) return; this.S.set(this.p(`c/${this.uid}/s${String(this.seq = Math.max(this.seq + 1, Date.now())).padStart(15, '0')}`), JSON.stringify(c)); }
  becomeHost() { if (!this.isHost || this.driving || !this.gun) { if (!this.isHost) this.driving = false; return; } this.driving = true; this.lastW = performance.now(); this.out = 0; this.gun.push(this.S.on(this.p('c'), v => { if (!this.isHost) return; for (const u in v || {}) for (const s of Object.keys(v[u]).sort()) { if (s <= (this.last[u] || '')) continue; this.last[u] = s; this.inbox.push([u, JSON.parse(v[u][s])]); this.S.remove(this.p(`c/${u}/${s}`)); } })); }
  makeTurn(ids, extra, hash) { // host only, every TURN steps
    const n = this.head + 1, e = this.game.ep || 0, L = [...extra]; for (const [u, c] of this.inbox) { const i = ids.indexOf(u); if (i >= 0 && Array.isArray(c) && c[0] !== 'bot' && c[0] !== 'unbot') L.push([i, c]); } this.inbox = []; const up = {};
    if (L.length) { this.turns.set(n, L); this.recent.push([n, L]); up[`t/c${Math.floor(n / CH)}/n${n}`] = JSON.stringify({ e, l: L }); } this.recent = this.recent.filter(r => r[0] > n - 15); this.head = n; up.w = JSON.stringify({ n, e, l: this.recent, h: hash }); if (!this.out++) this.outAt = performance.now(); const ok = () => { this.out--; this.outAt = performance.now(); }; Promise.resolve(this.S.update(`rooms/${this.code}/pub`, up)).then(ok, ok);
  }
  watch(ids, live) { // if the host has gone quiet, the first player still here takes over
    if (this.isHost || !this.gun || performance.now() - this.lastW < 7000) return; const now = this.S.now(), up = ids.filter((u, i) => u && u !== this.game.hostId && live(i) && now - (this.seen[u] || 0) < 7500); if (up[0] === this.uid) { this.lastW = performance.now(); const e = (this.game.ep || 0) + 1; this.S.update(`rooms/${this.code}/pub`, { 'game/hostId': this.uid, 'game/ep': e, ['ep/e' + e]: this.head + 1 }); }
  }
  get stalled() { return this.driving && this.out > 0 && performance.now() - this.outAt > 4000; } // the host stops the clock when its writes stop landing
  away(u) { return this.S.now() - (this.seen[u] || 0) > 14000; }
  stop() { (this.gun || []).forEach(f => f && f()); this.gun = null; this.driving = false; }
  leave() { this.stop(); this.un.forEach(f => f && f()); this.un = []; clearInterval(this.beat); if (this.code && this.game && this.game.phase === 'lobby') this.S.remove(this.p('players/' + this.uid)); this.code = null; this.game = null; try { localStorage.removeItem('wc_room'); } catch (e) {} }
}
