/**
 * Decorative prose passages for the Book Page / Paper Craft / Anchor themes.
 *
 * The old Book theme cycled a 12-sentence pool by line number, so the same
 * sentences visibly repeated every few lines. Instead we deal passages from a
 * shuffled deck (seeded per track): no passage repeats until the whole deck
 * is dealt, then a fresh shuffle continues — and the boundary is guarded so
 * the last passage of one deck never equals the first of the next.
 */

const EN_PASSAGES: string[] = [
  'The harbour bell had rung twice before the light failed, and the boats came in low against a blackening sea.',
  'She folded the letter once more, creased it hard with her thumbnail, and set it beneath the chipped cup.',
  'Outside, the wind worried the shutters all night, finding every loose nail the summer had left behind.',
  'He kept his hands in his pockets and counted the stones in the wall, losing the number twice over.',
  'The lane to the chapel rose steadily, bordered by wet grass and the smell of rain on hot dust.',
  'By morning the ferry had gone, and the gulls owned the empty pier without argument.',
  'She wrote the address slowly, as if spelling it might decide where the parcel would end.',
  'The last train rattled through the cutting, windows lit, nobody watching from the platform.',
  'He mended the net with blue twine, the way his father had, knots pulled tight against the tide.',
  'Beyond the dunes the path narrowed to chalk and sheep tracks, winding toward the white lighthouse.',
  'The baker chalked the price of bread on slate and left the door open to the cold morning air.',
  'Somewhere above the roofline a starling turned, alone, against the first grey of the sky.',
  'In the orchard the ladders leaned where they had been left, apples darkening on the branches.',
  'She counted the chairs around the table a second time, as though one might have wandered off.',
  'The river took the bridge road gently, turning it to a silver ribbon under the moon.',
  'He read the timetable for the third time and folded it into his breast pocket, exact as a crease.',
  'Snow came sideways off the fell and found the gaps in the old stone byre by morning.',
  'The children chalked a racetrack on the yard wall and argued happily over the winner.',
  'Aunt Mara kept the good cups for visitors and drank her tea from a tin mug by the stove.',
  'The telegram boy whistled up the hill, his satchel banging a cheerful rhythm against his hip.',
  'In the library the atlas lay open at the ocean pages, its corners curled from years of thumbs.',
  'She threaded the needle by lamplight, tongue between her teeth, and thought of nothing at all.',
  'The shepherd whistled once and the whole flock folded itself around the fold like a closing hand.',
  'Dust rose from the threshing yard in slow gold spirals when the wind turned at harvest.',
  'He wound the clock each Sunday after lunch, listening for the tick that meant the week was safe.',
  'The postmistress sorted letters by ribbon colour, a system nobody else could read but her.',
  'Along the towpath the nettles leaned out over the water, green and indifferent to barges.',
  'She practiced the piano passage until the neighbours knew it better than she did herself.',
  'The lighthouse keeper logged the weather in pencil, then inked it over on quiet evenings.',
  'Under the pier the tide pools held small temporary worlds of green glass and startled shrimp.',
  'He carved their initials inside the gate post where the paint had peeled to bare, honest wood.',
  'The night train carried the smell of the coast inland, salt and diesel and distant rain.',
  'She left the gate unlatched for the fox, who had learned the latch and opened it anyway.',
  'In the herb garden the sage went grey and soft, and the thyme ran wild between the stones.',
  'The widowed captain polished his compass every first of the month, though he sailed nowhere now.',
  'Crows gathered on the chimney pots at dusk, settling their arguments one croak at a time.',
  'He wrote the shopping list on the back of an envelope: eggs, twine, patience, lamp oil.',
  'The market square emptied by degrees, stall by stall, until only the pigeons had opinions.',
  'She pressed a violet between the pages of the hymn book and forgot which Sunday it was.',
  'Beyond the mill dam the moor rose purple and empty, sheep bells ticking in the stillness.',
  'The watchmaker laid out his screws in shining rows, each one catching the window light.',
  'He taught the dog to carry the newspaper, which the dog did, at a dignified and leisurely pace.',
  'Rain drummed the tin roof of the wash house and found its way in at one familiar corner.',
  'The tailor chalked his marks on brown paper and cut along the lines with absolute calm.',
  'Snapdragons leaned from the cottage wall like a crowd watching a slow parade go by.',
  'She mended the harbour flag stitch by patient stitch, the wind approving every knot.',
];

