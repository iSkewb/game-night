// Dead Reckoning rules engine. Pure functions, shared by the game (browser) and sim/sim.mjs (node).
// State is plain JSON so the host can store it in Firebase.

export const BAL = {
  rounds: 8,
  hull: { 4: 8, 5: 9, 6: 10 },
  hand: 4,                          // chips drawn per round
  bag: [0, 0, 1, 1, 1, 2, 2, 2, 3, 3], // each player's personal bag, reshuffled when empty
  pressure: [.43, .475, .52, .56, .605, .65, .69, .735], // share of the crew's chip value the hazards ask for, by round
  range: 3,
  freeloader: 1,                    // on survival the lowest repairer is out of the running                         // public range width: need is somewhere in lo..lo+range
};

export const HZ = {
  fire:   { icon: '🔥', name: 'Fire',   room: 'reactor', dmg: 1, fx: 'spread' }, // fail: another fire next round
  breach: { icon: '💥', name: 'Breach', room: 'hull',    dmg: 2, fx: null },     // fail: 2 damage
  leak:   { icon: '💨', name: 'Leak',   room: 'air',     dmg: 1, fx: 'gasp' },   // fail: everyone draws 1 fewer chip next round
  surge:  { icon: '⚡', name: 'Surge',  room: 'engine',  dmg: 1, fx: 'surge' },  // fail: every hazard needs +1 next round
};
export const ROOMS = ['bridge', 'reactor', 'air', 'engine', 'cargo', 'hull'];

// tiny seeded rng so the host and the sim are reproducible
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  const f = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  f.int = n => Math.floor(f() * n);
  f.pick = a => a[f.int(a.length)];
  f.shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = f.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  f.state = () => s;
  return f;
}

const sum = a => a.reduce((x, y) => x + y, 0);
const avgBag = () => sum(BAL.bag) / BAL.bag.length;

export function newGame(ids, seed = Date.now()) {
  const n = ids.length;
  const G = {
    v: 1, seed, rs: seed, ids: ids.slice(), round: 0, rounds: BAL.rounds,
    hull: BAL.hull[n] ?? BAL.hull[n < 4 ? 4 : 6], hullMax: BAL.hull[n] ?? BAL.hull[n < 4 ? 4 : 6],
    bags: {}, hands: {}, vault: {}, repair: {}, scans: {},
    fx: { spread: 0, gasp: 0, surge: 0 }, haz: [], intel: {}, hist: [], over: null,
  };
  ids.forEach(id => { G.bags[id] = []; G.vault[id] = 0; G.repair[id] = 0; G.scans[id] = 1; });
  return startRound(G);
}

function R(G) { const r = rng(G.rs); return [r, () => { G.rs = r.state(); }]; }

export function startRound(G) {
  G = structuredClone(G);
  const [r, save] = R(G);
  G.round++;
  const n = G.ids.length;
  // deal
  const hand = Math.max(2, BAL.hand - (G.fx.gasp ? 1 : 0));
  G.ids.forEach(id => {
    const h = [];
    for (let i = 0; i < hand; i++) {
      if (!G.bags[id].length) G.bags[id] = r.shuffle(BAL.bag);
      h.push(G.bags[id].pop());
    }
    G.hands[id] = h.sort((a, b) => b - a);
  });
  // hazards
  const count = Math.min(5, (n <= 4 ? 3 : 4) + (G.round >= 5 ? 1 : 0) - (n <= 4 && G.round < 3 ? 1 : 0));
  const total = n * BAL.hand * avgBag() * BAL.pressure[Math.min(G.round, BAL.pressure.length) - 1];
  const types = [];
  for (let i = 0; i < G.fx.spread; i++) types.push('fire');
  // mostly different kinds each round: deal from a shuffled pool
  let deck = [];
  while (types.length < count + Math.max(0, G.fx.spread - 1)) { if (!deck.length) deck = r.shuffle(['fire', 'breach', 'leak', 'surge']); types.push(deck.pop()); }
  const usedRooms = new Set();
  const weights = types.map(() => .7 + r() * .6), wsum = sum(weights);
  G.haz = types.map((t, i) => {
    let need = Math.max(2, Math.round(total * weights[i] / wsum + (G.fx.surge ? 1 : 0)));
    if (t === 'breach') need += 1;
    const lo = Math.max(1, need - r.int(BAL.range + 1));
    let room = HZ[t].room; if (usedRooms.has(room)) room = r.pick(ROOMS.filter(x => !usedRooms.has(x))) || room; usedRooms.add(room);
    return { t, need, lo, hi: lo + BAL.range, room };
  });
  // intel: every player privately knows one hazard's exact need, spread evenly
  const order = r.shuffle(G.ids);
  G.intel = {}; order.forEach((id, i) => { G.intel[id] = i % G.haz.length; });
  G.now = { ...G.fx, hand };   // effects of last round's failures, shown this round
  G.fx = { spread: 0, gasp: 0, surge: 0 };
  G.phase = 'plan';
  save();
  return G;
}

