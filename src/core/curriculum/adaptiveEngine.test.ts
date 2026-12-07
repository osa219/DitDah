import { describe, expect, it } from 'vitest';
import { KOCH_SEQUENCE, encodeChar, getWordsForUnlockedChars } from '../morse/dictionary';
import {
  type AdaptiveCurriculumState,
  SANDBOX_PRESETS,
  createInitialCurriculumState,
  getMasteryHeatmap,
  getTopConfusion,
  recordDrillOutcome,
  selectNextDrill,
} from './index';

function createSequenceRng(values: readonly number[]): () => number {
  let idx = 0;
  return () => {
    const val = values[idx % values.length];
    idx += 1;
    return val;
  };
}

function masterCharacter(
  initialState: AdaptiveCurriculumState,
  char: string,
  attempts = 6,
  latencyMs = 900,
): { state: AdaptiveCurriculumState; unlocked: string | null } {
  let state = initialState;
  let unlocked: string | null = null;
  for (let i = 0; i < attempts; i += 1) {
    const res = recordDrillOutcome(state, {
      expected: char,
      actual: char,
      latencyMs,
      targetKind: 'char',
    });
    state = res.nextState;
    if (res.newlyUnlockedChar) {
      unlocked = res.newlyUnlockedChar;
    }
  }
  return { state, unlocked };
}

