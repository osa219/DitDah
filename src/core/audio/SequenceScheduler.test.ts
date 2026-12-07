import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SequenceScheduler, type SidetoneSchedulable } from './SequenceScheduler';
import type { HighlightEvent, SchedulableTimeline, SchedulerPlaybackState } from './types';

function createClockBackedMockEngine() {
  const scheduledTones: Array<{ startCtxTime: number; durationSec: number }> = [];
  const silencedAt: number[] = [];
  let ensureCount = 0;
  const startTimeMs = Date.now();

  const engine: SidetoneSchedulable = {
    ensureContext() {
      ensureCount += 1;
    },
    getCurrentTime() {
      return (Date.now() - startTimeMs) / 1000;
    },
    scheduleTone(startCtxTime: number, durationSec: number) {
      scheduledTones.push({ startCtxTime, durationSec });
    },
    cancelAndSilence(atCtxTime = 0) {
      silencedAt.push(atCtxTime);
    },
  };

  return {
    engine,
    scheduledTones,
    silencedAt,
    getEnsureCount: () => ensureCount,
  };
}

function buildSampleTimeline(): SchedulableTimeline {
  // Word 0: "E" (dit 60ms) + inter-word gap (180ms)
  // Word 1: "T" (dah 180ms)
  return {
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
        durationMs: 180,
        endMs: 240,
        charIndex: 1,
        wordIndex: 0,
        elementIndex: 0,
        char: ' ',
        symbol: ' ',
      },
      {
        kind: 'tone',
        startMs: 240,
        durationMs: 180,
        endMs: 420,
        charIndex: 2,
        wordIndex: 1,
        elementIndex: 0,
        char: 'T',
        symbol: '-',
      },
    ],
    totalDurationMs: 420,
  };
}

