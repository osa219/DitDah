import { describe, expect, it } from 'vitest';
import {
  buildUnlockedStarterDispatch,
  DAILY_WIRE_PACK,
  evaluateWordGuess,
  filterDispatches,
  formatMaskedWord,
  getDailyFeaturedDispatch,
  isDispatchUnlocked,
  tokenizeDispatchWords,
} from './dailyWire';

describe('dailyWire engine', () => {
  it('tokenizes words and preserves trailing punctuation cleanly', () => {
    const tokens = tokenizeDispatchWords('  Hello, World! 73.  ');
    expect(tokens).toEqual([
      { index: 0, raw: 'Hello,', normalized: 'HELLO', trailingPunct: ',' },
      { index: 1, raw: 'World!', normalized: 'WORLD', trailingPunct: '!' },
      { index: 2, raw: '73.', normalized: '73', trailingPunct: '.' },
    ]);
  });

  it('evaluates unlocked character filtering accurately', () => {
    const kmuresDispatch = DAILY_WIRE_PACK.find((item) => item.id === 'wire-kmures-1');
    expect(kmuresDispatch).toBeDefined();

    expect(isDispatchUnlocked(kmuresDispatch!, ['K', 'M'])).toBe(false);
    expect(isDispatchUnlocked(kmuresDispatch!, ['K', 'M', 'U', 'R', 'E', 'S'])).toBe(true);

    const starter = buildUnlockedStarterDispatch(['K', 'M', 'U', 'R', 'E', 'S'], 2);
    expect(starter).not.toBeNull();
    expect(isDispatchUnlocked(starter!, ['K', 'M', 'U', 'R', 'E', 'S'])).toBe(true);
    expect(tokenizeDispatchWords(starter!.text).length).toBeGreaterThanOrEqual(3);

    const tooEarly = buildUnlockedStarterDispatch(['K', 'M']);
    expect(tooEarly).toBeNull();
  });

  it('filters by category and unlocked-only mode', () => {
    const riddles = filterDispatches(DAILY_WIRE_PACK, { category: 'riddle' });
    expect(riddles.length).toBeGreaterThanOrEqual(5);
    expect(riddles.every((d) => d.category === 'riddle')).toBe(true);

    const unlockedAll = filterDispatches(DAILY_WIRE_PACK, {
      unlockedOnly: true,
      unlockedChars: ['K', 'M', 'U', 'R', 'E', 'S'],
    });
    expect(unlockedAll.length).toBeGreaterThanOrEqual(2);
    expect(
      unlockedAll.every((d) => isDispatchUnlocked(d, ['K', 'M', 'U', 'R', 'E', 'S'])),
    ).toBe(true);
  });

  it('picks a deterministic featured dispatch per calendar date', () => {
    const pickA = getDailyFeaturedDispatch(DAILY_WIRE_PACK, '2026-12-08');
    const pickB = getDailyFeaturedDispatch(DAILY_WIRE_PACK, '2026-12-08');
    expect(pickA.id).toBe(pickB.id);
    expect(DAILY_WIRE_PACK.some((d) => d.id === pickA.id)).toBe(true);
  });

  it('evaluates word guesses and formats spoiler blocks accurately', () => {
    const exact = evaluateWordGuess('SIGNAL', ' signal ');
    expect(exact.matched).toBe(true);
    expect(exact.charMatches).toEqual([true, true, true, true, true, true]);

    const nearMiss = evaluateWordGuess('SIGNAL', 'SIGMAL');
    expect(nearMiss.matched).toBe(false);
    expect(nearMiss.charMatches).toEqual([true, true, true, false, true, true]);

    const token = tokenizeDispatchWords('WIRE!')[0];
    expect(formatMaskedWord(token, 'masked', 0)).toBe('████!');
    expect(formatMaskedWord(token, 'masked', 2)).toBe('WI██!');
    expect(formatMaskedWord(token, 'decoded', 0)).toBe('WIRE!');
    expect(formatMaskedWord(token, 'revealed', 0)).toBe('WIRE!');
  });
});
