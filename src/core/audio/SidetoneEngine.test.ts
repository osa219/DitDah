import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PITCH_HZ,
  MAX_PITCH_HZ,
  MIN_PITCH_HZ,
  SidetoneEngine,
} from './SidetoneEngine';
import type {
  AudioBufferLike,
  AudioBufferSourceNodeLike,
  AudioContextLike,
  AudioNodeLike,
  AudioParamLike,
  BiquadFilterNodeLike,
  GainNodeLike,
  OscillatorNodeLike,
} from './types';

interface ParamCall {
  method: string;
  args: unknown[];
}

class MockAudioParam implements AudioParamLike {
  value: number;
  calls: ParamCall[] = [];
  throwOnCurve = false;
  supportCurve = true;

  constructor(initial = 0) {
    this.value = initial;
  }

  setValueAtTime(value: number, startTime: number): AudioParamLike {
    this.calls.push({ method: 'setValueAtTime', args: [value, startTime] });
    this.value = value;
    return this;
  }

  linearRampToValueAtTime(value: number, endTime: number): AudioParamLike {
    this.calls.push({ method: 'linearRampToValueAtTime', args: [value, endTime] });
    this.value = value;
    return this;
  }

  setValueCurveAtTime(
    values: Float32Array | number[],
    startTime: number,
    duration: number,
  ): AudioParamLike {
    if (!this.supportCurve) {
      throw new Error('Unsupported');
    }
    if (this.throwOnCurve) {
      throw new Error('Curve overlap');
    }
    this.calls.push({
      method: 'setValueCurveAtTime',
      args: [Array.from(values), startTime, duration],
    });
    const last = values[values.length - 1];
    if (typeof last === 'number') {
      this.value = last;
    }
    return this;
  }

  cancelScheduledValues(cancelTime: number): AudioParamLike {
    this.calls.push({ method: 'cancelScheduledValues', args: [cancelTime] });
    return this;
  }
}

class MockAudioNode implements AudioNodeLike {
  connections: AudioNodeLike[] = [];
  disconnected = false;

  connect(destination: AudioNodeLike): AudioNodeLike {
    this.connections.push(destination);
    return destination;
  }

  disconnect(): void {
    this.disconnected = true;
    this.connections = [];
  }
}

class MockOscillatorNode extends MockAudioNode implements OscillatorNodeLike {
  type: OscillatorType = 'sine';
  frequency = new MockAudioParam(440);
  startedAt: number | null = null;
  stopped = false;

  start(when = 0): void {
    this.startedAt = when;
  }

  stop(): void {
    this.stopped = true;
  }
}

class MockBiquadFilterNode extends MockAudioNode implements BiquadFilterNodeLike {
  type: BiquadFilterType = 'lowpass';
  frequency = new MockAudioParam(350);
  Q = new MockAudioParam(1);
}

class MockGainNode extends MockAudioNode implements GainNodeLike {
  gain = new MockAudioParam(1);
}

class MockAudioBufferSourceNode extends MockAudioNode implements AudioBufferSourceNodeLike {
  buffer: AudioBufferLike | null = null;
  loop = false;
  startedAt: number | null = null;
  stopped = false;

  start(when = 0): void {
    this.startedAt = when;
  }

  stop(): void {
    this.stopped = true;
  }
}

class MockAudioContext implements AudioContextLike {
  currentTime = 0;
  sampleRate = 44100;
  state: AudioContextState = 'suspended';
  destination: AudioNodeLike = new MockAudioNode();

  oscillators: MockOscillatorNode[] = [];
  filters: MockBiquadFilterNode[] = [];
  gains: MockGainNode[] = [];
  bufferSources: MockAudioBufferSourceNode[] = [];
  resumedCount = 0;
  closedCount = 0;

  async resume(): Promise<void> {
    this.resumedCount += 1;
    this.state = 'running';
  }

  async close(): Promise<void> {
    this.closedCount += 1;
    this.state = 'closed';
  }

  createOscillator(): OscillatorNodeLike {
    const osc = new MockOscillatorNode();
    this.oscillators.push(osc);
    return osc;
  }

  createBiquadFilter(): BiquadFilterNodeLike {
    const filter = new MockBiquadFilterNode();
    this.filters.push(filter);
    return filter;
  }

  createGain(): GainNodeLike {
    const gain = new MockGainNode();
    this.gains.push(gain);
    return gain;
  }

  createBuffer(
    _numberOfChannels: number,
    length: number,
    sampleRate: number,
  ): AudioBufferLike {
    const data = new Float32Array(length);
    return {
      length,
      sampleRate,
      getChannelData: () => data,
    };
  }

