import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Newspaper,
  Pause,
  Play,
  Radio,
  SendToBack,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { instrumentRuntime } from '../../../audio/runtime';
import {
  DAILY_WIRE_PACK,
  evaluateWordGuess,
  filterDispatches,
  getDailyFeaturedDispatch,
  tokenizeDispatchWords,
  type WireCategory,
  type WireDispatch,
} from '../../../core/curriculum';
import { buildTimeline, calculateTiming } from '../../../core/morse';
import { useProgressStore, useSettingsStore } from '../../../store';
import { MaskedTranscript, type MaskedWordState } from '../../shared';

const CATEGORY_TABS: ReadonlyArray<{ id: WireCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'curiosity', label: 'Curiosity' },
  { id: 'telegram', label: 'Telegram' },
  { id: 'quote', label: 'Quote' },
  { id: 'riddle', label: 'Riddle' },
  { id: 'relay', label: 'Relay' },
];

const WORD_GAP_OPTIONS = [1.0, 1.5, 2.0, 2.5] as const;

function buildInitialWordStates(wordCount: number): MaskedWordState[] {
  return Array.from({ length: wordCount }, () => ({
    status: 'masked',
    peekedCount: 0,
  }));
}

export function DailyWireView() {
  const unlockedChars = useProgressStore((s) => s.curriculum.unlockedChars);
  const completedWireIds = useProgressStore((s) => s.completedWireIds);
  const markWireCompleted = useProgressStore((s) => s.markWireCompleted);

  const characterWpm = useSettingsStore((s) => s.characterWpm);
  const effectiveWpm = useSettingsStore((s) => s.effectiveWpm);
  const wordGapMultiplier = useSettingsStore((s) => s.wordGapMultiplier);
  const dailyWireUnlockedOnly = useSettingsStore((s) => s.dailyWireUnlockedOnly);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const setSandboxText = useSettingsStore((s) => s.setSandboxText);
  const setActiveModule = useSettingsStore((s) => s.setActiveModule);

  const [category, setCategory] = useState<WireCategory | 'all'>('all');
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const featuredDispatch = useMemo(
    () => getDailyFeaturedDispatch(DAILY_WIRE_PACK, todayIso),
    [todayIso],
  );

  const filteredDispatches = useMemo(
    () =>
      filterDispatches(DAILY_WIRE_PACK, {
        category,
        unlockedOnly: dailyWireUnlockedOnly,
        unlockedChars,
      }),
    [category, dailyWireUnlockedOnly, unlockedChars],
  );

  const [selectedDispatchId, setSelectedDispatchId] = useState<string>(featuredDispatch.id);

  const activeDispatch: WireDispatch | null = useMemo(() => {
    if (filteredDispatches.length === 0) return null;
    return (
      filteredDispatches.find((d) => d.id === selectedDispatchId) ?? filteredDispatches[0]
    );
  }, [filteredDispatches, selectedDispatchId]);

  const words = useMemo(
    () => (activeDispatch ? tokenizeDispatchWords(activeDispatch.text) : []),
    [activeDispatch],
  );

  const [wordStates, setWordStates] = useState<MaskedWordState[]>(() =>
    buildInitialWordStates(words.length),
  );
  const [currentWordIndex, setCurrentWordIndex] = useState(0);
  const [activePlayWordIndex, setActivePlayWordIndex] = useState<number | null>(null);
  const [playbackState, setPlaybackState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [playbackMode, setPlaybackMode] = useState<'full' | 'word'>('full');

  const signalLampRef = useRef<HTMLSpanElement | null>(null);
  const playbackModeRef = useRef<'full' | 'word'>('full');
  playbackModeRef.current = playbackMode;

  // Reset transcript mask & stop audio whenever the selected dispatch changes
  useEffect(() => {
    instrumentRuntime.stopPlayback();
    setWordStates(buildInitialWordStates(words.length));
    setCurrentWordIndex(0);
    setActivePlayWordIndex(null);
    setPlaybackState('idle');
  }, [activeDispatch?.id, words.length]);

  // Subscribe to SequenceScheduler highlights and playback state
  useEffect(() => {
    const scheduler = instrumentRuntime.scheduler;

    const unsubHighlight = scheduler.on('highlight', (ev) => {
      if (playbackModeRef.current === 'full') {
        setActivePlayWordIndex(ev.wordIndex);
      }
      if (signalLampRef.current) {
        signalLampRef.current.dataset.active = 'true';
      }
    });

    const unsubState = scheduler.on('stateChange', (nextState) => {
      setPlaybackState(nextState);
      if (nextState !== 'playing') {
        setActivePlayWordIndex(null);
        if (signalLampRef.current) {
          signalLampRef.current.dataset.active = 'false';
        }
      }
    });

    const unsubComplete = scheduler.on('complete', () => {
      setActivePlayWordIndex(null);
      setPlaybackState('idle');
      if (signalLampRef.current) {
        signalLampRef.current.dataset.active = 'false';
      }
    });

    return () => {
      unsubHighlight();
      unsubState();
      unsubComplete();
    };
  }, []);

  const allUnmasked =
    words.length > 0 && wordStates.length === words.length && wordStates.every((s) => s.status !== 'masked');
  const decodedByEarCount = wordStates.filter((s) => s.status === 'decoded').length;

  useEffect(() => {
    if (allUnmasked && activeDispatch) {
      markWireCompleted(activeDispatch.id);
    }
  }, [allUnmasked, activeDispatch, markWireCompleted]);

  const loadAndPlayText = useCallback(
    async (text: string, mode: 'full' | 'word', fixedWordIndex: number | null) => {
      setPlaybackMode(mode);
      setActivePlayWordIndex(fixedWordIndex);
      const timing = calculateTiming({
        characterWpm,
        effectiveWpm,
        wordGapMultiplier,
      });
      const timeline = buildTimeline(text, timing);
      instrumentRuntime.scheduler.load(timeline);
      await instrumentRuntime.unlockAudio();
      instrumentRuntime.scheduler.play();
    },
    [characterWpm, effectiveWpm, wordGapMultiplier],
  );

  const handlePlayFullWire = useCallback(() => {
    if (!activeDispatch) return;
    if (playbackState === 'playing' && playbackMode === 'full') {
      instrumentRuntime.scheduler.pause();
      return;
    }
    if (playbackState === 'paused' && playbackMode === 'full') {
      void instrumentRuntime.unlockAudio().then(() => instrumentRuntime.scheduler.play());
      return;
    }
    void loadAndPlayText(activeDispatch.text, 'full', 0);
  }, [activeDispatch, playbackState, playbackMode, loadAndPlayText]);

  const handlePlayWord = useCallback(
    (wordIndex: number) => {
      const target = words[wordIndex];
      if (!target) return;
      void loadAndPlayText(target.normalized, 'word', wordIndex);
    },
    [words, loadAndPlayText],
  );

  const handleStop = useCallback(() => {
    instrumentRuntime.stopPlayback();
    setActivePlayWordIndex(null);
  }, []);

  const advanceToNextMasked = useCallback(
    (updatedStates: MaskedWordState[], fromIndex: number) => {
      for (let i = fromIndex + 1; i < updatedStates.length; i += 1) {
        if (updatedStates[i].status === 'masked') {
          setCurrentWordIndex(i);
          return;
        }
      }
      for (let i = 0; i < fromIndex; i += 1) {
        if (updatedStates[i].status === 'masked') {
          setCurrentWordIndex(i);
          return;
        }
      }
    },
    [],
  );

  const handleSelectWord = useCallback(
    (wordIndex: number) => {
      setCurrentWordIndex(wordIndex);
      handlePlayWord(wordIndex);
    },
    [handlePlayWord],
  );

  const handleSubmitWordGuess = useCallback(
    (wordIndex: number, rawGuess: string) => {
      const token = words[wordIndex];
      if (!token) {
        return { matched: false, normalizedGuess: '', charMatches: [] };
      }
      const result = evaluateWordGuess(token.normalized, rawGuess);
      if (result.matched) {
        setWordStates((prev) => {
          const next = prev.map((st, idx) =>
            idx === wordIndex ? { ...st, status: 'decoded' as const } : st,
          );
          advanceToNextMasked(next, wordIndex);
          return next;
        });
      }
      return result;
    },
    [words, advanceToNextMasked],
  );

  const handlePeekLetter = useCallback(
    (wordIndex: number) => {
      const token = words[wordIndex];
      if (!token) return;
      setWordStates((prev) =>
        prev.map((st, idx) => {
          if (idx !== wordIndex || st.status !== 'masked') return st;
          const nextPeek = st.peekedCount + 1;
          if (nextPeek >= token.normalized.length) {
            return { status: 'revealed', peekedCount: token.normalized.length };
          }
          return { ...st, peekedCount: nextPeek };
        }),
      );
    },
    [words],
  );

  const handleRevealWord = useCallback(
    (wordIndex: number) => {
      setWordStates((prev) => {
        const next = prev.map((st, idx) =>
          idx === wordIndex && st.status === 'masked'
            ? { status: 'revealed' as const, peekedCount: st.peekedCount }
            : st,
        );
        advanceToNextMasked(next, wordIndex);
        return next;
      });
    },
    [advanceToNextMasked],
  );

  const handleRevealAll = useCallback(() => {
    setWordStates((prev) =>
      prev.map((st) =>
        st.status === 'masked' ? { status: 'revealed', peekedCount: st.peekedCount } : st,
      ),
    );
  }, []);

  const handleNextDispatch = useCallback(() => {
    if (filteredDispatches.length === 0 || !activeDispatch) return;
    const idx = filteredDispatches.findIndex((d) => d.id === activeDispatch.id);
    const nextItem = filteredDispatches[(idx + 1) % filteredDispatches.length];
    setSelectedDispatchId(nextItem.id);
  }, [filteredDispatches, activeDispatch]);

  const handleSendToSandbox = useCallback(() => {
    if (!activeDispatch) return;
    setSandboxText(activeDispatch.text);
    setActiveModule('signal-sandbox');
  }, [activeDispatch, setSandboxText, setActiveModule]);

  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-5 lg:grid-cols-[320px_1fr]">
      {/* Left Rail: Wire Stream & Filters */}
      <aside
        className="flex flex-col gap-3 rounded-xl border p-4"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-panel)',
        }}
      >
        {/* Daily Featured Wire */}
        <button
          type="button"
          onClick={() => {
            setCategory('all');
            updateSettings({ dailyWireUnlockedOnly: false });
            setSelectedDispatchId(featuredDispatch.id);
          }}
          className="flex flex-col gap-1 rounded-lg border p-3 text-left transition-colors cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-recessed)',
            borderColor:
              activeDispatch?.id === featuredDispatch.id
                ? 'var(--accent)'
                : 'var(--border-strong)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider"
              style={{ color: 'var(--accent)' }}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Today&apos;s Wire
            </span>
            <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {todayIso}
            </span>
          </div>
          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {featuredDispatch.title}
          </span>
          <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {featuredDispatch.sourceLabel}
          </span>
        </button>

        {/* Unlocked Letters Only Toggle */}
        <label
          className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer select-none"
          style={{
            backgroundColor: 'var(--bg-recessed)',
            borderColor: dailyWireUnlockedOnly ? 'var(--accent)' : 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <span>
            Unlocked letters only{' '}
            <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
              ({unlockedChars.length} keys)
            </span>
          </span>
          <input
            type="checkbox"
            checked={dailyWireUnlockedOnly}
            onChange={(e) => updateSettings({ dailyWireUnlockedOnly: e.target.checked })}
            className="h-4 w-4 accent-amber-500 cursor-pointer"
          />
        </label>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Wire category filter">
          {CATEGORY_TABS.map((tab) => {
            const isSelected = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
                style={{
                  backgroundColor: isSelected ? 'var(--bg-elevated)' : 'var(--bg-recessed)',
                  borderColor: isSelected ? 'var(--accent)' : 'var(--border-subtle)',
                  color: isSelected ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Dispatch Feed List */}
        <div
          className="flex max-h-[420px] flex-col gap-1.5 overflow-y-auto pr-1"
          role="listbox"
          aria-label="Available wire dispatches"
        >
          {filteredDispatches.length === 0 ? (
            <div
              className="rounded-lg border p-3 text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              No dispatches match only your current {unlockedChars.length} unlocked letters in this
              category yet. Unlock a few more keys in Ear Academy or turn off the unlocked-only
              filter to practice word-by-word by ear.
            </div>
          ) : (
            filteredDispatches.map((item) => {
              const isSelected = activeDispatch?.id === item.id;
              const isDone = completedWireIds.includes(item.id);
              const count = tokenizeDispatchWords(item.text).length;

              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => setSelectedDispatchId(item.id)}
                  className="flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer"
                  style={{
                    backgroundColor: isSelected ? 'var(--bg-elevated)' : 'var(--bg-recessed)',
                    borderColor: isSelected ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="truncate text-xs font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {item.title}
                      </span>
                    </div>
                    <div
                      className="mt-0.5 flex items-center gap-2 font-mono text-[10px] uppercase"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span>{item.category}</span>
                      <span>·</span>
                      <span>{count} words</span>
                    </div>
                  </div>
                  {isDone && (
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0"
                      style={{ color: 'var(--signal-ok)' }}
                      aria-label="Completed"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Receiver Deck */}
      <section
        className="flex flex-col gap-4 rounded-xl border p-5"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-panel)',
        }}
      >
        {!activeDispatch ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <Newspaper className="h-8 w-8" style={{ color: 'var(--text-muted)' }} />
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Select a category or disable the unlocked-only filter to tune a wire dispatch.
            </p>
          </div>
        ) : (
          <>
            {/* Dispatch Header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider"
                    style={{
                      backgroundColor: 'var(--bg-recessed)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--accent)',
                    }}
                  >
                    {activeDispatch.category}
                  </span>
                  <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {activeDispatch.sourceLabel}
                  </span>
                </div>
                <h2
                  className="mt-1 text-lg font-semibold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {activeDispatch.title}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                {/* Incoming Audio Signal Indicator */}
                <span
                  ref={signalLampRef}
                  data-active="false"
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors data-[active=true]:border-amber-400 data-[active=true]:text-amber-300"
                  style={{
                    backgroundColor: 'var(--bg-recessed)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{playbackState === 'playing' ? 'RX ACTIVE' : 'RX READY'}</span>
                </span>

                <button
                  type="button"
                  onClick={handleSendToSandbox}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-recessed)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                  title="Open this dispatch in Signal Sandbox"
                >
                  <SendToBack className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sandbox</span>
                </button>
              </div>
            </div>

            {/* Receiver Transport & Word Gap Bar */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePlayFullWire}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent)',
                    borderColor: 'var(--accent)',
                    color: 'var(--bg-recessed)',
                  }}
                >
                  {playbackState === 'playing' && playbackMode === 'full' ? (
                    <>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Pause Wire</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {playbackState === 'paused' && playbackMode === 'full'
                          ? 'Resume Wire'
                          : 'Play Wire'}
                      </span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handlePlayWord(currentWordIndex)}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Play Word #{currentWordIndex + 1}</span>
                </button>

                <button
                  type="button"
                  onClick={handleStop}
                  disabled={playbackState === 'idle'}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Stop</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                  Word Gap:
                </span>
                {WORD_GAP_OPTIONS.map((mult) => {
                  const active = Math.abs(wordGapMultiplier - mult) < 0.05;
                  return (
                    <button
                      key={mult}
                      type="button"
                      onClick={() => updateSettings({ wordGapMultiplier: mult })}
                      className="rounded border px-2 py-1 font-mono text-[11px] cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--bg-elevated)' : 'var(--bg-panel)',
                        borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                        color: active ? 'var(--accent)' : 'var(--text-secondary)',
                      }}
                    >
                      {mult.toFixed(1)}x
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Spoiler-Masked Transcript & Word Guess Input */}
            <MaskedTranscript
              words={words}
              wordStates={wordStates}
              currentWordIndex={currentWordIndex}
              activePlayWordIndex={activePlayWordIndex}
              onSelectWord={handleSelectWord}
              onSubmitWordGuess={handleSubmitWordGuess}
              onReplayWord={handlePlayWord}
              onPeekLetter={handlePeekLetter}
              onRevealWord={handleRevealWord}
              onRevealAll={handleRevealAll}
            />

            {/* Post-Decode Summary & Note */}
            {allUnmasked && (
              <div
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-recessed)',
                  borderColor: 'var(--signal-ok)',
                }}
              >
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <CheckCircle2
                      className="h-4 w-4 shrink-0"
                      style={{ color: 'var(--signal-ok)' }}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-semibold" style={{ color: 'var(--signal-ok)' }}>
                      Wire Copied — {decodedByEarCount}/{words.length} words decoded by ear
                    </span>
                  </div>
                  {activeDispatch.answerNote && (
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {activeDispatch.answerNote}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleNextDispatch}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent)',
                    borderColor: 'var(--accent)',
                    color: 'var(--bg-recessed)',
                  }}
                >
                  <span>Next Wire</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
