import type {
  HighlightEvent,
  SchedulableTimeline,
  SchedulableTimelineEvent,
  SchedulerEventMap,
  SchedulerPlaybackState,
} from './types';

export const DEFAULT_LOOKAHEAD_MS = 120;
export const DEFAULT_TICK_INTERVAL_MS = 25;

export interface SidetoneSchedulable {
  ensureContext(): unknown;
  getCurrentTime(): number;
  scheduleTone(startCtxTime: number, durationSec: number): void;
  cancelAndSilence(atCtxTime?: number): void;
}

export interface SequenceSchedulerOptions {
  lookaheadMs?: number;
  tickIntervalMs?: number;
}

interface WordTarget {
  wordIndex: number;
  eventIndex: number;
  startMs: number;
}

type ListenerSet<K extends keyof SchedulerEventMap> = Set<
  (payload: SchedulerEventMap[K]) => void
>;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Hardware-clock lookahead scheduler for Morse timelines.
 * Schedules tone pulses onto WebAudio's `currentTime` ahead of playback
 * while synchronizing visual highlight callbacks.
 */
export class SequenceScheduler {
  private readonly engine: SidetoneSchedulable;
  private readonly lookaheadMs: number;
  private readonly tickIntervalMs: number;

  private timeline: SchedulableTimeline = { events: [], totalDurationMs: 0 };
  private state: SchedulerPlaybackState = 'idle';
  private loop = false;
  private positionMs = 0;
  private nextEventIndex = 0;
  private cycleStartCtxTime = 0;
  private disposed = false;

  private tickIntervalId: ReturnType<typeof setInterval> | null = null;
  private highlightTimers = new Set<ReturnType<typeof setTimeout>>();
  private completionTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly listeners: {
    [K in keyof SchedulerEventMap]: ListenerSet<K>;
  } = {
    highlight: new Set(),
    stateChange: new Set(),
    complete: new Set(),
  };

  constructor(engine: SidetoneSchedulable, options: SequenceSchedulerOptions = {}) {
    this.engine = engine;
    this.lookaheadMs = Math.max(20, options.lookaheadMs ?? DEFAULT_LOOKAHEAD_MS);
    this.tickIntervalMs = Math.max(5, options.tickIntervalMs ?? DEFAULT_TICK_INTERVAL_MS);
  }

  on<K extends keyof SchedulerEventMap>(
    event: K,
    listener: (payload: SchedulerEventMap[K]) => void,
  ): () => void {
    this.listeners[event].add(listener);
    return () => {
      this.off(event, listener);
    };
  }

  off<K extends keyof SchedulerEventMap>(
    event: K,
    listener: (payload: SchedulerEventMap[K]) => void,
  ): void {
    this.listeners[event].delete(listener);
  }

  load(timeline: SchedulableTimeline): void {
    if (this.disposed) {
      return;
    }
    this.stop();
    this.timeline = {
      events: timeline.events.slice(),
      totalDurationMs: Math.max(0, timeline.totalDurationMs),
    };
    this.positionMs = 0;
    this.nextEventIndex = 0;
  }

  play(): void {
    if (this.disposed || this.state === 'playing') {
      return;
    }

    if (this.timeline.events.length === 0 || this.timeline.totalDurationMs <= 0) {
      this.emit('complete', undefined);
      return;
    }

    this.engine.ensureContext();
    const nowCtx = this.engine.getCurrentTime();

    if (this.positionMs >= this.timeline.totalDurationMs) {
      this.positionMs = 0;
    }
    this.nextEventIndex = this.findEventIndexAtPosition(this.positionMs);
    this.cycleStartCtxTime = nowCtx - this.positionMs / 1000;

    this.setState('playing');
    this.tick();

    if (this.getState() === 'playing' && this.tickIntervalId === null) {
      this.tickIntervalId = setInterval(() => {
        this.tick();
      }, this.tickIntervalMs);
    }
  }

  pause(): void {
    if (this.disposed || this.state !== 'playing') {
      return;
    }

    const nowCtx = this.engine.getCurrentTime();
    this.positionMs = this.computeCurrentPositionMs(nowCtx);

    this.stopTickInterval();
    this.clearPendingTimers();
    this.engine.cancelAndSilence(nowCtx);
    this.setState('paused');
  }

