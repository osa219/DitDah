import type {
  AudioBufferSourceNodeLike,
  AudioContextFactory,
  AudioContextLike,
  AudioParamLike,
  AudioTimbre,
  BiquadFilterNodeLike,
  GainNodeLike,
  OscillatorNodeLike,
  SidetoneEngineOptions,
} from './types';

export const MIN_PITCH_HZ = 400;
export const MAX_PITCH_HZ = 900;
export const DEFAULT_PITCH_HZ = 600;
export const DEFAULT_TIMBRE: AudioTimbre = 'sine';
export const DEFAULT_VOLUME = 0.75;
export const DEFAULT_AMBIENCE = 0;
export const DEFAULT_RAMP_MS = 5;

const CURVE_SAMPLES = 64;
const AMBIENCE_BUFFER_SECONDS = 2;
const AMBIENCE_MAX_GAIN = 0.08;
const SEGMENT_RETENTION_SEC = 1;

interface EnvelopeSegment {
  startTime: number;
  endTime: number;
  from: number;
  to: number;
}

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function buildRaisedCosineCurve(from: number, to: number, length: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(length * Float32Array.BYTES_PER_ELEMENT));
  const denom = Math.max(1, length - 1);
  for (let i = 0; i < length; i++) {
    const phase = i / denom;
    const weight = 0.5 * (1 - Math.cos(Math.PI * phase));
    curve[i] = from + (to - from) * weight;
  }
  return curve;
}

function getOscillatorType(timbre: AudioTimbre): OscillatorType {
  switch (timbre) {
    case 'sine':
      return 'sine';
    case 'warm-triangle':
      return 'triangle';
    case 'soft-square':
      return 'square';
  }
}

function getFilterCutoffHz(timbre: AudioTimbre, pitchHz: number): number {
  switch (timbre) {
    case 'sine':
      return Math.min(18000, pitchHz * 6);
    case 'warm-triangle':
      return pitchHz * 2.5;
    case 'soft-square':
      return pitchHz * 2.0;
  }
}

function defaultAudioContextFactory(): AudioContextLike {
  const globalObj = globalThis as unknown as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = globalObj.AudioContext ?? globalObj.webkitAudioContext;
  if (!Ctor) {
    throw new Error('WebAudio AudioContext is not available in this environment.');
  }
  return new Ctor();
}

/**
 * Persistent WebAudio sidetone synthesizer with click-free raised-cosine envelopes
 * and optional warm receiver ambience noise.
 */
export class SidetoneEngine {
  private readonly audioContextFactory: AudioContextFactory;
  private readonly rampSec: number;
  private readonly attackCurve: Float32Array<ArrayBuffer>;
  private readonly releaseCurve: Float32Array<ArrayBuffer>;

  private pitchHz: number;
  private timbre: AudioTimbre;
  private volume: number;
  private ambience: number;

  private ctx: AudioContextLike | null = null;
  private oscillator: OscillatorNodeLike | null = null;
  private filter: BiquadFilterNodeLike | null = null;
  private envelopeGain: GainNodeLike | null = null;
  private masterGain: GainNodeLike | null = null;

  private noiseSource: AudioBufferSourceNodeLike | null = null;
  private noiseFilter: BiquadFilterNodeLike | null = null;
  private ambienceGain: GainNodeLike | null = null;

  private segments: EnvelopeSegment[] = [];
  private disposed = false;

  constructor(options: SidetoneEngineOptions = {}) {
    this.pitchHz = clamp(options.pitchHz ?? DEFAULT_PITCH_HZ, MIN_PITCH_HZ, MAX_PITCH_HZ);
    this.timbre = options.timbre ?? DEFAULT_TIMBRE;
    this.volume = clamp(options.volume ?? DEFAULT_VOLUME, 0, 1);
    this.ambience = clamp(options.ambience ?? DEFAULT_AMBIENCE, 0, 1);
    this.rampSec = Math.max(0.001, (options.rampMs ?? DEFAULT_RAMP_MS) / 1000);
    this.audioContextFactory = options.audioContextFactory ?? defaultAudioContextFactory;

    this.attackCurve = buildRaisedCosineCurve(0, 1, CURVE_SAMPLES);
    this.releaseCurve = buildRaisedCosineCurve(1, 0, CURVE_SAMPLES);
  }

