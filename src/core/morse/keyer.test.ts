import { describe, expect, it } from 'vitest';
import {
  KeyerEngine,
  SignalSampleBuffer,
  type KeyerTimerAdapter,
} from './index';

class FakeClockTimers implements KeyerTimerAdapter {
  private currentMs = 0;
  private nextId = 1;
  private tasks = new Map<number, { fireAt: number; fn: () => void }>();

  now(): number {
    return this.currentMs;
  }

  setTimeout(fn: () => void, delayMs: number): number {
    const id = this.nextId++;
    this.tasks.set(id, { fireAt: this.currentMs + Math.max(0, delayMs), fn });
    return id;
  }

  clearTimeout(handle: unknown): void {
    if (typeof handle === 'number') {
      this.tasks.delete(handle);
    }
  }

  advanceBy(deltaMs: number): void {
    const target = this.currentMs + deltaMs;
    while (true) {
      let nextTask: { id: number; fireAt: number; fn: () => void } | null = null;
      for (const [id, task] of this.tasks.entries()) {
        if (task.fireAt <= target && (!nextTask || task.fireAt < nextTask.fireAt)) {
          nextTask = { id, ...task };
        }
      }
      if (!nextTask) break;
      this.tasks.delete(nextTask.id);
      this.currentMs = nextTask.fireAt;
      nextTask.fn();
    }
    this.currentMs = target;
  }
}

describe('SignalSampleBuffer', () => {
  it('stores ring samples and intervals with zero-allocation copy path', () => {
    const buffer = new SignalSampleBuffer(4);
    buffer.pushSample(10, true, 1);
    buffer.pushSample(20, false, 0);
    buffer.pushSample(30, true, 1);
    buffer.pushSample(40, false, 0);
    buffer.pushSample(50, true, 1); // overwrites oldest (10)

    expect(buffer.size).toBe(4);
    const outTs = new Float64Array(4);
    const outLv = new Float32Array(4);
    const count = buffer.copyRecentSamples(outTs, outLv, 25);
    expect(count).toBe(3);
    expect(Array.from(outTs.slice(0, count))).toEqual([30, 40, 50]);

    buffer.beginTone(100);
    buffer.endTone(160, '.');
    buffer.beginTone(220);
    expect(buffer.getIntervals()).toEqual([
      { startMs: 100, endMs: 160, element: '.' },
      { startMs: 220, endMs: null },
    ]);

    buffer.clear();
    expect(buffer.size).toBe(0);
    expect(buffer.getIntervals()).toEqual([]);
  });
});

