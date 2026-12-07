/**
 * PARIS standard timing, ARRL Farnsworth spacing, Wordsworth word-gap scaling,
 * and element timing symmetry classification.
 */

export interface TimingConfig {
  characterWpm: number;
  effectiveWpm: number;
  wordGapMultiplier?: number;
}

export interface TimingMetrics {
  characterWpm: number;
  effectiveWpm: number;
  wordGapMultiplier: number;
  ditMs: number;
  dahMs: number;
  intraCharGapMs: number;
  farnsworthUnitMs: number;
  interCharGapMs: number;
  wordGapMs: number;
}

export interface TimingSymmetryResult {
  element: '.' | '-';
  actualMs: number;
  targetMs: number;
  ratio: number;
  deviationMs: number;
  rating: 'short' | 'locked' | 'long';
  normalizedOffset: number;
}

const SYMMETRY_LOCKED_TOLERANCE = 0.2;

function assertPositiveFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive finite number (received ${value}).`);
  }
}

/**
 * Computes PARIS dit/dah durations, ARRL Farnsworth inter-character spacing,
 * and Wordsworth-scaled word gaps.
 */
export function calculateTiming(config: TimingConfig): TimingMetrics {
  assertPositiveFinite(config.characterWpm, 'characterWpm');
  assertPositiveFinite(config.effectiveWpm, 'effectiveWpm');

  const wordGapMultiplier = config.wordGapMultiplier ?? 1;
  assertPositiveFinite(wordGapMultiplier, 'wordGapMultiplier');

  const characterWpm = config.characterWpm;
  const effectiveWpm = Math.min(config.effectiveWpm, characterWpm);

  const ditMs = 1200 / characterWpm;
  const dahMs = 3 * ditMs;
  const intraCharGapMs = ditMs;

  const farnsworthUnitMs =
    effectiveWpm < characterWpm
      ? (60000 / effectiveWpm - 31 * ditMs) / 19
      : ditMs;

  const interCharGapMs = 3 * farnsworthUnitMs;
  const wordGapMs = 7 * farnsworthUnitMs * wordGapMultiplier;

  return {
    characterWpm,
    effectiveWpm,
    wordGapMultiplier,
    ditMs,
    dahMs,
    intraCharGapMs,
    farnsworthUnitMs,
    interCharGapMs,
    wordGapMs,
  };
}

/**
 * Evaluates a keyed element duration against the expected PARIS target duration.
 */
export function classifyTimingSymmetry(
  durationMs: number,
  expectedType: '.' | '-',
  ditMs: number,
): TimingSymmetryResult {
  assertPositiveFinite(ditMs, 'ditMs');

  const actualMs = Number.isFinite(durationMs) && durationMs >= 0 ? durationMs : 0;
  const targetMs = expectedType === '.' ? ditMs : 3 * ditMs;
  const ratio = actualMs / targetMs;
  const deviationMs = actualMs - targetMs;

  let rating: 'short' | 'locked' | 'long';
  if (ratio < 1 - SYMMETRY_LOCKED_TOLERANCE) {
    rating = 'short';
  } else if (ratio > 1 + SYMMETRY_LOCKED_TOLERANCE) {
    rating = 'long';
  } else {
    rating = 'locked';
  }

  const rawOffset = (actualMs - targetMs) / targetMs;
  const normalizedOffset = Math.max(-1, Math.min(1, rawOffset));

  return {
    element: expectedType,
    actualMs,
    targetMs,
    ratio,
    deviationMs,
    rating,
    normalizedOffset,
  };
}
