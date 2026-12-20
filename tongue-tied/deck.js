// Tongue Tied deck. One card per line:  WORD | five banned words | three sabotage words
// The defending team can add one sabotage word to a card once per turn.
// Add your own cards anywhere (inside jokes welcome). Keep five banned and three sabotage words.
const RAW = `
Pizza | cheese, slice, Italian, pepperoni, delivery | crust, oven, dough
Volcano | lava, erupt, mountain, hot, magma | ash, Hawaii, smoke
Birthday | cake, party, candles, presents, age | balloons, wish, card
Penguin | bird, Antarctica, black, white, waddle | ice, fly, tuxedo
Coffee | drink, morning, caffeine, bean, cup | Starbucks, latte, mug
Astronaut | space, rocket, NASA, moon, suit | helmet, orbit, float
Library | books, read, quiet, borrow, librarian | shelf, card, study
Dentist | teeth, doctor, cavity, floss, drill | mouth, brush, appointment
Snowman | snow, carrot, winter, build, Frosty | nose, melt, scarf
Wedding | marry, bride, groom, ring, ceremony | dress, cake, vows
Basketball | hoop, dribble, NBA, ball, court | dunk, shoot, net
Guitar | strings, play, music, strum, instrument | rock, acoustic, pick
Vampire | blood, bite, Dracula, fangs, night | coffin, garlic, bat
Sunscreen | sun, burn, lotion, SPF, beach | skin, summer, protect
Treadmill | run, gym, machine, exercise, walk | belt, cardio, speed
Pirate | ship, treasure, parrot, sea, captain | eye patch, sword, arr
Hiccups | breath, sudden, cure, scare, throat | water, hold, upside down
Alarm clock | wake, morning, ring, snooze, time | bed, beep, set
Popcorn | movie, butter, kernel, pop, microwave | salt, theater, corn
Tornado | wind, storm, twister, spin, Kansas | funnel, siren, Oz
Mermaid | fish, tail, sea, ocean, Ariel | swim, half, shell
Fireworks | July, explode, sky, boom, colors | night, celebrate, sparkler
Lasagna | pasta, layers, Italian, cheese, Garfield | sauce, oven, noodle
Bowling | pins, ball, strike, lane, spare | shoes, gutter, alley
Zombie | dead, brains, walk, undead, apocalypse | bite, grave, horror
Toothbrush | teeth, brush, paste, clean, bristles | morning, dentist, electric
Parachute | jump, plane, sky, fall, skydive | open, land, float
Camping | tent, outdoors, fire, woods, sleeping bag | marshmallow, hike, nature
Rainbow | colors, rain, sky, arc, pot of gold | sun, seven, light
Elevator | floor, up, down, button, building | stairs, stuck, music
Ninja | stealth, Japan, sword, black, warrior | hidden, kick, throwing star
Karaoke | sing, song, microphone, lyrics, bar | screen, duet, off key
Thanksgiving | turkey, November, holiday, family, thanks | pie, stuffing, parade
Lemonade | lemon, drink, sour, sugar, stand | summer, yellow, juice
Spider | web, legs, eight, bug, Spider-Man | creepy, fly, bite
Hot dog | bun, sausage, ketchup, mustard, frank | grill, baseball, wiener
Passport | travel, country, photo, airport, border | stamp, international, ID
Magician | magic, trick, rabbit, hat, wand | card, disappear, show
Chopsticks | eat, sticks, Chinese, rice, two | sushi, fork, utensils
Haunted house | ghost, scary, spooky, Halloween, home | creak, boo, attic
Cactus | desert, spikes, plant, prickly, water | green, succulent, needle
Skateboard | wheels, ride, board, trick, skate | ramp, ollie, Tony Hawk
Selfie | photo, picture, phone, yourself, camera | stick, Instagram, pose
Waterfall | water, fall, river, cliff, Niagara | rock, mist, cascade
Detective | crime, solve, mystery, clue, Sherlock | police, investigate, case
Ice cream | cold, cone, scoop, dessert, vanilla | chocolate, truck, sundae
Garage | car, park, door, house, tools | band, sale, opener
Pillow fight | pillow, hit, sleepover, feathers, bed | soft, swing, fight
Dinosaur | extinct, T. rex, fossil, Jurassic, big | bones, reptile, roar
Lighthouse | light, ship, coast, tower, beacon | sea, keeper, rocks
Pancake | breakfast, syrup, flat, flip, batter | stack, butter, griddle
Superhero | power, cape, save, villain, Marvel | fly, mask, Batman
Traffic jam | cars, stuck, road, rush hour, slow | honk, highway, late
Bubble wrap | pop, packing, plastic, bubbles, box | ship, fragile, squeeze
Graduation | diploma, school, cap, gown, ceremony | senior, college, walk
Jellyfish | sting, ocean, sea, tentacles, clear | float, beach, blob
Scarecrow | crow, farm, straw, field, Oz | hat, birds, corn
Trampoline | jump, bounce, backyard, high, springs | flip, net, kids
Tattoo | ink, skin, needle, arm, permanent | design, artist, sleeve
Cereal | breakfast, milk, bowl, box, flakes | spoon, morning, sugar
Sleepwalking | sleep, walk, night, bed, dream | wander, wake, trance
Submarine | underwater, boat, navy, sea, periscope | yellow, dive, torpedo
Mustache | hair, lip, face, beard, facial hair | shave, curl, wax
Ferris wheel | ride, fair, round, wheel, carnival | tall, view, seat
Taco | Mexican, shell, Tuesday, meat, salsa | cheese, lettuce, Taco Bell
Robot | machine, metal, beep, artificial, android | arm, program, AI
Bigfoot | Sasquatch, monster, woods, hairy, myth | footprint, blurry, legend
Golf | club, hole, ball, swing, course | tee, putt, Tiger Woods
Beard | hair, face, chin, shave, grow | man, lumberjack, trim
Halloween | October, costume, candy, trick, scary | pumpkin, spooky, treat
Snorkel | swim, breathe, tube, underwater, mask | fish, reef, goggles
Sandcastle | sand, beach, build, bucket, tower | wave, moat, shovel
Microwave | heat, kitchen, food, beep, minutes | popcorn, leftovers, oven
Pajamas | sleep, bed, wear, night, clothes | pants, comfy, flannel
Netflix | stream, watch, show, movies, binge | subscription, series, chill
Unicorn | horse, horn, magic, rainbow, myth | white, sparkle, Scotland
Avocado | guacamole, green, toast, pit, fruit | Mexican, ripe, expensive
Jury | trial, court, judge, verdict, twelve | guilty, duty, lawyer
Wi-Fi | internet, password, signal, connect, wireless | router, bars, slow
Hamster | pet, wheel, rodent, cage, small | cheeks, gerbil, furry
Lottery | ticket, win, money, numbers, jackpot | luck, million, Powerball
Bonfire | fire, wood, burn, flames, outdoors | marshmallow, beach, smoke
Mosquito | bite, bug, itch, blood, buzz | summer, spray, malaria
Typewriter | type, keys, old, write, paper | ink, letter, ding
Disco | dance, music, ball, 70s, funk | lights, floor, groove
Escalator | stairs, moving, mall, up, down | step, ride, handrail
Ghost | spirit, dead, boo, haunt, white | sheet, spooky, invisible
Barbecue | grill, meat, smoke, backyard, sauce | ribs, charcoal, summer
Yoga | stretch, pose, mat, exercise, breathe | downward dog, class, flexible
Chess | board, king, queen, pieces, checkmate | pawn, knight, strategy
Umbrella | rain, wet, open, cover, stay dry | handle, storm, Mary Poppins
Hiking | trail, walk, mountain, boots, outdoors | backpack, nature, summit
Sushi | fish, raw, Japanese, rice, roll | seaweed, chopsticks, salmon
Fortune cookie | Chinese, message, paper, cookie, future | luck, crack, restaurant
Tightrope | walk, balance, circus, rope, high | wire, fall, pole
Bagpipes | Scotland, instrument, kilt, blow, music | loud, bag, pipe
Slippers | feet, shoes, house, warm, soft | bunny, cozy, fuzzy
Sneeze | nose, achoo, bless you, cold, allergy | tissue, germs, sniff
Eclipse | sun, moon, dark, shadow, block | solar, glasses, rare
Treasure map | X, pirate, gold, find, buried | dig, island, chest
Kangaroo | Australia, jump, pouch, hop, joey | box, marsupial, tail
Shark | fish, teeth, ocean, Jaws, fin | bite, great white, swim
Saxophone | jazz, instrument, brass, blow, play | sax, music, Lisa Simpson
Ice skating | rink, skate, ice, blade, glide | figure, cold, fall
Paper airplane | fold, paper, fly, throw, plane | class, wings, glide
Roller coaster | ride, loop, theme park, fast, track | scream, drop, line
Bathtub | bath, water, soak, bubbles, tub | bathroom, duck, drain
Cheerleader | cheer, pom-poms, team, football, chant | jump, uniform, rah
Tooth fairy | tooth, money, pillow, fairy, lost | kids, night, quarter
Witch | broom, spell, hat, magic, Halloween | cauldron, green, wicked
Sunflower | sun, yellow, flower, seeds, tall | petals, field, face
Crossword | puzzle, words, across, down, clues | newspaper, blank, pen
Doorbell | ring, door, button, visitor, ding-dong | camera, knock, answer
Hula hoop | spin, hips, circle, toy, waist | plastic, twirl, hula
Grandma | grandmother, old, family, mom, granny | cookies, knit, nana
Spaghetti | pasta, noodles, sauce, meatballs, Italian | fork, twirl, long
Igloo | ice, snow, house, Eskimo, cold | dome, blocks, Arctic
Lumberjack | tree, axe, wood, chop, flannel | beard, log, forest
Quarterback | football, throw, pass, NFL, team | Tom Brady, sack, huddle
Piggy bank | money, save, pig, coins, break | slot, kids, change
Pickle | cucumber, green, jar, dill, sour | sandwich, brine, Rick
Wizard | magic, spell, wand, Harry Potter, robe | beard, Gandalf, staff
Sauna | hot, steam, sweat, room, relax | wood, spa, Finland
Gravity | fall, Newton, apple, pull, Earth | weight, space, down
Valentine | love, February, heart, card, cupid | roses, chocolate, date
Diary | write, secret, journal, dear, book | lock, private, daily
Jet lag | tired, travel, flight, time zone, sleep | plane, hours, overseas
Mirror | reflect, look, glass, see, yourself | bathroom, wall, image
Tug of war | rope, pull, team, game, strength | lose, mud, side
Boomerang | throw, come back, Australia, curve, return | stick, catch, wood
Flamingo | pink, bird, leg, one, lawn | Florida, stand, shrimp
Burrito | Mexican, wrap, tortilla, beans, Chipotle | rice, meat, foil
Comedian | funny, joke, stand-up, laugh, stage | microphone, club, roast
Bunk bed | sleep, top, bottom, ladder, kids | bed, brother, camp
Snow day | snow, school, cancel, day off, winter | sled, storm, kids
Hot air balloon | fly, basket, float, sky, fire | ride, colorful, up
Couch potato | couch, lazy, TV, sit, potato | sofa, remote, snacks
Lava lamp | lamp, blobs, 70s, light, groovy | wax, float, colors
Stapler | paper, staple, office, clip, desk | red, punch, attach
Barber | hair, cut, shop, shave, trim | clippers, chair, pole
Cupcake | cake, frosting, small, bake, sprinkles | muffin, birthday, wrapper
Highlighter | marker, yellow, mark, text, bright | pen, study, neon
Glitter | sparkle, shiny, craft, glue, tiny | everywhere, gold, mess
Volleyball | net, beach, spike, ball, serve | bump, set, sand
Daylight saving | clock, hour, spring, fall, time | sleep, forward, back
Gingerbread | cookie, Christmas, house, man, spice | candy, icing, run
Scuba diving | underwater, tank, ocean, swim, oxygen | fins, reef, mask
Pinball | machine, flippers, ball, arcade, tilt | points, lights, bumper
Moustache comb | mustache, comb, hair, groom, lip | tiny, beard, handlebar
Candle | wax, wick, light, flame, burn | birthday, smell, melt
Ostrich | bird, big, run, sand, head | egg, fast, feathers
Hot sauce | spicy, hot, sauce, pepper, burn | Tabasco, Sriracha, chili
Group chat | text, friends, message, phone, group | emoji, mute, reply
Air guitar | guitar, pretend, play, rock, air | solo, imaginary, strum
Pottery | clay, wheel, vase, make, ceramic | kiln, mold, Ghost
Rubber duck | duck, bath, yellow, toy, rubber | squeak, float, ducky
Speed bump | road, slow, car, bump, speed | parking lot, jolt, hump
Fire drill | fire, alarm, school, practice, leave | line, exit, bell
Cannonball | jump, pool, splash, water, dive | ball, cannon, knees
Tumbleweed | desert, roll, wind, western, plant | dry, ball, ghost town
Night owl | night, late, stay up, owl, sleep | bird, morning, awake
Thunder | lightning, storm, loud, boom, sky | rain, rumble, clap
Sombrero | hat, Mexico, big, wide, brim | sun, Mexican, straw
Pumpkin spice | fall, latte, Starbucks, pumpkin, flavor | autumn, basic, cinnamon
Influencer | Instagram, social media, followers, post, famous | sponsor, TikTok, brand
Road trip | car, drive, travel, highway, friends | snacks, map, gas
Brain freeze | cold, ice cream, head, hurt, fast | slurpee, pain, frozen
Beekeeper | bees, honey, hive, suit, sting | smoke, farm, queen
Escape room | puzzle, locked, clues, room, escape | team, timer, key
Ventriloquist | puppet, dummy, voice, lips, talk | act, doll, throw
Sock puppet | sock, puppet, hand, eyes, show | button, talk, craft
Photobomb | photo, picture, jump, background, ruin | selfie, prank, pose
Leftovers | food, fridge, eat, dinner, again | microwave, Tupperware, yesterday
Cruise ship | boat, vacation, ocean, sail, buffet | deck, captain, port
Hammock | swing, relax, hang, trees, nap | beach, net, rock
Spelling bee | spell, contest, words, letters, kids | buzzer, stage, dictionary
Dad joke | dad, joke, pun, bad, groan | funny, cheesy, father
Chewing gum | chew, bubble, mint, gum, stick | sticky, blow, flavor
Nap | sleep, short, afternoon, rest, tired | couch, power, doze
Fanny pack | waist, bag, belt, 80s, pouch | tourist, zip, hip
Treehouse | tree, house, kids, ladder, fort | backyard, wood, club
Monopoly | board game, money, property, Boardwalk, jail | dice, hotel, bankrupt
Soap opera | TV, drama, daytime, show, romance | episode, amnesia, twins
Hairdryer | hair, blow, dry, hot, wet | air, bathroom, loud
Sled | snow, hill, slide, winter, ride | toboggan, pull, sledding
Lemon | yellow, sour, fruit, citrus, lemonade | juice, squeeze, lime
Fire truck | fire, red, ladder, siren, firefighter | hose, emergency, engine
Zoo | animals, cages, visit, lion, monkey | keeper, exhibit, field trip
Cowboy | horse, hat, ranch, western, lasso | boots, Texas, yeehaw
Juggling | throw, catch, balls, air, circus | clown, three, drop
Mailman | mail, letters, deliver, post office, carrier | dog, truck, package
Sunburn | sun, red, skin, burn, beach | peel, sunscreen, aloe
Bubble bath | bath, bubbles, tub, relax, soap | foam, candles, soak
Snooze button | alarm, snooze, sleep, morning, minutes | button, five, again
Scavenger hunt | find, list, game, items, search | clues, team, hidden
Polar bear | white, bear, Arctic, ice, cold | Coke, fur, North Pole
Drive-thru | drive, fast food, window, order, car | speaker, line, McDonald's
Marathon | run, race, miles, 26, long | finish line, Boston, tired
Moon | night, sky, Earth, full, astronaut | crater, crescent, cheese
Fridge | cold, food, kitchen, refrigerator, magnet | freezer, milk, door
Bridge | cross, river, over, Golden Gate, build | water, toll, London
Calendar | dates, days, month, year, schedule | wall, week, plan
Pinata | candy, hit, stick, party, blindfold | Mexican, donkey, break
Smoke alarm | beep, fire, smoke, ceiling, detector | battery, chirp, alarm
Shopping cart | grocery, store, push, wheels, carry | basket, aisle, return
Sleepover | sleep, friends, night, party, pajamas | sleeping bag, movie, kids
Hide and seek | hide, find, count, game, seek | ready, closet, tag
Dog park | dogs, park, play, run, fetch | leash, ball, fence
Peanut butter | peanut, jelly, sandwich, spread, butter | Skippy, crunchy, allergy
Spa day | massage, relax, facial, pamper, spa | robe, nails, cucumber
Time travel | time, past, future, machine, travel | DeLorean, paradox, history
Lost luggage | bag, airport, lost, suitcase, flight | claim, missing, carousel
Ice cube | ice, cold, freeze, water, drink | tray, melt, square
Infomercial | TV, ad, buy, call now, product | late night, deal, but wait
Mime | silent, white, invisible, box, face | wall, French, act
`;
export const DECK = RAW.trim().split('\n').map(l => {
  const [word, banned, sab] = l.split('|').map(s => s.trim());
  return { word, banned: banned.split(',').map(s => s.trim()), sab: (sab || '').split(',').map(s => s.trim()).filter(Boolean) };
}).filter(c => c.word && c.banned.length >= 5);
