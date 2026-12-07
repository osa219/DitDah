/**
 * Real-time telegraph keyer engine (Straight Adaptive, Straight Strict, Iambic Mode A & B)
 * and zero-allocation ring buffer for 60fps signal visualization.
 */

import type { KeyerInputEvent } from '../contracts/inputSource';
import type { MorseElement } from './codec';
import { decodeCode } from './dictionary';
import {
  calculateTiming,
  classifyTimingSymmetry,
  type TimingMetrics,
  type TimingSymmetryResult,
} from './timing';

export type KeyerMode =
  | 'straight-adaptive'
  | 'straight-strict'
  | 'iambic-a'
  | 'iambic-b';

export interface SignalSample {
  timestampMs: number;
  active: boolean;
  level: number;
}

export interface SignalInterval {
  startMs: number;
  endMs: number | null;
  element?: MorseElement;
}

/**
 * Fixed-capacity pre-allocated ring buffer recording signal samples and tone intervals
 * without per-frame or per-keystroke heap allocations.
 */
export class SignalSampleBuffer {
  readonly capacity: number;
  private readonly timestamps: Float64Array;
  private readonly states: Uint8Array;
  private readonly levels: Float32Array;
  private writeIndex = 0;
  private count = 0;

  private readonly intervalStarts: Float64Array;
  private readonly intervalEnds: Float64Array;
  private readonly intervalElements: Uint8Array;
  private intervalWriteIndex = 0;
  private intervalTotalCount = 0;
  private hasOpenInterval = false;

  constructor(capacity = 512) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new RangeError(`SignalSampleBuffer capacity must be a positive integer (got ${capacity}).`);
    }
    this.capacity = capacity;
    this.timestamps = new Float64Array(capacity);
    this.states = new Uint8Array(capacity);
    this.levels = new Float32Array(capacity);

    this.intervalStarts = new Float64Array(capacity);
    this.intervalEnds = new Float64Array(capacity);
    this.intervalElements = new Uint8Array(capacity);
  }

  get size(): number {
    return this.count;
  }

  get intervalCount(): number {
    return this.intervalTotalCount;
  }

  pushSample(timestampMs: number, active: boolean, level = active ? 1 : 0): void {
    this.timestamps[this.writeIndex] = timestampMs;
    this.states[this.writeIndex] = active ? 1 : 0;
    this.levels[this.writeIndex] = level;

    this.writeIndex = (this.writeIndex + 1) % this.capacity;
    if (this.count < this.capacity) {
      this.count++;
    }
  }

  beginTone(timestampMs: number): void {
    this.intervalStarts[this.intervalWriteIndex] = timestampMs;
    this.intervalEnds[this.intervalWriteIndex] = Number.NaN;
    this.intervalElements[this.intervalWriteIndex] = 0;
    this.hasOpenInterval = true;
    this.intervalWriteIndex = (this.intervalWriteIndex + 1) % this.capacity;
    if (this.intervalTotalCount < this.capacity) {
      this.intervalTotalCount++;
    }
  }

  endTone(timestampMs: number, element?: MorseElement): void {
    if (!this.hasOpenInterval || this.intervalTotalCount === 0) return;
    const lastIdx = (this.intervalWriteIndex - 1 + this.capacity) % this.capacity;
    this.intervalEnds[lastIdx] = timestampMs;
    this.intervalElements[lastIdx] = element === '.' ? 1 : element === '-' ? 2 : 0;
    this.hasOpenInterval = false;
  }

  /**
   * Zero-allocation copy of recent sample timestamps and signal levels into caller-owned buffers.
   * Returns the number of samples written.
   */
  copyRecentSamples(
    outTimestamps: Float64Array,
    outLevels: Float32Array,
    sinceMs = Number.NEGATIVE_INFINITY,
  ): number {
    const maxOut = Math.min(outTimestamps.length, outLevels.length);
    const startOffset = this.count === this.capacity ? this.writeIndex : 0;
    let written = 0;

    for (let i = 0; i < this.count && written < maxOut; i++) {
      const idx = (startOffset + i) % this.capacity;
      const ts = this.timestamps[idx];
      if (ts >= sinceMs) {
        outTimestamps[written] = ts;
        outLevels[written] = this.levels[idx];
        written++;
      }
    }
    return written;
  }

  getSamples(sinceMs = Number.NEGATIVE_INFINITY): SignalSample[] {
    const result: SignalSample[] = [];
    const startOffset = this.count === this.capacity ? this.writeIndex : 0;
    for (let i = 0; i < this.count; i++) {
      const idx = (startOffset + i) % this.capacity;
      const ts = this.timestamps[idx];
      if (ts >= sinceMs) {
        result.push({
          timestampMs: ts,
          active: this.states[idx] === 1,
          level: this.levels[idx],
        });
      }
    }
    return result;
  }

  getIntervals(sinceMs = Number.NEGATIVE_INFINITY): SignalInterval[] {
    const result: SignalInterval[] = [];
    const startOffset =
      this.intervalTotalCount === this.capacity ? this.intervalWriteIndex : 0;
    for (let i = 0; i < this.intervalTotalCount; i++) {
      const idx = (startOffset + i) % this.capacity;
      const startMs = this.intervalStarts[idx];
      const rawEnd = this.intervalEnds[idx];
      const endMs = Number.isNaN(rawEnd) ? null : rawEnd;
      if (endMs === null || endMs >= sinceMs || startMs >= sinceMs) {
        const elCode = this.intervalElements[idx];
        const interval: SignalInterval = { startMs, endMs };
        if (elCode === 1) interval.element = '.';
        else if (elCode === 2) interval.element = '-';
        result.push(interval);
      }
    }
    return result;
  }

  clear(): void {
    this.writeIndex = 0;
    this.count = 0;
    this.intervalWriteIndex = 0;
    this.intervalTotalCount = 0;
    this.hasOpenInterval = false;
  }
}