  stop(): void {
    if (this.disposed) {
      return;
    }

    const wasActive = this.state !== 'idle';
    this.stopTickInterval();
    this.clearPendingTimers();

    if (wasActive) {
      this.engine.cancelAndSilence(this.engine.getCurrentTime());
    }

    this.positionMs = 0;
    this.nextEventIndex = 0;

    if (wasActive) {
      this.setState('idle');
    }
  }

  setLoop(loop: boolean): void {
    this.loop = loop;
    if (loop && this.completionTimer !== null) {
      clearTimeout(this.completionTimer);
      this.completionTimer = null;
    } else if (!loop && this.state === 'playing') {
      this.tick();
    }
  }

  isLoop(): boolean {
    return this.loop;
  }

  seekToWord(wordIndex: number): void {
    if (this.disposed) {
      return;
    }
    const targets = this.collectWordTargets();
    if (targets.length === 0) {
      return;
    }

    let target = targets[targets.length - 1];
    if (wordIndex <= targets[0].wordIndex) {
      target = targets[0];
    } else {
      for (const candidate of targets) {
        if (candidate.wordIndex >= wordIndex) {
          target = candidate;
          break;
        }
      }
    }

    this.positionMs = target.startMs;
    this.nextEventIndex = target.eventIndex;

    if (this.state === 'playing') {
      const nowCtx = this.engine.getCurrentTime();
      this.clearPendingTimers();
      this.engine.cancelAndSilence(nowCtx);
      this.cycleStartCtxTime = nowCtx - this.positionMs / 1000;
      this.tick();
    } else {
      const ev = this.timeline.events[target.eventIndex];
      if (ev) {
        this.emit('highlight', this.toHighlightEvent(ev));
      }
    }
  }

  stepWord(delta: -1 | 1): void {
    if (this.disposed) {
      return;
    }
    const targets = this.collectWordTargets();
    if (targets.length === 0) {
      return;
    }

    const currentPos = this.getPositionMs();
    let currentTargetIdx = 0;
    for (let i = 0; i < targets.length; i++) {
      if (targets[i].startMs <= currentPos + 1) {
        currentTargetIdx = i;
      } else {
        break;
      }
    }

    const nextIdx = clamp(currentTargetIdx + delta, 0, targets.length - 1);
    this.seekToWord(targets[nextIdx].wordIndex);
  }

  getState(): SchedulerPlaybackState {
    return this.state;
  }

  getPositionMs(): number {
    if (this.state === 'playing') {
      return this.computeCurrentPositionMs(this.engine.getCurrentTime());
    }
    return this.positionMs;
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.stop();
    this.disposed = true;
    this.listeners.highlight.clear();
    this.listeners.stateChange.clear();
    this.listeners.complete.clear();
  }

  private tick(): void {
    if (this.disposed || this.state !== 'playing') {
      return;
    }

    const { events, totalDurationMs } = this.timeline;
    const nowCtx = this.engine.getCurrentTime();
    const horizonCtx = nowCtx + this.lookaheadMs / 1000;

    while (this.state === 'playing') {
      if (this.nextEventIndex < events.length) {
        const ev = events[this.nextEventIndex];
        const evStartCtx = this.cycleStartCtxTime + ev.startMs / 1000;
        if (evStartCtx > horizonCtx) {
          break;
        }
        this.scheduleEvent(ev, evStartCtx, nowCtx);
        this.nextEventIndex += 1;
      } else if (this.loop && totalDurationMs > 0) {
        const nextCycleCtx = this.cycleStartCtxTime + totalDurationMs / 1000;
        if (nextCycleCtx > horizonCtx) {
          break;
        }
        this.cycleStartCtxTime = nextCycleCtx;
        this.nextEventIndex = 0;
      } else {
        const endCtx = this.cycleStartCtxTime + totalDurationMs / 1000;
        if (nowCtx >= endCtx) {
          this.finishPlayback();
        } else {
          this.scheduleCompletionTimer((endCtx - nowCtx) * 1000);
        }
        break;
      }
    }
  }

