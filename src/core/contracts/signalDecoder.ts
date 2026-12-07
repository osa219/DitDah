/**
 * Portable contract for decoding raw PCM audio buffers into timestamped Morse tokens.
 * Uses Float32Array samples rather than filesystem paths so the same interface works
 * identically across WebAudio, WebAssembly, and native desktop buffers.
 */

export type DecodedTokenKind = 'char' | 'wordGap' | 'prosign' | 'unknown';

export interface DecodedSignalToken {
  symbol: string;
  kind: DecodedTokenKind;
  startMs: number;
  endMs: number;
  confidence: number;
  rawElements?: string;
}

export interface SignalDecodeOptions {
  targetWpm?: number;
  centerFreqHz?: number;
}

export interface ISignalDecoder {
  readonly id: string;
  readonly name: string;
  decodePcm(
    samples: Float32Array,
    sampleRate: number,
    options?: SignalDecodeOptions,
  ): Promise<DecodedSignalToken[]>;
}
