import { describe, expect, it } from 'vitest';
import { calculateTiming, classifyTimingSymmetry } from './index';

describe('morse timing', () => {
  it('computes PARIS timing when effectiveWpm equals characterWpm', () => {
    const t = calculateTiming({ characterWpm: 20, effectiveWpm: 20 });
    expect(t.ditMs).toBe(60);
    expect(t.dahMs).toBe(180);
    expect(t.intraCharGapMs).toBe(60);
    expect(t.farnsworthUnitMs).toBe(60);
    expect(t.interCharGapMs).toBe(180);
    expect(t.wordGapMs).toBe(420);
    expect(t.wordGapMultiplier).toBe(1);

    // 31 character-element dits + 19 spacing dits = 50 dits = 3000ms for PARIS at 20 WPM
    expect(31 * t.ditMs + 4 * t.interCharGapMs + t.wordGapMs).toBeCloseTo(3000, 6);
  });

  it('computes ARRL Farnsworth spacing when effectiveWpm < characterWpm', () => {
    const t = calculateTiming({ characterWpm: 20, effectiveWpm: 10 });
    expect(t.ditMs).toBe(60);
    expect(t.dahMs).toBe(180);
    expect(t.intraCharGapMs).toBe(60);

    const expectedFarnsworthUnit = (60000 / 10 - 31 * 60) / 19;
    expect(t.farnsworthUnitMs).toBeCloseTo(expectedFarnsworthUnit, 6);
    expect(t.interCharGapMs).toBeCloseTo(3 * expectedFarnsworthUnit, 6);
    expect(t.wordGapMs).toBeCloseTo(7 * expectedFarnsworthUnit, 6);

    // Total PARIS word cycle equals 60000 / 10 = 6000ms
    expect(31 * t.ditMs + 4 * t.interCharGapMs + t.wordGapMs).toBeCloseTo(6000, 6);
  });

  it('applies Wordsworth wordGapMultiplier and clamps effectiveWpm to characterWpm', () => {
    const t = calculateTiming({
      characterWpm: 20,
      effectiveWpm: 28,
      wordGapMultiplier: 2,
    });
    expect(t.effectiveWpm).toBe(20);
    expect(t.farnsworthUnitMs).toBe(60);
    expect(t.wordGapMs).toBe(840);
  });

  it('throws on non-positive or non-finite parameters', () => {
    expect(() => calculateTiming({ characterWpm: 0, effectiveWpm: 10 })).toThrow(RangeError);
    expect(() => calculateTiming({ characterWpm: 20, effectiveWpm: -5 })).toThrow(RangeError);
    expect(() =>
      calculateTiming({ characterWpm: 20, effectiveWpm: 15, wordGapMultiplier: 0 }),
    ).toThrow(RangeError);
  });

  it('classifies timing symmetry accurately for dits and dahs', () => {
    const lockedDit = classifyTimingSymmetry(60, '.', 60);
    expect(lockedDit.rating).toBe('locked');
    expect(lockedDit.targetMs).toBe(60);
    expect(lockedDit.ratio).toBe(1);
    expect(lockedDit.deviationMs).toBe(0);
    expect(lockedDit.normalizedOffset).toBe(0);

    const shortDah = classifyTimingSymmetry(120, '-', 60);
    expect(shortDah.rating).toBe('short');
    expect(shortDah.targetMs).toBe(180);
    expect(shortDah.deviationMs).toBe(-60);
    expect(shortDah.normalizedOffset).toBeCloseTo(-1 / 3, 6);

    const longDit = classifyTimingSymmetry(150, '.', 60);
    expect(longDit.rating).toBe('long');
    expect(longDit.normalizedOffset).toBe(1);
  });
});
