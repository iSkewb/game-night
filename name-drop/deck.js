// Name Drop deck. One card per line:  NAME | short hint for whoever has to clue it | points (1 easy to 4 deep cut)
// Add your own cards anywhere (inside jokes welcome). Players can also write in their own cards during the draft.
const RAW = `
Taylor Swift | Pop superstar behind the Eras Tour and lots of breakup songs | 1
Shrek | Green ogre who lives in a swamp and loves onions | 1
Albert Einstein | Wild-haired physicist, E = mc squared | 1
Beyoncé | Queen Bey, Single Ladies, Destiny's Child | 1
Darth Vader | Heavy-breathing Star Wars villain, Luke's father | 1
Oprah | Talk show legend: "You get a car!" | 1
SpongeBob SquarePants | Yellow sponge who flips Krabby Patties | 1
Gordon Ramsay | Angry British chef who yells "It's RAW!" | 1
Mr. Bean | Nearly silent bumbling British man in a tiny green car | 2
Bob Ross | Calm painter with an afro and "happy little trees" | 1
The Rock | Wrestler turned movie star, raises one eyebrow | 1
Pikachu | Yellow electric Pokémon, says its own name | 1
Elon Musk | Tesla and SpaceX billionaire who bought Twitter | 1
Gollum | Creature obsessed with "my precious" ring | 1
Dolly Parton | Country icon, Jolene, 9 to 5, big hair | 1
Mona Lisa | Painting with the famous mysterious smile, hangs in the Louvre | 1
Baby Yoda | Tiny green alien from The Mandalorian, real name Grogu | 1
Kim Kardashian | Reality TV star and Skims founder | 1
Mr. Rogers | Kind TV neighbor in a cardigan sweater | 2
Sherlock Holmes | Fictional detective of 221B Baker Street | 1
Michael Jordan | Bulls legend, number 23, Space Jam | 1
Garfield | Lazy orange cartoon cat who hates Mondays | 1
Steve Irwin | Crocodile Hunter from Australia: "Crikey!" | 2
Kermit the Frog | Green Muppet who sips tea and minds his business | 1
Napoleon | Short-ish French emperor defeated at Waterloo | 2
Marie Curie | Scientist who won two Nobel Prizes for radioactivity | 2
Cleopatra | Last pharaoh of Egypt, Antony's lover | 2
Abraham Lincoln | Tall president with a top hat, Gettysburg Address | 1
Willy Wonka | Eccentric chocolate factory owner with a golden ticket | 1
Frodo Baggins | Hobbit who carries the One Ring to Mordor | 1
Ariana Grande | High ponytail pop singer, "thank u, next" | 1
Snoop Dogg | Laid-back rapper, friends with Martha Stewart | 1
Martha Stewart | Homemaking queen who went to prison, friends with Snoop | 2
Ronald McDonald | Clown mascot of a burger chain | 1
The Kool-Aid Man | Giant red pitcher who bursts through walls: "Oh yeah!" | 2
Mario | Mustached plumber who stomps Goombas | 1
Sonic the Hedgehog | Fast blue hedgehog who collects rings | 1
Lara Croft | Tomb Raider adventurer with two pistols | 2
Pac-Man | Yellow circle that eats dots and ghosts | 1
Master Chief | Halo's green-armored super soldier | 2
Kratos | Angry bald Spartan god-slayer from God of War | 3
Link | Green-tunic hero of Zelda games (who is not Zelda) | 2
Tony Hawk | Skateboard legend who landed the 900 | 2
Serena Williams | Tennis great with 23 Grand Slam singles titles | 1
Usain Bolt | Fastest man ever, lightning bolt pose | 1
Tom Brady | Quarterback with seven Super Bowl rings | 1
Shaquille O'Neal | Huge NBA center, now in every commercial | 1
Simone Biles | Gymnast with moves named after her | 2
Lionel Messi | Argentine soccer genius, World Cup 2022 | 1
Muhammad Ali | Boxer: "float like a butterfly, sting like a bee" | 1
Gandalf | Wizard who says "You shall not pass!" | 1
Hermione Granger | Brainiest student at Hogwarts | 1
Voldemort | He-Who-Must-Not-Be-Named, has no nose | 1
Hagrid | Half-giant groundskeeper: "Yer a wizard, Harry" | 2
Dumbledore | Hogwarts headmaster with a long white beard | 1
Jack Sparrow | Wobbly pirate captain played by Johnny Depp | 1
Indiana Jones | Archaeologist with a whip and a fear of snakes | 1
Forrest Gump | "Life is like a box of chocolates," ran across America | 1
Rocky Balboa | Philadelphia boxer who runs up the museum steps | 1
The Terminator | Robot from the future: "I'll be back" | 1
Hannibal Lecter | Cannibal psychiatrist with fava beans and chianti | 2
Edward Scissorhands | Pale man with blades for hands who trims hedges | 2
Buzz Lightyear | Space ranger toy: "To infinity and beyond!" | 1
Woody | Cowboy toy with a pull string, has a snake in his boot | 1
Elsa | Ice queen who sings "Let It Go" | 1
Olaf | Snowman who likes warm hugs | 1
Simba | Lion cub who becomes king of Pride Rock | 1
Ursula | Sea witch who steals Ariel's voice | 2
Maleficent | Horned fairy who curses Sleeping Beauty | 2
Stitch | Blue alien experiment 626 adopted by Lilo | 1
Mufasa | Simba's dad, dies in a stampede | 2
Scooby-Doo | Mystery-solving Great Dane who loves snacks | 1
Bugs Bunny | "Eh, what's up, doc?" | 1
Homer Simpson | "D'oh!" Springfield dad who loves donuts | 1
Peter Griffin | Family Guy dad with a laugh like a broken engine | 1
Rick Sanchez | Drunk genius scientist grandpa with a portal gun | 2
Bojack Horseman | Washed-up sitcom horse in Hollywood | 3
Tony Soprano | New Jersey mob boss who sees a therapist | 2
Walter White | Chemistry teacher turned meth kingpin, Heisenberg | 1
Michael Scott | World's best boss at Dunder Mifflin | 1
Dwight Schrute | Beet farmer, assistant (to the) regional manager | 1
Ron Swanson | Mustached parks director who hates government and loves bacon | 2
Leslie Knope | Waffle-loving Pawnee parks official | 2
Joey Tribbiani | Friends actor: "How you doin'?" | 1
Ross Geller | Paleontologist who yelled "PIVOT!" up the stairs | 2
Kramer | Jerry's wacky neighbor who slides through doors | 2
Eleven | Telekinetic girl with a nosebleed who loves Eggos | 1
Wednesday Addams | Deadpan goth girl with braids, did a viral dance | 1
Ted Lasso | Folksy American coaching English soccer, "Believe" sign | 2
Daenerys Targaryen | Mother of Dragons, white hair | 1
Jon Snow | "You know nothing," King in the North | 1
Barbie | Iconic doll, Margot Robbie movie, lots of pink | 1
Ken | Barbie's guy who is "just Ken" | 1
Bigfoot | Hairy forest creature in blurry photos | 1
The Loch Ness Monster | Nessie, lives in a Scottish lake | 1
Santa Claus | Jolly man in red who comes down chimneys | 1
The Tooth Fairy | Swaps lost teeth for money under your pillow | 1
The Easter Bunny | Hides eggs once a year | 1
Cupid | Baby with a bow who makes people fall in love | 1
Medusa | Snake hair, turns people to stone | 2
Zeus | King of the Greek gods, throws lightning | 1
Thor | Norse god of thunder with a hammer | 1
Hercules | Super strong Greek hero with twelve labors | 1
King Arthur | Pulled the sword from the stone, round table | 2
Robin Hood | Steals from the rich, gives to the poor | 1
Dracula | Transylvanian count who drinks blood | 1
Frankenstein's monster | Stitched-together creature brought to life by lightning | 1
The Grinch | Green grump who stole Christmas | 1
Ebenezer Scrooge | Miser visited by three ghosts: "Bah, humbug!" | 2
Tarzan | Raised by apes, swings on vines | 1
Pinocchio | Wooden boy whose nose grows when he lies | 1
Humpty Dumpty | Egg who had a great fall | 1
Rapunzel | Lets down her long hair from a tower | 1
Captain Hook | Peter Pan's pirate enemy, afraid of a ticking crocodile | 1
Gordon Gekko | Wall Street villain: "Greed is good" | 4
Bob the Builder | Cartoon builder: "Can we fix it? Yes we can!" | 2
Barney | Purple dinosaur who loves you | 1
Elmo | Red Sesame Street monster who talks about himself in the third person | 1
Cookie Monster | Blue Muppet who shouts about cookies | 1
Big Bird | Giant yellow Sesame Street bird | 1
Tony the Tiger | Cereal mascot: "They're grrreat!" | 2
The Michelin Man | Puffy white tire mascot | 2
Mr. Peanut | Monocle and top hat snack mascot | 2
Colonel Sanders | White suit and goatee, fried chicken founder | 1
Flo from Progressive | Cheery insurance saleswoman in a white apron | 2
The Geico Gecko | Lizard with a British accent selling insurance | 2
Clippy | Annoying paperclip helper from old Microsoft Word | 2
Rickroll | "Never Gonna Give You Up" bait-and-switch prank | 2
Grumpy Cat | Frowning internet cat meme | 2
Doge | Shiba Inu meme: "such wow, much amaze" | 3
The Distracted Boyfriend | Stock photo meme: guy turns to look at another woman | 3
Harambe | Gorilla at the Cincinnati Zoo who became a meme | 3
Gangnam Style | Psy's horse-riding dance song | 2
The Macarena | 90s group dance song with hand moves | 2
The Floss | Fortnite-famous swinging arm dance | 2
Leeroy Jenkins | World of Warcraft guy who ran in yelling his own name | 4
Bill Gates | Microsoft founder turned philanthropist | 1
Steve Jobs | Apple founder in a black turtleneck | 1
Mark Zuckerberg | Facebook founder, Meta, the robot-ish CEO | 1
Jeff Bezos | Amazon founder who flew a rocket | 1
MrBeast | YouTuber who gives away huge amounts of money | 1
PewDiePie | Swedish YouTuber, "subscribe" war with T-Series | 2
Ninja | Blue-haired Fortnite streamer | 2
Gordon Freeman | Silent scientist with a crowbar in Half-Life | 4
Bowser | Spiky turtle king who kidnaps Princess Peach | 1
Princess Peach | Mushroom Kingdom royalty in a pink dress | 1
Donkey Kong | Barrel-throwing gorilla in a red tie | 1
Kirby | Pink puffball who inhales enemies | 1
Steve from Minecraft | Blocky default guy with a pickaxe | 2
Creeper | Green Minecraft monster that hisses and explodes | 2
Among Us impostor | Sus crewmate who vents | 2
Elvis Presley | The King of rock and roll, hip swivels | 1
Michael Jackson | King of Pop, moonwalk, one glove | 1
Freddie Mercury | Queen singer with a mustache, Bohemian Rhapsody | 1
Lady Gaga | Wore a meat dress, Poker Face | 1
Madonna | Material Girl, cone bra, Vogue | 1
Bob Marley | Reggae legend with dreadlocks, One Love | 1
Shakira | Hips don't lie, Colombian singer | 1
Eminem | Slim Shady, Lose Yourself | 1
Drake | Hotline Bling, Toronto rapper | 1
Kanye West | Rapper who interrupted Taylor Swift at the VMAs | 1
Billie Eilish | Whisper-singing pop star, bad guy | 1
Weird Al Yankovic | Accordion-playing song parody king | 2
Celine Dion | My Heart Will Go On, Titanic ballad | 1
Ozzy Osbourne | Prince of Darkness, bit the head off a bat | 2
Mozart | Child prodigy classical composer | 1
Beethoven | Deaf composer, da-da-da-DUM | 1
Leonardo da Vinci | Painted the Mona Lisa, drew flying machines | 1
Vincent van Gogh | Painter of Starry Night who cut off part of his ear | 1
Pablo Picasso | Cubist painter, faces with both eyes on one side | 1
Frida Kahlo | Mexican painter of self-portraits with a unibrow | 2
William Shakespeare | Wrote Romeo and Juliet and Hamlet | 1
Isaac Newton | Apple fell on his head, gravity | 1
Charles Darwin | Evolution, finches, Galápagos | 2
Galileo | Looked through a telescope, said Earth moves around the Sun | 2
Neil Armstrong | First person on the Moon: "one small step" | 1
Amelia Earhart | Pilot who vanished flying around the world | 2
Christopher Columbus | Sailed in 1492 with three ships | 1
Genghis Khan | Mongol conqueror of a huge empire | 2
Julius Caesar | Roman stabbed by Brutus: "Et tu?" | 1
Queen Elizabeth II | Longest-reigning British monarch, loved corgis | 1
Benjamin Franklin | Kite in a thunderstorm, on the $100 bill | 1
George Washington | First US president, wooden teeth myth | 1
Marilyn Monroe | Blonde star with the white dress over a subway grate | 1
Charlie Chaplin | Silent film tramp with a bowler hat and cane | 2
Houdini | Escape artist who got out of chains underwater | 2
Bill Nye | The Science Guy in a bow tie | 2
Steve Harvey | Family Feud host with a mustache | 2
Alex Trebek | Longtime Jeopardy! host | 2
Guy Fieri | Spiky blond chef of Flavortown | 1
Bobby Hill | King of the Hill kid: "That's my purse!" | 4
Paul Blart | Mall cop on a Segway | 3
Nacho Libre | Jack Black as a friar who wrestles | 3
Napoleon Dynamite | Awkward teen in a "Vote for Pedro" shirt | 2
Borat | Kazakh reporter in a mankini: "Very nice!" | 2
The Dude | Lebowski: bathrobe, White Russians, bowling | 3
Ferris Bueller | Skipped school for a perfect day off | 2
Patrick Bateman | American Psycho businessman with business cards | 3
John Wick | Hitman who returns because someone killed his dog | 1
Neo | The One who dodges bullets in The Matrix | 1
Ace Ventura | Pet detective: "Allllrighty then!" | 2
The Mask | Green-faced Jim Carrey: "Smokin'!" | 2
Shaggy | Scooby's hungry friend: "Zoinks!" | 2
Velma | Glasses-wearing brain of Mystery Inc.: "Jinkies!" | 2
Patrick Star | SpongeBob's pink starfish best friend | 1
Squidward | Grumpy clarinet-playing neighbor of SpongeBob | 1
Plankton | Tiny villain trying to steal the Krabby Patty formula | 2
Dora the Explorer | Kid with a backpack and a talking map | 1
Peppa Pig | British cartoon pig who jumps in muddy puddles | 1
Bluey | Blue heeler puppy from an Australian cartoon | 2
Ash Ketchum | Wants to be the very best Pokémon trainer | 1
Goku | Spiky-haired Dragon Ball fighter who goes Super Saiyan | 1
Naruto | Orange ninja who runs with his arms back | 1
Hello Kitty | White cartoon cat with a red bow and no mouth | 1
Godzilla | Giant radioactive lizard stomping Tokyo | 1
King Kong | Giant ape on the Empire State Building | 1
E.T. | Alien who wants to phone home | 1
Chewbacca | Tall furry Wookiee co-pilot who roars | 1
Yoda | Small green Jedi master with backwards grammar | 1
R2-D2 | Beeping blue and white droid | 1
Jar Jar Binks | Clumsy Star Wars Gungan fans love to hate | 2
Spock | Pointy-eared Vulcan from Star Trek, "live long and prosper" | 2
Batman | Billionaire bat vigilante from Gotham | 1
The Joker | Clown villain: "Why so serious?" | 1
Deadpool | Wisecracking red mercenary who breaks the fourth wall | 1
Wolverine | Claws, sideburns, heals fast | 1
The Hulk | Turns big and green when angry | 1
Thanos | Purple titan who snapped away half the universe | 1
Spider-Man | Friendly neighborhood web-slinger | 1
Wonder Woman | Amazon warrior with a lasso of truth | 1
Aquaman | Talks to fish | 1
Captain Planet | Eco superhero summoned by five rings | 3
Inspector Gadget | Bumbling detective with gadgets in his hat: "Go go gadget!" | 2
Carmen Sandiego | Thief in a red coat and hat you had to track around the world | 3
Waldo | Striped shirt guy hiding in crowds | 1
Tom Hanks | Forrest Gump and Cast Away star, the nicest guy in Hollywood | 1
Keanu Reeves | Nicest guy in Hollywood, Neo and John Wick | 1
Nicolas Cage | Wild-eyed actor who stole the Declaration of Independence | 2
Danny DeVito | Short actor, Frank on It's Always Sunny | 2
Jeff Goldblum | Jurassic Park, says "uh" a lot, very charming | 2
Morgan Freeman | Narrator with the famous voice, played God | 1
Samuel L. Jackson | Yells about snakes on a plane | 1
Pedro Pascal | Plays every dad figure, The Last of Us | 2
Zendaya | Euphoria and Dune star, Spider-Man's MJ | 1
Timothée Chalamet | Dune's Paul Atreides, Willy Wonka in the prequel | 2
Pete Davidson | SNL comedian who dated a lot of famous people | 2
Gordon Ramsay's Lamb Sauce | Meme: "WHERE'S THE LAMB SAUCE?!" | 4
Florida Man | Headline guy who always does something wild | 2
Karen | Meme name for someone who asks for the manager | 1
Captain Obvious | Hotel ad guy who states the obvious | 3
The Most Interesting Man in the World | Beer ad: "Stay thirsty, my friends" | 3
Chuck Norris | Action star who is the subject of impossible-facts jokes | 2
Bear Grylls | Survival TV host who drinks gross things | 2
Dr. Phil | Mustached TV psychologist: "Cash me ousside" episode | 2
Judge Judy | Small, sharp TV judge | 2
Your mom | Classic comeback for any insult | 1
`;
export const DECK = RAW.trim().split('\n').map(l => {
  const [name, hint, pts] = l.split('|').map(s => s.trim());
  return { name, hint: hint || '', pts: Math.min(4, Math.max(1, +pts || 1)) };
}).filter(c => c.name);
