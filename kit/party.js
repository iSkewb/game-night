// Party kit: shared plumbing for Game Night's talking games (Tongue Tied, and later Name Drop, Lowball, Fuse).
// Rooms live in the Herd Mind Firebase project under rooms/CODE, using the rules Herd Mind already has:
//   meta (anyone signed in reads), pub (everyone in the room reads), sec/<uid> (only that player reads).
// Add ?local to the address to play in several tabs of one browser with no internet (BroadcastChannel store).
export const firebaseConfig = {
  apiKey: "AIzaSyBb-GJbLvZsVGODp0Lyo0WDfqRbNdrdjY4",
  authDomain: "herd-mind.firebaseapp.com",
  databaseURL: "https://herd-mind-default-rtdb.firebaseio.com",
  projectId: "herd-mind",
  storageBucket: "herd-mind.firebasestorage.app",
  messagingSenderId: "116899792109",
  appId: "1:116899792109:web:c13850da71288f041438e4"
};
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
export const Q = new URLSearchParams(location.search);

export async function makeStore(tag) {
  return Q.has('local') ? localStore(tag) : firebaseStore();
}

async function firebaseStore() {
  const { initializeApp } = await import(FB + 'firebase-app.js');
  const D = await import(FB + 'firebase-database.js');
  const A = await import(FB + 'firebase-auth.js');
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  const user = await new Promise((res, rej) => {
    const stop = A.onAuthStateChanged(auth, u => { if (u) { stop(); res(u); } });
    A.signInAnonymously(auth).catch(rej);
  });
  const db = D.getDatabase(app);
  let offset = 0;
  D.onValue(D.ref(db, '.info/serverTimeOffset'), s => { offset = s.val() || 0; });
  return {
    mode: 'firebase', uid: user.uid,
    now: () => Date.now() + offset,
    get: async p => (await D.get(D.ref(db, p))).val(),
    on: (p, cb, err) => D.onValue(D.ref(db, p), s => cb(s.val()), err),
    set: (p, v) => D.set(D.ref(db, p), v),
    update: (p, v) => D.update(D.ref(db, p), v),
    remove: p => D.remove(D.ref(db, p)),
    onDisconnectRemove: p => D.onDisconnect(D.ref(db, p)).remove(),
  };
}

export function localStore(tag) {
  const K = tag + '_local_db';
  let uid = null;
  try { uid = sessionStorage.getItem(tag + '_uid'); } catch (e) {}
  if (!uid) { uid = 'L' + Math.random().toString(36).slice(2, 10); try { sessionStorage.setItem(tag + '_uid', uid); } catch (e) {} }
  // Each tab keeps its own copy and broadcasts every change as an operation, because
  // localStorage reads in other tabs can lag behind. localStorage only seeds new tabs.
  let mem; try { mem = JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { mem = {}; }
  const read = () => mem;
  const bc = new BroadcastChannel(tag + '_local');
  const subs = new Set();
  const segs = p => p.split('/').filter(Boolean);
  const getAt = (t, p) => segs(p).reduce((o, k) => (o == null ? null : (o[k] ?? null)), t);
  const setAt = (t, p, v) => {
    const s = segs(p); let o = t;
    for (let i = 0; i < s.length - 1; i++) { if (typeof o[s[i]] !== 'object' || o[s[i]] === null) o[s[i]] = {}; o = o[s[i]]; }
    if (v == null) delete o[s[s.length - 1]]; else o[s[s.length - 1]] = JSON.parse(JSON.stringify(v));
  };
  const fire = () => {
    subs.forEach(s => { const v = getAt(mem, s.p), j = JSON.stringify(v); if (j !== s.last) { s.last = j; s.cb(v == null ? null : JSON.parse(j)); } });
  };
  const applyOps = ops => { ops.forEach(([p, v]) => setAt(mem, p, v)); try { localStorage.setItem(K, JSON.stringify(mem)); } catch (e) {} fire(); };
  const doOps = ops => { applyOps(ops); bc.postMessage(ops); };
  bc.onmessage = e => applyOps(e.data);
  return {
    mode: 'local', uid,
    now: () => Date.now(),
    get: async p => getAt(read(), p),
    on: (p, cb) => { const s = { p, cb, last: undefined }; subs.add(s); setTimeout(fire, 0); return () => subs.delete(s); },
    set: async (p, v) => doOps([[p, v]]),
    update: async (p, obj) => doOps(Object.keys(obj).map(k => [p + '/' + k, obj[k]])),
    remove: async p => doOps([[p, null]]),
    onDisconnectRemove: () => {},
  };
}

/* ---------- rooms ---------- */
const CODE_CH = 'BCDFGHJKLMNPQRSTVWXZ';
export async function newRoomCode(S) {
  let c = '';
  for (let i = 0; i < 10; i++) { c = Array.from({ length: 4 }, () => CODE_CH[Math.floor(Math.random() * CODE_CH.length)]).join(''); if (!(await S.get(`rooms/${c}/meta`))) break; }
  return c;
}

/* ---------- small helpers ---------- */
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };

/* ---------- sounds (WebAudio, no files) ---------- */
let AC = null, muted = ls.get('party_mute') === '1';
export const isMuted = () => muted;
export const toggleMute = () => { muted = !muted; ls.set('party_mute', muted ? '1' : '0'); return muted; };
function ac() { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; }
function tone(f, dur, type = 'sine', vol = .2, when = 0, slide = 0) {
  if (muted) return;
  try {
    const a = ac(), o = a.createOscillator(), g = a.createGain(), t = a.currentTime + when;
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + .02);
  } catch (e) {}
}
export const sfx = {
  ding: () => { tone(880, .18, 'triangle', .25); tone(1320, .28, 'triangle', .2, .08); },
  buzz: () => { tone(110, .5, 'sawtooth', .22); tone(116, .5, 'square', .12); },
  skip: () => tone(420, .18, 'sine', .15, 0, 260),
  tick: () => tone(1000, .05, 'square', .07),
  gong: () => { tone(196, 1.2, 'triangle', .3); tone(294, 1, 'sine', .15, .02); },
  pop: () => tone(600, .08, 'sine', .15, 0, 900),
  zap: () => { tone(1200, .25, 'sawtooth', .12, 0, 200); },
  fanfare: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .3, 'triangle', .2, i * .12)),
};
export const unlockAudio = () => { if (!muted) try { ac(); } catch (e) {} };
