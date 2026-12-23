// Wildcrown: every number in the game lives here. The sim, the bots, the menus and the tech tree screen all read it.
// Costs: f food, w wood, g gold, s stone. Times in seconds. Distances in tiles. rate = seconds between hits.
export const TPS = 10;               // sim steps per second
export const TURN = 2;               // sim steps per network turn
export const AGES = ['', 'Dark Age', 'Medieval Age', 'Imperial Age'];
export const RES = ['f', 'w', 'g', 's'];
export const RESN = { f: 'food', w: 'wood', g: 'gold', s: 'stone' };
export const GATHER = { berry: .95, farm: .68, w: .82, g: .76, s: .74 };
export const CARRY = 12;
export const START = { f: 300, w: 300, g: 150, s: 150 };
export const SITE_GOLD = .7;         // gold per second for each Crown Stone held
export const MONUMENT_SECS = 180;

/* ---------- units ---------- */
// cls: classes used for bonus damage and upgrades. bon: extra damage against a class.
export const UNITS = {
  vil:    { n: 'Villager', cost: { f: 50 }, time: 11, hp: 32, atk: 3, ma: 0, pa: 0, rng: 0, rate: 1.8, spd: 1.95, sight: 7, r: .28, cls: ['vil'], at: 'hall', age: 1, tip: 'Gathers, builds and repairs' },
  militia:{ n: 'Militia', cost: { f: 50, g: 15 }, time: 13, hp: 48, atk: 6, ma: 0, pa: 1, rng: 0, rate: 1.7, spd: 1.95, sight: 7, r: .3, cls: ['inf'], at: 'barracks', age: 1, bon: { bld: 3, spear: 3 }, up: ['Man-at-Arms', 'Champion'], tip: 'Solid fighter. Beats spears' },
  spear:  { n: 'Spearman', cost: { f: 35, w: 25 }, time: 12, hp: 45, atk: 3, ma: 0, pa: 0, rng: 0, rate: 2, spd: 2, sight: 7, r: .3, cls: ['inf', 'spear'], at: 'barracks', age: 1, bon: { cav: 13, big: 14 }, up: ['Pikeman', 'Halberdier'], tip: 'Cheap. Destroys cavalry' },
  archer: { n: 'Archer', cost: { w: 30, g: 40 }, time: 15, hp: 32, atk: 5, ma: 0, pa: 0, rng: 5.5, rate: 2, spd: 1.95, sight: 8, r: .28, cls: ['arc'], at: 'range', age: 2, p: 1, bon: { spear: 2 }, up: ['Longbowman'], tip: 'Kills infantry from afar' },
  skirm:  { n: 'Javelineer', cost: { f: 25, w: 35 }, time: 13, hp: 36, atk: 3, ma: 0, pa: 4, rng: 5, rate: 2.2, spd: 2, sight: 8, r: .28, cls: ['skir'], at: 'range', age: 2, p: 1, bon: { arc: 6, spear: 2 }, up: ['Elite Javelineer'], tip: 'Cheap. Beats archers' },
  gunner: { n: 'Hand Gunner', cost: { f: 45, g: 55 }, time: 18, hp: 42, atk: 16, ma: 1, pa: 0, rng: 6, rate: 3.2, spd: 1.9, sight: 8, r: .28, cls: ['arc'], at: 'range', age: 3, p: 1, need: 'powder', shot: 'bullet', bon: { inf: 7 }, tip: 'Slow, huge shots' },
  scout:  { n: 'Scout', cost: { f: 75 }, time: 15, hp: 58, atk: 4, ma: 0, pa: 2, rng: 0, rate: 1.8, spd: 3.3, sight: 11, r: .42, cls: ['cav', 'light'], at: 'stable', age: 2, bon: { arc: 3, skir: 2, priest: 8, sie: 5 }, up: ['Raider'], tip: 'Fastest. Great at hunting archers and siege' },
  knight: { n: 'Knight', cost: { f: 60, g: 75 }, time: 20, hp: 105, atk: 10, ma: 2, pa: 2, rng: 0, rate: 1.8, spd: 2.85, sight: 7, r: .45, cls: ['cav'], at: 'stable', age: 2, bon: { sie: 5 }, up: ['Paladin'], tip: 'Heavy hitter. Fears spears' },
  harcher:{ n: 'Horse Archer', cost: { w: 45, g: 65 }, time: 21, hp: 62, atk: 6, ma: 0, pa: 1, rng: 4.6, rate: 2, spd: 3, sight: 8, r: .42, cls: ['cav', 'arc'], at: 'range', age: 3, p: 1, tip: 'Fast archer for hit and run' },
  priest: { n: 'Priest', cost: { g: 100 }, time: 24, hp: 34, atk: 0, ma: 0, pa: 0, rng: 6, rate: 1, spd: 1.8, sight: 9, r: .28, cls: ['priest'], at: 'church', age: 2, tip: 'Heals friends. Right-click an enemy to convert it' },
  ram:    { n: 'Ram', cost: { w: 150, g: 50 }, time: 25, hp: 190, atk: 4, ma: 0, pa: 60, rng: 0, rate: 3.4, spd: 1.35, sight: 5, r: .6, cls: ['sie'], at: 'siege', age: 2, bon: { bld: 110 }, up: ['Iron Ram'], tip: 'Breaks buildings. Shrugs off arrows' },
  cata:   { n: 'Catapult', cost: { w: 160, g: 110 }, time: 32, hp: 60, atk: 36, ma: 0, pa: 6, rng: 8.5, min: 2.5, rate: 4.8, spd: 1.35, sight: 9, r: .6, cls: ['sie'], at: 'siege', age: 2, area: 1.2, shot: 'rock', bon: { bld: 30 }, up: ['Onager'], tip: 'Flattens crowds' },
  balli:  { n: 'Ballista', cost: { w: 75, g: 75 }, time: 23, hp: 50, atk: 13, ma: 0, pa: 6, rng: 7, rate: 3, spd: 1.5, sight: 9, r: .5, cls: ['sie'], at: 'siege', age: 2, p: 1, area: .8, shot: 'bolt', bon: { bld: 6, big: 12 }, up: ['Heavy Ballista'], tip: 'Bolts skewer groups of infantry' },
  bombard:{ n: 'Bombard', cost: { w: 200, g: 220 }, time: 40, hp: 85, atk: 38, ma: 2, pa: 6, rng: 11, min: 3, rate: 6, spd: 1.2, sight: 12, r: .6, cls: ['sie'], at: 'siege', age: 3, area: .9, shot: 'ball', need: 'powder', bon: { bld: 130 }, tip: 'Cannon. Outranges castles' },
  treb:   { n: 'Trebuchet', cost: { w: 200, g: 180 }, time: 42, hp: 130, atk: 20, ma: 1, pa: 10, rng: 14, min: 4, rate: 8, spd: .95, sight: 14, r: .7, cls: ['sie'], at: 'castle', age: 3, area: 1, shot: 'rock', bon: { bld: 230 }, tip: 'Longest range in the game' },
  merc:   { n: 'Sellsword', cost: { g: 110 }, time: 4, hp: 95, atk: 12, ma: 2, pa: 2, rng: 0, rate: 1.7, spd: 2.1, sight: 7, r: .32, cls: ['inf', 'merc'], at: 'guild', age: 3, bon: { bld: 4 }, tip: 'Pure gold, ready almost at once' },
  mercx:  { n: 'Black Crossbow', cost: { g: 120 }, time: 4, hp: 50, atk: 10, ma: 1, pa: 1, rng: 6.5, rate: 2.2, spd: 2, sight: 8, r: .3, cls: ['arc', 'merc'], at: 'guild', age: 3, p: 1, tip: 'Pure gold, ready almost at once' },
  /* one special unit for each faction, from the Castle */
  conroi: { n: 'Conroi Lancer', cost: { f: 75, g: 80 }, time: 17, hp: 125, atk: 11, ma: 2, pa: 3, rng: 0, rate: 1.9, spd: 2.95, sight: 7, r: .45, cls: ['cav', 'uu'], at: 'castle', age: 3, charge: 26, tip: 'First hit after a run lands for +26' },
  oath:   { n: 'Oathsworn', cost: { f: 70, g: 25 }, time: 12, hp: 60, atk: 9, ma: 0, pa: 3, rng: 0, rate: 1.6, spd: 2.2, sight: 7, r: .3, cls: ['inf', 'uu'], at: 'castle', age: 3, pair: 1, bon: { bld: 4 }, tip: 'Two for the price of one' },
  chariot:{ n: 'War Chariot', cost: { w: 70, g: 60 }, time: 15, hp: 92, atk: 9, ma: 1, pa: 2, rng: 3.6, rate: 1.5, spd: 3.1, sight: 8, r: .55, cls: ['cav', 'uu'], at: 'castle', age: 3, p: 1, shot: 'jav', mob: 1, tip: 'Throws javelins without stopping' },
  eleph:  { n: 'War Elephant', cost: { f: 170, g: 85 }, time: 26, hp: 360, atk: 18, ma: 1, pa: 3, rng: 0, rate: 2.2, spd: 1.75, sight: 7, r: .75, cls: ['cav', 'big', 'uu'], at: 'castle', age: 3, area: 1.1, bon: { bld: 18 }, tip: 'Tramples everything around it' },
  mace:   { n: 'Star-Mace Guard', cost: { f: 65, g: 45 }, time: 13, hp: 92, atk: 11, ma: 3, pa: 3, rng: 0, rate: 1.9, spd: 2.15, sight: 7, r: .3, cls: ['inf', 'uu'], at: 'castle', age: 3, stun: 6, bon: { cav: 10, sie: 10 }, tip: 'Blows slow whatever they hit' },
  ulf:    { n: 'Wolfcoat', cost: { f: 70, g: 40 }, time: 12, hp: 88, atk: 12, ma: 1, pa: 1, rng: 0, rate: 1.7, spd: 2.35, sight: 7, r: .32, cls: ['inf', 'uu'], at: 'castle', age: 3, rage: 1, regen: .8, tip: 'Attacks faster the more hurt it is' },
  siphon: { n: 'Fire Siphoneer', cost: { f: 60, g: 65 }, time: 15, hp: 78, atk: 10, ma: 1, pa: 3, rng: 2.6, rate: 1.1, spd: 1.95, sight: 7, r: .32, cls: ['inf', 'uu'], at: 'castle', age: 3, area: 1.1, shot: 'flame', bon: { bld: 5, sie: 6 }, tip: 'Sprays liquid fire over a crowd' },
  keshik: { n: 'Keshik', cost: { w: 60, g: 70 }, time: 16, hp: 78, atk: 8, ma: 1, pa: 1, rng: 5, rate: 1.7, spd: 3.2, sight: 9, r: .42, cls: ['cav', 'arc', 'uu'], at: 'castle', age: 3, p: 1, mob: 1, tip: 'Shoots at full gallop' },
  gendarme: { n: 'Gendarme', cost: { f: 85, g: 95 }, time: 20, hp: 155, atk: 13, ma: 5, pa: 4, rng: 0, rate: 2, spd: 2.6, sight: 7, r: 0.46, cls: ['cav', 'uu'], at: 'castle', age: 3, tip: 'Plate from nose to hoof. Blades barely scratch it' },
  billman: { n: 'Billman', cost: { f: 60, g: 35 }, time: 12, hp: 78, atk: 10, ma: 2, pa: 1, rng: 0, rate: 1.9, spd: 2.05, sight: 7, r: 0.3, cls: ['inf', 'uu'], at: 'castle', age: 3, bon: { cav: 20, big: 20 }, area: .8, tip: 'Hooks riders out of the saddle, several at a time' },
  zwei: { n: 'Greatsword', cost: { f: 75, g: 50 }, time: 14, hp: 100, atk: 14, ma: 3, pa: 2, rng: 0, rate: 2.1, spd: 1.95, sight: 7, r: 0.32, cls: ['inf', 'uu'], at: 'castle', age: 3, area: 1.3, tip: 'One swing hits everyone in front' },
  druzh: { n: 'Druzhina', cost: { f: 80, g: 70 }, time: 16, hp: 130, atk: 11, ma: 2, pa: 3, rng: 0, rate: 1.8, spd: 2.9, sight: 7, r: 0.45, cls: ['cav', 'uu'], at: 'castle', age: 3, regen: 1, tip: 'Household rider who shrugs off wounds and heals on the move' },
  raider: { n: 'Steppe Raider', cost: { f: 70, g: 45 }, time: 12, hp: 88, atk: 10, ma: 0, pa: 2, rng: 0, rate: 1.6, spd: 3.5, sight: 9, r: 0.42, cls: ['cav', 'light', 'uu'], at: 'castle', age: 3, bon: { bld: 24, vil: 8, sie: 10 }, tip: 'Fast, with a torch for every roof' },
  faris: { n: 'Faris', cost: { f: 65, g: 75 }, time: 15, hp: 112, atk: 12, ma: 1, pa: 2, rng: 0, rate: 1.5, spd: 3.1, sight: 8, r: 0.43, cls: ['cav', 'uu'], at: 'castle', age: 3, bon: { cav: 7 }, tip: 'Curved sword, quick cuts. Hunts other riders' },
  sipahi: { n: 'Sipahi', cost: { w: 60, g: 75 }, time: 17, hp: 98, atk: 9, ma: 2, pa: 5, rng: 4.2, rate: 1.9, spd: 2.9, sight: 8, r: 0.44, cls: ['cav', 'arc', 'uu'], at: 'castle', age: 3, p: 1, tip: 'Armored bow rider. Arrows bounce off' },
  camel: { n: 'Camel Corps', cost: { f: 75, g: 55 }, time: 14, hp: 122, atk: 9, ma: 0, pa: 2, rng: 0, rate: 1.8, spd: 3, sight: 8, r: 0.45, cls: ['cav', 'uu'], at: 'castle', age: 3, bon: { cav: 15 }, tip: 'Horses hate camels. Wrecks cavalry' },
  venom: { n: 'Poison Archer', cost: { w: 45, g: 55 }, time: 13, hp: 46, atk: 5, ma: 0, pa: 1, rng: 6, rate: 1.8, spd: 2.1, sight: 8, r: 0.28, cls: ['arc', 'uu'], at: 'castle', age: 3, p: 1, venom: 1, tip: 'Poison keeps working for 6 seconds' },
  shotel: { n: 'Sickle Guard', cost: { f: 60, g: 40 }, time: 10, hp: 66, atk: 13, ma: 0, pa: 1, rng: 0, rate: 1.6, spd: 2.3, sight: 7, r: 0.3, cls: ['inf', 'uu'], at: 'castle', age: 3, pierce: 1, tip: 'A curved blade that reaches around all armor' },
  chakram: { n: 'Chakram Thrower', cost: { f: 50, g: 55 }, time: 13, hp: 60, atk: 7, ma: 0, pa: 1, rng: 4.8, rate: 1.9, spd: 2.15, sight: 8, r: 0.3, cls: ['inf', 'uu'], at: 'castle', age: 3, p: 1, shot: 'disc', hops: 2, tip: 'The steel ring skips on to two more enemies' },
  lance: { n: 'Fire Lancer', cost: { f: 60, g: 50 }, time: 13, hp: 80, atk: 9, ma: 1, pa: 2, rng: 0, rate: 1.8, spd: 2.1, sight: 7, r: 0.3, cls: ['inf', 'uu'], at: 'castle', age: 3, charge: 30, area: .9, bon: { cav: 8 }, tip: 'The gunpowder tube goes off on the first hit after a run' },
  kensei: { n: 'Blade Master', cost: { f: 75, g: 55 }, time: 14, hp: 86, atk: 13, ma: 2, pa: 2, rng: 0, rate: 1.15, spd: 2.15, sight: 7, r: 0.3, cls: ['inf', 'uu'], at: 'castle', age: 3, bon: { uu: 6 }, tip: 'Fastest sword in the game. Hunts special soldiers' },
  hwacha: { n: 'Hwacha', cost: { w: 110, g: 95 }, time: 22, hp: 72, atk: 10, ma: 0, pa: 5, rng: 7.5, rate: 4.2, spd: 1.5, sight: 9, r: 0.55, cls: ['sie', 'uu'], at: 'castle', age: 3, min: 2, p: 1, area: 2.1, shot: 'rocket', bon: { inf: 5 }, tip: 'A cart that fires a whole rack of rocket arrows' },
  captor: { n: 'War Captor', cost: { f: 65, g: 35 }, time: 11, hp: 80, atk: 11, ma: 1, pa: 2, rng: 0, rate: 1.7, spd: 2.3, sight: 7, r: 0.3, cls: ['inf', 'uu'], at: 'castle', age: 3, bounty: 20, tip: 'Takes captives. Every kill pays 20 gold' },
  hornet: { n: 'Hornet Thrower', cost: { f: 45, w: 50 }, time: 13, hp: 54, atk: 8, ma: 0, pa: 2, rng: 5, rate: 2.2, spd: 2.2, sight: 8, r: 0.28, cls: ['arc', 'uu'], at: 'castle', age: 3, p: 1, area: 1, shot: 'hive', stun: 1, tip: 'Throws hornet nests that sting a crowd and slow it' },
  /* creatures that only exist because of a Wild Decree */
  boom:   { n: 'Boomsheep', cost: {}, time: 0, hp: 40, atk: 46, ma: 0, pa: 2, rng: 0, rate: 1, spd: 2.7, sight: 6, r: .3, cls: ['wild'], pop: 0, area: 1.9, boom: 1, bon: { bld: 95 }, tip: 'Explodes on contact' },
  cluck:  { n: 'The Chicken', cost: {}, time: 0, hp: 480, atk: 15, ma: 1, pa: 2, rng: 0, rate: 1.4, spd: 2.5, sight: 9, r: .8, cls: ['wild', 'big'], pop: 0, area: 1, regen: 1.2, bon: { bld: 10 }, tip: 'Lays 25 gold every 20 seconds. Hatches again 2 minutes after it falls' },
  bear:   { n: 'War Bear', cost: { f: 90, g: 20 }, time: 15, hp: 110, atk: 9, ma: 1, pa: 1, rng: 0, rate: 1.7, spd: 2.35, sight: 7, r: .5, cls: ['wild'], at: 'hall', age: 1, dec: 'bears', tip: 'A bear. It is on your side' },
  skel:   { n: 'Risen Skeleton', cost: {}, time: 0, hp: 38, atk: 6, ma: 0, pa: 3, rng: 0, rate: 1.7, spd: 1.9, sight: 7, r: .28, cls: ['inf', 'wild'], pop: 0, tip: 'Crumbles after 45 seconds' },
  walker: { n: 'Walking Town Hall', over: 1, cost: {}, time: 0, hp: 2200, atk: 26, ma: 3, pa: 9, rng: 0, rate: 2.4, spd: 1.05, sight: 9, r: 1.7, cls: ['bld', 'wild'], pop: 0, area: 1.6, tip: 'Stomps. Press Settle to sit back down' },
  dragon: { n: 'Dragon', cost: {}, time: 0, hp: 700, atk: 22, ma: 3, pa: 3, rng: 3.4, rate: 1.5, spd: 3, sight: 11, r: .9, cls: ['wild', 'big'], pop: 0, area: 1.6, shot: 'flame', fly: 1, bon: { bld: 26 }, tip: 'Flies over everything. Hatches again 2 minutes after it falls' },
  colossus:{ n: 'Stone Colossus', cost: {}, time: 0, hp: 1900, atk: 36, ma: 4, pa: 6, rng: 0, rate: 2.6, spd: 1.35, sight: 9, r: 1.1, cls: ['wild', 'big'], pop: 0, area: 1.8, over: 1, bon: { bld: 90 }, tip: 'Steps right over walls. Rises again 2.5 minutes after it falls' },
};
for (const k in UNITS) { const u = UNITS[k]; u.k = k; if (u.pop == null) u.pop = 1; u.bon ||= {}; }