  /**
   * Lazily initializes the AudioContext and persistent audio graph.
   */
  ensureContext(): AudioContextLike {
    if (this.disposed) {
      throw new Error('SidetoneEngine has been disposed.');
    }
    if (this.ctx) {
      return this.ctx;
    }

    const ctx = this.audioContextFactory();
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const envelopeGain = ctx.createGain();
    const masterGain = ctx.createGain();

    osc.type = getOscillatorType(this.timbre);
    osc.frequency.setValueAtTime(this.pitchHz, ctx.currentTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(getFilterCutoffHz(this.timbre, this.pitchHz), ctx.currentTime);
    filter.Q.setValueAtTime(0.7, ctx.currentTime);

    envelopeGain.gain.setValueAtTime(0, ctx.currentTime);
    masterGain.gain.setValueAtTime(this.volume, ctx.currentTime);

    osc.connect(filter);
    filter.connect(envelopeGain);
    envelopeGain.connect(masterGain);
    masterGain.connect(ctx.destination);

    osc.start(ctx.currentTime);

    this.ctx = ctx;
    this.oscillator = osc;
    this.filter = filter;
    this.envelopeGain = envelopeGain;
    this.masterGain = masterGain;

    if (this.ambience > 0) {
      this.ensureAmbienceGraph();
    }

    return ctx;
  }

  /**
   * Ensures the audio graph exists and resumes a suspended AudioContext.
   */
  async unlock(): Promise<AudioContextLike> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    return ctx;
  }

