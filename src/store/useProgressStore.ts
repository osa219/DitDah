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
  completedWireIds?: string[];
}

export interface ProgressState {
  hydrated: boolean;
  curriculum: AdaptiveCurriculumState;
  completedWireIds: string[];
  lastNewlyUnlockedChar: string | null;
  hydrate: () => Promise<void>;
  recordOutcome: (outcome: DrillOutcome) => string | null;
  markWireCompleted: (dispatchId: string) => void;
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

function parseStoredProgress(raw: unknown): {
  curriculum: AdaptiveCurriculumState;
  completedWireIds: string[];
} {
  if (typeof raw === 'object' && raw !== null) {
    const maybeWrapped = raw as Partial<PersistedProgressPayload>;
    const completedWireIds = Array.isArray(maybeWrapped.completedWireIds)
      ? Array.from(
          new Set(
            maybeWrapped.completedWireIds.filter(
              (id): id is string => typeof id === 'string' && id.length > 0,
            ),
          ),
        )
      : [];
    if (isValidCurriculumState(maybeWrapped.curriculum)) {
      return { curriculum: maybeWrapped.curriculum, completedWireIds };
    }
    if (isValidCurriculumState(raw)) {
      return { curriculum: raw, completedWireIds: [] };
    }
  }
  return { curriculum: createInitialCurriculumState(), completedWireIds: [] };
}

function persistProgress(curriculum: AdaptiveCurriculumState, completedWireIds: string[]): void {
  const payload: PersistedProgressPayload = { curriculum, completedWireIds };
  void getPlatformAdapter().storage.set(PROGRESS_STORAGE_KEY, payload).catch(() => {
    // Persistence errors should not interrupt active drill sessions.
  });
}

export const useProgressStore = create<ProgressState>((set, get) => ({
  hydrated: false,
  curriculum: createInitialCurriculumState(),
  completedWireIds: [],
  lastNewlyUnlockedChar: null,

  hydrate: async () => {
    try {
      const stored = await getPlatformAdapter().storage.get<unknown>(PROGRESS_STORAGE_KEY);
      const parsed = parseStoredProgress(stored);
      set({
        curriculum: parsed.curriculum,
        completedWireIds: parsed.completedWireIds,
        lastNewlyUnlockedChar: null,
        hydrated: true,
      });
    } catch {
      set({ hydrated: true });
    }
  },

  recordOutcome: (outcome) => {
    const result = recordDrillOutcome(get().curriculum, outcome);
    const completedWireIds = get().completedWireIds;
    set((state) => ({
      curriculum: result.nextState,
      lastNewlyUnlockedChar: result.newlyUnlockedChar ?? state.lastNewlyUnlockedChar,
    }));
    persistProgress(result.nextState, completedWireIds);
    return result.newlyUnlockedChar;
  },

  markWireCompleted: (dispatchId) => {
    if (!dispatchId) return;
    const current = get().completedWireIds;
    if (current.includes(dispatchId)) return;
    const next = [...current, dispatchId];
    set({ completedWireIds: next });
    persistProgress(get().curriculum, next);
  },

  clearNewlyUnlocked: () => {
    set({ lastNewlyUnlockedChar: null });
  },

  resetProgress: () => {
    const fresh = createInitialCurriculumState();
    set({
      curriculum: fresh,
      completedWireIds: [],
      lastNewlyUnlockedChar: null,
    });
    persistProgress(fresh, []);
  },

  exportProfileJson: () => getPlatformAdapter().storage.exportAllJson(),

  importProfileJson: async (json) => {
    await getPlatformAdapter().storage.importAllJson(json);
    await Promise.all([useSettingsStore.getState().hydrate(), get().hydrate()]);
  },
}));
