// Season Mode: scoring, catch-up, badges and rivalries. Pure functions (no DOM), so sim/tests can import it.
//
// Data (Firebase herd-mind RTDB, under season/v1, or localStorage when offline):
//   players/<pid> = {name, color, emoji, out?}        friends, kept across seasons (out = benched, no catch-up points)
//   cur          = {sid, name, len}                  the running season (len = nights, last night is the finale)
//   res/<sid>/<rid> = {t, night, g, mode, played[], order[] | win[] | ok}
//   hall/<sid>   = {name, ended, rows:[{pid,name,color,emoji,pts}]}   finished seasons, champion first

// mode: rank = tap in finishing order, team = tap the winners, coop = the group won or lost together
// w: point multiplier (long strategy games count double)
// hidden: not offered when logging a game (on hold), but old results still show
export const GAMES = [
  { g: 'star-jack', name: 'Star Jack', icon: '🃏', mode: 'rank' },
  { g: 'ironclad', name: 'Ironclad', icon: '⚔️', mode: 'rank', w: 2 },
  { g: 'merchant-tides', name: 'Merchant Tides', icon: '⚓', mode: 'rank', w: 2 },
  { g: 'voyage', name: 'Voyage', icon: '🎲', mode: 'rank' },
  { g: 'overclock', name: 'Overclock', icon: '🚀', mode: 'rank' },
  { g: 'garden-raid', name: 'Garden Raid', icon: '🥕', mode: 'rank' },
  { g: 'smash-grab', name: 'Smash & Grab', icon: '💰', mode: 'rank', hidden: 1 }, // on hold: kept so old results still render
  { g: 'undercroft', name: 'Undercroft', icon: '🗝️', mode: 'coop' },
  { g: 'nothing-to-declare', name: 'Nothing to Declare', icon: '📦', mode: 'rank' },
  { g: 'crooked-crown', name: 'Crooked Crown', icon: '♛', mode: 'rank' },
  { g: 'crosstown', name: 'Crosstown', icon: '🚋', mode: 'rank' },
  { g: 'delta', name: 'Delta', icon: '🌊', mode: 'rank' },
  { g: 'wildcrown', name: 'Wildcrown', icon: '🏰', mode: 'rank' },
  { g: 'herd-mind', name: 'Herd Mind', icon: '🐑', mode: 'rank' },
  { g: 'tongue-tied', name: 'Tongue Tied', icon: '🤐', mode: 'team' },
  { g: 'name-drop', name: 'Name Drop', icon: '📇', mode: 'team' },
  { g: 'other', name: 'Other game', icon: '🎮', mode: 'rank' },
];
export const GAME = Object.fromEntries(GAMES.map(x => [x.g, x]));
export const TEAM_WIN = 3, TEAM_LOSE = 1, COOP_WIN = 4, COOP_LOSE = 1, FINALE_X = 2;
export const RIMS = [[100, 'gold'], [60, 'silver'], [30, 'bronze']]; // chip rim unlocked at these season points

export const BADGES = {
  crown:   { icon: '👑', name: 'Game crown', desc: 'Most wins in one game this season (2+)' },
  mvp:     { icon: '⭐', name: 'Night MVP', desc: 'Top score of a night' },
  streak:  { icon: '🔥', name: 'Hot streak', desc: 'Won 3 games in a row in one night' },
  explorer:{ icon: '🧭', name: 'Explorer', desc: 'Played 6 different games' },
  crew:    { icon: '🤝', name: 'Crew', desc: '3 team or co-op wins' },
  ironman: { icon: '🪨', name: 'Ironman', desc: 'Showed up every night (3+ nights)' },
  comeback:{ icon: '📈', name: 'Comeback', desc: 'Lowest score one night, MVP a later night' },
  silver:  { icon: '🥈', name: 'Bridesmaid', desc: 'Finished 2nd three times' },
};

