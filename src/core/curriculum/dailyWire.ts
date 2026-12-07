/**
 * Curated Daily Wire dispatch stream, spoiler-masking helpers, and unlocked-character filters.
 */

import { getWordsForUnlockedChars } from '../morse/dictionary';

export type WireCategory = 'curiosity' | 'telegram' | 'quote' | 'riddle' | 'relay';

export interface WireDispatch {
  id: string;
  title: string;
  category: WireCategory;
  sourceLabel: string;
  text: string;
  answerNote?: string;
}

export interface WireWordToken {
  index: number;
  raw: string;
  normalized: string;
  trailingPunct: string;
}

export interface WordGuessResult {
  matched: boolean;
  normalizedGuess: string;
  charMatches: boolean[];
}

export interface DispatchFilterOptions {
  category?: WireCategory | 'all';
  unlockedOnly?: boolean;
  unlockedChars?: readonly string[];
}

export const DAILY_WIRE_PACK: readonly WireDispatch[] = [
  {
    id: 'wire-kmures-1',
    title: 'First Six Letters Check',
    category: 'relay',
    sourceLabel: 'Starter Relay 01',
    text: 'SURE USER USE RUSE SUM',
    answerNote: 'Built solely from the opening six Koch characters: K, M, U, R, E, S.',
  },
  {
    id: 'wire-kmuresna-1',
    title: 'Dawn on the Wire',
    category: 'relay',
    sourceLabel: 'Starter Relay 02',
    text: 'SUN NEAR SEA SAME NAME RUN',
    answerNote: 'Uses the first eight Koch characters: K, M, U, R, E, S, N, A.',
  },
  {
    id: 'wire-curiosity-1',
    title: 'First Public Telegram',
    category: 'telegram',
    sourceLabel: 'Baltimore Line, 1844',
    text: 'WHAT HATH GOD WROUGHT',
    answerNote: 'Sent by Samuel Morse from Washington to Baltimore on May 24, 1844.',
  },
  {
    id: 'wire-curiosity-2',
    title: 'SOS Was Never An Acronym',
    category: 'curiosity',
    sourceLabel: 'Maritime Convention, 1906',
    text: 'SOS MEANS NO WORDS AT ALL ONLY PURE RHYTHM',
    answerNote: 'Chosen strictly because three dits, three dahs, three dits stay unmistakable in static.',
  },
  {
    id: 'wire-curiosity-3',
    title: 'Why PARIS Sets Speed',
    category: 'curiosity',
    sourceLabel: 'ITU Timing Standard',
    text: 'ONE WORD PARIS EQUALS FIFTY CLEAN DITS',
    answerNote: 'Standard word-per-minute calibration counts fifty timing units in PARIS.',
  },
  {
    id: 'wire-curiosity-4',
    title: 'Eiffel Tower Spark',
    category: 'curiosity',
    sourceLabel: 'Paris Radio History',
    text: 'THE IRON TOWER SAVED ITSELF BY SENDING RADIO TIME',
    answerNote: 'Gustave Eiffel proved the tower was indispensable as a long-range wireless antenna.',
  },
  {
    id: 'wire-curiosity-5',
    title: 'Undersea Cable Delay',
    category: 'curiosity',
    sourceLabel: 'Transatlantic Relay',
    text: 'EARLY OCEAN CABLES TOOK MINUTES FOR EACH SHORT WORD',
    answerNote: 'First transatlantic messages crept across at roughly two minutes per character.',
  },
  {
    id: 'wire-curiosity-6',
    title: 'Acoustic Ear Copy',
    category: 'curiosity',
    sourceLabel: 'Operator Craft Note',
    text: 'HEAR THE MELODY OF EACH LETTER NEVER COUNT DOTS',
    answerNote: 'Fast recognition treats each code pattern as one indivisible rhythmic phrase.',
  },
  {
    id: 'wire-telegram-2',
    title: 'Kitty Hawk Flight Wire',
    category: 'telegram',
    sourceLabel: 'Orville Wright, 1903',
    text: 'SUCCESS FOUR FLIGHTS THURSDAY MORNING INFORM PRESS HOME CHRISTMAS',
    answerNote: 'Sent from Kitty Hawk after the first sustained powered flights.',
  },
  {
    id: 'wire-telegram-3',
    title: 'Apollo Surface Sign-On',
    category: 'telegram',
    sourceLabel: 'Tranquility Base',
    text: 'HOUSTON TRANQUILITY BASE HERE THE EAGLE HAS LANDED',
    answerNote: 'Relayed July 20, 1969 across lunar radio links.',
  },
  {
    id: 'wire-telegram-4',
    title: 'Voyager Golden Echo',
    category: 'telegram',
    sourceLabel: 'Deep Space Network',
    text: 'TINY WHISPER FROM BEYOND PLUTO STILL REACHES EARTH',
    answerNote: 'Voyager signals cross billions of miles on roughly twenty watts of transmit power.',
  },
  {
    id: 'wire-telegram-5',
    title: 'Mountain Weather Notice',
    category: 'telegram',
    sourceLabel: 'Mount Washington Log',
    text: 'BAROMETER FALLING FAST SNOW SQUALLS EXPECTED BEFORE MIDNIGHT',
    answerNote: 'Routine summit weather telegram alerting valley rail stations.',
  },
  {
    id: 'wire-telegram-6',
    title: 'Harbor Pilot Dispatch',
    category: 'telegram',
    sourceLabel: 'Point Reyes Station',
    text: 'FOG CLEARING AT DAWN INBOUND STEAMER REQUESTS PILOT',
    answerNote: 'Inspired by historic coastal station KPH traffic.',
  },
  {
    id: 'wire-quote-1',
    title: 'Speed Follows Rhythm',
    category: 'quote',
    sourceLabel: 'Studio Notebook',
    text: 'SMOOTH TIMING ALWAYS OUTRUNS HASTY FINGERS',
    answerNote: 'Clean spacing carries farther than raw sending speed.',
  },
  {
    id: 'wire-quote-2',
    title: 'Listening As Craft',
    category: 'quote',
    sourceLabel: 'Night Shift Desk',
    text: 'PATIENCE TURNS NOISE INTO CLEAR LANGUAGE',
    answerNote: 'Short daily listening sessions build effortless pattern recall.',
  },
  {
    id: 'wire-quote-3',
    title: 'Small Steps Compound',
    category: 'quote',
    sourceLabel: 'Koch Principle',
    text: 'TWO NEW SOUNDS TODAY BECOME FLUENT WORDS TOMORROW',
    answerNote: 'Adding letters gradually at full character speed avoids counting habits.',
  },
  {
    id: 'wire-quote-4',
    title: 'Quiet Radio Watch',
    category: 'quote',
    sourceLabel: 'Oceanic Log',
    text: 'A STEADY HAND BRINGS DISTANT SHIPS HOME SAFE',
    answerNote: 'Discipline under static keeps every callsign readable.',
  },
  {
    id: 'wire-quote-5',
    title: 'Analog Warmth',
    category: 'quote',
    sourceLabel: 'Bench Note',
    text: 'SIMPLE PULSES OF LIGHT AND TONE CROSS EVERY BORDER',
    answerNote: 'Morse remains decodable with almost nothing more than a key and an ear.',
  },
  {
    id: 'wire-riddle-1',
    title: 'Riddle: The Silent Traveler',
    category: 'riddle',
    sourceLabel: 'Cipher Desk 01',
    text: 'I HAVE KEYS BUT OPEN NO LOCKS WHAT AM I',
    answerNote: 'Answer: A telegraph key or a piano keyboard.',
  },
  {
    id: 'wire-riddle-2',
    title: 'Riddle: Measured Breath',
    category: 'riddle',
    sourceLabel: 'Cipher Desk 02',
    text: 'SPEAK MY NAME AND YOU BREAK ME AT ONCE',
    answerNote: 'Answer: Silence.',
  },
  {
    id: 'wire-riddle-3',
    title: 'Riddle: Around Every Corner',
    category: 'riddle',
    sourceLabel: 'Cipher Desk 03',
    text: 'I TRAVEL THE WORLD YET STAY IN ONE CORNER',
    answerNote: 'Answer: A postage stamp.',
  },
  {
    id: 'wire-riddle-4',
    title: 'Riddle: Lantern Keeper',
    category: 'riddle',
    sourceLabel: 'Cipher Desk 04',
    text: 'THE MORE YOU TAKE AWAY THE BIGGER I GROW',
    answerNote: 'Answer: A hole.',
  },
  {
    id: 'wire-riddle-5',
    title: 'Riddle: Echoing Voice',
    category: 'riddle',
    sourceLabel: 'Cipher Desk 05',
    text: 'I SPEAK WITHOUT A MOUTH AND HEAR WITHOUT EARS',
    answerNote: 'Answer: An echo.',
  },
  {
    id: 'wire-riddle-6',
    title: 'Riddle: Night Watch',
    category: 'riddle',
    sourceLabel: 'Cipher Desk 06',
    text: 'WHAT RUNS ALL NIGHT YET NEVER GROWS TIRED',
    answerNote: 'Answer: A river (or a steady radio beacon).',
  },
  {
    id: 'wire-relay-1',
    title: 'Coastal Lighthouse Shift',
    category: 'relay',
    sourceLabel: 'Cape Hatteras Log',
    text: 'LANTERN STEADY AT TWELVE SECONDS SEA CALM VISIBILITY TEN MILES',
    answerNote: 'Night watch verification logged across coastal beacons.',
  },
  {
    id: 'wire-relay-2',
    title: 'Alpine Weather Outpost',
    category: 'relay',
    sourceLabel: 'Station 4 North',
    text: 'FROST ON ANTENNA LINE CLEAR SKY STARS SHARP OVER RIDGE',
    answerNote: 'High-altitude telemetry check at 0200 local.',
  },
  {
    id: 'wire-relay-3',
    title: 'Orbital Relay Ping',
    category: 'relay',
    sourceLabel: 'Relay Sector 7',
    text: 'BEACON LOCKED SIGNAL CLEAN SOLAR ARRAY AT FULL CHARGE',
    answerNote: 'Nominal orbital pass confirmation.',
  },
  {
    id: 'wire-relay-4',
    title: 'Railway Switch Check',
    category: 'relay',
    sourceLabel: 'Valley Junction',
    text: 'FREIGHT CLEARED WESTBOUND TRACK OPEN ALL SIGNALS GREEN',
    answerNote: 'Classic dispatch line clearance before automatic block signaling.',
  },
  {
    id: 'wire-relay-5',
    title: 'Midnight Calibration',
    category: 'relay',
    sourceLabel: 'Time Service',
    text: 'MARKER TONE ON THE HOUR CLOCKS SYNCHRONIZED TO ZERO',
    answerNote: 'Observatory time ticks were among the earliest daily radio broadcasts.',
  },
  {
    id: 'wire-relay-6',
    title: 'Polar Drift Buoy',
    category: 'relay',
    sourceLabel: 'Arctic Telemetry',
    text: 'PACK ICE SHIFTING EAST BATTERY NOMINAL NEXT PING AT DAWN',
    answerNote: 'Automated polar weather drift update.',
  },
] as const;

