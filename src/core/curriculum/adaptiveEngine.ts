/**
 * Adaptive Keybr-meets-Koch Morse curriculum engine.
 * Tracks per-character accuracy, EMA reaction latency, streaks, and confusion pairs,
 * unlocking the next Koch character smoothly once active characters pass mastery.
 */

import { getWordsForUnlockedChars, KOCH_SEQUENCE } from '../morse/dictionary';

export interface CharMasteryStats {
  char: string;
  unlocked: boolean;
  attempts: number;
  correct: number;
  avgLatencyMs: number;
  confidence: number;
  streak: number;
  exposures: number;
}

export type ConfusionMatrix = Record<string, Record<string, number>>;

export interface AdaptiveCurriculumState {
  unlockedChars: string[];
  stats: Record<string, CharMasteryStats>;
  confusions: ConfusionMatrix;
  totalDrills: number;
  unlockedWordCount: number;
}

export interface DrillPrompt {
  kind: 'char' | 'word';
  target: string;
  focusChar: string;
  isNewIntro: boolean;
  confusedWith?: string;
}

export interface DrillOutcome {
  expected: string;
  actual: string;
  latencyMs: number;
  targetKind?: 'char' | 'word';
}

export interface DrillOutcomeResult {
  nextState: AdaptiveCurriculumState;
  newlyUnlockedChar: string | null;
}

export interface SelectNextDrillOptions {
  rng?: () => number;
  wordMixRatio?: number;
}

const INITIAL_UNLOCK_COUNT = 2;
const UNLOCK_MIN_ATTEMPTS = 6;
const UNLOCK_MIN_CONFIDENCE = 0.78;
const NEW_INTRO_EXPOSURE_LIMIT = 3;
const MIN_WORDS_FOR_BLENDING = 2;
const DEFAULT_WORD_MIX_RATIO = 0.35;
const NEW_INTRO_WORD_MIX_RATIO = 0.15;

const LATENCY_EMA_ALPHA = 0.25;
const TARGET_LATENCY_MS = 1200;
const LATENCY_DECAY_SPAN_MS = 2800;
const MAX_CLAMPED_LATENCY_MS = 15000;
const STREAK_SATURATION_COUNT = 6;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function normalizeSymbol(value: string): string {
  return value.trim().toUpperCase();
}

function createEmptyCharStats(char: string, unlocked: boolean): CharMasteryStats {
  return {
    char,
    unlocked,
    attempts: 0,
    correct: 0,
    avgLatencyMs: 0,
    confidence: 0,
    streak: 0,
    exposures: 0,
  };
}

function computeConfidence(
  attempts: number,
  correct: number,
  avgLatencyMs: number,
  streak: number,
): number {
  if (attempts <= 0) return 0;
  const accuracy = correct / attempts;
  const latencyScore = clamp01(
    1 - Math.max(0, avgLatencyMs - TARGET_LATENCY_MS) / LATENCY_DECAY_SPAN_MS,
  );
  const streakScore = clamp01(streak / STREAK_SATURATION_COUNT);
  const sampleRamp = clamp01(attempts / UNLOCK_MIN_ATTEMPTS);
  const rawScore = 0.6 * accuracy + 0.25 * latencyScore + 0.15 * streakScore;
  return clamp01(rawScore * sampleRamp);
}

function cloneConfusions(confusions: ConfusionMatrix): ConfusionMatrix {
  const copy: ConfusionMatrix = {};
  for (const [expected, actualMap] of Object.entries(confusions)) {
    copy[expected] = { ...actualMap };
  }
  return copy;
}

function cloneStats(
  stats: Record<string, CharMasteryStats>,
): Record<string, CharMasteryStats> {
  const copy: Record<string, CharMasteryStats> = {};
  for (const [char, entry] of Object.entries(stats)) {
    copy[char] = { ...entry };
  }
  return copy;
}