  private scheduleEvent(
    ev: SchedulableTimelineEvent,
    evStartCtx: number,
    nowCtx: number,
  ): void {
    const evEndCtx = this.cycleStartCtxTime + ev.endMs / 1000;
    if (evEndCtx <= nowCtx) {
      return;
    }

    if (ev.kind === 'tone') {
      if (evStartCtx < nowCtx) {
        const remainingSec = evEndCtx - nowCtx;
        if (remainingSec > 0) {
          this.engine.scheduleTone(nowCtx, remainingSec);
        }
      } else {
        const durationSec = ev.durationMs / 1000;
        if (durationSec > 0) {
          this.engine.scheduleTone(evStartCtx, durationSec);
        }
      }
    }

    const delayMs = Math.max(0, (evStartCtx - nowCtx) * 1000);
    const payload = this.toHighlightEvent(ev);
    if (delayMs <= 1) {
      this.emit('highlight', payload);
    } else {
      const timer = setTimeout(() => {
        this.highlightTimers.delete(timer);
        if (!this.disposed && this.state === 'playing') {
          this.emit('highlight', payload);
        }
      }, delayMs);
      this.highlightTimers.add(timer);
    }
  }

  private scheduleCompletionTimer(delayMs: number): void {
    if (this.completionTimer !== null) {
      clearTimeout(this.completionTimer);
    }
    this.completionTimer = setTimeout(() => {
      this.completionTimer = null;
      if (!this.disposed && this.state === 'playing' && !this.loop) {
        this.finishPlayback();
      }
    }, Math.max(0, delayMs));
  }

  private finishPlayback(): void {
    if (this.state !== 'playing') {
      return;
    }
    this.stopTickInterval();
    this.clearPendingTimers();
    this.positionMs = 0;
    this.nextEventIndex = 0;
    this.setState('idle');
    this.emit('complete', undefined);
  }

  private computeCurrentPositionMs(nowCtx: number): number {
    const { totalDurationMs } = this.timeline;
    if (totalDurationMs <= 0) {
      return 0;
    }
    const elapsedMs = Math.max(0, (nowCtx - this.cycleStartCtxTime) * 1000);
    if (this.loop) {
      return elapsedMs % totalDurationMs;
    }
    return clamp(elapsedMs, 0, totalDurationMs);
  }

  private findEventIndexAtPosition(positionMs: number): number {
    const events = this.timeline.events;
    for (let i = 0; i < events.length; i++) {
      if (events[i].endMs > positionMs) {
        return i;
      }
    }
    return events.length;
  }

  private collectWordTargets(): WordTarget[] {
    const targets: WordTarget[] = [];
    const byWord = new Map<number, WordTarget>();
    const events = this.timeline.events;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.wordIndex < 0) {
        continue;
      }
      const existing = byWord.get(ev.wordIndex);
      if (!existing) {
        const target: WordTarget = {
          wordIndex: ev.wordIndex,
          eventIndex: i,
          startMs: ev.startMs,
        };
        byWord.set(ev.wordIndex, target);
        targets.push(target);
      } else if (events[existing.eventIndex].kind !== 'tone' && ev.kind === 'tone') {
        existing.eventIndex = i;
        existing.startMs = ev.startMs;
      }
    }

    return targets;
  }

  private toHighlightEvent(ev: SchedulableTimelineEvent): HighlightEvent {
    const total = this.timeline.totalDurationMs;
    const progress = total > 0 ? clamp(ev.startMs / total, 0, 1) : 0;
    return {
      charIndex: ev.charIndex,
      wordIndex: ev.wordIndex,
      elementIndex: ev.elementIndex,
      char: ev.char,
      symbol: ev.symbol,
      progress,
    };
  }

  private setState(next: SchedulerPlaybackState): void {
    if (this.state === next) {
      return;
    }
    this.state = next;
    this.emit('stateChange', next);
  }

  private emit<K extends keyof SchedulerEventMap>(
    event: K,
    payload: SchedulerEventMap[K],
  ): void {
    for (const listener of Array.from(this.listeners[event])) {
      listener(payload);
    }
  }

  private stopTickInterval(): void {
    if (this.tickIntervalId !== null) {
      clearInterval(this.tickIntervalId);
      this.tickIntervalId = null;
    }
  }

  private clearPendingTimers(): void {
    for (const timer of this.highlightTimers) {
      clearTimeout(timer);
    }
    this.highlightTimers.clear();
    if (this.completionTimer !== null) {
      clearTimeout(this.completionTimer);
      this.completionTimer = null;
    }
  }
}