  getCurrentTime(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /**
   * Gates the sidetone envelope on with a smooth raised-cosine attack.
   */
  keyDown(atCtxTime?: number): void {
    if (this.disposed) {
      return;
    }
    const ctx = this.ensureContext();
    const gain = this.envelopeGain!.gain;
    const t = Math.max(ctx.currentTime, atCtxTime ?? ctx.currentTime);

    const current = this.prepareAnchor(gain, t);
    if (current >= 0.999) {
      this.segments.push({ startTime: t, endTime: t, from: 1, to: 1 });
      return;
    }

    this.applyRamp(gain, current, 1, t, this.rampSec);
    this.segments.push({ startTime: t, endTime: t + this.rampSec, from: current, to: 1 });
  }

  /**
   * Gates the sidetone envelope off with a smooth raised-cosine release.
   */
  keyUp(atCtxTime?: number): void {
    if (this.disposed) {
      return;
    }
    const ctx = this.ensureContext();
    const gain = this.envelopeGain!.gain;
    const t = Math.max(ctx.currentTime, atCtxTime ?? ctx.currentTime);

    const current = this.prepareAnchor(gain, t);
    if (current <= 0.001) {
      gain.setValueAtTime(0, t);
      this.segments.push({ startTime: t, endTime: t, from: 0, to: 0 });
      return;
    }

    this.applyRamp(gain, current, 0, t, this.rampSec);
    this.segments.push({ startTime: t, endTime: t + this.rampSec, from: current, to: 0 });
  }

  /**
   * Schedules a complete click-free tone pulse on the hardware AudioContext clock.
   */
  scheduleTone(startCtxTime: number, durationSec: number): void {
    if (this.disposed || durationSec <= 0) {
      return;
    }
    const ctx = this.ensureContext();
    const gain = this.envelopeGain!.gain;
    const tStart = Math.max(ctx.currentTime, startCtxTime);
    const ramp = Math.min(this.rampSec, durationSec / 2);
    if (ramp <= 0) {
      return;
    }

    const tAttackEnd = tStart + ramp;
    const tReleaseStart = Math.max(tAttackEnd, tStart + durationSec - ramp);
    const tEnd = tStart + durationSec;

    const current = this.prepareAnchor(gain, tStart);
    this.applyRamp(gain, current, 1, tStart, ramp);
    this.segments.push({ startTime: tStart, endTime: tAttackEnd, from: current, to: 1 });

    if (tReleaseStart > tAttackEnd) {
      gain.setValueAtTime(1, tReleaseStart);
    }
    this.applyRamp(gain, 1, 0, tReleaseStart, ramp);
    this.segments.push({ startTime: tReleaseStart, endTime: tEnd, from: 1, to: 0 });
  }

  /**
   * Cancels future scheduled tones and smoothly silences any active tone.
   */
  cancelAndSilence(atCtxTime?: number): void {
    if (this.disposed || !this.ctx || !this.envelopeGain) {
      return;
    }
    const ctx = this.ctx;
    const gain = this.envelopeGain.gain;
    const t = Math.max(ctx.currentTime, atCtxTime ?? ctx.currentTime);

    const current = this.prepareAnchor(gain, t);
    if (current <= 0.001) {
      gain.setValueAtTime(0, t);
      this.segments.push({ startTime: t, endTime: t, from: 0, to: 0 });
      return;
    }

    this.applyRamp(gain, current, 0, t, this.rampSec);
    this.segments.push({ startTime: t, endTime: t + this.rampSec, from: current, to: 0 });
  }

  setPitchHz(pitchHz: number): void {
    this.pitchHz = clamp(pitchHz, MIN_PITCH_HZ, MAX_PITCH_HZ);
    if (this.ctx && this.oscillator && this.filter) {
      const now = this.ctx.currentTime;
      this.oscillator.frequency.setValueAtTime(this.pitchHz, now);
      this.filter.frequency.setValueAtTime(getFilterCutoffHz(this.timbre, this.pitchHz), now);
    }
  }

  getPitchHz(): number {
    return this.pitchHz;
  }

  setTimbre(timbre: AudioTimbre): void {
    this.timbre = timbre;
    if (this.ctx && this.oscillator && this.filter) {
      this.oscillator.type = getOscillatorType(timbre);
      this.filter.frequency.setValueAtTime(
        getFilterCutoffHz(timbre, this.pitchHz),
        this.ctx.currentTime,
      );
    }
  }

  getTimbre(): AudioTimbre {
    return this.timbre;
  }

  setVolume(volume: number): void {
    this.volume = clamp(volume, 0, 1);
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    }
  }

  getVolume(): number {
    return this.volume;
  }

  setAmbience(ambience: number): void {
    this.ambience = clamp(ambience, 0, 1);
    if (!this.ctx || !this.masterGain) {
      return;
    }
    if (this.ambience > 0 && !this.ambienceGain) {
      this.ensureAmbienceGraph();
    }
    if (this.ambienceGain) {
      this.ambienceGain.gain.setValueAtTime(
        this.ambience * AMBIENCE_MAX_GAIN,
        this.ctx.currentTime,
      );
    }
  }

  getAmbience(): number {
    return this.ambience;
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    try {
      this.oscillator?.stop();
    } catch {
      // Oscillator may already be stopped on mocked or closed contexts.
    }
    try {
      this.noiseSource?.stop();
    } catch {
      // Noise source may already be stopped.
    }

    this.oscillator?.disconnect();
    this.filter?.disconnect();
    this.envelopeGain?.disconnect();
    this.noiseSource?.disconnect();
    this.noiseFilter?.disconnect();
    this.ambienceGain?.disconnect();
    this.masterGain?.disconnect();

    const ctxToClose = this.ctx;
    this.ctx = null;
    this.oscillator = null;
    this.filter = null;
    this.envelopeGain = null;
    this.masterGain = null;
    this.noiseSource = null;
    this.noiseFilter = null;
    this.ambienceGain = null;
    this.segments = [];

    if (ctxToClose && typeof ctxToClose.close === 'function') {
      void ctxToClose.close().catch(() => {
        // Ignore close errors during teardown.
      });
    }
  }