function applyCharOutcome(
  stats: Record<string, CharMasteryStats>,
  confusions: ConfusionMatrix,
  expectedChar: string,
  actualChar: string,
  latencyMs: number,
): void {
  const existing = stats[expectedChar] ?? createEmptyCharStats(expectedChar, true);
  const clampedLatency = Number.isFinite(latencyMs)
    ? Math.max(0, Math.min(MAX_CLAMPED_LATENCY_MS, latencyMs))
    : TARGET_LATENCY_MS;

  const isCorrect = actualChar === expectedChar;
  const attempts = existing.attempts + 1;
  const exposures = existing.exposures + 1;
  const correct = existing.correct + (isCorrect ? 1 : 0);
  const streak = isCorrect ? existing.streak + 1 : 0;
  const avgLatencyMs =
    existing.attempts === 0
      ? clampedLatency
      : existing.avgLatencyMs * (1 - LATENCY_EMA_ALPHA) + clampedLatency * LATENCY_EMA_ALPHA;
  const confidence = computeConfidence(attempts, correct, avgLatencyMs, streak);

  stats[expectedChar] = {
    ...existing,
    attempts,
    correct,
    avgLatencyMs,
    confidence,
    streak,
    exposures,
  };

  if (actualChar.length > 0 && !isCorrect) {
    const row = confusions[expectedChar] ?? {};
    row[actualChar] = (row[actualChar] ?? 0) + 1;
    confusions[expectedChar] = row;
  }
}

function pickWeightedIndex(weights: readonly number[], rng: () => number): number {
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return 0;
  let threshold = clamp01(rng()) * total;
  for (let i = 0; i < weights.length; i += 1) {
    threshold -= weights[i];
    if (threshold <= 0) return i;
  }
  return weights.length - 1;
}

function sumConfusionsForChar(confusions: ConfusionMatrix, char: string): number {
  const row = confusions[char];
  if (!row) return 0;
  return Object.values(row).reduce((sum, count) => sum + count, 0);
}

/**
 * Creates the initial adaptive curriculum state starting with K and M unlocked.
 */
export function createInitialCurriculumState(): AdaptiveCurriculumState {
  const unlockedChars = KOCH_SEQUENCE.slice(0, INITIAL_UNLOCK_COUNT);
  const unlockedSet = new Set(unlockedChars);
  const stats: Record<string, CharMasteryStats> = {};

  for (const char of KOCH_SEQUENCE) {
    stats[char] = createEmptyCharStats(char, unlockedSet.has(char));
  }

  return {
    unlockedChars: [...unlockedChars],
    stats,
    confusions: {},
    totalDrills: 0,
    unlockedWordCount: getWordsForUnlockedChars(unlockedChars).length,
  };
}

/**
 * Records a drill outcome, updates EMA latency, confidence, and confusion counts,
 * and unlocks the next Koch character when all active characters pass mastery.
 */
export function recordDrillOutcome(
  state: AdaptiveCurriculumState,
  outcome: DrillOutcome,
): DrillOutcomeResult {
  const expected = normalizeSymbol(outcome.expected);
  const actual = normalizeSymbol(outcome.actual);

  if (!expected) {
    return { nextState: state, newlyUnlockedChar: null };
  }

  const nextStats = cloneStats(state.stats);
  const nextConfusions = cloneConfusions(state.confusions);
  const isWord = outcome.targetKind === 'word' || expected.length > 1;

  if (!isWord) {
    applyCharOutcome(nextStats, nextConfusions, expected, actual, outcome.latencyMs);
  } else {
    const expectedChars = expected.replace(/\s+/g, '');
    const actualChars = actual.replace(/\s+/g, '');
    const perCharLatency =
      expectedChars.length > 0 ? outcome.latencyMs / expectedChars.length : outcome.latencyMs;

    for (let i = 0; i < expectedChars.length; i += 1) {
      const expCh = expectedChars[i];
      const actCh = actualChars[i] ?? '';
      if (nextStats[expCh]) {
        applyCharOutcome(nextStats, nextConfusions, expCh, actCh, perCharLatency);
      }
    }
  }

  const nextUnlockedChars = [...state.unlockedChars];
  const allMastered = nextUnlockedChars.every((char) => {
    const entry = nextStats[char];
    return (
      entry !== undefined &&
      entry.attempts >= UNLOCK_MIN_ATTEMPTS &&
      entry.confidence >= UNLOCK_MIN_CONFIDENCE
    );
  });

  let newlyUnlockedChar: string | null = null;
  if (allMastered) {
    const unlockedSet = new Set(nextUnlockedChars);
    const candidate = KOCH_SEQUENCE.find((char) => !unlockedSet.has(char)) ?? null;
    if (candidate) {
      nextUnlockedChars.push(candidate);
      nextStats[candidate] = {
        ...(nextStats[candidate] ?? createEmptyCharStats(candidate, true)),
        unlocked: true,
      };
      newlyUnlockedChar = candidate;
    }
  }

  const unlockedWordCount = getWordsForUnlockedChars(nextUnlockedChars).length;

  return {
    nextState: {
      unlockedChars: nextUnlockedChars,
      stats: nextStats,
      confusions: nextConfusions,
      totalDrills: state.totalDrills + 1,
      unlockedWordCount,
    },
    newlyUnlockedChar,
  };
}

