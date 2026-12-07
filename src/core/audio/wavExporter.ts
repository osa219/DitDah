import type { AudioTimbre, SchedulableTimeline, WavExportOptions } from './types';

const WAV_HEADER_BYTES = 44;
const DEFAULT_SAMPLE_RATE = 44100;
const DEFAULT_PITCH_HZ = 600;
const DEFAULT_TIMBRE: AudioTimbre = 'sine';
const DEFAULT_VOLUME = 0.75;
const DEFAULT_RAMP_MS = 5;

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function sampleWaveform(phase: number, timbre: AudioTimbre): number {
  const w = 2 * Math.PI * phase;
  switch (timbre) {
    case 'sine':
      return Math.sin(w);
    case 'warm-triangle':
      // Band-limited odd-harmonic rolloff for a warm triangle tone without aliasing.
      return (8 / (Math.PI * Math.PI)) * (
        Math.sin(w) - (1 / 9) * Math.sin(3 * w) + (0.5 / 25) * Math.sin(5 * w)
      );
    case 'soft-square':
      // Softened odd-harmonic square wave matching low-passed CW sidetone character.
      return 0.78 * (
        Math.sin(w)
        + 0.3 * Math.sin(3 * w)
        + 0.14 * Math.sin(5 * w)
        + 0.06 * Math.sin(7 * w)
      );
  }
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/**
 * Encodes a Morse timeline into a 16-bit mono PCM RIFF/WAVE byte buffer
 * with click-free raised-cosine attack and release envelopes.
 */
export function encodeTimelineToWav(
  timeline: SchedulableTimeline,
  options: WavExportOptions = {},
): Uint8Array<ArrayBuffer> {
  const sampleRate = Math.max(8000, Math.round(options.sampleRate ?? DEFAULT_SAMPLE_RATE));
  const pitchHz = clamp(options.pitchHz ?? DEFAULT_PITCH_HZ, 200, 2400);
  const timbre = options.timbre ?? DEFAULT_TIMBRE;
  const volume = clamp(options.volume ?? DEFAULT_VOLUME, 0, 1);
  const rampMs = Math.max(0, options.rampMs ?? DEFAULT_RAMP_MS);

  const totalDurationMs = Math.max(0, timeline.totalDurationMs);
  const numSamples = Math.max(0, Math.round((totalDurationMs / 1000) * sampleRate));
  const dataByteLength = numSamples * 2;

  const buffer = new ArrayBuffer(WAV_HEADER_BYTES + dataByteLength);
  const view = new DataView(buffer);

  // Standard 44-byte RIFF/WAVE 16-bit mono PCM header.
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, 1, true); // NumChannels = 1 (mono)
  view.setUint32(24, sampleRate, true); // SampleRate
  view.setUint32(28, sampleRate * 2, true); // ByteRate = SampleRate * 1 * 2
  view.setUint16(32, 2, true); // BlockAlign = 1 * 2
  view.setUint16(34, 16, true); // BitsPerSample = 16
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  if (numSamples === 0) {
    return new Uint8Array(buffer);
  }

  const samples = new Float32Array(numSamples);

  for (const ev of timeline.events) {
    if (ev.kind !== 'tone' || ev.durationMs <= 0) {
      continue;
    }

    const startSample = Math.max(0, Math.round((ev.startMs / 1000) * sampleRate));
    const endSample = Math.min(numSamples, Math.round((ev.endMs / 1000) * sampleRate));
    const toneSamples = endSample - startSample;
    if (toneSamples <= 0) {
      continue;
    }

    const rampSamples = Math.min(
      Math.round((rampMs / 1000) * sampleRate),
      Math.floor(toneSamples / 2),
    );

    for (let i = 0; i < toneSamples; i++) {
      let env = 1;
      if (rampSamples > 0) {
        if (i < rampSamples) {
          env = 0.5 * (1 - Math.cos((Math.PI * i) / rampSamples));
        } else if (i >= toneSamples - rampSamples) {
          const releaseStep = i - (toneSamples - rampSamples) + 1;
          env = 0.5 * (1 + Math.cos((Math.PI * releaseStep) / rampSamples));
        }
      }

      const phase = ((i * pitchHz) / sampleRate) % 1;
      samples[startSample + i] += sampleWaveform(phase, timbre) * env * volume;
    }
  }

  for (let i = 0; i < numSamples; i++) {
    const s = clamp(samples[i], -1, 1);
    const pcm = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
    view.setInt16(WAV_HEADER_BYTES + i * 2, clamp(pcm, -32768, 32767), true);
  }

  return new Uint8Array(buffer);
}

/**
 * Encodes a Morse timeline into a `audio/wav` Blob.
 */
export function createWavBlob(
  timeline: SchedulableTimeline,
  options: WavExportOptions = {},
): Blob {
  const wavBytes = encodeTimelineToWav(timeline, options);
  return new Blob([wavBytes], { type: 'audio/wav' });
}