describe('SequenceScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('schedules tones ahead onto hardware clock within the lookahead window and emits highlights + complete', () => {
    const mock = createClockBackedMockEngine();
    const scheduler = new SequenceScheduler(mock.engine, {
      lookaheadMs: 120,
      tickIntervalMs: 25,
    });
    const timeline = buildSampleTimeline();

    const highlights: HighlightEvent[] = [];
    const states: SchedulerPlaybackState[] = [];
    let completed = 0;

    scheduler.on('highlight', (ev) => highlights.push(ev));
    scheduler.on('stateChange', (st) => states.push(st));
    scheduler.on('complete', () => {
      completed += 1;
    });

    scheduler.load(timeline);
    scheduler.play();

    expect(scheduler.getState()).toBe('playing');
    expect(states).toEqual(['playing']);
    expect(mock.getEnsureCount()).toBe(1);

    // At t = 0ms, lookahead = 120ms -> event 0 (0..60ms) is scheduled immediately,
    // while event 2 (240..420ms) is NOT yet within the 120ms lookahead window.
    expect(mock.scheduledTones).toHaveLength(1);
    expect(mock.scheduledTones[0].startCtxTime).toBeCloseTo(0, 6);
    expect(mock.scheduledTones[0].durationSec).toBeCloseTo(0.06, 6);
    expect(highlights.map((h) => h.char)).toEqual(['E']);

    // Advance 100ms -> horizon = 220ms (still < 240ms), gap at 60ms highlighted
    vi.advanceTimersByTime(100);
    expect(mock.scheduledTones).toHaveLength(1);
    expect(highlights.map((h) => h.char)).toEqual(['E', ' ']);

    // Advance 25ms (t = 125ms, horizon = 245ms >= 240ms) -> second tone scheduled ahead!
    vi.advanceTimersByTime(25);
    expect(mock.scheduledTones).toHaveLength(2);
    expect(mock.scheduledTones[1].startCtxTime).toBeCloseTo(0.24, 6);
    expect(mock.scheduledTones[1].durationSec).toBeCloseTo(0.18, 6);

    // Advance past 420ms -> second tone highlighted and playback completes
    vi.advanceTimersByTime(310);
    expect(highlights.map((h) => h.char)).toEqual(['E', ' ', 'T']);
    expect(completed).toBe(1);
    expect(scheduler.getState()).toBe('idle');
    expect(states).toEqual(['playing', 'idle']);
  });

  it('supports pause(), play() resume, and stop()', () => {
    const mock = createClockBackedMockEngine();
    const scheduler = new SequenceScheduler(mock.engine, {
      lookaheadMs: 120,
      tickIntervalMs: 25,
    });
    const timeline = buildSampleTimeline();
    const states: SchedulerPlaybackState[] = [];
    scheduler.on('stateChange', (st) => states.push(st));

    scheduler.load(timeline);
    scheduler.play();

    // Advance 30ms into first tone (0..60ms)
    vi.advanceTimersByTime(30);
    scheduler.pause();

    expect(scheduler.getState()).toBe('paused');
    expect(mock.silencedAt).toHaveLength(1);
    expect(scheduler.getPositionMs()).toBeCloseTo(30, 1);

    // Time passes while paused; position must remain frozen
    vi.advanceTimersByTime(500);
    expect(scheduler.getPositionMs()).toBeCloseTo(30, 1);

    // Resume playback: remaining 30ms of first tone should be scheduled at current ctx time
    const prevTones = mock.scheduledTones.length;
    scheduler.play();
    expect(scheduler.getState()).toBe('playing');
    expect(mock.scheduledTones.length).toBe(prevTones + 1);
    expect(mock.scheduledTones[prevTones].durationSec).toBeCloseTo(0.03, 5);

    // Stop resets state and position
    scheduler.stop();
    expect(scheduler.getState()).toBe('idle');
    expect(scheduler.getPositionMs()).toBe(0);
    expect(states).toEqual(['playing', 'paused', 'playing', 'idle']);
  });

  it('loops seamlessly across cycles when setLoop(true) is enabled', () => {
    const mock = createClockBackedMockEngine();
    const scheduler = new SequenceScheduler(mock.engine, {
      lookaheadMs: 120,
      tickIntervalMs: 25,
    });
    const timeline: SchedulableTimeline = {
      events: [
        {
          kind: 'tone',
          startMs: 0,
          durationMs: 50,
          endMs: 50,
          charIndex: 0,
          wordIndex: 0,
          elementIndex: 0,
          char: 'E',
          symbol: '.',
        },
        {
          kind: 'gap',
          startMs: 50,
          durationMs: 50,
          endMs: 100,
          charIndex: 0,
          wordIndex: 0,
          elementIndex: 1,
          char: 'E',
          symbol: '',
        },
      ],
      totalDurationMs: 100,
    };

    let completed = 0;
    scheduler.on('complete', () => {
      completed += 1;
    });
    scheduler.setLoop(true);
    scheduler.load(timeline);
    scheduler.play();

    // Advance 320ms -> at least 3 cycles scheduled without completing
    vi.advanceTimersByTime(320);
    expect(completed).toBe(0);
    expect(scheduler.getState()).toBe('playing');
    expect(mock.scheduledTones.length).toBeGreaterThanOrEqual(4);
    expect(mock.scheduledTones[0].startCtxTime).toBeCloseTo(0, 6);
    expect(mock.scheduledTones[1].startCtxTime).toBeCloseTo(0.1, 6);
    expect(mock.scheduledTones[2].startCtxTime).toBeCloseTo(0.2, 6);
    expect(mock.scheduledTones[3].startCtxTime).toBeCloseTo(0.3, 6);

    scheduler.setLoop(false);
    vi.advanceTimersByTime(200);
    expect(completed).toBe(1);
    expect(scheduler.getState()).toBe('idle');
  });

  it('supports seekToWord() and stepWord() while paused and while playing', () => {
    const mock = createClockBackedMockEngine();
    const scheduler = new SequenceScheduler(mock.engine);
    const timeline = buildSampleTimeline();
    const highlights: HighlightEvent[] = [];
    scheduler.on('highlight', (ev) => highlights.push(ev));

    scheduler.load(timeline);

    // Step forward from word 0 -> word 1 while idle
    scheduler.stepWord(1);
    expect(scheduler.getPositionMs()).toBe(240);
    expect(highlights[highlights.length - 1].wordIndex).toBe(1);
    expect(highlights[highlights.length - 1].char).toBe('T');

    // Step back from word 1 -> word 0
    scheduler.stepWord(-1);
    expect(scheduler.getPositionMs()).toBe(0);
    expect(highlights[highlights.length - 1].wordIndex).toBe(0);

    // Seek directly while playing
    scheduler.play();
    scheduler.seekToWord(1);
    expect(mock.silencedAt.length).toBeGreaterThanOrEqual(1);
    expect(mock.scheduledTones[mock.scheduledTones.length - 1].durationSec).toBeCloseTo(0.18, 6);
    expect(highlights[highlights.length - 1].char).toBe('T');

    scheduler.dispose();
    expect(scheduler.isDisposed()).toBe(true);
    expect(scheduler.getState()).toBe('idle');
  });

  it('completes immediately for an empty timeline', () => {
    const mock = createClockBackedMockEngine();
    const scheduler = new SequenceScheduler(mock.engine);
    let completed = 0;
    scheduler.on('complete', () => {
      completed += 1;
    });

    scheduler.load({ events: [], totalDurationMs: 0 });
    scheduler.play();

    expect(completed).toBe(1);
    expect(scheduler.getState()).toBe('idle');
  });
});
