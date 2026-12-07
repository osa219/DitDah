import { create } from 'zustand';
import type { AudioTimbre } from '../core/audio';
import type { KeyerMode } from '../core/morse';
import { getPlatformAdapter } from '../platform';

export type ThemeId = 'vintage-console' | 'minimalist-focus';
export type ActiveModule = 'desk-key' | 'ear-academy' | 'daily-wire' | 'signal-sandbox';

export const SETTINGS_STORAGE_KEY = 'ditdah.settings.v1';

const VALID_THEMES = new Set<ThemeId>(['vintage-console', 'minimalist-focus']);
const VALID_MODULES = new Set<ActiveModule>([
  'desk-key',
  'ear-academy',
  'daily-wire',
  'signal-sandbox',
]);
const VALID_TIMBRES = new Set<AudioTimbre>(['sine', 'warm-triangle', 'soft-square']);
const VALID_KEYER_MODES = new Set<KeyerMode>([
  'straight-adaptive',
  'straight-strict',
  'iambic-a',
  'iambic-b',
]);

export interface SettingsData {
  theme: ThemeId;
  activeModule: ActiveModule;
  characterWpm: number;
  effectiveWpm: number;
  wordGapMultiplier: number;
  pitchHz: number;
  timbre: AudioTimbre;
  volume: number;
  ambience: number;
  keyerMode: KeyerMode;
  straightKeyCode: string;
  ditKeyCode: string;
  dahKeyCode: string;
  showHintsOnNewChar: boolean;
  sandboxText: string;
  dailyWireUnlockedOnly: boolean;
}

export type SettingsPatch = Partial<SettingsData>;

export interface SettingsState extends SettingsData {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setTheme: (theme: ThemeId) => void;
  toggleTheme: () => void;
  setActiveModule: (module: ActiveModule) => void;
  setSandboxText: (text: string) => void;
  updateSettings: (patch: SettingsPatch) => void;
  resetDefaults: () => void;
}