// Night key: the local date, with anything before 6 AM counted as the night before.
export function nightKey(t = Date.now()) {
  const d = new Date(t - 6 * 3600e3);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const isWinner = (r, p) => r.mode === 'rank' ? (r.order || [])[0] === p : r.mode === 'team' ? (r.win || []).includes(p) : !!r.ok;

// Points one result gives each player (before the finale multiplier).
export function basePoints(r) {
  const w = (GAME[r.g] || {}).w || 1, out = {};
  if (r.mode === 'rank') { const o = r.order || []; o.forEach((p, i) => { out[p] = (o.length - i) * w; }); }
  else if (r.mode === 'team') (r.played || []).forEach(p => { out[p] = ((r.win || []).includes(p) ? TEAM_WIN : TEAM_LOSE) * w; });
  else (r.played || []).forEach(p => { out[p] = (r.ok ? COOP_WIN : COOP_LOSE) * w; });
  return out;
}

// Everything the page shows, computed from the raw data.
export function compute(data, today = nightKey()) {
  data = data || {};
  const players = data.players || {}, cur = data.cur || null;
  const sid = cur && cur.sid, len = (cur && cur.len) || 6;
  const results = Object.entries((sid && data.res && data.res[sid]) || {}).map(([id, r]) => ({ id, ...r })).sort((a, b) => a.t - b.t);
  const nights = [...new Set(results.map(r => r.night))].sort();
  const finaleKey = nights.length >= len ? nights[len - 1] : null;
  const todayIdx = nights.includes(today) ? nights.indexOf(today) + 1 : nights.length + 1; // 1-based night number for today
  const active = Object.keys(players).filter(p => !players[p].out);
  const all = new Set([...active, ...results.flatMap(r => r.played || [])]);
  const P = {};
  for (const p of all) P[p] = { pid: p, ...(players[p] || { name: '?', color: '#777', emoji: '❔' }), pts: 0, rain: 0, nightPts: {}, wins: 0, played: 0, games: new Set(), gameWins: {}, badges: [], seconds: 0, crewWins: 0 };

  // per result
  for (const r of results) {
    const mult = r.night === finaleKey ? FINALE_X : 1;
    r.pts = {};
    for (const [p, v] of Object.entries(basePoints(r))) { r.pts[p] = v * mult; }
    for (const p of r.played || []) {
      const x = P[p]; if (!x) continue;
      x.played++; x.games.add(r.g);
      x.nightPts[r.night] = (x.nightPts[r.night] || 0) + (r.pts[p] || 0);
      if (isWinner(r, p)) { x.wins++; x.gameWins[r.g] = (x.gameWins[r.g] || 0) + 1; if (r.mode !== 'rank') x.crewWins++; }
      if (r.mode === 'rank' && (r.order || [])[1] === p && (r.order || []).length > 2) x.seconds++;
    }
  }

  // per night: totals, catch-up ("rain check") for anyone who missed it, MVPs
  const nightInfo = nights.map((n, i) => {
    const present = Object.values(P).filter(x => n in x.nightPts);
    const low = present.length ? Math.min(...present.map(x => x.nightPts[n])) : 0;
    const high = present.length ? Math.max(...present.map(x => x.nightPts[n])) : 0;
    const mvps = present.filter(x => x.nightPts[n] === high && high > 0).map(x => x.pid);
    const lows = present.length > 1 ? present.filter(x => x.nightPts[n] === low && low < high).map(x => x.pid) : [];
    const missed = active.filter(p => P[p] && !(n in P[p].nightPts));
    return { key: n, num: i + 1, finale: n === finaleKey, low, high, mvps, lows, missed, results: results.filter(r => r.night === n) };
  });
  for (const ni of nightInfo) {
    // Rain check only for nights that are over (or tonight once someone else has scored), so it never moves mid-game for the absent.
    for (const p of ni.missed) { P[p].rain += ni.low; }
  }
  for (const x of Object.values(P)) x.pts = Object.values(x.nightPts).reduce((a, b) => a + b, 0) + x.rain;

  // badges
  const crownBy = {};
  for (const g of GAMES) {
    let best = 0, who = [];
    for (const x of Object.values(P)) { const w = x.gameWins[g.g] || 0; if (w > best) { best = w; who = [x.pid]; } else if (w === best && w) who.push(x.pid); }
    if (best >= 2 && who.length === 1) { crownBy[g.g] = who[0]; P[who[0]].badges.push({ k: 'crown', g: g.g }); }
  }
  for (const ni of nightInfo) for (const p of ni.mvps) P[p].badges.push({ k: 'mvp', night: ni.num });
  for (const x of Object.values(P)) {
    // hot streak: 3 wins in a row among games this player played on one night
    for (const n of nights) {
      let run = 0, got = false;
      for (const r of results) if (r.night === n && (r.played || []).includes(x.pid)) { run = isWinner(r, x.pid) ? run + 1 : 0; if (run >= 3) got = true; }
      if (got) { x.badges.push({ k: 'streak' }); break; }
    }
    if (x.games.size >= 6) x.badges.push({ k: 'explorer' });
    if (x.crewWins >= 3) x.badges.push({ k: 'crew' });
    if (nights.length >= 3 && nights.every(n => n in x.nightPts)) x.badges.push({ k: 'ironman' });
    const lowAt = nightInfo.findIndex(ni => ni.lows.includes(x.pid));
    if (lowAt >= 0 && nightInfo.slice(lowAt + 1).some(ni => ni.mvps.includes(x.pid))) x.badges.push({ k: 'comeback' });
    if (x.seconds >= 3) x.badges.push({ k: 'silver' });
    x.rim = (RIMS.find(([n]) => x.pts >= n) || [0, ''])[1];
  }

  // head to head in ranked games: h2h[a][b] = times a finished ahead of b
  const h2h = {};
  for (const r of results) if (r.mode === 'rank') {
    const o = r.order || [];
    for (let i = 0; i < o.length; i++) for (let j = i + 1; j < o.length; j++) {
      ((h2h[o[i]] ||= {})[o[j]] ||= 0); h2h[o[i]][o[j]]++;
    }
  }
  for (const x of Object.values(P)) {
    let nem = null, vic = null;
    for (const y of Object.keys(P)) if (y !== x.pid) {
      const won = (h2h[x.pid] || {})[y] || 0, lost = (h2h[y] || {})[x.pid] || 0;
      if (lost > won && (!nem || lost - won > nem.d)) nem = { pid: y, won, lost, d: lost - won };
      if (won > lost && (!vic || won - lost > vic.d)) vic = { pid: y, won, lost, d: won - lost };
    }
    x.nemesis = nem; x.victim = vic;
  }

  // trophies from past seasons
  const hall = Object.entries(data.hall || {}).map(([id, h]) => ({ id, ...h })).sort((a, b) => (a.ended || 0) - (b.ended || 0));
  for (const h of hall) { const c = (h.rows || [])[0]; if (c && P[c.pid]) P[c.pid].titles = (P[c.pid].titles || 0) + 1; }

  const standings = Object.values(P).filter(x => x.played || active.includes(x.pid))
    .sort((a, b) => b.pts - a.pts || b.wins - a.wins || a.name.localeCompare(b.name));
  const over = nights.length >= len && !nights.includes(today) || nights.length > len;
  return { cur, sid, len, players, results, nights, nightInfo, todayIdx, today, finaleTonight: todayIdx === len, over, finaleDone: !!finaleKey,
    standings, P, h2h, crownBy, hall };
}