/**
 * Selects the next single-character or real-word drill weighted toward newly introduced,
 * low-confidence, and frequently confused characters.
 */
export function selectNextDrill(
  state: AdaptiveCurriculumState,
  options?: SelectNextDrillOptions,
): DrillPrompt {
  const rng = options?.rng ?? Math.random;
  const activeChars =
    state.unlockedChars.length > 0
      ? state.unlockedChars
      : KOCH_SEQUENCE.slice(0, INITIAL_UNLOCK_COUNT);

  const weights = activeChars.map((char) => {
    const entry = state.stats[char] ?? createEmptyCharStats(char, true);
    const introBoost =
      entry.exposures < NEW_INTRO_EXPOSURE_LIMIT
        ? 4.0 + (NEW_INTRO_EXPOSURE_LIMIT - entry.exposures) * 2.0
        : 0;
    const weaknessWeight = (1 - clamp01(entry.confidence)) * 3.0;
    const confusionCount = sumConfusionsForChar(state.confusions, char);
    const confusionWeight = Math.min(2.0, confusionCount * 0.4);
    return 0.15 + introBoost + weaknessWeight + confusionWeight;
  });

  const focusChar = activeChars[pickWeightedIndex(weights, rng)];
  const focusStats = state.stats[focusChar];
  const isNewIntro = (focusStats?.exposures ?? 0) < NEW_INTRO_EXPOSURE_LIMIT;
  const topConfusion = getTopConfusion(state, focusChar);
  const confusedWith = topConfusion?.char;

  const availableWords = getWordsForUnlockedChars(activeChars);
  const canBlendWords = availableWords.length >= MIN_WORDS_FOR_BLENDING;
  const requestedMix = options?.wordMixRatio;
  const effectiveMixRatio = canBlendWords
    ? clamp01(
        requestedMix ?? (isNewIntro ? NEW_INTRO_WORD_MIX_RATIO : DEFAULT_WORD_MIX_RATIO),
      )
    : 0;

  if (canBlendWords && effectiveMixRatio > 0 && rng() < effectiveMixRatio) {
    const focusedWords = getWordsForUnlockedChars(activeChars, {
      mustIncludeAny: [focusChar],
    });
    const wordPool = focusedWords.length > 0 ? focusedWords : availableWords;
    const wordIndex = Math.min(
      wordPool.length - 1,
      Math.floor(clamp01(rng()) * wordPool.length),
    );
    const targetWord = wordPool[wordIndex];

    return {
      kind: 'word',
      target: targetWord,
      focusChar,
      isNewIntro,
      ...(confusedWith ? { confusedWith } : {}),
    };
  }

  return {
    kind: 'char',
    target: focusChar,
    focusChar,
    isNewIntro,
    ...(confusedWith ? { confusedWith } : {}),
  };
}

/**
 * Returns the most frequent incorrect response recorded for a given expected character.
 */
export function getTopConfusion(
  state: AdaptiveCurriculumState,
  char: string,
): { char: string; count: number } | null {
  const normalized = normalizeSymbol(char);
  const row = state.confusions[normalized];
  if (!row) return null;

  let topChar: string | null = null;
  let topCount = 0;

  for (const [actualChar, count] of Object.entries(row)) {
    if (count > topCount || (count === topCount && count > 0 && topChar !== null && actualChar < topChar)) {
      topChar = actualChar;
      topCount = count;
    }
  }

  if (topChar === null || topCount <= 0) return null;
  return { char: topChar, count: topCount };
}

/**
 * Returns character mastery entries ordered along the full Koch sequence.
 */
export function getMasteryHeatmap(state: AdaptiveCurriculumState): CharMasteryStats[] {
  const unlockedSet = new Set(state.unlockedChars);
  return KOCH_SEQUENCE.map((char) => {
    const entry = state.stats[char];
    if (entry) return { ...entry };
    return createEmptyCharStats(char, unlockedSet.has(char));
  });
}
