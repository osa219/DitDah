import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Headphones,
  RotateCcw,
  Volume2,
  XCircle,
} from 'lucide-react';
import { instrumentRuntime } from '../../audio/runtime';
import { selectNextDrill, type DrillPrompt } from '../../core/curriculum';
import { encodeChar } from '../../core/morse';
import { useProgressStore } from '../../store/useProgressStore';
import { useSettingsStore } from '../../store/useSettingsStore';

interface DrillFeedback {
  expected: string;
  actual: string;
  correct: boolean;
  latencyMs: number;
}

function isEditableElement(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  return el.isContentEditable;
}

export interface CopyDrillPanelProps {
  onFocusCharChange?: (char: string) => void;
}

export function CopyDrillPanel({ onFocusCharChange }: CopyDrillPanelProps) {
  const curriculum = useProgressStore((s) => s.curriculum);
  const recordOutcome = useProgressStore((s) => s.recordOutcome);
  const showHintsOnNewChar = useSettingsStore((s) => s.showHintsOnNewChar);

  const [prompt, setPrompt] = useState<DrillPrompt>(() =>
    selectNextDrill(useProgressStore.getState().curriculum),
  );
  const [drillId, setDrillId] = useState(1);
  const [phase, setPhase] = useState<'listening' | 'feedback'>('listening');
  const [isPlaying, setIsPlaying] = useState(false);
  const [wordInput, setWordInput] = useState('');
  const [feedback, setFeedback] = useState<DrillFeedback | null>(null);
  const [showPatternHint, setShowPatternHint] = useState(false);

  const audioCompletedAtMsRef = useRef<number | null>(null);
  const playbackTokenRef = useRef(0);
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wordInputRef = useRef<HTMLInputElement | null>(null);
  const prevTotalDrillsRef = useRef(curriculum.totalDrills);

  const clearAutoAdvance = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    onFocusCharChange?.(prompt.focusChar);
  }, [prompt.focusChar, onFocusCharChange]);

  const playCurrentPrompt = useCallback(async (target: string) => {
    const token = ++playbackTokenRef.current;
    audioCompletedAtMsRef.current = null;
    setIsPlaying(true);
    try {
      await instrumentRuntime.playText(target);
      if (playbackTokenRef.current !== token) {
        instrumentRuntime.stopPlayback();
      }
    } catch {
      if (playbackTokenRef.current === token) {
        setIsPlaying(false);
      }
    }
  }, []);

  // Subscribe to scheduler completion & state for true ear-to-keystroke latency
  useEffect(() => {
    const unsubState = instrumentRuntime.scheduler.on('stateChange', (state) => {
      setIsPlaying(state === 'playing');
    });
    const unsubComplete = instrumentRuntime.scheduler.on('complete', () => {
      audioCompletedAtMsRef.current = performance.now();
      setIsPlaying(false);
    });
    return () => {
      unsubState();
      unsubComplete();
      playbackTokenRef.current += 1;
      instrumentRuntime.stopPlayback();
      clearAutoAdvance();
    };
  }, [clearAutoAdvance]);

  // Play audio whenever a new drill starts
  useEffect(() => {
    if (phase !== 'listening') return;
    setShowPatternHint(false);
    void playCurrentPrompt(prompt.target);
    if (prompt.kind === 'word') {
      requestAnimationFrame(() => {
        wordInputRef.current?.focus();
      });
    }
  }, [drillId, phase, prompt.kind, prompt.target, playCurrentPrompt]);

  const advanceToNextDrill = useCallback(() => {
    clearAutoAdvance();
    playbackTokenRef.current += 1;
    instrumentRuntime.stopPlayback();
    audioCompletedAtMsRef.current = null;

    const latestCurriculum = useProgressStore.getState().curriculum;
    const next = selectNextDrill(latestCurriculum);
    setPrompt(next);
    setWordInput('');
    setFeedback(null);
    setShowPatternHint(false);
    setPhase('listening');
    setDrillId((id) => id + 1);
  }, [clearAutoAdvance]);

  // Reset active drill cleanly if progress was reset
  useEffect(() => {
    if (prevTotalDrillsRef.current > 0 && curriculum.totalDrills === 0) {
      advanceToNextDrill();
    }
    prevTotalDrillsRef.current = curriculum.totalDrills;
  }, [curriculum.totalDrills, advanceToNextDrill]);

  const submitAnswer = useCallback(
    (rawActual: string) => {
      if (phase !== 'listening') return;
      const actual = rawActual.trim().toUpperCase();
      if (!actual) return;

      const completedAt = audioCompletedAtMsRef.current;
      const latencyMs =
        completedAt !== null ? Math.max(0, Math.round(performance.now() - completedAt)) : 0;

      playbackTokenRef.current += 1;
      instrumentRuntime.stopPlayback();
      setIsPlaying(false);

      const expected = prompt.target.trim().toUpperCase();
      const correct = actual === expected;

      recordOutcome({
        expected,
        actual,
        latencyMs,
        targetKind: prompt.kind,
      });

      setFeedback({ expected, actual, correct, latencyMs });
      setPhase('feedback');

      if (correct) {
        clearAutoAdvance();
        autoAdvanceTimerRef.current = setTimeout(() => {
          advanceToNextDrill();
        }, 900);
      }
    },
    [phase, prompt.target, prompt.kind, recordOutcome, clearAutoAdvance, advanceToNextDrill],
  );

  // Single-character auto-submit & feedback keyboard navigation
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) {
        return;
      }

      if (phase === 'feedback') {
        if (isEditableElement(document.activeElement)) return;
        if (event.key === 'Enter') {
          event.preventDefault();
          advanceToNextDrill();
        } else if (event.code === 'Space') {
          event.preventDefault();
          clearAutoAdvance();
          void playCurrentPrompt(prompt.target);
        }
        return;
      }

      if (prompt.kind !== 'char') {
        return;
      }

      if (isEditableElement(document.activeElement)) {
        return;
      }

      if (event.code === 'Space') {
        if (document.activeElement instanceof HTMLButtonElement) {
          return;
        }
        event.preventDefault();
        void playCurrentPrompt(prompt.target);
        return;
      }

      if (event.key.length === 1) {
        const candidate = event.key.toUpperCase();
        if (encodeChar(candidate) !== undefined) {
          event.preventDefault();
          submitAnswer(candidate);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    phase,
    prompt.kind,
    prompt.target,
    submitAnswer,
    advanceToNextDrill,
    clearAutoAdvance,
    playCurrentPrompt,
  ]);

  const handleWordFormSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    submitAnswer(wordInput);
  };

  const handleReplayClick = () => {
    clearAutoAdvance();
    void playCurrentPrompt(prompt.target);
  };

  const introPattern =
    prompt.isNewIntro && showHintsOnNewChar ? encodeChar(prompt.focusChar) : undefined;

  return (
    <section
      aria-label="Copy Listening Drill"
      onPointerDown={() => {
        void instrumentRuntime.unlockAudio();
      }}
      className="flex flex-col gap-4 rounded-xl border p-5 sm:p-6"
      style={{
        backgroundColor: 'var(--bg-panel)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-panel)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Headphones
            className="h-4 w-4"
            style={{ color: 'var(--accent)' }}
            aria-hidden="true"
          />
          <span
            className="text-sm font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            {prompt.kind === 'word' ? 'Word Copy Drill' : 'Character Copy Drill'}
          </span>
          <span
            className="rounded border px-2 py-0.5 font-mono text-xs"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            Sound-Before-Sight
          </span>
        </div>

        <button
          type="button"
          onClick={handleReplayClick}
          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-90"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: isPlaying ? 'var(--accent)' : 'var(--border-strong)',
            color: isPlaying ? 'var(--accent)' : 'var(--text-primary)',
          }}
        >
          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isPlaying ? 'Playing…' : 'Replay'}</span>
          {prompt.kind === 'char' && (
            <kbd
              className="ml-1 rounded px-1 py-0.5 font-mono text-[10px]"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                color: 'var(--text-muted)',
              }}
            >
              Space
            </kbd>
          )}
        </button>
      </div>

      {/* Subtle New Character Intro card ONLY when isNewIntro && showHintsOnNewChar */}
      {prompt.isNewIntro && showHintsOnNewChar && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 transition-opacity"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <div className="flex items-center gap-3">
            <span
              className="rounded px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                color: 'var(--accent)',
              }}
            >
              New Character Intro
            </span>
            <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Focus sound:{' '}
              <strong
                className="font-mono text-base"
                style={{ color: 'var(--text-primary)' }}
              >
                {prompt.focusChar}
              </strong>
            </span>
            {showPatternHint && introPattern && (
              <span
                className="rounded px-2 py-0.5 font-mono text-sm font-semibold tracking-widest"
                style={{
                  backgroundColor: 'var(--bg-recessed)',
                  color: 'var(--accent)',
                }}
              >
                {introPattern}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {introPattern && (
              <button
                type="button"
                onClick={() => setShowPatternHint((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs transition-colors"
                style={{
                  backgroundColor: 'var(--bg-recessed)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {showPatternHint ? (
                  <>
                    <EyeOff className="h-3 w-3" aria-hidden="true" />
                    Hide Hint
                  </>
                ) : (
                  <>
                    <Eye className="h-3 w-3" aria-hidden="true" />
                    Optional Hint
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={handleReplayClick}
              className="inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                borderColor: 'var(--accent)',
                color: 'var(--accent)',
              }}
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Hear Again
            </button>
          </div>
        </div>
      )}

      {/* Main listening stage — zero dot/dash visual spoilers */}
      <div
        className="flex min-h-[168px] flex-col items-center justify-center rounded-xl border px-4 py-6 text-center"
        style={{
          backgroundColor: 'var(--bg-recessed)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {phase === 'listening' ? (
          <>
            <div
              className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border transition-all"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: isPlaying ? 'var(--accent)' : 'var(--border-strong)',
                boxShadow: isPlaying ? 'var(--accent-glow)' : 'none',
                color: isPlaying ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            </div>

            {prompt.kind === 'char' ? (
              <div className="space-y-1.5">
                <p
                  className="text-base font-medium"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {isPlaying
                    ? 'Listening to signal…'
                    : 'Press the matching key on your keyboard'}
                </p>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Single-character drills submit automatically on A–Z, 0–9, or punctuation press.
                </p>
              </div>
            ) : (
              <form
                onSubmit={handleWordFormSubmit}
                className="flex w-full max-w-sm flex-col items-center gap-3"
              >
                <p
                  className="text-sm font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Type the {prompt.target.length}-letter word you heard and press Enter
                </p>
                <div className="flex w-full items-center gap-2">
                  <input
                    ref={wordInputRef}
                    type="text"
                    value={wordInput}
                    onChange={(e) => setWordInput(e.target.value.toUpperCase())}
                    placeholder="TYPE WORD"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    aria-label="Copied word input"
                    className="w-full rounded-lg border px-3.5 py-2 text-center font-mono text-lg font-bold tracking-widest uppercase"
                    style={{
                      backgroundColor: 'var(--bg-panel)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={wordInput.trim().length === 0}
                    className="shrink-0 rounded-lg border px-4 py-2 text-sm font-semibold transition-opacity disabled:opacity-45"
                    style={{
                      backgroundColor: 'var(--accent)',
                      borderColor: 'var(--accent)',
                      color: '#131618',
                    }}
                  >
                    Submit
                  </button>
                </div>
              </form>
            )}
          </>
        ) : (
          feedback && (
            <div className="flex flex-col items-center gap-3">
              <div className="flex items-center gap-2">
                {feedback.correct ? (
                  <CheckCircle2
                    className="h-6 w-6"
                    style={{ color: 'var(--signal-ok)' }}
                    aria-hidden="true"
                  />
                ) : (
                  <XCircle
                    className="h-6 w-6"
                    style={{ color: 'var(--signal-err)' }}
                    aria-hidden="true"
                  />
                )}
                <span
                  className="font-mono text-xl font-bold tracking-wide"
                  style={{
                    color: feedback.correct
                      ? 'var(--signal-ok)'
                      : 'var(--signal-err)',
                  }}
                >
                  {feedback.correct
                    ? `Correct — ${feedback.expected}`
                    : `Heard ${feedback.actual} — expected ${feedback.expected}`}
                </span>
              </div>

              <div
                className="font-mono text-xs"
                style={{ color: 'var(--text-secondary)' }}
              >
                Reaction: {feedback.latencyMs} ms
              </div>

              <div className="mt-1 flex items-center gap-2.5">
                {!feedback.correct && (
                  <button
                    type="button"
                    onClick={handleReplayClick}
                    className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Replay
                  </button>
                )}
                <button
                  type="button"
                  onClick={advanceToNextDrill}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-4 py-1.5 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--accent)',
                    borderColor: 'var(--accent)',
                    color: '#131618',
                  }}
                >
                  Next Drill
                </button>
              </div>
            </div>
          )
        )}
      </div>
    </section>
  );
}