export function normalizeGuessToken(value: string): string {
  return value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function tokenizeDispatchWords(text: string): WireWordToken[] {
  const parts = text
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);

  const tokens: WireWordToken[] = [];
  for (const raw of parts) {
    const match = /^([A-Za-z0-9']+?)([^A-Za-z0-9']*)$/.exec(raw);
    const body = match ? match[1] : raw;
    const trailingPunct = match ? match[2] : '';
    const normalized = normalizeGuessToken(body);
    if (normalized.length === 0) {
      continue;
    }
    tokens.push({
      index: tokens.length,
      raw,
      normalized,
      trailingPunct,
    });
  }
  return tokens;
}

export function isDispatchUnlocked(
  dispatch: WireDispatch,
  unlockedChars: readonly string[],
): boolean {
  const unlockedSet = new Set(unlockedChars.map((ch) => ch.trim().toUpperCase()));
  const tokens = tokenizeDispatchWords(dispatch.text);
  if (tokens.length === 0) {
    return false;
  }
  for (const token of tokens) {
    for (const ch of token.normalized) {
      if (!unlockedSet.has(ch)) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Generates an unlocked-only starter dispatch from real English words buildable with the
 * learner's active Koch character set so beginners can copy meaningful phrases early.
 */
export function buildUnlockedStarterDispatch(
  unlockedChars: readonly string[],
  seed = 0,
): WireDispatch | null {
  const buildable = getWordsForUnlockedChars(unlockedChars, {
    minLength: 2,
    maxLength: 7,
    limit: 36,
  });

  if (buildable.length < 3) {
    return null;
  }

  const targetWordCount = Math.min(6, buildable.length);
  const picked: string[] = [];
  const used = new Set<string>();
  const offset = Math.abs(Math.trunc(seed)) % buildable.length;

  for (let i = 0; i < buildable.length && picked.length < targetWordCount; i += 1) {
    const idx = (offset + i * 5) % buildable.length;
    const candidate = buildable[idx];
    if (!used.has(candidate)) {
      used.add(candidate);
      picked.push(candidate);
    }
  }

  if (picked.length < 3) {
    return null;
  }

  return {
    id: `wire-dynamic-${unlockedChars.length}-${offset}`,
    title: `Unlocked Practice Wire (${unlockedChars.length} Keys)`,
    category: 'relay',
    sourceLabel: 'Adaptive Lexicon',
    text: picked.join(' '),
    answerNote: `Composed strictly from your ${unlockedChars.length} unlocked characters (${buildable.length}+ buildable words).`,
  };
}

export function filterDispatches(
  dispatches: readonly WireDispatch[],
  options: DispatchFilterOptions = {},
): WireDispatch[] {
  const category = options.category ?? 'all';
  const unlockedOnly = options.unlockedOnly ?? false;
  const unlockedChars = options.unlockedChars ?? [];

  let filtered = dispatches.filter((dispatch) => {
    if (category !== 'all' && dispatch.category !== category) {
      return false;
    }
    if (unlockedOnly && !isDispatchUnlocked(dispatch, unlockedChars)) {
      return false;
    }
    return true;
  });

  if (unlockedOnly && (category === 'all' || category === 'relay')) {
    const starter = buildUnlockedStarterDispatch(unlockedChars, unlockedChars.length);
    if (starter && !filtered.some((item) => item.text === starter.text)) {
      filtered = [starter, ...filtered];
    }
  }

  return filtered;
}

export function getDailyFeaturedDispatch(
  dispatches: readonly WireDispatch[],
  dateIso: string = new Date().toISOString().slice(0, 10),
): WireDispatch {
  if (dispatches.length === 0) {
    throw new Error('DAILY_WIRE_PACK cannot be empty.');
  }
  let hash = 2166136261;
  for (let i = 0; i < dateIso.length; i += 1) {
    hash ^= dateIso.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const index = (hash >>> 0) % dispatches.length;
  return dispatches[index];
}

export function evaluateWordGuess(
  targetNormalized: string,
  rawGuess: string,
): WordGuessResult {
  const target = normalizeGuessToken(targetNormalized);
  const normalizedGuess = normalizeGuessToken(rawGuess);
  const charMatches: boolean[] = [];

  for (let i = 0; i < target.length; i += 1) {
    charMatches.push(normalizedGuess[i] === target[i]);
  }

  return {
    matched: target.length > 0 && normalizedGuess === target,
    normalizedGuess,
    charMatches,
  };
}

export function formatMaskedWord(
  word: WireWordToken,
  state: 'masked' | 'decoded' | 'revealed',
  peekedCount = 0,
): string {
  if (state === 'decoded' || state === 'revealed') {
    return `${word.normalized}${word.trailingPunct}`;
  }
  const safePeek = Math.max(0, Math.min(word.normalized.length, Math.trunc(peekedCount)));
  const revealedPrefix = word.normalized.slice(0, safePeek);
  const hiddenSuffix = '█'.repeat(word.normalized.length - safePeek);
  return `${revealedPrefix}${hiddenSuffix}${word.trailingPunct}`;
}
