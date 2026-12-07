import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '../store';
import { instrumentRuntime } from './runtime';

describe('instrumentRuntime', () => {
  beforeEach(() => {
    useSettingsStore.getState().resetDefaults();
    instrumentRuntime.stopPlayback();
    instrumentRuntime.keyer.reset();
  });

  it('syncs settings store updates to sidetone and keyer imperatively', () => {
    useSettingsStore.getState().updateSettings({
      pitchHz: 750,
      timbre: 'soft-square',
      volume: 0.5,
      ambience: 0.25,
      characterWpm: 24,
      effectiveWpm: 16,
      keyerMode: 'iambic-b',
    });

    expect(instrumentRuntime.sidetone.getPitchHz()).toBe(750);
    expect(instrumentRuntime.sidetone.getTimbre()).toBe('soft-square');
    expect(instrumentRuntime.sidetone.getVolume()).toBe(0.5);
    expect(instrumentRuntime.sidetone.getAmbience()).toBe(0.25);
    expect(instrumentRuntime.keyer.getMode()).toBe('iambic-b');
    expect(instrumentRuntime.keyer.getTiming().characterWpm).toBe(24);
    expect(instrumentRuntime.keyer.getTiming().effectiveWpm).toBe(16);
  });

  it('routes keyer input events to keyer and sidetone', () => {
    const keyDownSpy = vi.spyOn(instrumentRuntime.sidetone, 'keyDown').mockImplementation(() => {});
    const keyUpSpy = vi.spyOn(instrumentRuntime.sidetone, 'keyUp').mockImplementation(() => {});
    const unlockSpy = vi
      .spyOn(instrumentRuntime.sidetone, 'unlock')
      .mockResolvedValue({} as never);

    try {
      instrumentRuntime.handleKeyerInput({
        kind: 'straightDown',
        timestampMs: 100,
        source: 'test',
      });
      expect(keyDownSpy).toHaveBeenCalledTimes(1);
      expect(unlockSpy).toHaveBeenCalled();

      instrumentRuntime.handleKeyerInput({
        kind: 'straightUp',
        timestampMs: 165,
        source: 'test',
      });
      expect(keyUpSpy).toHaveBeenCalledTimes(1);
    } finally {
      keyDownSpy.mockRestore();
      keyUpSpy.mockRestore();
      unlockSpy.mockRestore();
    }
  });
});
