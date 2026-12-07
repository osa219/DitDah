export type AudioTimbre = 'sine' | 'warm-triangle' | 'soft-square';

export interface SchedulableTimelineEvent {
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

export interface SchedulableTimeline {
  events: SchedulableTimelineEvent[];
  totalDurationMs: number;
}

export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): AudioParamLike;
  linearRampToValueAtTime(value: number, endTime: number): AudioParamLike;
  setValueCurveAtTime?(
    values: Float32Array | number[],
    startTime: number,
    duration: number,
  ): AudioParamLike;
  cancelScheduledValues(cancelTime: number): AudioParamLike;
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): AudioNodeLike | void;
  disconnect(): void;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: OscillatorType;
  frequency: AudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: BiquadFilterType;
  frequency: AudioParamLike;
  Q: AudioParamLike;
}

export interface GainNodeLike extends AudioNodeLike {
  gain: AudioParamLike;
}

export interface AudioBufferLike {
  length: number;
  sampleRate: number;
  getChannelData(channel: number): Float32Array;
}

export interface AudioBufferSourceNodeLike extends AudioNodeLike {
  buffer: AudioBufferLike | null;
  loop: boolean;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: AudioContextState;
  readonly destination: AudioNodeLike;
  resume(): Promise<void>;
  close(): Promise<void>;
  createOscillator(): OscillatorNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  createGain(): GainNodeLike;
  createBuffer?(
    numberOfChannels: number,
    length: number,
    sampleRate: number,
  ): AudioBufferLike;
  createBufferSource?(): AudioBufferSourceNodeLike;
}

export type AudioContextFactory = () => AudioContextLike;

export interface SidetoneEngineOptions {
  pitchHz?: number;
  timbre?: AudioTimbre;
  volume?: number;
  ambience?: number;
  rampMs?: number;
  audioContextFactory?: AudioContextFactory;
}

export type SchedulerPlaybackState = 'idle' | 'playing' | 'paused';

export interface HighlightEvent {
  charIndex: number;
  wordIndex: number;
  elementIndex: number;
  char: string;
  symbol: string;
  progress: number;
}

export interface SchedulerEventMap {
  highlight: HighlightEvent;
  stateChange: SchedulerPlaybackState;
  complete: undefined;
}

export interface WavExportOptions {
  sampleRate?: number;
  pitchHz?: number;
  timbre?: AudioTimbre;
  volume?: number;
  rampMs?: number;
}