/* ---------- buildings: the shops ---------- */
export const BLDS = {
  hall:    { n: 'Town Hall', cost: { w: 350, s: 150 }, time: 70, hp: 2200, size: 4, age: 2, ma: 3, pa: 9, drop: 'fwgs', pop: 10, atk: 6, rng: 7, rate: 2, arrows: 2, sight: 9, tip: 'Trains villagers, starts new ages' },
  house:   { n: 'House', cost: { w: 30 }, time: 12, hp: 420, size: 2, age: 1, ma: 1, pa: 7, pop: 8, tip: 'Room for 8 more people' },
  granary: { n: 'Granary', cost: { w: 80 }, time: 16, hp: 600, size: 2, age: 1, ma: 1, pa: 7, drop: 'f', tip: 'Drop-off for food. Farm upgrades' },
  wood:    { n: 'Woodyard', cost: { w: 80 }, time: 16, hp: 600, size: 2, age: 1, ma: 1, pa: 7, drop: 'w', tip: 'Drop-off for wood. Axe upgrades' },
  mine:    { n: 'Mine Camp', cost: { w: 80 }, time: 16, hp: 600, size: 2, age: 1, ma: 1, pa: 7, drop: 'gs', tip: 'Drop-off for gold and stone. Mining upgrades' },
  farm:    { n: 'Farm', cost: { w: 65 }, time: 8, hp: 160, size: 3, age: 1, ma: 0, pa: 4, flat: 1, need: 'granary|hall', tip: 'Endless food for one villager' },
  barracks:{ n: 'Barracks', cost: { w: 150 }, time: 26, hp: 1100, size: 3, age: 1, ma: 1, pa: 8, mil: 1, tip: 'Infantry' },
  pal:     { n: 'Palisade', cost: { w: 4 }, time: 4, hp: 220, size: 1, age: 1, ma: 1, pa: 6, wall: 1, tip: 'Cheap wooden wall. Drag to draw it' },
  range:   { n: 'Archery Range', cost: { w: 160 }, time: 28, hp: 1100, size: 3, age: 2, ma: 1, pa: 8, mil: 1, need: 'barracks', tip: 'Archers and javelins' },
  stable:  { n: 'Stable', cost: { w: 160 }, time: 28, hp: 1100, size: 3, age: 2, ma: 1, pa: 8, mil: 1, need: 'barracks', tip: 'Cavalry' },
  smith:   { n: 'Blacksmith', cost: { w: 150 }, time: 26, hp: 1100, size: 3, age: 2, ma: 1, pa: 8, tip: 'Weapons and armour for everyone' },
  market:  { n: 'Market', cost: { w: 150 }, time: 26, hp: 900, size: 3, age: 2, ma: 1, pa: 8, tip: 'Swap resources. Money upgrades' },
  church:  { n: 'Church', cost: { w: 120, s: 60 }, time: 30, hp: 1200, size: 3, age: 2, ma: 1, pa: 8, tip: 'Priests heal friends and convert enemies' },
  siege:   { n: 'Siege Workshop', cost: { w: 200 }, time: 34, hp: 1100, size: 3, age: 2, ma: 1, pa: 8, mil: 1, need: 'smith', tip: 'Rams, catapults and ballistas' },
  bazaar:  { n: 'Wild Bazaar', cost: { w: 120 }, time: 22, hp: 900, size: 3, age: 1, ma: 1, pa: 8, tip: 'Sells Wild Decrees. Each one you own makes the next dearer' },
  tower:   { n: 'Watchtower', cost: { w: 40, s: 110 }, time: 30, hp: 900, size: 1, age: 2, ma: 2, pa: 10, atk: 6, rng: 7.5, rate: 1.8, arrows: 1, sight: 10, tip: 'Shoots anyone nearby' },
  wall:    { n: 'Stone Wall', cost: { s: 6 }, time: 7, hp: 900, size: 1, age: 2, ma: 6, pa: 12, wall: 1, tip: 'Drag to draw it' },
  gate:    { n: 'Gate', cost: { s: 25, w: 10 }, time: 12, hp: 900, size: 1, age: 1, ma: 5, pa: 12, wall: 1, gate: 1, tip: 'Opens for you and your allies only. Can replace a wall piece' },
  castle:  { n: 'Castle', cost: { s: 500, w: 100 }, time: 100, hp: 4200, size: 4, age: 3, ma: 6, pa: 11, atk: 9, rng: 8.5, rate: 1.8, arrows: 4, sight: 11, mil: 1, tip: 'Your faction\'s special unit, trebuchets, and a lot of arrows' },
  univ:    { n: 'University', cost: { w: 200, g: 60 }, time: 34, hp: 1100, size: 3, age: 3, ma: 1, pa: 8, tip: 'Gunpowder, masonry and clever ideas' },
  guild:   { n: 'Guild Hall', cost: { w: 200, g: 100 }, time: 34, hp: 1100, size: 3, age: 3, ma: 1, pa: 8, tip: 'Hire mercenaries, run a bank' },
  monument:{ n: 'Monument', cost: { f: 1000, w: 1000, g: 1000, s: 1000 }, time: 220, hp: 4500, size: 4, age: 3, ma: 3, pa: 10, sight: 9, tip: 'Protect it for 3 minutes and you win' },
};
for (const k in BLDS) { BLDS[k].k = k; BLDS[k].sight ||= 6; }
export const BUILD_MENU = ['house', 'granary', 'wood', 'mine', 'farm', 'barracks', 'pal', 'gate', 'range', 'stable', 'smith', 'market', 'church', 'siege', 'tower', 'wall', 'hall', 'castle', 'univ', 'guild', 'monument', 'bazaar'];

