import { describe, expect, it } from 'vitest';
import type { SchedulableTimeline } from './types';
import { createWavBlob, encodeTimelineToWav } from './wavExporter';

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.slice(offset, offset + length));
}

function readPcmSamples(wav: Uint8Array): Int16Array {
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const dataBytes = view.getUint32(40, true);
  const sampleCount = dataBytes / 2;
  const result = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    result[i] = view.getInt16(44 + i * 2, true);
  }
  return result;
}

describe('wavExporter', () => {
  it('writes a valid 44-byte RIFF/WAVE 16-bit mono PCM header and expected sample count', () => {
    const timeline: SchedulableTimeline = {
      events: [
        {
          kind: 'tone',
          startMs: 0,
          durationMs: 60,
          endMs: 60,
          charIndex: 0,
          wordIndex: 0,
          elementIndex: 0,
          char: 'E',
          symbol: '.',
        },
        {
          kind: 'gap',
          startMs: 60,
          durationMs: 60,
          endMs: 120,
          charIndex: 0,
          wordIndex: 0,
          elementIndex: 1,
          char: 'E',
          symbol: '',
        },
        {
          kind: 'tone',
          startMs: 120,
          durationMs: 180,
          endMs: 300,
          charIndex: 1,
          wordIndex: 0,
          elementIndex: 0,
          char: 'T',
          symbol: '-',
        },
      ],
      totalDurationMs: 300,
    };

    const sampleRate = 16000;
    const wav = encodeTimelineToWav(timeline, { sampleRate });
    const expectedSamples = Math.round(0.3 * sampleRate); // 4800
    const expectedDataBytes = expectedSamples * 2; // 9600

    expect(wav.byteLength).toBe(44 + expectedDataBytes);

    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    expect(readAscii(wav, 0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + expectedDataBytes);
    expect(readAscii(wav, 8, 4)).toBe('WAVE');
    expect(readAscii(wav, 12, 4)).toBe('fmt ');
    expect(view.getUint32(16, true)).toBe(16); // PCM chunk size
    expect(view.getUint16(20, true)).toBe(1); // AudioFormat PCM
    expect(view.getUint16(22, true)).toBe(1); // Mono
    expect(view.getUint32(24, true)).toBe(sampleRate);
    expect(view.getUint32(28, true)).toBe(sampleRate * 2); // ByteRate
    expect(view.getUint16(32, true)).toBe(2); // BlockAlign
    expect(view.getUint16(34, true)).toBe(16); // BitsPerSample
    expect(readAscii(wav, 36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(expectedDataBytes);
  });

  it('produces non-zero tone regions, exact silence gaps, and click-free ramp edge values', () => {
    const sampleRate = 44100;
    const timeline: SchedulableTimeline = {
      events: [
        {
          kind: 'tone',
          startMs: 0,
          durationMs: 60,
          endMs: 60,
          charIndex: 0,
          wordIndex: 0,
          elementIndex: 0,
          char: 'E',
          symbol: '.',
        },
        {
          kind: 'gap',
          startMs: 60,
          durationMs: 60,
          endMs: 120,
          charIndex: 0,
          wordIndex: 0,
          elementIndex: 1,
          char: 'E',
          symbol: '',
        },
        {
          kind: 'tone',
          startMs: 120,
          durationMs: 80,
          endMs: 200,
          charIndex: 1,
          wordIndex: 0,
          elementIndex: 0,
          char: 'I',
          symbol: '.',
        },
      ],
      totalDurationMs: 200,
    };

    const wav = encodeTimelineToWav(timeline, {
      sampleRate,
      pitchHz: 600,
      timbre: 'sine',
      volume: 0.8,
      rampMs: 5,
    });
    const samples = readPcmSamples(wav);

    const tone1Start = 0;
    const tone1End = Math.round(0.06 * sampleRate);
    const tone2Start = Math.round(0.12 * sampleRate);
    const tone2End = Math.round(0.2 * sampleRate);

    // Click-free edge values at start and end of each tone
    expect(samples[tone1Start]).toBe(0);
    expect(samples[tone1End - 1]).toBe(0);
    expect(samples[tone2Start]).toBe(0);
    expect(samples[tone2End - 1]).toBe(0);

    // Smooth 5ms ramp progression: early ramp sample < sustain peak
    const earlyRampMax = Math.max(
      ...Array.from(samples.slice(0, 20)).map((v) => Math.abs(v)),
    );
    const sustainPeak = Math.max(
      ...Array.from(samples.slice(400, 1500)).map((v) => Math.abs(v)),
    );
    expect(earlyRampMax).toBeLessThan(sustainPeak * 0.25);
    expect(sustainPeak).toBeGreaterThan(20000);

    // Silence gap region is strictly 0
    const gapSlice = samples.slice(tone1End, tone2Start);
    expect(gapSlice.every((s) => s === 0)).toBe(true);
  });

  it('supports warm-triangle, soft-square, empty timelines, and createWavBlob()', () => {
    const timeline: SchedulableTimeline = {
      events: [
        {
          kind: 'tone',
          startMs: 0,
          durationMs: 40,
          endMs: 40,
          charIndex: 0,
          wordIndex: 0,
          elementIndex: 0,
          char: 'E',
          symbol: '.',
        },
      ],
      totalDurationMs: 40,
    };

    const triWav = encodeTimelineToWav(timeline, {
      sampleRate: 22050,
      timbre: 'warm-triangle',
      volume: 0.9,
    });
    const sqWav = encodeTimelineToWav(timeline, {
      sampleRate: 22050,
      timbre: 'soft-square',
      volume: 0.9,
    });
    const mutedWav = encodeTimelineToWav(timeline, {
      sampleRate: 22050,
      volume: 0,
    });

    const triSamples = readPcmSamples(triWav);
    const sqSamples = readPcmSamples(sqWav);
    const mutedSamples = readPcmSamples(mutedWav);

    expect(triSamples.some((s) => s !== 0)).toBe(true);
    expect(sqSamples.some((s) => s !== 0)).toBe(true);
    expect(mutedSamples.every((s) => s === 0)).toBe(true);

    const emptyWav = encodeTimelineToWav({ events: [], totalDurationMs: 0 });
    expect(emptyWav.byteLength).toBe(44);

    const blob = createWavBlob(timeline, { sampleRate: 16000 });
    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(44 + Math.round(0.04 * 16000) * 2);
  });
});