// plans: { uid: [target per chip in hand order] } target -1 = vault, k = hazard k. Missing chips go to the vault.
// scansReq: { uid: targetUid } (optional, costs that player's one scan)
export function resolve(G, plans, scansReq = {}) {
  G = structuredClone(G);
  const [r, save] = R(G);
  const on = G.haz.map(() => []), out = { round: G.round, haz: [], dmg: 0, place: {}, scans: {} };
  G.ids.forEach(id => {
    const p = plans[id] || [];
    const place = G.hands[id].map((v, i) => { const t = p[i]; return Number.isInteger(t) && t >= 0 && t < G.haz.length ? t : -1; });
    out.place[id] = place;
    G.hands[id].forEach((v, i) => {
      const t = place[i];
      if (t < 0) G.vault[id] += v; else { G.repair[id] += v; on[t].push(v); }
    });
  });
  G.haz.forEach((h, k) => {
    const got = sum(on[k]), ok = got >= h.need;
    let dmg = 0;
    if (!ok) {
      dmg = HZ[h.t].dmg;
      const fx = HZ[h.t].fx; if (fx) G.fx[fx]++;
    }
    out.dmg += dmg;
    out.haz.push({ ...h, chips: r.shuffle(on[k]), got, ok, dmg });
  });
  G.hull = Math.max(0, G.hull - out.dmg);
  Object.entries(scansReq).forEach(([id, tgt]) => {
    if (G.scans[id] > 0 && G.ids.includes(tgt) && tgt !== id) { G.scans[id]--; out.scans[id] = tgt; }
  });
  out.hull = G.hull; out.hands = structuredClone(G.hands);
  out.fx = { ...G.fx };
  G.hist.push(out);
  if (G.hull <= 0) G.over = finish(G, 'broke');
  else if (G.round >= G.rounds) G.over = finish(G, 'survived');
  G.phase = G.over ? 'over' : 'reveal';
  save();
  return G;
}

export function finish(G, how) {
  // Survived: the crew audits the logs. The lowest repairer (the Freeloader) can't win; most salvage wins.
  // Broke: the salvage is lost with the ship; the biggest repairer wins.
  let pool = G.ids.slice(), freeloader = [];
  if (how === 'survived' && BAL.freeloader) {
    const low = Math.min(...pool.map(id => G.repair[id]));
    freeloader = pool.filter(id => G.repair[id] === low);
    if (freeloader.length < pool.length) pool = pool.filter(id => !freeloader.includes(id)); else freeloader = [];
  }
  const main = how === 'survived' ? G.vault : G.repair, tie = how === 'survived' ? G.repair : G.vault;
  const rank = pool.sort((a, b) => (main[b] - main[a]) || (tie[b] - tie[a])).concat(freeloader);
  const top = rank[0];
  const winners = rank.filter(id => !freeloader.includes(id) && main[id] === main[top] && tie[id] === tie[top]);
  return { how, rank, winners, freeloader };
}

// what one player knows about the current round's hazards (exact need only for their intel hazard)
export function viewHaz(G, uid) {
  return G.haz.map((h, k) => ({ t: h.t, room: h.room, lo: h.lo, hi: h.hi, need: G.intel[uid] === k ? h.need : null }));
}