/* ---------- upgrades ---------- */
// fx entries: [selector, stat, 'add'|'mul', value]. Selector = unit key, class, 'mil' (all soldiers), 'all', 'bld' or 'tow' (things that shoot).
// eco entries change player numbers: food, farm, w, g, s, carry, build, train, bank (gold per second), fee, heal, conv.
export const TECHS = {
  age2:    { n: 'Medieval Age', at: 'hall', age: 1, cost: { f: 500 }, time: 40, ico: 'castle', tip: 'New shops, and a Wild Decree' },
  age3:    { n: 'Imperial Age', at: 'hall', age: 2, cost: { f: 900, g: 600 }, time: 60, ico: 'imperial-crown', tip: 'New shops, and a Wild Decree' },
  cloak:   { n: 'Thick Cloaks', at: 'hall', age: 1, cost: { g: 50 }, time: 18, ico: 'cloak', fx: [['vil', 'hp', 'add', 18], ['vil', 'pa', 'add', 2]], tip: 'Villagers are tougher' },
  barrow:  { n: 'Wheelbarrows', at: 'hall', age: 2, cost: { f: 150, w: 60 }, time: 35, ico: 'wheelbarrow', eco: { carry: .4 }, fx: [['vil', 'spd', 'mul', 1.1]], tip: 'Villagers carry more, walk faster' },
  carts:   { n: 'Ox Carts', at: 'hall', age: 3, req: 'barrow', cost: { f: 300, w: 200 }, time: 45, ico: 'old-wagon', eco: { carry: .5 }, fx: [['vil', 'spd', 'mul', 1.1]], tip: 'Villagers carry even more' },
  plow:    { n: 'Heavy Plow', at: 'granary', age: 1, cost: { f: 60, w: 70 }, time: 18, ico: 'plow', eco: { farm: .18 }, tip: 'Farms +18%' },
  rotate:  { n: 'Crop Rotation', at: 'granary', age: 2, req: 'plow', cost: { f: 150, w: 150 }, time: 30, ico: 'wheat', eco: { farm: .18 }, tip: 'Farms +18%' },
  irrig:   { n: 'Irrigation', at: 'granary', age: 3, req: 'rotate', cost: { f: 250, w: 250 }, time: 40, ico: 'water-mill', eco: { farm: .2 }, tip: 'Farms +20%' },
  axes:    { n: 'Iron Axes', at: 'wood', age: 1, cost: { f: 100, w: 50 }, time: 18, ico: 'wood-axe', eco: { w: .2 }, tip: 'Wood +20%' },
  saw:     { n: 'Two-Man Saw', at: 'wood', age: 2, req: 'axes', cost: { f: 150, w: 100 }, time: 30, ico: 'crosscut-saw', eco: { w: .2 }, tip: 'Wood +20%' },
  mill:    { n: 'Sawmill', at: 'wood', age: 3, req: 'saw', cost: { f: 300, w: 200 }, time: 40, ico: 'circular-sawblade', eco: { w: .2 }, tip: 'Wood +20%' },
  picks:   { n: 'Steel Picks', at: 'mine', age: 1, cost: { f: 80, w: 70 }, time: 18, ico: 'war-pick', eco: { g: .18, s: .18 }, tip: 'Gold and stone +18%' },
  shaft:   { n: 'Shaft Mining', at: 'mine', age: 2, req: 'picks', cost: { f: 200, w: 125 }, time: 32, ico: 'mine-wagon', eco: { g: .2, s: .2 }, tip: 'Gold and stone +20%' },
  deep:    { n: 'Deep Shafts', at: 'mine', age: 3, req: 'shaft', cost: { f: 300, w: 200 }, time: 40, ico: 'gold-mine', eco: { g: .2, s: .2 }, tip: 'Gold and stone +20%' },
  militia2:{ n: 'Men-at-Arms', at: 'barracks', age: 2, cost: { f: 120, g: 50 }, time: 25, up: 'militia', ico: 'broadsword', fx: [['militia', 'hp', 'add', 14], ['militia', 'atk', 'add', 2], ['militia', 'ma', 'add', 1]], tip: 'Militia become Men-at-Arms' },
  militia3:{ n: 'Champions', at: 'barracks', age: 3, req: 'militia2', cost: { f: 450, g: 250 }, time: 45, up: 'militia', ico: 'crossed-swords', fx: [['militia', 'hp', 'add', 20], ['militia', 'atk', 'add', 4], ['militia', 'ma', 'add', 1], ['militia', 'pa', 'add', 1]], tip: 'Men-at-Arms become Champions' },
  spear2:  { n: 'Pikemen', at: 'barracks', age: 2, cost: { f: 150, g: 60 }, time: 25, up: 'spear', ico: 'spears', fx: [['spear!', 'hp', 'add', 10], ['spear!', 'atk', 'add', 1], ['spear!', 'cav', 'add', 7]], tip: 'Spearmen become Pikemen' },
  spear3:  { n: 'Halberdiers', at: 'barracks', age: 3, req: 'spear2', cost: { f: 300, g: 200 }, time: 40, up: 'spear', ico: 'halberd', fx: [['spear!', 'hp', 'add', 10], ['spear!', 'atk', 'add', 2], ['spear!', 'cav', 'add', 9]], tip: 'Pikemen become Halberdiers' },
  drill:   { n: 'Marching Drill', at: 'barracks', age: 2, cost: { f: 120, g: 40 }, time: 25, ico: 'boots', fx: [['inf', 'spd', 'mul', 1.12]], tip: 'Infantry +12% speed' },
  archer2: { n: 'Longbowmen', at: 'range', age: 3, cost: { f: 350, g: 250 }, time: 40, up: 'archer', ico: 'high-shot', fx: [['archer', 'hp', 'add', 10], ['archer', 'atk', 'add', 3], ['archer', 'rng', 'add', 1]], tip: 'Archers become Longbowmen' },
  skirm2:  { n: 'Elite Javelins', at: 'range', age: 3, cost: { f: 250, w: 150 }, time: 35, up: 'skirm', ico: 'thrown-spear', fx: [['skirm', 'hp', 'add', 12], ['skirm', 'atk', 'add', 2], ['skirm', 'pa', 'add', 1]], tip: 'Javelineers hit harder' },
  nock:    { n: 'Quick Nock', at: 'range', age: 2, cost: { f: 150, w: 100 }, time: 30, ico: 'fast-arrow', fx: [['arc', 'rate', 'mul', .87], ['skir', 'rate', 'mul', .87]], tip: 'Everyone shoots 15% faster' },
  scout2:  { n: 'Raiders', at: 'stable', age: 3, cost: { f: 300, g: 100 }, time: 35, up: 'scout', ico: 'sabers-choc', fx: [['scout', 'hp', 'add', 20], ['scout', 'atk', 'add', 4], ['scout', 'vil', 'add', 5]], tip: 'Scouts become Raiders, deadly to villagers' },
  knight2: { n: 'Paladins', at: 'stable', age: 3, cost: { f: 700, g: 450 }, time: 60, up: 'knight', ico: 'mounted-knight', fx: [['knight', 'hp', 'add', 45], ['knight', 'atk', 'add', 3], ['knight', 'ma', 'add', 1], ['knight', 'pa', 'add', 1]], tip: 'Knights become Paladins' },
  husband: { n: 'War Breeding', at: 'stable', age: 2, cost: { f: 200, g: 100 }, time: 30, ico: 'horseshoe', fx: [['cav', 'hp', 'add', 18], ['cav', 'spd', 'mul', 1.06]], tip: 'Mounts: more health, a bit faster' },
  mel1:    { n: 'Forged Blades', at: 'smith', age: 2, cost: { f: 150 }, time: 25, ico: 'anvil-impact', fx: [['melee', 'atk', 'add', 1]], tip: 'Melee +1 attack' },
  mel2:    { n: 'Folded Steel', at: 'smith', age: 3, req: 'mel1', cost: { f: 250, g: 180 }, time: 40, ico: 'shining-sword', fx: [['melee', 'atk', 'add', 2]], tip: 'Melee +2 attack' },
  shot1:   { n: 'Barbed Heads', at: 'smith', age: 2, cost: { f: 100, g: 60 }, time: 25, ico: 'barbed-arrow', fx: [['shoot', 'atk', 'add', 1], ['tow', 'atk', 'add', 1]], tip: 'Arrows and javelins +1 attack' },
  shot2:   { n: 'Bodkin Heads', at: 'smith', age: 3, req: 'shot1', cost: { f: 200, g: 200 }, time: 40, ico: 'broadhead-arrow', fx: [['shoot', 'atk', 'add', 1], ['shoot', 'rng', 'add', .5], ['tow', 'atk', 'add', 2]], tip: 'Arrows +1 attack, +range' },
  inf1:    { n: 'Chain Mail', at: 'smith', age: 2, cost: { f: 120, g: 30 }, time: 25, ico: 'chain-mail', fx: [['inf', 'ma', 'add', 1], ['inf', 'pa', 'add', 1]], tip: 'Infantry +1 armour' },
  inf2:    { n: 'Plate Mail', at: 'smith', age: 3, req: 'inf1', cost: { f: 250, g: 150 }, time: 40, ico: 'breastplate', fx: [['inf', 'ma', 'add', 1], ['inf', 'pa', 'add', 2]], tip: 'Infantry +1/+2 armour' },
  cav1:    { n: 'Horse Barding', at: 'smith', age: 2, cost: { f: 150, g: 60 }, time: 25, ico: 'horse-head', fx: [['cav', 'ma', 'add', 1], ['cav', 'pa', 'add', 1]], tip: 'Cavalry +1 armour' },
  cav2:    { n: 'Plate Barding', at: 'smith', age: 3, req: 'cav1', cost: { f: 300, g: 200 }, time: 40, ico: 'horse-head', fx: [['cav', 'ma', 'add', 1], ['cav', 'pa', 'add', 2]], tip: 'Cavalry +1/+2 armour' },
  gamb:    { n: 'Padded Coats', at: 'smith', age: 2, cost: { f: 100, g: 40 }, time: 25, ico: 'leather-armor', fx: [['arc', 'ma', 'add', 1], ['arc', 'pa', 'add', 1], ['skir', 'pa', 'add', 1], ['skir', 'ma', 'add', 1]], tip: 'Ranged units +1 armour' },
  coin:    { n: 'Royal Mint', at: 'market', age: 2, cost: { f: 200, w: 100 }, time: 35, ico: 'two-coins', eco: { bank: .8 }, tip: 'A steady trickle of gold' },
  guildfee:{ n: 'Merchant Charter', at: 'market', age: 2, cost: { f: 100, g: 100 }, time: 25, ico: 'scales', eco: { fee: -.15 }, tip: 'Better prices at the Market' },
  fervor:  { n: 'Fervor', at: 'church', age: 2, cost: { g: 140 }, time: 25, ico: 'prayer', eco: { conv: .35 }, fx: [['priest', 'spd', 'mul', 1.15]], tip: 'Priests convert and walk faster' },
  herbs:   { n: 'Healing Herbs', at: 'church', age: 2, cost: { g: 120 }, time: 25, ico: 'herbs-bundle', eco: { heal: 1 }, tip: 'Priests heal twice as fast' },
  relicb:  { n: 'Holy Banners', at: 'church', age: 3, cost: { f: 250, g: 250 }, time: 40, ico: 'flying-flag', fx: [['mil', 'hp', 'mul', 1.08]], tip: 'All soldiers +8% health' },
  siege2:  { n: 'Heavy Siege', at: 'siege', age: 3, cost: { f: 400, g: 300 }, time: 50, up: 'siege', ico: 'siege-ram', fx: [['ram', 'hp', 'add', 90], ['ram', 'bld', 'add', 50], ['cata', 'atk', 'add', 14], ['cata', 'hp', 'add', 20], ['balli', 'atk', 'add', 5], ['balli', 'hp', 'add', 20]], tip: 'Upgrades rams, catapults and ballistas' },
  greased: { n: 'Greased Axles', at: 'siege', age: 2, cost: { f: 120, w: 120 }, time: 25, ico: 'cartwheel', fx: [['sie', 'spd', 'mul', 1.2]], tip: 'Siege +20% speed' },
  mason:   { n: 'Masonry', at: 'univ', age: 3, cost: { w: 200, s: 150 }, time: 35, ico: 'brick-wall', fx: [['bld', 'hp', 'mul', 1.25], ['bld', 'ma', 'add', 2]], tip: 'Buildings +25% health' },
  powder:  { n: 'Black Powder', at: 'univ', age: 3, cost: { f: 300, g: 250 }, time: 45, ico: 'powder', tip: 'Unlocks Hand Gunners and Bombards' },
  ballis:  { n: 'Ballistics', at: 'univ', age: 3, cost: { w: 250, g: 200 }, time: 40, ico: 'targeting', fx: [['shoot', 'rate', 'mul', .92], ['sie', 'rate', 'mul', .88], ['tow', 'rng', 'add', 1]], tip: 'Everything that shoots, shoots better' },
  slits:   { n: 'Arrow Slits', at: 'univ', age: 3, cost: { w: 150, s: 150 }, time: 35, ico: 'guarded-tower', fx: [['tow', 'atk', 'add', 4]], tip: 'Towers and castles +4 attack' },
  crane:   { n: 'Treadmill Cranes', at: 'univ', age: 3, cost: { f: 200, w: 150 }, time: 30, ico: 'crane', eco: { build: .4 }, tip: 'Build 40% faster' },
  banking: { n: 'Banking', at: 'guild', age: 3, cost: { f: 300, g: 300 }, time: 40, ico: 'bank', eco: { bank: 1.8 }, tip: 'A strong trickle of gold' },
  contract:{ n: 'Long Contracts', at: 'guild', age: 3, cost: { g: 350 }, time: 35, ico: 'contract', fx: [['merc', 'hp', 'mul', 1.2], ['merc', 'atk', 'add', 2]], tip: 'Mercenaries hit harder, live longer' },
  conscr:  { n: 'Conscription', at: 'castle', age: 3, cost: { f: 300, g: 200 }, time: 40, ico: 'rally-the-troops', eco: { train: .4 }, tip: 'Soldiers train 40% faster' },
  elite:   { n: 'Royal Guard', at: 'castle', age: 3, cost: { f: 600, g: 450 }, time: 55, ico: 'crown', fx: [['uu', 'hp', 'mul', 1.25], ['uu', 'atk', 'add', 3], ['uu', 'ma', 'add', 1]], tip: 'Your special unit becomes elite' },
  /* one special upgrade for each faction */
  u_norman:{ n: 'Motte and Bailey', at: 'castle', age: 3, fac: 'norman', cost: { f: 300, s: 200 }, time: 40, ico: 'castle', fx: [['tow', 'hp', 'mul', 1.3], ['tow', 'rng', 'add', 1.5], ['tow', 'atk', 'add', 3]], tip: 'Towers and castles shoot further and harder' },
  u_goth:  { n: 'Great Migration', at: 'castle', age: 3, fac: 'goth', cost: { f: 500, g: 250 }, time: 40, ico: 'wooden-sign', eco: { itrain: 1 }, tip: 'Infantry trains twice as fast' },
  u_celt:  { n: 'Woad Frenzy', at: 'castle', age: 3, fac: 'celt', cost: { f: 350, g: 300 }, time: 40, ico: 'barbarian', fx: [['inf', 'rate', 'mul', .85], ['sie', 'hp', 'mul', 1.35]], tip: 'Infantry attack 18% faster, siege is tougher' },
  u_persia:{ n: 'Royal Road', at: 'castle', age: 3, fac: 'persia', cost: { f: 400, g: 250 }, time: 40, ico: 'road', eco: { bank: 1 }, fx: [['all', 'spd', 'mul', 1.1]], tip: 'Everyone +10% speed, plus a gold trickle' },
  u_inca:  { n: 'Terrace Kingdom', at: 'castle', age: 3, fac: 'inca', cost: { f: 300, s: 250 }, time: 40, ico: 'mayan-pyramid', eco: { farm: .25 }, fx: [['inf', 'pa', 'add', 2], ['bld', 'hp', 'mul', 1.15]], tip: 'Better farms, arrow-proof infantry' },
  u_norse: { n: 'Saga of Blood', at: 'castle', age: 3, fac: 'norse', cost: { f: 400, g: 300 }, time: 40, ico: 'drakkar', fx: [['inf', 'atk', 'add', 3], ['inf', 'bld', 'add', 4]], tip: 'Infantry +3 attack' },
  u_byz:   { n: 'Thousand-Year Walls', at: 'castle', age: 3, fac: 'byz', cost: { f: 300, s: 250 }, time: 40, ico: 'defensive-wall', eco: { bregen: 6 }, fx: [['bld', 'pa', 'add', 3], ['bld', 'hp', 'mul', 1.15]], tip: 'Your buildings repair themselves' },
  u_mongol:{ n: 'Sky of Arrows', at: 'castle', age: 3, fac: 'mongol', cost: { f: 350, g: 350 }, time: 40, ico: 'arrow-cluster', fx: [['arc', 'atk', 'add', 2], ['light', 'hp', 'mul', 1.3]], tip: 'Archers +2 attack, light cavalry +30% health' },
  u_frank: { n: 'Harvest Tithe', at: 'castle', age: 3, fac: 'frank', cost: { f: 350, g: 250 }, time: 40, ico: 'wheat', eco: { farm: .2 }, fx: [['cav', 'hp', 'mul', 1.12]], tip: 'Better farms, cavalry +12% health' },
  u_briton: { n: 'Village Butts', at: 'castle', age: 3, fac: 'briton', cost: { w: 350, g: 300 }, time: 40, ico: 'archery-target', fx: [['arc', 'rng', 'add', 1], ['arc', 'atk', 'add', 1]], tip: 'Archers +1 range and +1 attack' },
  u_teuton: { n: 'Iron Discipline', at: 'castle', age: 3, fac: 'teuton', cost: { f: 400, g: 300 }, time: 40, ico: 'gauntlet', fx: [['inf', 'ma', 'add', 2], ['cav', 'ma', 'add', 1], ['tow', 'arrows', 'add', 2]], tip: 'Tougher armor, castles and towers fire 2 more arrows' },
  u_rus: { n: 'Winter Muster', at: 'castle', age: 3, fac: 'rus', cost: { f: 400, w: 250 }, time: 40, ico: 'snowflake-1', eco: { train: .35 }, fx: [['inf', 'hp', 'mul', 1.1]], tip: 'Soldiers train 35% faster, infantry +10% health' },
  u_magyar: { n: 'Horse Tribute', at: 'castle', age: 3, fac: 'magyar', cost: { f: 350, g: 250 }, time: 40, ico: 'horseshoe', eco: { train: .2 }, fx: [['light', 'atk', 'add', 3], ['cav', 'spd', 'mul', 1.08]], tip: 'Cavalry +8% speed, light cavalry +3 attack' },
  u_saracen: { n: 'Counterweights', at: 'castle', age: 3, fac: 'saracen', cost: { w: 300, g: 300 }, time: 40, ico: 'crescent-blade', fx: [['sie', 'atk', 'mul', 1.2], ['cav', 'atk', 'add', 2]], tip: 'Cavalry +2 attack, siege +20% attack' },
  u_turk: { n: 'Great Foundry', at: 'castle', age: 3, fac: 'turk', cost: { f: 300, g: 350 }, time: 40, ico: 'cannon', fx: [['gunner', 'rng', 'add', 1.5], ['gunner', 'atk', 'add', 4], ['sie', 'hp', 'mul', 1.3]], tip: 'Gunners shoot further and harder, siege +30% health' },
  u_moor: { n: 'Caravan Roads', at: 'castle', age: 3, fac: 'moor', cost: { f: 300, g: 200 }, time: 40, ico: 'camel', eco: { bank: 2, carry: .3 }, tip: 'A steady stream of gold, villagers carry more' },
  u_mali: { n: 'Salt and Gold', at: 'castle', age: 3, fac: 'mali', cost: { f: 300, s: 200 }, time: 40, ico: 'gold-mine', eco: { g: .3, bank: 1 }, tip: 'Gold comes in 30% faster, plus a trickle' },
  u_ethiop: { n: 'Mountain Stronghold', at: 'castle', age: 3, fac: 'ethiop', cost: { f: 300, s: 250 }, time: 40, ico: 'mountaintop', fx: [['tow', 'hp', 'mul', 1.35], ['inf', 'spd', 'mul', 1.1], ['arc', 'atk', 'add', 1]], tip: 'Tougher castles, faster infantry, archers +1 attack' },
  u_india: { n: 'Temple Endowments', at: 'castle', age: 3, fac: 'india', cost: { f: 350, g: 250 }, time: 40, ico: 'lotus', eco: { f: .15, bank: 1 }, fx: [['all', 'hp', 'mul', 1.06]], tip: 'More food, a gold trickle, everyone +6% health' },
  u_china: { n: 'Movable Type', at: 'castle', age: 3, fac: 'china', cost: { f: 350, w: 250 }, time: 40, ico: 'scroll-unfurled', eco: { build: .3, f: .08, w: .08, g: .08, s: .08 }, fx: [['sie', 'rate', 'mul', .85]], tip: 'All gathering +8%, building +30%, faster siege' },
  u_japan: { n: 'Way of the Sword', at: 'castle', age: 3, fac: 'japan', cost: { f: 400, g: 300 }, time: 40, ico: 'katana', fx: [['inf', 'rate', 'mul', .88], ['inf', 'atk', 'add', 1]], tip: 'Infantry strike faster and harder' },
  u_korea: { n: 'Rocket Workshop', at: 'castle', age: 3, fac: 'korea', cost: { w: 350, g: 300 }, time: 40, ico: 'firework-rocket', fx: [['sie', 'rng', 'add', 1], ['tow', 'rng', 'add', 1], ['tow', 'atk', 'add', 3]], tip: 'Siege, towers and castles +1 range' },
  u_aztec: { n: 'War of Flowers', at: 'castle', age: 3, fac: 'aztec', cost: { f: 400, g: 250 }, time: 40, ico: 'flower-emblem', eco: { itrain: .4 }, fx: [['inf', 'atk', 'add', 3]], tip: 'Infantry +3 attack and quicker to train' },
  u_maya: { n: 'Star Calendar', at: 'castle', age: 3, fac: 'maya', cost: { f: 300, s: 200 }, time: 40, ico: 'star-formation', eco: { farm: .15, s: .2 }, fx: [['arc', 'hp', 'mul', 1.3]], tip: 'Archers +30% health, better farms' },
};
for (const k in TECHS) TECHS[k].k = k;

