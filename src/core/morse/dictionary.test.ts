import { describe, expect, it } from 'vitest';
import {
  KOCH_SEQUENCE,
  LETTERS,
  MORSE_DECODE_MAP,
  MORSE_ENCODE_MAP,
  NUMBERS,
  PROSIGNS,
  PUNCTUATION,
  WORD_LEXICON,
  charsToBitmask,
  decodeCode,
  encodeChar,
  getWordsForUnlockedChars,
  isWordBuildable,
  letterBitmask,
} from './index';

describe('morse dictionary', () => {
  it('defines complete ITU-R M.1677-1 tables for letters, numbers, punctuation, and prosigns', () => {
    expect(Object.keys(LETTERS)).toHaveLength(26);
    expect(Object.keys(NUMBERS)).toHaveLength(10);
    expect(Object.keys(PUNCTUATION).length).toBeGreaterThanOrEqual(16);
    expect(Object.keys(PROSIGNS)).toEqual([
      '<AR>',
      '<AS>',
      '<BT>',
      '<KN>',
      '<SK>',
      '<SOS>',
    ]);

    expect(encodeChar('a')).toBe('.-');
    expect(encodeChar('K')).toBe('-.-');
    expect(encodeChar('5')).toBe('.....');
    expect(encodeChar('<ar>')).toBe('.-.-.');
    expect(encodeChar('<SOS>')).toBe('...---...');
    expect(encodeChar('')).toBeUndefined();

    expect(decodeCode('.-')).toBe('A');
    expect(decodeCode('---')).toBe('O');
    expect(decodeCode('-----')).toBe('0');
    expect(decodeCode('.-.-.-')).toBe('.');
    expect(decodeCode('...-.-')).toBe('<SK>');
    expect(decodeCode('...---...')).toBe('<SOS>');
    expect(decodeCode('........')).toBeUndefined();

    for (const [letter, code] of Object.entries(LETTERS)) {
      expect(MORSE_ENCODE_MAP[letter]).toBe(code);
      expect(MORSE_DECODE_MAP[code]).toBe(letter);
    }
    for (const [digit, code] of Object.entries(NUMBERS)) {
      expect(MORSE_ENCODE_MAP[digit]).toBe(code);
      expect(MORSE_DECODE_MAP[code]).toBe(digit);
    }
  });

  it('defines the 40-character Koch sequence without duplicates', () => {
    expect(KOCH_SEQUENCE).toHaveLength(40);
    expect(KOCH_SEQUENCE.slice(0, 6)).toEqual(['K', 'M', 'U', 'R', 'E', 'S']);
    expect(new Set(KOCH_SEQUENCE).size).toBe(40);
    for (const ch of KOCH_SEQUENCE) {
      expect(encodeChar(ch)).toBeDefined();
    }
  });

  it('contains 400+ unique uppercase real English words in WORD_LEXICON', () => {
    expect(WORD_LEXICON.length).toBeGreaterThanOrEqual(400);
    expect(new Set(WORD_LEXICON).size).toBe(WORD_LEXICON.length);
    for (const word of WORD_LEXICON) {
      expect(word).toMatch(/^[A-Z]{2,}$/);
    }
  });

  it('computes accurate 26-bit letter bitmasks and buildability checks', () => {
    expect(letterBitmask('A')).toBe(1);
    expect(letterBitmask('Z')).toBe(1 << 25);
    expect(letterBitmask('abc')).toBe(0b111);
    expect(charsToBitmask(['K', 'M', '5'])).toBe((1 << 10) | (1 << 12));

    expect(isWordBuildable('USER', ['K', 'M', 'U', 'R', 'E', 'S'])).toBe(true);
    expect(isWordBuildable('user', ['k', 'm', 'u', 'r', 'e', 's'])).toBe(true);
    expect(isWordBuildable('TEST', ['K', 'M', 'U', 'R', 'E', 'S'])).toBe(false);
    expect(isWordBuildable('', ['K', 'M', 'U', 'R', 'E', 'S'])).toBe(false);
  });

  it('provides rich early Koch word coverage and supports filtering options', () => {
    expect(getWordsForUnlockedChars(['K', 'M'])).toEqual([]);

    const stage1Words = getWordsForUnlockedChars(['K', 'M', 'U', 'R', 'E', 'S']);
    for (const expectedWord of [
      'ME',
      'US',
      'SUM',
      'SUE',
      'USE',
      'RUE',
      'RUM',
      'EMU',
      'MUSE',
      'USER',
      'SURE',
      'RUSE',
    ]) {
      expect(stage1Words).toContain(expectedWord);
    }

    const stage2Words = getWordsForUnlockedChars([
      'K',
      'M',
      'U',
      'R',
      'E',
      'S',
      'N',
      'A',
      'P',
      'T',
    ]);
    expect(stage2Words.length).toBeGreaterThan(stage1Words.length * 3);

    const fourLetterWithK = getWordsForUnlockedChars(
      ['K', 'M', 'U', 'R', 'E', 'S'],
      {
        minLength: 4,
        maxLength: 4,
        mustIncludeAny: ['K'],
        limit: 5,
      },
    );
    expect(fourLetterWithK.length).toBeGreaterThan(0);
    expect(fourLetterWithK.length).toBeLessThanOrEqual(5);
    for (const w of fourLetterWithK) {
      expect(w).toHaveLength(4);
      expect(w).toContain('K');
    }
  });
});
