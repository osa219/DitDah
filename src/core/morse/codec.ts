/**
 * Morse AST encoder/decoder and sample-accurate scheduling timeline builder.
 */

import { decodeCode, encodeChar, PROSIGNS } from './dictionary';
import type { TimingMetrics } from './timing';

export type MorseElement = '.' | '-';

export interface MorseCharToken {
  char: string;
  symbol: string;
  elements: MorseElement[];
  isProsign: boolean;
  unsupported?: boolean;
}

export interface MorseWordToken {
  word: string;
  chars: MorseCharToken[];
}

export interface MorseAst {
  input: string;
  words: MorseWordToken[];
}

export interface TimelineEvent {
  kind: 'tone' | 'gap';
  startMs: number;
  durationMs: number;
  endMs: number;
  charIndex: number;
  wordIndex: number;
  elementIndex: number;
  char: string;
  symbol: string;
}

export interface MorseTimeline {
  events: TimelineEvent[];
  totalDurationMs: number;
  ast: MorseAst;
}

function toElements(symbol: string): MorseElement[] {
  const elements: MorseElement[] = [];
  for (let i = 0; i < symbol.length; i++) {
    const ch = symbol[i];
    if (ch === '.' || ch === '-') {
      elements.push(ch);
    }
  }
  return elements;
}

function tokenizeWord(rawWord: string): MorseCharToken[] {
  const tokens: MorseCharToken[] = [];
  let i = 0;
  while (i < rawWord.length) {
    if (rawWord[i] === '<') {
      const closeIndex = rawWord.indexOf('>', i + 1);
      if (closeIndex !== -1 && closeIndex - i <= 8) {
        const candidate = rawWord.slice(i, closeIndex + 1).toUpperCase();
        if (candidate in PROSIGNS) {
          const symbol = PROSIGNS[candidate];
          tokens.push({
            char: candidate,
            symbol,
            elements: toElements(symbol),
            isProsign: true,
          });
          i = closeIndex + 1;
          continue;
        }
      }
    }

    const ch = rawWord[i].toUpperCase();
    const symbol = encodeChar(ch);
    if (symbol) {
      tokens.push({
        char: ch,
        symbol,
        elements: toElements(symbol),
        isProsign: false,
      });
    } else {
      tokens.push({
        char: rawWord[i],
        symbol: '',
        elements: [],
        isProsign: false,
        unsupported: true,
      });
    }
    i++;
  }
  return tokens;
}

/**
 * Parses arbitrary text (including prosigns like `<AR>`, `<BT>`) into a Morse AST.
 */
export function encodeTextToAst(text: string): MorseAst {
  const trimmed = text.trim();
  if (!trimmed) {
    return { input: text, words: [] };
  }

  const rawWords = trimmed.split(/\s+/);
  const words: MorseWordToken[] = rawWords.map((word) => ({
    word: word.toUpperCase(),
    chars: tokenizeWord(word),
  }));

  return { input: text, words };
}

/**
 * Encodes text into a readable Morse string (` ` between characters, ` / ` between words).
 */
export function encodeTextToMorseString(text: string): string {
  const ast = encodeTextToAst(text);
  const encodedWords: string[] = [];

  for (const word of ast.words) {
    const encodedChars: string[] = [];
    for (const token of word.chars) {
      if (token.symbol) {
        encodedChars.push(token.symbol);
      }
    }
    if (encodedChars.length > 0) {
      encodedWords.push(encodedChars.join(' '));
    }
  }

  return encodedWords.join(' / ');
}

/**
 * Decodes a Morse string (` ` between characters, `/` or 2+ spaces between words) to text.
 */
export function decodeMorseStringToText(morse: string): string {
  const trimmed = morse.trim();
  if (!trimmed) return '';

  const wordSegments = trimmed.split(/(?:\s*\/\s*|\s{2,})/);
  const decodedWords: string[] = [];

  for (const segment of wordSegments) {
    const cleanSegment = segment.trim();
    if (!cleanSegment) continue;

    const codes = cleanSegment.split(/\s+/);
    let decodedWord = '';
    for (const code of codes) {
      if (!code) continue;
      const ch = decodeCode(code);
      if (ch !== undefined) {
        decodedWord += ch;
      }
    }
    if (decodedWord.length > 0) {
      decodedWords.push(decodedWord);
    }
  }

  return decodedWords.join(' ');
}

/**
 * Builds a contiguous, sample-accurate tone/gap timeline from text and `TimingMetrics`.
 */
export function buildTimeline(text: string, timing: TimingMetrics): MorseTimeline {
  const ast = encodeTextToAst(text);
  const events: TimelineEvent[] = [];

  const playableWords = ast.words
    .map((word) => word.chars.filter((c) => c.elements.length > 0))
    .filter((chars) => chars.length > 0);

  let cursorMs = 0;
  let globalCharIndex = 0;

  for (let wordIndex = 0; wordIndex < playableWords.length; wordIndex++) {
    const chars = playableWords[wordIndex];

    for (let cIdx = 0; cIdx < chars.length; cIdx++) {
      const token = chars[cIdx];
      const charIndex = globalCharIndex++;

      for (let elIdx = 0; elIdx < token.elements.length; elIdx++) {
        const el = token.elements[elIdx];
        const durationMs = el === '.' ? timing.ditMs : timing.dahMs;
        const startMs = cursorMs;
        const endMs = startMs + durationMs;

        events.push({
          kind: 'tone',
          startMs,
          durationMs,
          endMs,
          charIndex,
          wordIndex,
          elementIndex: elIdx,
          char: token.char,
          symbol: token.symbol,
        });
        cursorMs = endMs;

        if (elIdx < token.elements.length - 1) {
          const gapStart = cursorMs;
          const gapEnd = gapStart + timing.intraCharGapMs;
          events.push({
            kind: 'gap',
            startMs: gapStart,
            durationMs: timing.intraCharGapMs,
            endMs: gapEnd,
            charIndex,
            wordIndex,
            elementIndex: elIdx,
            char: token.char,
            symbol: token.symbol,
          });
          cursorMs = gapEnd;
        }
      }

      if (cIdx < chars.length - 1) {
        const gapStart = cursorMs;
        const gapEnd = gapStart + timing.interCharGapMs;
        events.push({
          kind: 'gap',
          startMs: gapStart,
          durationMs: timing.interCharGapMs,
          endMs: gapEnd,
          charIndex,
          wordIndex,
          elementIndex: -1,
          char: token.char,
          symbol: token.symbol,
        });
        cursorMs = gapEnd;
      }
    }

    if (wordIndex < playableWords.length - 1) {
      const gapStart = cursorMs;
      const gapEnd = gapStart + timing.wordGapMs;
      events.push({
        kind: 'gap',
        startMs: gapStart,
        durationMs: timing.wordGapMs,
        endMs: gapEnd,
        charIndex: globalCharIndex - 1,
        wordIndex,
        elementIndex: -1,
        char: ' ',
        symbol: '/',
      });
      cursorMs = gapEnd;
    }
  }

  return {
    events,
    totalDurationMs: cursorMs,
    ast,
  };
}
