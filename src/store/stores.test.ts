import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  PROGRESS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  useProgressStore,
  useSettingsStore,
} from './index';
import { getPlatformAdapter } from '../platform';

describe('Zustand stores & persistence', () => {
  beforeEach(async () => {
    const storage = getPlatformAdapter().storage;
    await storage.remove(SETTINGS_STORAGE_KEY);
    await storage.remove(PROGRESS_STORAGE_KEY);
    useSettingsStore.getState().resetDefaults();
    useProgressStore.getState().resetProgress();
  });

  it('clamps effectiveWpm to characterWpm and toggles theme', () => {
    const store = useSettingsStore.getState();
    expect(store.theme).toBe('vintage-console');

    store.updateSettings({ characterWpm: 20, effectiveWpm: 25 });
    expect(useSettingsStore.getState().effectiveWpm).toBe(20);

    store.updateSettings({ characterWpm: 14 });
    expect(useSettingsStore.getState().effectiveWpm).toBe(14);

    store.toggleTheme();
    expect(useSettingsStore.getState().theme).toBe('minimalist-focus');

    store.resetDefaults();
    expect(useSettingsStore.getState().characterWpm).toBe(DEFAULT_SETTINGS.characterWpm);
    expect(useSettingsStore.getState().theme).toBe('vintage-console');
  });

  it('persists and re-hydrates settings and curriculum progress via platform storage', async () => {
    useSettingsStore.getState().updateSettings({
      theme: 'minimalist-focus',
      pitchHz: 720,
      timbre: 'warm-triangle',
    });

    for (let i = 0; i < 6; i += 1) {
      useProgressStore.getState().recordOutcome({ expected: 'K', actual: 'K', latencyMs: 500 });
      useProgressStore.getState().recordOutcome({ expected: 'M', actual: 'M', latencyMs: 500 });
    }

    expect(useProgressStore.getState().curriculum.unlockedChars).toEqual(['K', 'M', 'U']);
    expect(useProgressStore.getState().lastNewlyUnlockedChar).toBe('U');

    // Wait briefly for async fire-and-forget persistence writes.
    await new Promise((resolve) => setTimeout(resolve, 25));

    const json = await useProgressStore.getState().exportProfileJson();

    useSettingsStore.getState().resetDefaults();
    useProgressStore.getState().resetProgress();
    expect(useProgressStore.getState().curriculum.unlockedChars).toEqual(['K', 'M']);

    await useProgressStore.getState().importProfileJson(json);

    expect(useSettingsStore.getState().theme).toBe('minimalist-focus');
    expect(useSettingsStore.getState().pitchHz).toBe(720);
    expect(useSettingsStore.getState().timbre).toBe('warm-triangle');
    expect(useProgressStore.getState().curriculum.unlockedChars).toEqual(['K', 'M', 'U']);
  });

  it('persists Daily Wire module preferences and completed dispatch IDs', async () => {
    useSettingsStore.getState().updateSettings({
      activeModule: 'daily-wire',
      dailyWireUnlockedOnly: true,
    });
    useProgressStore.getState().markWireCompleted('wire-curiosity-1');
    useProgressStore.getState().markWireCompleted('wire-curiosity-1');

    expect(useSettingsStore.getState().activeModule).toBe('daily-wire');
    expect(useSettingsStore.getState().dailyWireUnlockedOnly).toBe(true);
    expect(useProgressStore.getState().completedWireIds).toEqual(['wire-curiosity-1']);

    await new Promise((resolve) => setTimeout(resolve, 25));
    const json = await useProgressStore.getState().exportProfileJson();

    useSettingsStore.getState().resetDefaults();
    useProgressStore.getState().resetProgress();
    expect(useProgressStore.getState().completedWireIds).toEqual([]);

    await useProgressStore.getState().importProfileJson(json);
    expect(useSettingsStore.getState().activeModule).toBe('daily-wire');
    expect(useSettingsStore.getState().dailyWireUnlockedOnly).toBe(true);
    expect(useProgressStore.getState().completedWireIds).toEqual(['wire-curiosity-1']);
  });
});
