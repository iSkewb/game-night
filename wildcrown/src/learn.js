// The tutorial page. Everything with a number comes from data.js, so it always matches the game.
import { UNITS, BLDS, TECHS, FACTIONS, DECREES, AGES, DEC_COST, WILD, RES } from './data.js';
import { ico } from './icons.js';
const $ = s => document.querySelector(s), RI = { f: '_food', w: '_wood', g: '_gold', s: '_stone' }, img = (k, n) => `<img src="learn/${k}.webp" alt="${n}" width="120" height="120" loading="lazy">`;
const cost = c => `<span class="cost">${RES.filter(r => c[r]).map(r => `<span class="${r}">${ico(RI[r])}${c[r]}</span>`).join('') || 'free'}</span>`;

$('#wins').innerHTML = [['_amove', 'Knock them all out', 'Destroy every building the other teams own.'], ['_win', 'Build the Monument', 'Finish one in the Imperial Age and protect it for 3 minutes.'], ['_clock', 'Lead when time runs out', 'The host sets the clock. Highest score wins.']].map(([i, n, t]) => `<div class="card">${ico(i)}<h3>${n}</h3><p>${t}</p></div>`).join('');

$('#steps').innerHTML = [
  ['u_vil', 'Feed the town', 'Drag a box over your villagers and right-click the <b>red berry bushes</b>. They carry food home by themselves.'],
  ['b_hall', 'Never stop training villagers', 'Click the Town Hall and press <kbd>Q</kbd>. Hold Shift for five. Aim for about 20 before you move up an age.'],
  ['u_scout', 'Look around', 'Right-click far away with your Scout. You cannot see gold, enemies or Crown Stones until somebody has been there.'],
  ['b_wood', 'Chop wood', 'Send every third villager to the trees and build a <b>Woodyard</b> beside them, so they walk less.'],
  ['b_house', 'Build houses', 'When people reach the housing limit, training stops. A house makes room for 8.'],
  ['b_farm', 'Plant farms', 'Berries run out. Farms last forever and need one villager each.'],
  ['b_barracks', 'Open two shops', 'A <b>Barracks</b> and any of Granary, Woodyard or Mine Camp. That unlocks the next age for 500 food.'],
  ['u_knight', 'Make an army and go', 'Mix three kinds of soldier, add a ram or two, and attack-move into the nearest town. Your Castle keeps yours safe meanwhile.'],
].map(([k, n, t]) => `<li>${img(k, n)}<div><h3>${n}</h3><p>${t}</p></div></li>`).join('');

$('#controls').innerHTML = [['Left-click', 'Select. Double-click picks all of that kind'], ['Drag', 'Select a crowd'], ['Right-click', 'Walk, gather, build, attack'], ['Right-drag', 'Scroll the map. Arrow keys work too'], ['Wheel', 'Zoom'], ['.', 'Next idle villager'], ['Home', 'Back to your Town Hall'], ['Space', 'Jump to the last attack'], ['F2', 'All your shops, soldiers and upgrades']].map(([k, t]) => `<div><kbd>${k}</kbd><span>${t}</span></div>`).join('');

const DARK = ['hall', 'castle'], order = Object.keys(BLDS);
$('#agelist').innerHTML = [1, 2, 3].map(a => `<h3 class="age">${AGES[a]}${a > 1 ? cost(TECHS['age' + a].cost) : ''}</h3><div class="shops">${order.filter(k => (DARK.includes(k) ? 1 : BLDS[k].age) === a && !BLDS[k].sea).map(k => {
  const B = BLDS[k], us = Object.keys(UNITS).filter(u => UNITS[u].at === k && UNITS[u].cost && !UNITS[u].dec && !UNITS[u].cls.includes('uu') && UNITS[u].age);
  return `<div class="shop">${img('b_' + k, B.n)}<div><h4>${B.n}${DARK.includes(k) ? '<small>you start with one</small>' : cost(B.cost)}</h4><p>${B.tip}</p>${us.length ? `<div class="us">${us.map(u => `<span title="${UNITS[u].tip}">${img('u_' + u, UNITS[u].n)}${UNITS[u].n}</span>`).join('')}</div>` : ''}</div></div>`; }).join('')}</div>`).join('');