/* ---------- factions ---------- */
export const FACTIONS = {
  norman: { n: 'Normans', ico: 'mounted-knight', style: 'keep', uu: 'conroi', ut: 'u_norman', like: 'cav', fx: [['cav', 'hp', 'mul', 1.15]], eco: { f: .08 }, disc: { castle: .8, tower: .8, wall: .8 }, discU: { cav: .88 }, tips: ['Cavalry +15% health and 12% cheaper', 'Food +8%', 'Castles, towers and walls 20% cheaper'] },
  goth:   { n: 'Goths', ico: 'barbute', style: 'hall', uu: 'oath', ut: 'u_goth', like: 'inf', fx: [], eco: { itrain: .15 }, popMax: 15, discU: { inf: .87 }, tips: ['Infantry 13% cheaper and quicker to train', '+15 population limit'] },
  celt:   { n: 'Celts', ico: 'triquetra', style: 'round', uu: 'chariot', ut: 'u_celt', like: 'inf', fx: [['inf', 'spd', 'mul', 1.12], ['sie', 'rate', 'mul', .85]], eco: { w: .12 }, tips: ['Infantry +12% speed', 'Siege fires 18% faster', 'Wood +12%'] },
  persia: { n: 'Persians', ico: 'elephant-head', style: 'dome', uu: 'eleph', ut: 'u_persia', like: 'cav', fx: [['cav', 'atk', 'add', 1]], eco: { vtrain: .2 }, start: { f: 100, w: 100 }, discU: { cav: .92 }, tips: ['Town Halls work 20% faster', 'Cavalry +1 attack and 8% cheaper', 'Starts richer'] },
  inca:   { n: 'Inca', ico: 'aztec-calendar-sun', style: 'step', uu: 'mace', ut: 'u_inca', like: 'inf', fx: [], eco: { farm: .1 }, disc: { castle: .85, tower: .85, wall: .85, hall: .85, church: .85 }, names: { scout: 'Chasqui Runner', knight: 'Puma Warrior', harcher: 'Sling Runner', stable: 'Runner Lodge' }, foot: 1, tips: ['Farms +10%', 'Stone buildings 15% cheaper', 'Runs instead of rides'] },
  norse:  { n: 'Norse', ico: 'viking-helmet', style: 'long', uu: 'ulf', ut: 'u_norse', like: 'inf', fx: [['inf', 'hp', 'mul', 1.13]], eco: { plunder: 1 }, tips: ['Infantry +13% health', 'Destroying a building steals 60 gold'] },
  byz:    { n: 'Byzantines', ico: 'greek-temple', style: 'basil', uu: 'siphon', ut: 'u_byz', like: 'arc', fx: [['bld', 'hp', 'mul', 1.2], ['arc', 'hp', 'mul', 1.15]], eco: { heal: .5, g: .16, f: .08 }, discU: { spear: .75, skir: .75 }, tips: ['Buildings +20% health', 'Spears and javelins 25% cheaper', 'Gold +16%, food +8%', 'Archers +15% health', 'Better healers'] },
  mongol: { n: 'Mongols', ico: 'horse-head', style: 'yurt', uu: 'keshik', ut: 'u_mongol', like: 'cav', fx: [['light', 'hp', 'mul', 1.2], ['harcher', 'rate', 'mul', .82]], eco: { build: .15 }, popStart: 8, tips: ['Light cavalry +20% health', 'Horse archers shoot 22% faster', 'Builds 15% faster', '+8 starting housing'] },
  frank: { n: 'Franks', ico: 'fleur-de-lys', style: 'timber', uu: 'gendarme', ut: 'u_frank', like: 'cav', fx: [['cav', 'hp', 'mul', 1.08]], eco: { farm: .12 }, disc: { stable: .6, castle: .85 }, tips: ['Farms +12%', 'Cavalry +8% health', 'Stables 40% cheaper, castles 15% cheaper'] },
  briton: { n: 'Britons', ico: 'bowman', style: 'cottage', uu: 'billman', ut: 'u_briton', like: 'arc', fx: [['arc', 'rng', 'add', .7]], eco: { w: .12, f: .06 }, disc: { range: .6 }, tips: ['Archers +0.7 range', 'Wood +12%, food +6%', 'Archery Ranges 40% cheaper'] },
  teuton: { n: 'Teutons', ico: 'iron-cross', style: 'brick', uu: 'zwei', ut: 'u_teuton', like: 'inf', fx: [['inf', 'ma', 'add', 1], ['cav', 'ma', 'add', 1], ['bld', 'hp', 'mul', 1.1]], eco: { farm: .06, heal: .3 }, tips: ['Infantry and cavalry +1 armor', 'Buildings +10% health', 'Farms +6%'] },
  rus: { n: 'Rus', ico: 'bear-face', style: 'onion', uu: 'druzh', ut: 'u_rus', like: 'cav', fx: [['all', 'hp', 'mul', 1.06]], eco: { w: .15, f: .06 }, discU: { sie: .85 }, tips: ['Wood +15%, food +6%', 'Everyone +6% health', 'Siege 15% cheaper'] },
  magyar: { n: 'Magyars', ico: 'stag-head', style: 'plaster', uu: 'raider', ut: 'u_magyar', like: 'cav', fx: [['light', 'atk', 'add', 2], ['harcher', 'rng', 'add', .7]], eco: { f: .08 }, discU: { scout: .8, raider: .92 }, tips: ['Scouts 20% cheaper, +2 attack', 'Horse archers +0.7 range', 'Food +8%'] },
  saracen: { n: 'Saracens', ico: 'crescent-blade', style: 'mosque', uu: 'faris', ut: 'u_saracen', like: 'cav', skin: '#b9865c', fx: [['arc', 'bld', 'add', 3], ['cav', 'spd', 'mul', 1.05], ['cav', 'hp', 'mul', 1.12]], eco: { fee: -.18, g: .12, f: .1 }, disc: { market: .4 }, tips: ['Markets 60% cheaper with fairer prices', 'Gold +12%, food +10%', 'Cavalry +5% speed, +12% health', 'Archers hurt buildings'] },
  turk: { n: 'Turks', ico: 'samara-mosque', style: 'ottoman', uu: 'sipahi', ut: 'u_turk', like: 'arc', fx: [['gunner', 'hp', 'mul', 1.3], ['bombard', 'hp', 'mul', 1.3], ['light', 'pa', 'add', 1]], eco: { g: .18, f: .12 }, tips: ['Gold +18%, food +12%', 'Gunpowder troops +30% health', 'Scouts +1 arrow armor'] },
  moor: { n: 'Moors', ico: 'camel-head', style: 'moorish', uu: 'camel', ut: 'u_moor', like: 'cav', skin: '#a9744c', fx: [['cav', 'spd', 'mul', 1.06]], eco: { bank: .6, f: .05 }, discU: { cav: .9 }, tips: ['Cavalry 10% cheaper and 6% faster', 'Food +5%, and a trickle of gold from the first minute'] },
  mali: { n: 'Malians', ico: 'baobab', style: 'adobe', uu: 'venom', ut: 'u_mali', like: 'arc', skin: '#5c3a26', fx: [['inf', 'pa', 'add', 1]], eco: { g: .2, w: .1, f: .07 }, disc: { mine: .5, house: .85 }, tips: ['Gold +20%, wood +10%, food +7%', 'Infantry +1 arrow armor', 'Mine Camps half price'] },
  ethiop: { n: 'Ethiopians', ico: 'lion', style: 'stonecut', uu: 'shotel', ut: 'u_ethiop', like: 'arc', skin: '#6b442c', fx: [['arc', 'rate', 'mul', .87]], eco: { s: .1, f: .08 }, start: { f: 50, g: 50 }, tips: ['Archers shoot 15% faster', 'Food +8%, stone +10%', 'Starts with a little extra'] },
  india: { n: 'Indians', ico: 'lotus-flower', style: 'mahal', uu: 'chakram', ut: 'u_india', like: 'inf', skin: '#94613d', fx: [['cav', 'pa', 'add', 1]], eco: { vtrain: .1, f: .05 }, discV: .9, tips: ['Villagers 10% cheaper and 10% faster to train', 'Food +5%', 'Cavalry +1 arrow armor'] },
  china: { n: 'Chinese', ico: 'pagoda', style: 'pagoda', uu: 'lance', ut: 'u_china', like: 'inf', skin: '#d3a077', fx: [], eco: {}, vils: 1, techs: .85, popStart: 4, tips: ['Starts with an extra villager', 'All upgrades 15% cheaper', '+4 starting housing'] },
  japan: { n: 'Japanese', ico: 'samurai-helmet', style: 'shiro', uu: 'kensei', ut: 'u_japan', like: 'inf', skin: '#d3a077', fx: [['inf', 'rate', 'mul', .9]], eco: {}, disc: { granary: .5, wood: .5, mine: .5 }, tips: ['Infantry strike 11% faster', 'Drop-off buildings half price'] },
  korea: { n: 'Koreans', ico: 'triple-yin', style: 'hanok', uu: 'hwacha', ut: 'u_korea', like: 'arc', skin: '#d3a077', fx: [['tow', 'rng', 'add', .7]], eco: { s: .2, w: .12, f: .06 }, disc: { tower: .75, siege: .7 }, tips: ['Stone +20%, wood +12%, food +6%', 'Towers 25% cheaper, longer range', 'Siege Workshops 30% cheaper'] },
  aztec: { n: 'Aztecs', ico: 'eagle-head', style: 'stepred', uu: 'captor', ut: 'u_aztec', like: 'inf', skin: '#a8714a', fx: [], eco: { carry: .25, train: .15, f: .04 }, names: { scout: 'Eagle Scout', knight: 'Eagle Warrior', harcher: 'Dart Runner', stable: 'Eagle House' }, foot: 1, tips: ['Soldiers train 15% faster', 'Villagers carry 25% more', 'Food +4%', 'Runs instead of rides'] },
  maya: { n: 'Maya', ico: 'mayan-pyramid', style: 'stepwhite', uu: 'hornet', ut: 'u_maya', like: 'arc', skin: '#a8714a', fx: [['arc', 'spd', 'mul', 1.06], ['arc', 'hp', 'mul', 1.12]], eco: { farm: .12, w: .08 }, discU: { archer: .8 }, disc: { wall: .6, tower: .85 }, names: { scout: 'Jungle Runner', knight: 'Jade Guard', harcher: 'Dart Runner', stable: 'Runner Lodge' }, foot: 1, tips: ['Archers 20% cheaper, 6% faster, +12% health', 'Walls 40% cheaper', 'Farms +12%, wood +8%', 'Runs instead of rides'] },
};
for (const k in FACTIONS) FACTIONS[k].k = k;