  createBufferSource(): AudioBufferSourceNodeLike {
    const src = new MockAudioBufferSourceNode();
    this.bufferSources.push(src);
    return src;
  }
}

describe('SidetoneEngine', () => {
  it('lazily builds the persistent audio graph and resumes on unlock()', async () => {
    const mockCtx = new MockAudioContext();
    const factory = vi.fn(() => mockCtx);
    const engine = new SidetoneEngine({ audioContextFactory: factory });

    expect(factory).not.toHaveBeenCalled();

    await engine.unlock();
    expect(factory).toHaveBeenCalledTimes(1);
    expect(mockCtx.resumedCount).toBe(1);
    expect(mockCtx.state).toBe('running');

    // Graph: Osc -> Filter -> EnvelopeGain -> MasterGain -> Destination
    expect(mockCtx.oscillators).toHaveLength(1);
    expect(mockCtx.filters).toHaveLength(1);
    expect(mockCtx.gains).toHaveLength(2);

    const osc = mockCtx.oscillators[0];
    const filter = mockCtx.filters[0];
    const envGain = mockCtx.gains[0];
    const masterGain = mockCtx.gains[1];

    expect(osc.startedAt).toBe(0);
    expect(osc.frequency.value).toBe(DEFAULT_PITCH_HZ);
    expect(osc.connections).toContain(filter);
    expect(filter.connections).toContain(envGain);
    expect(envGain.connections).toContain(masterGain);
    expect(masterGain.connections).toContain(mockCtx.destination);
    expect(envGain.gain.value).toBe(0);

    // Calling unlock again reuses the same context and oscillator
    await engine.unlock();
    expect(factory).toHaveBeenCalledTimes(1);
    expect(mockCtx.oscillators).toHaveLength(1);
  });

  it('never creates or destroys oscillators on keyDown/keyUp and uses anchored raised-cosine ramps', () => {
    const mockCtx = new MockAudioContext();
    const engine = new SidetoneEngine({ audioContextFactory: () => mockCtx });
    engine.ensureContext();
    const envGain = mockCtx.gains[0];

    mockCtx.currentTime = 1.0;
    engine.keyDown();
    mockCtx.currentTime = 1.1;
    engine.keyUp();
    mockCtx.currentTime = 1.2;
    engine.keyDown();
    mockCtx.currentTime = 1.3;
    engine.keyUp();

    expect(mockCtx.oscillators).toHaveLength(1);
    expect(mockCtx.oscillators[0].stopped).toBe(false);

    const curveCalls = envGain.gain.calls.filter((c) => c.method === 'setValueCurveAtTime');
    expect(curveCalls).toHaveLength(4);

    // Attack curve goes 0 -> 1 over 5ms
    const [attackValues, attackStart, attackDur] = curveCalls[0].args as [number[], number, number];
    expect(attackStart).toBeCloseTo(1.0, 6);
    expect(attackDur).toBeCloseTo(0.005, 6);
    expect(attackValues[0]).toBeCloseTo(0, 6);
    expect(attackValues[attackValues.length - 1]).toBeCloseTo(1, 6);
    const midAttack = attackValues[Math.floor(attackValues.length / 2)];
    expect(midAttack).toBeGreaterThan(0.4);
    expect(midAttack).toBeLessThan(0.6);

    // Release curve goes 1 -> 0 over 5ms
    const [releaseValues, releaseStart, releaseDur] = curveCalls[1].args as [
      number[],
      number,
      number,
    ];
    expect(releaseStart).toBeCloseTo(1.1, 6);
    expect(releaseDur).toBeCloseTo(0.005, 6);
    expect(releaseValues[0]).toBeCloseTo(1, 6);
    expect(releaseValues[releaseValues.length - 1]).toBeCloseTo(0, 6);

    // Every ramp is preceded by cancelScheduledValues + setValueAtTime anchor
    const cancelCalls = envGain.gain.calls.filter((c) => c.method === 'cancelScheduledValues');
    expect(cancelCalls.length).toBeGreaterThanOrEqual(4);
  });

  it('falls back to linearRampToValueAtTime when setValueCurveAtTime is unavailable', () => {
    const mockCtx = new MockAudioContext();
    const engine = new SidetoneEngine({ audioContextFactory: () => mockCtx });
    engine.ensureContext();
    const envGain = mockCtx.gains[0];
    // Remove optional curve method to simulate fallback path
    (envGain.gain as AudioParamLike).setValueCurveAtTime = undefined;

    mockCtx.currentTime = 0.5;
    engine.keyDown();
    mockCtx.currentTime = 0.6;
    engine.keyUp();

    const linearCalls = envGain.gain.calls.filter(
      (c) => c.method === 'linearRampToValueAtTime',
    );
    expect(linearCalls).toHaveLength(2);
    expect(linearCalls[0].args[0]).toBe(1);
    expect(linearCalls[0].args[1]).toBeCloseTo(0.505, 6);
    expect(linearCalls[1].args[0]).toBe(0);
    expect(linearCalls[1].args[1]).toBeCloseTo(0.605, 6);
  });

  it('schedules complete tones with attack and release envelopes via scheduleTone()', () => {
    const mockCtx = new MockAudioContext();
    const engine = new SidetoneEngine({ audioContextFactory: () => mockCtx });
    engine.ensureContext();
    const envGain = mockCtx.gains[0];

    mockCtx.currentTime = 2.0;
    engine.scheduleTone(2.05, 0.06);

    const curveCalls = envGain.gain.calls.filter((c) => c.method === 'setValueCurveAtTime');
    expect(curveCalls).toHaveLength(2);

    const [attackCurve, attackTime, attackDur] = curveCalls[0].args as [number[], number, number];
    const [releaseCurve, releaseTime, releaseDur] = curveCalls[1].args as [
      number[],
      number,
      number,
    ];

    expect(attackTime).toBeCloseTo(2.05, 6);
    expect(attackDur).toBeCloseTo(0.005, 6);
    expect(attackCurve[0]).toBeCloseTo(0, 6);
    expect(attackCurve[attackCurve.length - 1]).toBeCloseTo(1, 6);

    expect(releaseTime).toBeCloseTo(2.105, 6);
    expect(releaseDur).toBeCloseTo(0.005, 6);
    expect(releaseCurve[0]).toBeCloseTo(1, 6);
    expect(releaseCurve[releaseCurve.length - 1]).toBeCloseTo(0, 6);
  });

  it('clamps pitchHz (400-900), updates timbre filter softening, and controls volume', () => {
    const mockCtx = new MockAudioContext();
    const engine = new SidetoneEngine({ audioContextFactory: () => mockCtx });
    engine.ensureContext();

    engine.setPitchHz(200);
    expect(engine.getPitchHz()).toBe(MIN_PITCH_HZ);
    expect(mockCtx.oscillators[0].frequency.value).toBe(MIN_PITCH_HZ);

    engine.setPitchHz(1500);
    expect(engine.getPitchHz()).toBe(MAX_PITCH_HZ);
    expect(mockCtx.oscillators[0].frequency.value).toBe(MAX_PITCH_HZ);

    engine.setPitchHz(700);
    engine.setTimbre('soft-square');
    expect(mockCtx.oscillators[0].type).toBe('square');
    expect(mockCtx.filters[0].frequency.value).toBeCloseTo(1400, 6);

    engine.setTimbre('warm-triangle');
    expect(mockCtx.oscillators[0].type).toBe('triangle');
    expect(mockCtx.filters[0].frequency.value).toBeCloseTo(1750, 6);

    engine.setVolume(1.5);
    expect(engine.getVolume()).toBe(1);
    expect(mockCtx.gains[1].gain.value).toBe(1);

    engine.setVolume(-0.4);
    expect(engine.getVolume()).toBe(0);
    expect(mockCtx.gains[1].gain.value).toBe(0);
  });

  it('creates looped filtered receiver ambience routed into masterGain and disposes cleanly', () => {
    const mockCtx = new MockAudioContext();
    const engine = new SidetoneEngine({
      ambience: 0.5,
      audioContextFactory: () => mockCtx,
    });
    engine.ensureContext();

    expect(mockCtx.bufferSources).toHaveLength(1);
    const noiseSrc = mockCtx.bufferSources[0];
    expect(noiseSrc.loop).toBe(true);
    expect(noiseSrc.startedAt).toBe(0);

    // Filter count: tone softening filter + ambience bandpass filter
    expect(mockCtx.filters).toHaveLength(2);
    // Gain count: envelopeGain + masterGain + ambienceGain
    expect(mockCtx.gains).toHaveLength(3);

    const ambienceGain = mockCtx.gains[2];
    const masterGain = mockCtx.gains[1];
    expect(ambienceGain.connections).toContain(masterGain);
    expect(ambienceGain.gain.value).toBeGreaterThan(0);

    engine.setAmbience(0);
    expect(ambienceGain.gain.value).toBe(0);

    engine.dispose();
    expect(engine.isDisposed()).toBe(true);
    expect(mockCtx.oscillators[0].stopped).toBe(true);
    expect(noiseSrc.stopped).toBe(true);
    expect(mockCtx.closedCount).toBe(1);
  });
});
