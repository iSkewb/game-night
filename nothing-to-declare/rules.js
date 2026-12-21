// Pure rules and numbers for Nothing to Declare. The page (app.js) and the bot sim (sim/sim.js) both use this file,
// so a balance change made here is what the bots test and what players get.

// Goods 0-2 are legal (Tea, Tools, Silk), 3-5 are contraband (Fireworks, Parrots, Fake crowns).
export const VAL = [2, 3, 4, 6, 7, 9];          // worth in your stall at the end
export const COUNTS = [36, 30, 24, 14, 10, 6];  // cards of each kind in the deck
export const BAL = {
  hand: 6, maxPack: 5, start: 20,
  honest: 3,      // inspector pays this per card for opening an honest crate
  fine: 2,        // shipper pays this per mislabeled legal card
  fineC: 4,       // shipper pays this per contraband card
  tip: 2,         // a correct tip pays this (from the bank)
  bonus: [6, 3],  // most / second most of each legal good
  cap: 3,         // bribe cap under the Tight purses law
};
export const LAW_IDS = ['calm', 'ban0', 'ban1', 'ban2', 'double', 'cap', 'quota', 'lazy', 'hazard'];
export const banOf = law => law && law.startsWith('ban') ? +law[3] : -1;
export const isBad = (c, d, law) => c !== d || c === banOf(law);
export const isContra = (c, law) => c > 2 || c === banOf(law);

// What happens when a crate is opened. pay > 0: the inspector pays the shipper. pay < 0: the shipper pays the inspector.
export function openCrate(cards, d, law, shipCoins, inspCoins, B = BAL) {
  const m = law === 'double' ? 2 : 1;
  const bad = cards.filter(c => isBad(c, d, law));
  if (!bad.length) return { bad, keep: cards.slice(), pay: Math.min(B.honest * m * cards.length, Math.max(0, inspCoins)) };
  const owed = bad.reduce((s, c) => s + (isContra(c, law) ? B.fineC : B.fine) * m, 0);
  return { bad, keep: cards.filter(c => !isBad(c, d, law)), pay: -Math.min(owed, Math.max(0, shipCoins)) };
}

// Final scores. stalls[id] = six counts, coins[id] = number.
export function scoreStalls(ids, stalls, coins, B = BAL, V = VAL) {
  const out = {};
  ids.forEach(id => { out[id] = { coins: coins[id] || 0, goods: stalls[id].reduce((s, n, t) => s + n * V[t], 0), bonus: 0, tags: [] }; });
  [0, 1, 2].forEach(t => {
    const cs = ids.map(id => stalls[id][t]), top = Math.max(...cs);
    if (top <= 0) return;
    const firsts = ids.filter((_, i) => cs[i] === top);
    firsts.forEach(id => { out[id].bonus += B.bonus[0]; out[id].tags.push({ t, pts: B.bonus[0] }); });
    if (firsts.length === 1) {
      const sec = Math.max(...cs.filter(c => c < top), 0);
      if (sec > 0) ids.filter((_, i) => cs[i] === sec).forEach(id => { out[id].bonus += B.bonus[1]; out[id].tags.push({ t, pts: B.bonus[1], second: 1 }); });
    }
  });
  ids.forEach(id => { out[id].total = out[id].coins + out[id].goods + out[id].bonus; });
  return out;
}