/* ---------- Wild Decrees: pick one of three on entering each age ---------- */
// pow: an ability you aim yourself, on a cooldown.
export const DECREES = {
  /* Dark Age */
  boom:    { n: 'Boomsheep', age: 1, ico: 'sheep', tip: 'Every 50 seconds a sheep full of gunpowder reports for duty.' },
  giants:  { n: 'Big Bones', age: 1, ico: 'giant', tip: 'Your people are huge. +45% health, a little slower.', fx: [['all', 'hp', 'mul', 1.45], ['all', 'spd', 'mul', .92]], scale: 1.4 },
  tiny:    { n: 'Pocket Army', age: 1, ico: 'dwarf-face', tip: 'Tiny soldiers. Two fit in the space of one, 20% cheaper, 20% less health.', fx: [['mil', 'hp', 'mul', .8], ['mil', 'spd', 'mul', 1.08]], scale: .62 },
  bears:   { n: 'Bear Necessities', age: 1, ico: 'bear-head', tip: 'Two bears, right now. Your Town Hall trains more.' },
  walk:    { n: 'Walking Town', age: 1, ico: 'walking-boot', tip: 'Your Town Halls can stand up, walk and stomp people. They also work 30% faster.' },
  mob:     { n: 'Pitchfork Mob', age: 1, ico: 'pitchfork', tip: 'Villagers fight like soldiers and train 30% faster.', fx: [['vil', 'atk', 'add', 7], ['vil', 'hp', 'add', 40], ['vil', 'ma', 'add', 1], ['vil', 'pa', 'add', 1]] },
  money:   { n: 'Money Trees', age: 1, ico: 'fruit-tree', tip: 'Chopping wood also earns gold.' },
  grave:   { n: 'Grave Robbers', age: 1, ico: 'graveyard', tip: 'Every enemy you kill pays you back 32% of its price.' },
  crown:   { n: 'Crown Fever', age: 1, ico: 'crown-of-thorns', tip: 'Every Crown Stone you hold pays triple gold.' },
  lotto:   { n: 'Royal Lottery', age: 1, ico: 'ticket', tip: 'You win a random prize every 40 seconds. You always win.' },
  quick:   { n: 'Overnight Builders', age: 1, ico: 'trowel', tip: 'Buildings go up three times as fast and cost 20% less.' },
  cluck:   { n: 'The Chicken', age: 1, ico: 'chicken', tip: 'A chicken the size of a house. It fights, and it lays golden eggs.' },
  haunt:   { n: 'Haunted Houses', age: 1, ico: 'spooky-house', tip: 'Your houses attack anyone who comes near.' },
  /* Medieval Age */
  undead:  { n: 'Night Shift', age: 2, ico: 'raise-skeleton', tip: '55% of your fallen soldiers get back up as skeletons.' },
  meteor:  { n: 'Meteor Call', age: 2, ico: 'burning-meteor', tip: 'Drop a meteor anywhere you can see. Every 50 seconds.', pow: { cd: 50, r: 3, vis: 1 } },
  pegasus: { n: 'Flying Horses', age: 2, ico: 'pegasus', tip: 'Your cavalry flies over walls, forests and water. +25% health, +2 attack.', fx: [['cav', 'hp', 'mul', 1.25], ['cav', 'atk', 'add', 2], ['cav', 'spd', 'mul', 1.08]] },
  twins:   { n: 'Seeing Double', age: 2, ico: 'minions', tip: '30% of soldiers you train arrive with a free twin.' },
  vamp:    { n: 'Vampire Blades', age: 2, ico: 'vampire-dracula', tip: 'Your melee fighters heal for 40% of the damage they deal.' },
  chain:   { n: 'Storm Arrows', age: 2, ico: 'lightning-bow', tip: 'Your arrows jump to two more enemies.' },
  angry:   { n: 'Angry Architecture', age: 2, ico: 'evil-tower', tip: 'Every building you own shoots arrows. Even the farms.' },
  plague:  { n: 'Last Breath', age: 2, ico: 'poison-gas', tip: 'Your dead burst into a cloud of poison.' },
  thorns:  { n: 'Thorny Walls', age: 2, ico: 'spiked-wall', tip: 'Anyone who hits your buildings by hand gets hurt right back.' },
  traps:   { n: 'Booby Traps', age: 2, ico: 'mine-explosion', tip: 'When one of your buildings falls, it blows up everyone who did it.' },
  rage:    { n: 'Bad Tempers', age: 2, ico: 'enrage', tip: 'The more hurt your soldiers are, the faster they attack. Up to twice as fast.' },
  love:    { n: 'Love Potion', age: 2, ico: 'heart-bottle', tip: 'Splash up to 4 enemy soldiers. They are yours now. Every 80 seconds.', pow: { cd: 80, r: 3, vis: 1 } },
  /* Imperial Age */
  tornado: { n: 'Tornado', age: 3, ico: 'tornado', tip: 'Sucks a whole army into one spot and batters it. Every 60 seconds.', pow: { cd: 60, r: 6, vis: 1 } },
  portal:  { n: 'Back Door', age: 3, ico: 'magic-portal', tip: 'Pull your 20 soldiers nearest home through a portal to any spot you can see. Every 60 seconds.', pow: { cd: 60, r: 3, vis: 1, own: 1 } },
  cows:    { n: 'Cow Artillery', age: 3, ico: 'cow', tip: 'Catapults and trebuchets throw cows. The splash is far bigger, and the smell is worse.', fx: [['cata', 'atk', 'add', 8]] },
  storm:   { n: 'Bad Weather', age: 3, ico: 'lightning-storm', tip: 'A storm follows your army. Lightning hits an enemy near your soldiers every 3 seconds.' },
  dragon:  { n: 'Dragon Egg', age: 3, ico: 'dragon-head', tip: 'A dragon hatches at your Town Hall. It is yours to command.' },
  colossus:{ n: 'Stone Colossus', age: 3, ico: 'rock-golem', tip: 'A giant made of rock joins your army.' },
  freeze:  { n: 'Stop the Clock', age: 3, ico: 'frozen-block', tip: 'Freeze every enemy in an area for 7 seconds. Every 50 seconds.', pow: { cd: 50, r: 5.5, vis: 1 } },
  clone:   { n: 'Mirror Army', age: 3, ico: 'mirror-mirror', tip: 'Copy up to 20 of your soldiers for 40 seconds. Every 70 seconds.', pow: { cd: 70, r: 4.5, own: 1 } },
  quake:   { n: 'Earthquake', age: 3, ico: 'quake-stomp', tip: 'Shake an area apart. Wrecks buildings. Every 60 seconds.', pow: { cd: 60, r: 6, vis: 1 } },
  cannons: { n: 'Cannons for Everyone', age: 3, ico: 'cannon-shot', tip: 'All your archers and javelins fire exploding shots.', fx: [['shoot', 'atk', 'add', 2]] },
  haste:   { n: 'Double Time', age: 3, ico: 'sprint', tip: 'Everyone you own moves, works, trains and fights 30% faster.' },
  turncoat:{ n: 'Turncoats', age: 3, ico: 'cultist', tip: '28% of enemies you kill change their mind and join you.' },
};
for (const k in DECREES) DECREES[k].k = k;
// How decrees are handed out: a free pick in every age, bought at the Wild Bazaar, or both.
export const WILD = { pick: 'One free pick each age', buy: 'Buy them at the Wild Bazaar', both: 'Free picks and the Bazaar' };
export const DEC_COST = [0, { f: 100, g: 150 }, { f: 200, g: 280 }, { f: 350, g: 420 }], DEC_MORE = .35, RESTOCK = 40;

export const COLORS = ['#3f7fe0', '#d8402f', '#3fa34d', '#e0a92e', '#9a55d0', '#2fb5b0'];
export const COLORN = ['Blue', 'Red', 'Green', 'Gold', 'Violet', 'Teal'];
export const MAPS = {
  vale:   { n: 'Open Vale', tip: 'Wide fields, scattered woods', forest: .47, lake: 0, biome: 'green' },
  black:  { n: 'Blackwood', tip: 'Dense forest, narrow roads', forest: .33, lake: 0, biome: 'autumn' },
  lakes:  { n: 'Mirror Lakes', tip: 'Water splits the fighting', forest: .5, lake: .36, biome: 'snow' },
  dunes:  { n: 'Red Dunes', tip: 'Little wood, lots of gold', forest: .56, lake: .26, biome: 'desert' },
};
export const LEVELS = { easy: 'Easy', normal: 'Normal', hard: 'Hard', brutal: 'Brutal' };