  private ensureAmbienceGraph(): void {
    if (!this.ctx || !this.masterGain || this.ambienceGain) {
      return;
    }
    if (
      typeof this.ctx.createBuffer !== 'function' ||
      typeof this.ctx.createBufferSource !== 'function'
    ) {
      return;
    }

    const sampleRate = this.ctx.sampleRate || 44100;
    const frameCount = Math.max(1, Math.floor(sampleRate * AMBIENCE_BUFFER_SECONDS));
    const buffer = this.ctx.createBuffer(1, frameCount, sampleRate);
    const channel = buffer.getChannelData(0);

    // Deterministic warm pink-weighted noise generator for gentle receiver static.
    let seed = 0x12345678;
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < frameCount; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      channel[i] = clamp((b0 + b1 + b2 + white * 0.1848) * 0.15, -1, 1);
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(750, this.ctx.currentTime);
    filter.Q.setValueAtTime(0.8, this.ctx.currentTime);

    const ambienceGain = this.ctx.createGain();
    ambienceGain.gain.setValueAtTime(this.ambience * AMBIENCE_MAX_GAIN, this.ctx.currentTime);

    source.connect(filter);
    filter.connect(ambienceGain);
    ambienceGain.connect(this.masterGain);
    source.start(this.ctx.currentTime);

    this.noiseSource = source;
    this.noiseFilter = filter;
    this.ambienceGain = ambienceGain;
  }

  private prepareAnchor(gain: AudioParamLike, time: number): number {
    const current = this.getEnvelopeValueAt(time);
    this.pruneAndTruncateSegments(time, current);
    gain.cancelScheduledValues(time);
    gain.setValueAtTime(current, time);
    return current;
  }

  private applyRamp(
    gain: AudioParamLike,
    from: number,
    to: number,
    startTime: number,
    durationSec: number,
  ): void {
    const curve = this.selectCurve(from, to);
    if (typeof gain.setValueCurveAtTime === 'function') {
      try {
        gain.setValueCurveAtTime(curve, startTime, durationSec);
        return;
      } catch {
        // Fall back to linear ramp if curve scheduling is unsupported or overlaps.
      }
    }
    gain.linearRampToValueAtTime(to, startTime + durationSec);
  }

  private selectCurve(from: number, to: number): Float32Array<ArrayBuffer> {
    if (from <= 0.001 && to >= 0.999) {
      return this.attackCurve;
    }
    if (from >= 0.999 && to <= 0.001) {
      return this.releaseCurve;
    }
    return buildRaisedCosineCurve(from, to, CURVE_SAMPLES);
  }

  private getEnvelopeValueAt(time: number): number {
    let value = 0;
    for (const seg of this.segments) {
      if (time < seg.startTime) {
        break;
      }
      if (time >= seg.endTime) {
        value = seg.to;
      } else {
        const span = seg.endTime - seg.startTime;
        const phase = span > 0 ? (time - seg.startTime) / span : 1;
        const weight = 0.5 * (1 - Math.cos(Math.PI * phase));
        value = seg.from + (seg.to - seg.from) * weight;
      }
    }
    return clamp(value, 0, 1);
  }

  private pruneAndTruncateSegments(cancelTime: number, valueAtCancelTime: number): void {
    const now = this.ctx ? this.ctx.currentTime : cancelTime;
    const minKeepTime = now - SEGMENT_RETENTION_SEC;
    const kept: EnvelopeSegment[] = [];

    for (const seg of this.segments) {
      if (seg.startTime >= cancelTime) {
        continue;
      }
      if (seg.endTime > cancelTime) {
        kept.push({
          startTime: seg.startTime,
          endTime: cancelTime,
          from: seg.from,
          to: valueAtCancelTime,
        });
      } else if (seg.endTime >= minKeepTime) {
        kept.push(seg);
      }
    }

    this.segments = kept;
  }
}
