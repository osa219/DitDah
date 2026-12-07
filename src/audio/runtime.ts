import { SequenceScheduler, SidetoneEngine } from '../core/audio';
import type { KeyerInputEvent } from '../core/contracts';
import { buildTimeline, calculateTiming, KeyerEngine } from '../core/morse';
import { useSettingsStore } from '../store/useSettingsStore';

export interface InstrumentRuntime {
  readonly sidetone: SidetoneEngine;
  readonly scheduler: SequenceScheduler;
  readonly keyer: KeyerEngine;
  unlockAudio: () => Promise<void>;
  handleKeyerInput: (event: KeyerInputEvent) => void;
  playText: (text: string) => Promise<void>;
  stopPlayback: () => void;
}

function createInstrumentRuntime(): InstrumentRuntime {
  const initial = useSettingsStore.getState();

  const sidetone = new SidetoneEngine({
    pitchHz: initial.pitchHz,
    timbre: initial.timbre,
    volume: initial.volume,
    ambience: initial.ambience,
  });

  const scheduler = new SequenceScheduler(sidetone);

  const keyer = new KeyerEngine({
    mode: initial.keyerMode,
    characterWpm: initial.characterWpm,
    effectiveWpm: initial.effectiveWpm,
    wordGapMultiplier: initial.wordGapMultiplier,
  });

  keyer.on('toneStart', () => {
    void sidetone.unlock();
    sidetone.keyDown();
  });

  keyer.on('toneEnd', () => {
    sidetone.keyUp();
  });

  useSettingsStore.subscribe((state, prevState) => {
    if (state.pitchHz !== prevState.pitchHz) {
      sidetone.setPitchHz(state.pitchHz);
    }
    if (state.timbre !== prevState.timbre) {
      sidetone.setTimbre(state.timbre);
    }
    if (state.volume !== prevState.volume) {
      sidetone.setVolume(state.volume);
    }
    if (state.ambience !== prevState.ambience) {
      sidetone.setAmbience(state.ambience);
    }

    if (state.keyerMode !== prevState.keyerMode) {
      keyer.setMode(state.keyerMode);
    }

    if (
      state.characterWpm !== prevState.characterWpm ||
      state.effectiveWpm !== prevState.effectiveWpm ||
      state.wordGapMultiplier !== prevState.wordGapMultiplier
    ) {
      keyer.setWpm(state.characterWpm, state.effectiveWpm, state.wordGapMultiplier);
    }
  });

  return {
    sidetone,
    scheduler,
    keyer,

    async unlockAudio(): Promise<void> {
      await sidetone.unlock();
    },

    handleKeyerInput(event: KeyerInputEvent): void {
      keyer.handleInput(event);
    },

    async playText(text: string): Promise<void> {
      const settings = useSettingsStore.getState();
      const timing = calculateTiming({
        characterWpm: settings.characterWpm,
        effectiveWpm: settings.effectiveWpm,
        wordGapMultiplier: settings.wordGapMultiplier,
      });
      const timeline = buildTimeline(text, timing);
      scheduler.load(timeline);
      await sidetone.unlock();
      scheduler.play();
    },

    stopPlayback(): void {
      scheduler.stop();
    },
  };
}

export const instrumentRuntime: InstrumentRuntime = createInstrumentRuntime();
