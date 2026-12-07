export {
  LETTERS,
  NUMBERS,
  PUNCTUATION,
  PROSIGNS,
  MORSE_ENCODE_MAP,
  MORSE_DECODE_MAP,
  KOCH_SEQUENCE,
  WORD_LEXICON,
  encodeChar,
  decodeCode,
  letterBitmask,
  charsToBitmask,
  isWordBuildable,
  getWordsForUnlockedChars,
} from './dictionary';
export type { WordFilterOptions } from './dictionary';

export { calculateTiming, classifyTimingSymmetry } from './timing';
export type {
  TimingConfig,
  TimingMetrics,
  TimingSymmetryResult,
} from './timing';

export {
  encodeTextToAst,
  encodeTextToMorseString,
  decodeMorseStringToText,
  buildTimeline,
} from './codec';
export type {
  MorseElement,
  MorseCharToken,
  MorseWordToken,
  MorseAst,
  TimelineEvent,
  MorseTimeline,
} from './codec';

export { KeyerEngine, SignalSampleBuffer } from './keyer';
export type {
  KeyerMode,
  SignalSample,
  SignalInterval,
  KeyerTimerAdapter,
  KeyerEngineOptions,
  ToneStartEvent,
  ToneEndEvent,
  ElementEvent,
  CharacterEvent,
  WordEvent,
  WpmUpdateEvent,
  KeyerStateChangeEvent,
  KeyerEngineEventMap,
  KeyerEngineEventName,
  KeyerEngineEvent,
} from './keyer';