export interface KeyerTimerAdapter {
  now(): number;
  setTimeout(fn: () => void, delayMs: number): unknown;
  clearTimeout(handle: unknown): void;
}

const DEFAULT_TIMER_ADAPTER: KeyerTimerAdapter = {
  now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  setTimeout: (fn, delayMs) => globalThis.setTimeout(fn, delayMs),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface KeyerEngineOptions {
  mode?: KeyerMode;
  characterWpm?: number;
  effectiveWpm?: number;
  wordGapMultiplier?: number;
  bufferCapacity?: number;
  timers?: KeyerTimerAdapter;
}

export interface ToneStartEvent {
  timestampMs: number;
  source: string;
  mode: KeyerMode;
  paddle: 'straight' | 'dit' | 'dah';
}

export interface ToneEndEvent {
  timestampMs: number;
  durationMs: number;
  element: MorseElement;
  source: string;
  mode: KeyerMode;
}

export interface ElementEvent {
  element: MorseElement;
  durationMs: number;
  timestampMs: number;
  pattern: string;
  mode: KeyerMode;
}

export interface CharacterEvent {
  char: string;
  pattern: string;
  timestampMs: number;
  isProsign: boolean;
}

export interface WordEvent {
  word: string;
  timestampMs: number;
}

export interface WpmUpdateEvent {
  characterWpm: number;
  effectiveWpm: number;
  ditMs: number;
}

export interface KeyerStateChangeEvent {
  keyDown: boolean;
  mode: KeyerMode;
  activeBuffer: string;
  currentWord: string;
  timestampMs: number;
}

export interface KeyerEngineEventMap {
  toneStart: ToneStartEvent;
  toneEnd: ToneEndEvent;
  element: ElementEvent;
  character: CharacterEvent;
  word: WordEvent;
  symmetry: TimingSymmetryResult;
  wpmUpdate: WpmUpdateEvent;
  stateChange: KeyerStateChangeEvent;
}

export type KeyerEngineEventName = keyof KeyerEngineEventMap;

export type KeyerEngineEvent = {
  [K in KeyerEngineEventName]: { type: K; payload: KeyerEngineEventMap[K] };
}[KeyerEngineEventName];

type ListenerMap = {
  [K in KeyerEngineEventName]: Set<(payload: KeyerEngineEventMap[K]) => void>;
};

const ADAPTIVE_EMA_ALPHA = 0.25;
const ADAPTIVE_CHAR_GAP_FACTOR = 1.35;
const ADAPTIVE_MIN_CHAR_DITS = 4.0;
const ADAPTIVE_WORD_GAP_FACTOR = 1.15;
const ADAPTIVE_MIN_WORD_DITS = 7.5;

/**
 * Deterministic Morse keyer state machine supporting Straight Adaptive, Straight Strict,
 * Iambic Mode A, and Iambic Mode B modes.
 */
export class KeyerEngine {
  private mode: KeyerMode;
  private characterWpm: number;
  private effectiveWpm: number;
  private wordGapMultiplier: number;
  private timing: TimingMetrics;
  private estimatedDitMs: number;

  private readonly timers: KeyerTimerAdapter;
  readonly buffer: SignalSampleBuffer;

  private readonly listeners: ListenerMap = {
    toneStart: new Set(),
    toneEnd: new Set(),
    element: new Set(),
    character: new Set(),
    word: new Set(),
    symmetry: new Set(),
    wpmUpdate: new Set(),
    stateChange: new Set(),
  };
  private readonly anyListeners = new Set<(event: KeyerEngineEvent) => void>();

  private disposed = false;

  // Straight key state
  private straightKeyDown = false;
  private straightToneStartMs = 0;
  private straightSource = '';

  // Iambic paddle state
  private ditHeld = false;
  private dahHeld = false;
  private iambicPhase: 'idle' | 'tone' | 'gap' = 'idle';
  private currentIambicElement: MorseElement | null = null;
  private oppositeLatched = false;
  private iambicSource = '';

  // Decoded accumulation
  private activePattern = '';
  private currentWord = '';

  // Pending timer handles
  private charTimer: unknown = null;
  private wordTimer: unknown = null;
  private elementTimer: unknown = null;

  constructor(options: KeyerEngineOptions = {}) {
    this.mode = options.mode ?? 'straight-adaptive';
    this.characterWpm = options.characterWpm ?? 18;
    this.effectiveWpm = options.effectiveWpm ?? this.characterWpm;
    this.wordGapMultiplier = options.wordGapMultiplier ?? 1;
    this.timing = calculateTiming({
      characterWpm: this.characterWpm,
      effectiveWpm: this.effectiveWpm,
      wordGapMultiplier: this.wordGapMultiplier,
    });
    this.estimatedDitMs = this.timing.ditMs;
    this.timers = options.timers ?? DEFAULT_TIMER_ADAPTER;
    this.buffer = new SignalSampleBuffer(options.bufferCapacity ?? 512);
  }

  on<K extends KeyerEngineEventName>(
    event: K,
    listener: (payload: KeyerEngineEventMap[K]) => void,
  ): () => void {
    this.listeners[event].add(listener);
    return () => {
      this.listeners[event].delete(listener);
    };
  }

  onAny(listener: (event: KeyerEngineEvent) => void): () => void {
    this.anyListeners.add(listener);
    return () => {
      this.anyListeners.delete(listener);
    };
  }

  getMode(): KeyerMode {
    return this.mode;
  }

  getTiming(): TimingMetrics {
    return this.timing;
  }

  getEstimatedDitMs(): number {
    return this.mode === 'straight-adaptive' ? this.estimatedDitMs : this.timing.ditMs;
  }

  getState(): {
    mode: KeyerMode;
    keyDown: boolean;
    activeBuffer: string;
    currentWord: string;
    disposed: boolean;
  } {
    return {
      mode: this.mode,
      keyDown: this.isToneActive(),
      activeBuffer: this.activePattern,
      currentWord: this.currentWord,
      disposed: this.disposed,
    };
  }

  setMode(mode: KeyerMode): void {
    if (this.disposed || this.mode === mode) return;
    this.reset(this.timers.now());
    this.mode = mode;
    this.emit('stateChange', {
      keyDown: false,
      mode: this.mode,
      activeBuffer: this.activePattern,
      currentWord: this.currentWord,
      timestampMs: this.timers.now(),
    });
  }

  setWpm(characterWpm: number, effectiveWpm = characterWpm, wordGapMultiplier = this.wordGapMultiplier): void {
    if (this.disposed) return;
    this.timing = calculateTiming({
      characterWpm,
      effectiveWpm,
      wordGapMultiplier,
    });
    this.characterWpm = this.timing.characterWpm;
    this.effectiveWpm = this.timing.effectiveWpm;
    this.wordGapMultiplier = this.timing.wordGapMultiplier;
    this.estimatedDitMs = this.timing.ditMs;

    this.emit('wpmUpdate', {
      characterWpm: this.timing.characterWpm,
      effectiveWpm: this.timing.effectiveWpm,
      ditMs: this.timing.ditMs,
    });
  }

  handleInput(event: KeyerInputEvent): void {
    if (this.disposed) return;

    if (this.mode === 'straight-adaptive' || this.mode === 'straight-strict') {
      if (event.kind === 'straightDown') {
        this.onStraightDown(event);
      } else if (event.kind === 'straightUp') {
        this.onStraightUp(event);
      }
      return;
    }

    // Iambic modes
    if (event.kind === 'ditDown') {
      this.onPaddleDown('.', event);
    } else if (event.kind === 'ditUp') {
      this.onPaddleUp('.');
    } else if (event.kind === 'dahDown') {
      this.onPaddleDown('-', event);
    } else if (event.kind === 'dahUp') {
      this.onPaddleUp('-');
    }
  }

  reset(timestampMs = this.timers.now()): void {
    this.clearGapTimers();
    this.clearElementTimer();

    if (this.isToneActive()) {
      this.buffer.endTone(timestampMs);
      this.buffer.pushSample(timestampMs, false, 0);
    }

    this.straightKeyDown = false;
    this.ditHeld = false;
    this.dahHeld = false;
    this.iambicPhase = 'idle';
    this.currentIambicElement = null;
    this.oppositeLatched = false;
    this.activePattern = '';
    this.currentWord = '';
    this.estimatedDitMs = this.timing.ditMs;
  }

  dispose(): void {
    if (this.disposed) return;
    this.reset(this.timers.now());
    this.disposed = true;
    for (const key of Object.keys(this.listeners) as KeyerEngineEventName[]) {
      this.listeners[key].clear();
    }
    this.anyListeners.clear();
  }

  private isToneActive(): boolean {
    return this.straightKeyDown || this.iambicPhase === 'tone';
  }

  private onStraightDown(event: KeyerInputEvent): void {
    if (this.straightKeyDown) return;

    this.clearGapTimers();
    this.straightKeyDown = true;
    this.straightToneStartMs = event.timestampMs;
    this.straightSource = event.source;

    this.buffer.beginTone(event.timestampMs);
    this.buffer.pushSample(event.timestampMs, true, 1);

    this.emit('toneStart', {
      timestampMs: event.timestampMs,
      source: event.source,
      mode: this.mode,
      paddle: 'straight',
    });
    this.emitStateChange(event.timestampMs);
  }

  private onStraightUp(event: KeyerInputEvent): void {
    if (!this.straightKeyDown) return;

    this.straightKeyDown = false;
    const durationMs = Math.max(1, event.timestampMs - this.straightToneStartMs);
    const activeDitMs =
      this.mode === 'straight-adaptive' ? this.estimatedDitMs : this.timing.ditMs;

    const element: MorseElement = durationMs < activeDitMs * 2 ? '.' : '-';
    const symmetry = classifyTimingSymmetry(durationMs, element, activeDitMs);

    if (this.mode === 'straight-adaptive') {
      const observedDit = element === '.' ? durationMs : durationMs / 3;
      const minDit = Math.max(15, this.timing.ditMs * 0.4);
      const maxDit = Math.min(500, this.timing.ditMs * 2.2);
      const clampedDit = Math.max(minDit, Math.min(maxDit, observedDit));
      this.estimatedDitMs =
        this.estimatedDitMs * (1 - ADAPTIVE_EMA_ALPHA) + clampedDit * ADAPTIVE_EMA_ALPHA;

      const adaptedWpm = 1200 / this.estimatedDitMs;
      this.emit('wpmUpdate', {
        characterWpm: adaptedWpm,
        effectiveWpm: Math.min(this.effectiveWpm, adaptedWpm),
        ditMs: this.estimatedDitMs,
      });
    }

    this.buffer.endTone(event.timestampMs, element);
    this.buffer.pushSample(event.timestampMs, false, 0);
    this.activePattern += element;

    this.emit('toneEnd', {
      timestampMs: event.timestampMs,
      durationMs,
      element,
      source: this.straightSource,
      mode: this.mode,
    });
    this.emit('symmetry', symmetry);
    this.emit('element', {
      element,
      durationMs,
      timestampMs: event.timestampMs,
      pattern: this.activePattern,
      mode: this.mode,
    });
    this.emitStateChange(event.timestampMs);

    if (this.mode === 'straight-adaptive') {
      const charDelayMs = Math.max(
        this.timing.interCharGapMs * ADAPTIVE_CHAR_GAP_FACTOR,
        this.estimatedDitMs * ADAPTIVE_MIN_CHAR_DITS,
      );
      const wordDelayMs = Math.max(
        this.timing.wordGapMs * ADAPTIVE_WORD_GAP_FACTOR,
        this.estimatedDitMs * ADAPTIVE_MIN_WORD_DITS,
      );
      this.scheduleCommitTimers(charDelayMs, wordDelayMs, event.timestampMs);
    } else {
      this.scheduleCommitTimers(
        this.timing.interCharGapMs,
        this.timing.wordGapMs,
        event.timestampMs,
      );
    }
  }

  private onPaddleDown(paddle: MorseElement, event: KeyerInputEvent): void {
    if (paddle === '.') {
      if (this.ditHeld) return;
      this.ditHeld = true;
    } else {
      if (this.dahHeld) return;
      this.dahHeld = true;
    }

    this.iambicSource = event.source;

    if (this.iambicPhase === 'idle') {
      this.clearGapTimers();
      this.startIambicElement(paddle, event.timestampMs, event.source);
      return;
    }

    if (this.currentIambicElement !== null && this.currentIambicElement !== paddle) {
      this.oppositeLatched = true;
    }
  }

  private onPaddleUp(paddle: MorseElement): void {
    if (paddle === '.') {
      this.ditHeld = false;
    } else {
      this.dahHeld = false;
    }

    // In Iambic Mode A, releasing both paddles cancels opposite-element memory.
    if (this.mode === 'iambic-a' && !this.ditHeld && !this.dahHeld) {
      this.oppositeLatched = false;
    }
  }

  private startIambicElement(
    el: MorseElement,
    startMs: number,
    source: string,
  ): void {
    this.clearElementTimer();
    this.iambicPhase = 'tone';
    this.currentIambicElement = el;

    const oppositeHeld = el === '.' ? this.dahHeld : this.ditHeld;
    this.oppositeLatched = this.mode === 'iambic-b' && oppositeHeld;

    const durationMs = el === '.' ? this.timing.ditMs : this.timing.dahMs;
    this.buffer.beginTone(startMs);
    this.buffer.pushSample(startMs, true, 1);

    this.emit('toneStart', {
      timestampMs: startMs,
      source,
      mode: this.mode,
      paddle: el === '.' ? 'dit' : 'dah',
    });
    this.emitStateChange(startMs);

    this.elementTimer = this.timers.setTimeout(() => {
      if (this.disposed) return;
      const toneEndMs = startMs + durationMs;
      this.iambicPhase = 'gap';
      this.buffer.endTone(toneEndMs, el);
      this.buffer.pushSample(toneEndMs, false, 0);
      this.activePattern += el;

      this.emit('toneEnd', {
        timestampMs: toneEndMs,
        durationMs,
        element: el,
        source,
        mode: this.mode,
      });
      this.emit('symmetry', classifyTimingSymmetry(durationMs, el, this.timing.ditMs));
      this.emit('element', {
        element: el,
        durationMs,
        timestampMs: toneEndMs,
        pattern: this.activePattern,
        mode: this.mode,
      });
      this.emitStateChange(toneEndMs);

      this.elementTimer = this.timers.setTimeout(() => {
        if (this.disposed) return;
        const cycleEndMs = toneEndMs + this.timing.intraCharGapMs;
        this.finishIambicCycle(el, cycleEndMs);
      }, this.timing.intraCharGapMs);
    }, durationMs);
  }

  private finishIambicCycle(
    completedElement: MorseElement,
    cycleEndMs: number,
  ): void {
    const opposite: MorseElement = completedElement === '.' ? '-' : '.';
    const oppositeHeld = opposite === '.' ? this.ditHeld : this.dahHeld;
    const sameHeld = completedElement === '.' ? this.ditHeld : this.dahHeld;

    if (oppositeHeld || this.oppositeLatched) {
      this.startIambicElement(opposite, cycleEndMs, this.iambicSource);
      return;
    }

    if (sameHeld) {
      this.startIambicElement(completedElement, cycleEndMs, this.iambicSource);
      return;
    }

    this.iambicPhase = 'idle';
    this.currentIambicElement = null;
    this.oppositeLatched = false;

    const remainingCharGapMs = Math.max(
      0,
      this.timing.interCharGapMs - this.timing.intraCharGapMs,
    );
    const remainingWordGapMs = Math.max(
      0,
      this.timing.wordGapMs - this.timing.intraCharGapMs,
    );
    this.scheduleCommitTimers(remainingCharGapMs, remainingWordGapMs, cycleEndMs);
  }

  private scheduleCommitTimers(
    charDelayMs: number,
    wordDelayFromKeyUpMs: number,
    baseTimestampMs: number,
  ): void {
    this.clearGapTimers();

    this.charTimer = this.timers.setTimeout(() => {
      if (this.disposed) return;
      const charCommitMs = baseTimestampMs + charDelayMs;
      this.commitCharacter(charCommitMs);

      const remainingWordDelayMs = Math.max(0, wordDelayFromKeyUpMs - charDelayMs);
      this.wordTimer = this.timers.setTimeout(() => {
        if (this.disposed) return;
        this.commitWord(charCommitMs + remainingWordDelayMs);
      }, remainingWordDelayMs);
    }, charDelayMs);
  }

  private commitCharacter(timestampMs: number): void {
    if (!this.activePattern) return;
    const pattern = this.activePattern;
    this.activePattern = '';

    const decoded = decodeCode(pattern);
    const char = decoded ?? '?';
    const isProsign = char.startsWith('<') && char.endsWith('>');

    this.currentWord += char;

    this.emit('character', {
      char,
      pattern,
      timestampMs,
      isProsign,
    });
    this.emitStateChange(timestampMs);
  }

  private commitWord(timestampMs: number): void {
    if (!this.currentWord) return;
    const word = this.currentWord;
    this.currentWord = '';

    this.emit('word', {
      word,
      timestampMs,
    });
    this.emitStateChange(timestampMs);
  }

  private clearGapTimers(): void {
    if (this.charTimer !== null) {
      this.timers.clearTimeout(this.charTimer);
      this.charTimer = null;
    }
    if (this.wordTimer !== null) {
      this.timers.clearTimeout(this.wordTimer);
      this.wordTimer = null;
    }
  }

  private clearElementTimer(): void {
    if (this.elementTimer !== null) {
      this.timers.clearTimeout(this.elementTimer);
      this.elementTimer = null;
    }
  }

  private emitStateChange(timestampMs: number): void {
    this.emit('stateChange', {
      keyDown: this.isToneActive(),
      mode: this.mode,
      activeBuffer: this.activePattern,
      currentWord: this.currentWord,
      timestampMs,
    });
  }

  private emit<K extends KeyerEngineEventName>(
    type: K,
    payload: KeyerEngineEventMap[K],
  ): void {
    for (const listener of this.listeners[type]) {
      listener(payload);
    }
    if (this.anyListeners.size > 0) {
      const event = { type, payload } as KeyerEngineEvent;
      for (const listener of this.anyListeners) {
        listener(event);
      }
    }
  }
}