export const DEFAULT_SETTINGS: SettingsData = {
  theme: 'vintage-console',
  activeModule: 'desk-key',
  characterWpm: 18,
  effectiveWpm: 12,
  wordGapMultiplier: 1.2,
  pitchHz: 600,
  timbre: 'sine',
  volume: 0.75,
  ambience: 0,
  keyerMode: 'straight-adaptive',
  straightKeyCode: 'Space',
  ditKeyCode: 'BracketLeft',
  dahKeyCode: 'BracketRight',
  showHintsOnNewChar: true,
  sandboxText: 'CQ CQ DE DITDAH',
  dailyWireUnlockedOnly: false,
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function sanitizeSettings(raw: Partial<SettingsData> | null | undefined): SettingsData {
  const input = raw ?? {};
  const characterWpm = clamp(
    typeof input.characterWpm === 'number' ? input.characterWpm : DEFAULT_SETTINGS.characterWpm,
    10,
    35,
  );
  const rawEffectiveWpm =
    typeof input.effectiveWpm === 'number' ? input.effectiveWpm : DEFAULT_SETTINGS.effectiveWpm;
  const effectiveWpm = clamp(rawEffectiveWpm, 5, characterWpm);

  return {
    theme: input.theme && VALID_THEMES.has(input.theme) ? input.theme : DEFAULT_SETTINGS.theme,
    activeModule:
      input.activeModule && VALID_MODULES.has(input.activeModule)
        ? input.activeModule
        : DEFAULT_SETTINGS.activeModule,
    characterWpm,
    effectiveWpm,
    wordGapMultiplier: clamp(
      typeof input.wordGapMultiplier === 'number'
        ? input.wordGapMultiplier
        : DEFAULT_SETTINGS.wordGapMultiplier,
      0.5,
      3,
    ),
    pitchHz: clamp(
      typeof input.pitchHz === 'number' ? input.pitchHz : DEFAULT_SETTINGS.pitchHz,
      400,
      900,
    ),
    timbre:
      input.timbre && VALID_TIMBRES.has(input.timbre) ? input.timbre : DEFAULT_SETTINGS.timbre,
    volume: clamp(
      typeof input.volume === 'number' ? input.volume : DEFAULT_SETTINGS.volume,
      0,
      1,
    ),
    ambience: clamp(
      typeof input.ambience === 'number' ? input.ambience : DEFAULT_SETTINGS.ambience,
      0,
      1,
    ),
    keyerMode:
      input.keyerMode && VALID_KEYER_MODES.has(input.keyerMode)
        ? input.keyerMode
        : DEFAULT_SETTINGS.keyerMode,
    straightKeyCode:
      typeof input.straightKeyCode === 'string' && input.straightKeyCode.length > 0
        ? input.straightKeyCode
        : DEFAULT_SETTINGS.straightKeyCode,
    ditKeyCode:
      typeof input.ditKeyCode === 'string' && input.ditKeyCode.length > 0
        ? input.ditKeyCode
        : DEFAULT_SETTINGS.ditKeyCode,
    dahKeyCode:
      typeof input.dahKeyCode === 'string' && input.dahKeyCode.length > 0
        ? input.dahKeyCode
        : DEFAULT_SETTINGS.dahKeyCode,
    showHintsOnNewChar:
      typeof input.showHintsOnNewChar === 'boolean'
        ? input.showHintsOnNewChar
        : DEFAULT_SETTINGS.showHintsOnNewChar,
    sandboxText:
      typeof input.sandboxText === 'string' ? input.sandboxText : DEFAULT_SETTINGS.sandboxText,
    dailyWireUnlockedOnly:
      typeof input.dailyWireUnlockedOnly === 'boolean'
        ? input.dailyWireUnlockedOnly
        : DEFAULT_SETTINGS.dailyWireUnlockedOnly,
  };
}

function extractSettingsData(state: SettingsState): SettingsData {
  return {
    theme: state.theme,
    activeModule: state.activeModule,
    characterWpm: state.characterWpm,
    effectiveWpm: state.effectiveWpm,
    wordGapMultiplier: state.wordGapMultiplier,
    pitchHz: state.pitchHz,
    timbre: state.timbre,
    volume: state.volume,
    ambience: state.ambience,
    keyerMode: state.keyerMode,
    straightKeyCode: state.straightKeyCode,
    ditKeyCode: state.ditKeyCode,
    dahKeyCode: state.dahKeyCode,
    showHintsOnNewChar: state.showHintsOnNewChar,
    sandboxText: state.sandboxText,
    dailyWireUnlockedOnly: state.dailyWireUnlockedOnly,
  };
}

function persistSettings(data: SettingsData): void {
  void getPlatformAdapter().storage.set(SETTINGS_STORAGE_KEY, data).catch(() => {
    // Persistence errors should not disrupt real-time keying or UI responsiveness.
  });
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...DEFAULT_SETTINGS,
  hydrated: false,

  hydrate: async () => {
    try {
      const stored = await getPlatformAdapter().storage.get<Partial<SettingsData>>(
        SETTINGS_STORAGE_KEY,
      );
      const next = sanitizeSettings(stored);
      set({ ...next, hydrated: true });
    } catch {
      set({ hydrated: true });
    }
  },

  setTheme: (theme) => {
    get().updateSettings({ theme });
  },

  toggleTheme: () => {
    const nextTheme: ThemeId =
      get().theme === 'vintage-console' ? 'minimalist-focus' : 'vintage-console';
    get().updateSettings({ theme: nextTheme });
  },

  setActiveModule: (activeModule) => {
    get().updateSettings({ activeModule });
  },

  setSandboxText: (sandboxText) => {
    get().updateSettings({ sandboxText });
  },

  updateSettings: (patch) => {
    const current = extractSettingsData(get());
    const next = sanitizeSettings({ ...current, ...patch });
    set(next);
    persistSettings(next);
  },

  resetDefaults: () => {
    const next = { ...DEFAULT_SETTINGS };
    set(next);
    persistSettings(next);
  },
}));