describe('adaptiveEngine', () => {
  it('initializes with K and M unlocked and full Koch heatmap', () => {
    const state = createInitialCurriculumState();
    expect(state.unlockedChars).toEqual(['K', 'M']);
    expect(state.totalDrills).toBe(0);
    expect(state.unlockedWordCount).toBe(getWordsForUnlockedChars(['K', 'M']).length);

    const heatmap = getMasteryHeatmap(state);
    expect(heatmap).toHaveLength(KOCH_SEQUENCE.length);
    expect(heatmap[0]).toMatchObject({ char: 'K', unlocked: true, attempts: 0, confidence: 0 });
    expect(heatmap[1]).toMatchObject({ char: 'M', unlocked: true, attempts: 0, confidence: 0 });
    expect(heatmap[2]).toMatchObject({ char: 'U', unlocked: false, attempts: 0, confidence: 0 });
  });

  it('tracks accuracy, EMA latency, streak, and immutability on outcomes', () => {
    const initial = createInitialCurriculumState();
    const first = recordDrillOutcome(initial, {
      expected: 'k',
      actual: 'K',
      latencyMs: 1000,
    });

    expect(initial.totalDrills).toBe(0);
    expect(initial.stats.K.attempts).toBe(0);

    expect(first.newlyUnlockedChar).toBeNull();
    expect(first.nextState.totalDrills).toBe(1);
    expect(first.nextState.stats.K.attempts).toBe(1);
    expect(first.nextState.stats.K.correct).toBe(1);
    expect(first.nextState.stats.K.avgLatencyMs).toBe(1000);
    expect(first.nextState.stats.K.streak).toBe(1);
    expect(first.nextState.stats.K.exposures).toBe(1);
    expect(first.nextState.stats.K.confidence).toBeGreaterThan(0);

    const second = recordDrillOutcome(first.nextState, {
      expected: 'K',
      actual: 'M',
      latencyMs: 1800,
    });

    expect(second.nextState.stats.K.attempts).toBe(2);
    expect(second.nextState.stats.K.correct).toBe(1);
    expect(second.nextState.stats.K.streak).toBe(0);
    // EMA: 1000 * 0.75 + 1800 * 0.25 = 1200
    expect(second.nextState.stats.K.avgLatencyMs).toBeCloseTo(1200, 5);
    expect(getTopConfusion(second.nextState, 'K')).toEqual({ char: 'M', count: 1 });
  });

  it('tracks confusion matrix and reports top confusion deterministically', () => {
    let state = createInitialCurriculumState();
    expect(getTopConfusion(state, 'K')).toBeNull();

    state = recordDrillOutcome(state, { expected: 'K', actual: 'M', latencyMs: 1100 }).nextState;
    state = recordDrillOutcome(state, { expected: 'K', actual: 'U', latencyMs: 1100 }).nextState;
    state = recordDrillOutcome(state, { expected: 'K', actual: 'U', latencyMs: 1100 }).nextState;

    expect(getTopConfusion(state, 'K')).toEqual({ char: 'U', count: 2 });
    expect(getTopConfusion(state, 'M')).toBeNull();
  });

  it('unlocks the next Koch character only when all unlocked characters reach mastery', () => {
    let state = createInitialCurriculumState();

    // Master K completely, leave M untouched -> should not unlock U yet
    const afterK = masterCharacter(state, 'K', 6, 900);
    state = afterK.state;
    expect(afterK.unlocked).toBeNull();
    expect(state.unlockedChars).toEqual(['K', 'M']);

    // Very slow responses on M (4000ms) keep confidence below 0.78 even with 6/6 accuracy
    const slowM = masterCharacter(state, 'M', 6, 4000);
    expect(slowM.unlocked).toBeNull();
    expect(slowM.state.stats.M.confidence).toBeLessThan(0.78);

    // Fast accurate responses on M push confidence >= 0.78 and unlock U
    const fastM = masterCharacter(state, 'M', 6, 900);
    state = fastM.state;
    expect(fastM.unlocked).toBe('U');
    expect(state.unlockedChars).toEqual(['K', 'M', 'U']);
    expect(state.stats.U.unlocked).toBe(true);
    expect(state.stats.U.exposures).toBe(0);

    // Slow-then-fast recovery also unlocks once EMA latency drops into range
    const recoveredM = masterCharacter(slowM.state, 'M', 6, 800);
    expect(recoveredM.unlocked).toBe('U');
  });

  it('prioritizes newly unlocked chars and attaches top confusion to prompts', () => {
    let state = createInitialCurriculumState();
    state = masterCharacter(state, 'K', 6, 850).state;
    state = masterCharacter(state, 'M', 6, 850).state;
    expect(state.unlockedChars).toEqual(['K', 'M', 'U']);

    // Add a confusion on U
    state = recordDrillOutcome(state, { expected: 'U', actual: 'K', latencyMs: 1100 }).nextState;
    expect(state.stats.U.exposures).toBe(1);

    // rng = 0.92 picks the highest-weighted last char ('U', exposures=1 < 3)
    const prompt = selectNextDrill(state, {
      rng: createSequenceRng([0.92, 0.99]),
      wordMixRatio: 0,
    });

    expect(prompt.kind).toBe('char');
    expect(prompt.target).toBe('U');
    expect(prompt.focusChar).toBe('U');
    expect(prompt.isNewIntro).toBe(true);
    expect(prompt.confusedWith).toBe('K');
  });

  it('stays on single-char drills until at least 2 real words unlock, then blends real words once K, M, U, R, E, S are active', () => {
    const initial = createInitialCurriculumState();
    expect(getWordsForUnlockedChars(initial.unlockedChars).length).toBeLessThan(2);

    const earlyPrompt = selectNextDrill(initial, {
      rng: createSequenceRng([0.1, 0.0]),
      wordMixRatio: 1,
    });
    expect(earlyPrompt.kind).toBe('char');

    // Progress sequentially through K, M -> U -> R -> E -> S
    let state = initial;
    for (const char of ['K', 'M', 'U', 'R', 'E']) {
      state = masterCharacter(state, char, 6, 850).state;
    }

    expect(state.unlockedChars).toEqual(['K', 'M', 'U', 'R', 'E', 'S']);
    const unlockedWords = getWordsForUnlockedChars(state.unlockedChars);
    expect(unlockedWords.length).toBeGreaterThanOrEqual(2);
    expect(state.unlockedWordCount).toBe(unlockedWords.length);

    // With wordMixRatio = 1 and rng favoring S (newly unlocked), selects a real word containing S
    const wordPrompt = selectNextDrill(state, {
      rng: createSequenceRng([0.95, 0.2, 0.0]),
      wordMixRatio: 1,
    });

    expect(wordPrompt.kind).toBe('word');
    expect(unlockedWords).toContain(wordPrompt.target);
    expect(wordPrompt.focusChar).toBe('S');
    expect(wordPrompt.target).toContain('S');
    expect(wordPrompt.isNewIntro).toBe(true);
  });

  it('updates per-character stats when recording word drill outcomes', () => {
    let state = createInitialCurriculumState();
    for (const char of ['K', 'M', 'U', 'R', 'E']) {
      state = masterCharacter(state, char, 6, 850).state;
    }

    const res = recordDrillOutcome(state, {
      expected: 'SURE',
      actual: 'SUXE',
      latencyMs: 2400,
      targetKind: 'word',
    });

    expect(res.nextState.stats.S.attempts).toBe(1);
    expect(res.nextState.stats.S.correct).toBe(1);
    expect(res.nextState.stats.R.attempts).toBe(7);
    expect(res.nextState.stats.R.streak).toBe(0);
    expect(getTopConfusion(res.nextState, 'R')).toEqual({ char: 'X', count: 1 });
  });

  it('ignores empty expected input without mutating or advancing drills', () => {
    const initial = createInitialCurriculumState();
    const res = recordDrillOutcome(initial, { expected: '   ', actual: 'K', latencyMs: 500 });
    expect(res.nextState).toBe(initial);
    expect(res.newlyUnlockedChar).toBeNull();
  });
});

describe('SANDBOX_PRESETS', () => {
  it('provides non-empty curated starter presets across categories with encodable symbols', () => {
    expect(SANDBOX_PRESETS.length).toBeGreaterThanOrEqual(8);
    const categories = new Set(SANDBOX_PRESETS.map((p) => p.category));
    expect(categories.has('phrases')).toBe(true);
    expect(categories.has('callsigns')).toBe(true);
    expect(categories.has('curiosities')).toBe(true);
    expect(categories.has('practice')).toBe(true);

    const ids = new Set<string>();
    for (const preset of SANDBOX_PRESETS) {
      expect(preset.id.length).toBeGreaterThan(0);
      expect(ids.has(preset.id)).toBe(false);
      ids.add(preset.id);
      expect(preset.title.length).toBeGreaterThan(0);
      expect(preset.text.trim().length).toBeGreaterThan(0);
      for (const ch of preset.text.replace(/\s+/g, '')) {
        expect(encodeChar(ch)).toBeDefined();
      }
    }
  });
});
