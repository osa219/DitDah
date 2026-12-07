import { create } from 'zustand';
import {
  createInitialCurriculumState,
  recordDrillOutcome,
  type AdaptiveCurriculumState,
  type DrillOutcome,
} from '../core/curriculum';
import { getPlatformAdapter } from '../platform';
import { useSettingsStore } from './useSettingsStore';

export const PROGRESS_STORAGE_KEY = 'ditdah.progress.v1';

interface PersistedProgressPayload {
  curriculum: AdaptiveCurriculumState;
}

export interface ProgressState {
  hydrated: boolean;
  curriculum: AdaptiveCurriculumState;
  lastNewlyUnlockedChar: string | null;
  hydrate: () => Promise<void>;
  recordOutcome: (outcome: DrillOutcome) => string | null;
  clearNewlyUnlocked: () => void;
  resetProgress: () => void;
  exportProfileJson: () => Promise<string>;
  importProfileJson: (json: string) => Promise<void>;
}

function isValidCurriculumState(value: unknown): value is AdaptiveCurriculumState {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Partial<AdaptiveCurriculumState>;
  return (
    Array.isArray(candidate.unlockedChars) &&
    candidate.unlockedChars.length > 0 &&
    typeof candidate.stats === 'object' &&
    candidate.stats !== null &&
    typeof candidate.confusions === 'object' &&
    candidate.confusions !== null &&
    typeof candidate.totalDrills === 'number'
  );
}

function parseStoredCurriculum(raw: unknown): AdaptiveCurriculumState {
  if (typeof raw === 'object' && raw !== null) {
    const maybeWrapped = raw as Partial<PersistedProgressPayload>;
    if (isValidCurriculumState(maybeWrapped.curriculum)) {
      return maybeWrapped.curriculum;
    }
    if (isValidCurriculumState(raw)) {
      return raw;
    }
  }
  return createInitialCurriculumState();
}

function persistCurriculum(curriculum: AdaptiveCurriculumState): void {
  const payload: PersistedProgressPayload = { curriculum };
  void getPlatformAdapter().storage.set(PROGRESS_STORAGE_KEY, payload).catch(() => {
    // Persistence errors should not interrupt active drill sessions.
  });
}

export const useProgressStore = create<ProgressState>((set, get) => ({
  hydrated: false,
  curriculum: createInitialCurriculumState(),
  lastNewlyUnlockedChar: null,

  hydrate: async () => {
    try {
      const stored = await getPlatformAdapter().storage.get<unknown>(PROGRESS_STORAGE_KEY);
      const curriculum = parseStoredCurriculum(stored);
      set({
        curriculum,
        lastNewlyUnlockedChar: null,
        hydrated: true,
      });
    } catch {
      set({ hydrated: true });
    }
  },

  recordOutcome: (outcome) => {
    const result = recordDrillOutcome(get().curriculum, outcome);
    set((state) => ({
      curriculum: result.nextState,
      lastNewlyUnlockedChar: result.newlyUnlockedChar ?? state.lastNewlyUnlockedChar,
    }));
    persistCurriculum(result.nextState);
    return result.newlyUnlockedChar;
  },

  clearNewlyUnlocked: () => {
    set({ lastNewlyUnlockedChar: null });
  },

  resetProgress: () => {
    const fresh = createInitialCurriculumState();
    set({
      curriculum: fresh,
      lastNewlyUnlockedChar: null,
    });
    persistCurriculum(fresh);
  },

  exportProfileJson: () => getPlatformAdapter().storage.exportAllJson(),

  importProfileJson: async (json) => {
    await getPlatformAdapter().storage.importAllJson(json);
    await Promise.all([useSettingsStore.getState().hydrate(), get().hydrate()]);
  },
}));