$('#seasteps').innerHTML = [
  ['b_dock', 'Build a Dock', 'Pick a spot where the ground meets the water. Every ship comes from here, and ships beside it are repaired for free.'],
  ['u_fisher', 'Go fishing', 'Right-click a <b>dark shoal of fish</b> with a Fishing Boat. Fish are quicker food than farms, and leave your villagers free.'],
  ['u_militia', 'Cross the water', 'Once you own a Dock, your people get their own rowing boats. Just right-click the other shore.'],
  ['u_galley', 'Guard them on the way', 'Soldiers in rowing boats cannot fight back and take half again as much damage. Send warships ahead of them.'],
].map(([k, n, t]) => `<li>${img(k, n)}<div><h3>${n}</h3><p>${t}</p></div></li>`).join('');
const ship = (u, h) => `<div class="shop">${img('u_' + u, UNITS[u].n)}<div><h4>${UNITS[u].n}${h || `<small>${AGES[UNITS[u].age]}</small>`}${cost(UNITS[u].cost)}</h4><p>${UNITS[u].tip}</p></div></div>`;
$('#ships').innerHTML = ['fisher', 'galley', 'fire', 'cannon'].map(u => ship(u)).join('');
$('#navies').innerHTML = Object.values(FACTIONS).filter(F => F.us).map(F => ship(F.us, `<small>${F.n}</small>`)).join('');

const T = [['spear', 'Spears', 'knight', 'Cavalry'], ['knight', 'Cavalry', 'archer', 'Archers'], ['archer', 'Archers', 'militia', 'Infantry'], ['militia', 'Militia', 'spear', 'Spears'], ['skirm', 'Javelins', 'archer', 'Archers'], ['ram', 'Rams', null, 'Buildings'], ['scout', 'Scouts', 'cata', 'Siege'], ['cata', 'Catapults', 'spear', 'Crowds']];
$('#tri').innerHTML = T.map(([a, an, b, bn]) => `<div>${img('u_' + a, an)}<b>${an}</b><span>beat</span>${img(b ? 'u_' + b : 'b_house', bn)}<b>${bn}</b></div>`).join('');

$('#modes').innerHTML = [['pick', '_crown', 'Three cards appear when you enter an age. Choose one, free. You have 75 seconds.'], ['buy', '_gold', 'Nobody gets free cards. Build a <b>Wild Bazaar</b> and buy as many as you can afford. Each one you own makes the next 35% dearer.'], ['both', '_dice', 'Free cards in every age, and the Bazaar on top. Expect chaos.']].map(([k, i, t]) => `<div class="card">${ico(i)}<h3>${WILD[k]}</h3><p>${t}</p></div>`).join('');
$('#decrees').innerHTML = [1, 2, 3].map(a => `<h3 class="age">${AGES[a]}<small>at the Bazaar</small>${cost(DEC_COST[a])}</h3><div class="dgrid">${Object.values(DECREES).filter(d => d.age === a).map(d => `<div class="d">${ico(d.ico)}<h4>${d.n}</h4><p>${d.tip}</p>${d.pow ? '<em>You aim it</em>' : ''}${d.sea ? '<em class="sea">Sea maps only</em>' : ''}</div>`).join('')}</div>`).join('');

$('#facgrid').innerHTML = Object.values(FACTIONS).map(F => `<div class="f">${ico(F.ico)}<div><h4>${F.n}</h4><ul>${F.tips.map(t => `<li>${t}</li>`).join('')}</ul><p><b>${UNITS[F.uu].n}.</b> ${UNITS[F.uu].tip}</p>${F.us ? `<p><b>${UNITS[F.us].n}.</b> ${UNITS[F.us].tip}</p>` : ''}</div></div>`).join('');