const HI_PASSAGES: string[] = [
  'सुबह की रोशनी खिड़की से अंदर आई और पूरे कमरे को सुनहरा कर गई।',
  'उसने पुरानी चिट्ठी को दोबारा पढ़ा और हौले से मुस्कुराकर रख दिया।',
  'बाहर हवा पीपल के पत्तों में सरसराहट कर रही थी, मानो कुछ कह रही हो।',
  'बूढ़े बरगद के नीचे बैठकर वह पुराने दिनों की बातें सोचने लगा।',
  'गाँव की गलियों में शाम की घंटियों की आवाज़ दूर तक फैल गई।',
  'उसने चाय का कप दोनों हाथों से पकड़ा और खिड़की के बाहर देखने लगी।',
  'नदी का पानी शाम की रोशनी में चाँदी की तरह चमक रहा था।',
  'माँ ने रसोई से आवाज़ लगाई और सब बच्चे दौड़ते हुए आ गए।',
  'पुरानी किताब के पन्नों से सूखी मेहंदी की खुशबू आ रही थी।',
  'रात को तारों भरा आसमान देखकर वह चुपचाप मुस्कुराने लगी।',
  'बाज़ार में रंग-बिरंगी दुकानों की भीड़ में वह कहीं खो गया था।',
  'उसने आँगन में तुलसी के पौधे को पानी दिया और दीया जलाया।',
  'बारिश के बाद मिट्टी की सोंधी खुशबू पूरे मोहल्ले में फैल गई।',
  'दादा जी अपने पुराने रेडियो को कान लगाकर सुनने लगे।',
  'साइकिल की घंटी की आवाज़ सुनकर बच्चे गली में निकल आए।',
  'उसने अपनी दादी की बताई कहानी को याद करके लिखना शुरू किया।',
  'सूरज ढलते ही खेतों पर सुनहरी रोशनी फैल गई थी।',
  'वह चुपके से छत पर गया और चाँद को देर तक निहारता रहा।',
  'अख़बार वाले ने साइकिल की घंटी बजाई और अख़बार बरामदे में रख दिया।',
  'उसकी हँसी सुनकर पूरे आँगन में जैसे रौशनी फैल गई हो।',
];

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic shuffled deck of passage indices for a track (no repeats per deck). */
function shuffledDeck(size: number, seed: number): number[] {
  const rand = mulberry(seed * 2654435761 + 97);
  const deck = Array.from({ length: size }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/**
 * Returns `count` passages starting at `offset` in the track's deck.
 * The same offset always yields the same passages (stable across renders),
 * consecutive offsets never overlap the previous window, and repeats only
 * happen after the entire pool has been dealt.
 */
export function passageWindow(
  offset: number,
  count: number,
  seed: number,
  hindi: boolean,
): string[] {
  const pool = hindi ? HI_PASSAGES : EN_PASSAGES;
  const out: string[] = [];
  let pos = Math.max(0, Math.floor(offset));
  let deckNo = 0;
  let prevLast = -1;
  while (out.length < count) {
    let deck = shuffledDeck(pool.length, seed + deckNo * 7919);
    if (deckNo > 0 && deck[0] === prevLast && deck.length > 1) {
      [deck[0], deck[1]] = [deck[1], deck[0]];
    }
    if (pos >= deck.length) {
      prevLast = deck[deck.length - 1];
      deckNo++;
      pos = 0;
      continue;
    }
    const take = Math.min(count - out.length, deck.length - pos);
    for (let k = 0; k < take; k++) out.push(pool[deck[pos + k]]);
    if (pos + take >= deck.length) {
      prevLast = deck[deck.length - 1];
      deckNo++;
      pos = 0;
    } else {
      pos += take;
    }
  }
  return out;
}

/** A stable numeric seed for a track, derived from its first lyric line. */
export function passageSeed(seedText: string): number {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % 100000;
}