describe('KeyerEngine', () => {
  it('decodes Straight Strict with exact 1:3 hold and 1:3:7 gap ratios', () => {
    const timers = new FakeClockTimers();
    const engine = new KeyerEngine({
      mode: 'straight-strict',
      characterWpm: 20, // dit = 60ms, dah = 180ms, charGap = 180ms, wordGap = 420ms
      timers,
    });

    const chars: string[] = [];
    const words: string[] = [];
    const elements: string[] = [];
    engine.on('character', (e) => chars.push(e.char));
    engine.on('word', (e) => words.push(e.word));
    engine.on('element', (e) => elements.push(e.element));

    // Send 'A' (.-)
    engine.handleInput({ kind: 'straightDown', timestampMs: 0, source: 'kb' });
    timers.advanceBy(60);
    engine.handleInput({ kind: 'straightUp', timestampMs: 60, source: 'kb' });

    timers.advanceBy(60); // intra-char gap
    engine.handleInput({ kind: 'straightDown', timestampMs: 120, source: 'kb' });
    timers.advanceBy(180);
    engine.handleInput({ kind: 'straightUp', timestampMs: 300, source: 'kb' });

    // Before 180ms inter-char gap completes, character must NOT be committed
    timers.advanceBy(179);
    expect(chars).toEqual([]);

    // At 180ms inter-char gap, 'A' commits
    timers.advanceBy(1);
    expect(chars).toEqual(['A']);
    expect(words).toEqual([]);

    // Total word gap = 420ms from last keyUp (180 + 240 = 420)
    timers.advanceBy(239);
    expect(words).toEqual([]);
    timers.advanceBy(1);
    expect(words).toEqual(['A']);
    expect(elements).toEqual(['.', '-']);

    engine.dispose();
  });

  it('adapts dit estimate and uses forgiving commit window in Straight Adaptive mode', () => {
    const timers = new FakeClockTimers();
    const engine = new KeyerEngine({
      mode: 'straight-adaptive',
      characterWpm: 20, // initial dit = 60ms
      timers,
    });

    const wpmUpdates: number[] = [];
    const chars: string[] = [];
    engine.on('wpmUpdate', (e) => wpmUpdates.push(e.ditMs));
    engine.on('character', (e) => chars.push(e.char));

    // Send slightly slower dits (~80ms)
    engine.handleInput({ kind: 'straightDown', timestampMs: 0, source: 'kb' });
    timers.advanceBy(80);
    engine.handleInput({ kind: 'straightUp', timestampMs: 80, source: 'kb' });

    expect(wpmUpdates).toHaveLength(1);
    expect(engine.getEstimatedDitMs()).toBeGreaterThan(60);

    // At strict 180ms, adaptive forgiving commit window has NOT yet flushed 'E'
    timers.advanceBy(180);
    expect(chars).toEqual([]);

    // After forgiving gap elapses, character commits
    timers.advanceBy(150);
    expect(chars).toEqual(['E']);

    engine.dispose();
  });

  it('stops after current element in Iambic Mode A when both paddles release', () => {
    const timers = new FakeClockTimers();
    const engine = new KeyerEngine({
      mode: 'iambic-a',
      characterWpm: 20, // dit = 60ms, dah = 180ms
      timers,
    });

    const elements: string[] = [];
    const chars: string[] = [];
    engine.on('element', (e) => elements.push(e.element));
    engine.on('character', (e) => chars.push(e.char));

    // Squeeze dit + dah, then release both during the first dit
    engine.handleInput({ kind: 'ditDown', timestampMs: 0, source: 'paddle' });
    timers.advanceBy(20);
    engine.handleInput({ kind: 'dahDown', timestampMs: 20, source: 'paddle' });
    timers.advanceBy(15);
    engine.handleInput({ kind: 'ditUp', timestampMs: 35, source: 'paddle' });
    engine.handleInput({ kind: 'dahUp', timestampMs: 35, source: 'paddle' });

    timers.advanceBy(400);
    expect(elements).toEqual(['.']);
    expect(chars).toEqual(['E']);

    engine.dispose();
  });

  it('completes extra opposite element on squeeze release in Iambic Mode B', () => {
    const timers = new FakeClockTimers();
    const engine = new KeyerEngine({
      mode: 'iambic-b',
      characterWpm: 20, // dit = 60ms, dah = 180ms
      timers,
    });

    const elements: string[] = [];
    const chars: string[] = [];
    engine.on('element', (e) => elements.push(e.element));
    engine.on('character', (e) => chars.push(e.char));

    // Squeeze dit + dah, then release both during the first dit -> produces '.-' ('A')
    engine.handleInput({ kind: 'ditDown', timestampMs: 0, source: 'paddle' });
    timers.advanceBy(20);
    engine.handleInput({ kind: 'dahDown', timestampMs: 20, source: 'paddle' });
    timers.advanceBy(15);
    engine.handleInput({ kind: 'ditUp', timestampMs: 35, source: 'paddle' });
    engine.handleInput({ kind: 'dahUp', timestampMs: 35, source: 'paddle' });

    timers.advanceBy(600);
    expect(elements).toEqual(['.', '-']);
    expect(chars).toEqual(['A']);

    // Continuous squeeze alternates .-.-
    const alternating: string[] = [];
    const unsub = engine.on('element', (e) => alternating.push(e.element));
    engine.handleInput({ kind: 'ditDown', timestampMs: 1000, source: 'paddle' });
    engine.handleInput({ kind: 'dahDown', timestampMs: 1000, source: 'paddle' });
    timers.advanceBy(60 + 60 + 180 + 60 + 60 + 60 + 180 + 10);
    engine.handleInput({ kind: 'ditUp', timestampMs: 1670, source: 'paddle' });
    engine.handleInput({ kind: 'dahUp', timestampMs: 1670, source: 'paddle' });
    timers.advanceBy(300);
    unsub();

    expect(alternating.slice(0, 4)).toEqual(['.', '-', '.', '-']);
    engine.dispose();
  });

  it('stops emitting after dispose()', () => {
    const timers = new FakeClockTimers();
    const engine = new KeyerEngine({ mode: 'straight-strict', timers });
    const events: string[] = [];
    engine.onAny((ev) => events.push(ev.type));

    engine.handleInput({ kind: 'straightDown', timestampMs: 0, source: 'kb' });
    engine.dispose();

    timers.advanceBy(500);
    engine.handleInput({ kind: 'straightUp', timestampMs: 500, source: 'kb' });
    expect(events).toEqual(['toneStart', 'stateChange']);
    expect(engine.getState().disposed).toBe(true);
  });
});
