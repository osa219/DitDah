import { describe, expect, it } from 'vitest';
import {
  buildTimeline,
  calculateTiming,
  decodeMorseStringToText,
  encodeTextToAst,
  encodeTextToMorseString,
} from './index';

describe('morse codec', () => {
  it('encodes text and prosigns into a structured AST', () => {
    const ast = encodeTextToAst('cq <kn>');
    expect(ast.words).toHaveLength(2);
    expect(ast.words[0].word).toBe('CQ');
    expect(ast.words[0].chars.map((c) => c.char)).toEqual(['C', 'Q']);
    expect(ast.words[0].chars[0].elements).toEqual(['-', '.', '-', '.']);

    expect(ast.words[1].chars).toHaveLength(1);
    expect(ast.words[1].chars[0]).toMatchObject({
      char: '<KN>',
      symbol: '-.--.',
      isProsign: true,
    });
  });

  it('round-trips text through Morse strings and supports slash or multi-space word gaps', () => {
    const morse = encodeTextToMorseString('HELLO WORLD');
    expect(morse).toBe('.... . .-.. .-.. --- / .-- --- .-. .-.. -..');
    expect(decodeMorseStringToText(morse)).toBe('HELLO WORLD');
    expect(decodeMorseStringToText('.... . .-.. .-.. ---   .-- --- .-. .-.. -..')).toBe(
      'HELLO WORLD',
    );
    expect(decodeMorseStringToText('-..-.')).toBe('/');
    expect(decodeMorseStringToText('...---...')).toBe('<SOS>');
    expect(decodeMorseStringToText('')).toBe('');
  });

  it('builds a contiguous PARIS-accurate timeline', () => {
    const timing = calculateTiming({ characterWpm: 20, effectiveWpm: 20 });
    const timeline = buildTimeline('PARIS PARIS', timing);

    expect(timeline.events.length).toBeGreaterThan(0);
    expect(timeline.events[0].startMs).toBe(0);

    for (let i = 0; i < timeline.events.length; i++) {
      const ev = timeline.events[i];
      expect(ev.endMs).toBeCloseTo(ev.startMs + ev.durationMs, 6);
      if (i > 0) {
        expect(ev.startMs).toBeCloseTo(timeline.events[i - 1].endMs, 6);
      }
    }

    // Two PARIS words (43 dits each) + 1 word gap (7 dits) = 93 dits = 5580ms at 20 WPM
    expect(timeline.totalDurationMs).toBeCloseTo(93 * timing.ditMs, 6);
    expect(timeline.events[timeline.events.length - 1].kind).toBe('tone');

    const empty = buildTimeline('   ', timing);
    expect(empty.events).toEqual([]);
    expect(empty.totalDurationMs).toBe(0);
  });
});
