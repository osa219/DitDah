import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Radio,
  RotateCcw,
  SkipForward,
  XCircle,
} from 'lucide-react';
import { instrumentRuntime } from '../../audio/runtime';
import { selectNextDrill, type DrillPrompt } from '../../core/curriculum';
import { encodeTextToMorseString } from '../../core/morse';
import { useProgressStore } from '../../store/useProgressStore';
import { useSettingsStore } from '../../store/useSettingsStore';

interface TransmitFeedback {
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

function formatKeyCodeLabel(code: string): string {
  if (code === 'Space') return 'Space';
  if (code === 'BracketLeft') return '[';
  if (code === 'BracketRight') return ']';
  return code.replace(/^Key/, '').replace(/^Digit/, '');
}

export interface TransmitDrillPanelProps {
  onFocusCharChange?: (char: string) => void;
}

export function TransmitDrillPanel({ onFocusCharChange }: TransmitDrillPanelProps) {
  const curriculum = useProgressStore((s) => s.curriculum);
  const recordOutcome = useProgressStore((s) => s.recordOutcome);

  const keyerMode = useSettingsStore((s) => s.keyerMode);
  const straightKeyCode = useSettingsStore((s) => s.straightKeyCode);
  const ditKeyCode = useSettingsStore((s) => s.ditKeyCode);
  const dahKeyCode = useSettingsStore((s) => s.dahKeyCode);

  const isIambic = keyerMode === 'iambic-a' || keyerMode === 'iambic-b';

  const [prompt, setPrompt] = useState<DrillPrompt>(() =>
    selectNextDrill(useProgressStore.getState().curriculum),
  );
  const [phase, setPhase] = useState<'sending' | 'feedback'>('sending');
  const [peekPattern, setPeekPattern] = useState(false);
  const [keyDown, setKeyDown] = useState(false);
  const [activeElements, setActiveElements] = useState('');
  const [keyedWord, setKeyedWord] = useState('');
  const [feedback, setFeedback] = useState<TransmitFeedback | null>(null);

  const drillStartMsRef = useRef<number>(performance.now());
  const keyedWordRef = useRef('');
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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

  const startFreshKeyerState = useCallback(() => {
    instrumentRuntime.keyer.reset(performance.now());
    keyedWordRef.current = '';
    setKeyedWord('');
    setActiveElements('');
    setKeyDown(false);
    drillStartMsRef.current = performance.now();
  }, []);

  const advanceToNextDrill = useCallback(() => {
    clearAutoAdvance();
    startFreshKeyerState();
    const next = selectNextDrill(useProgressStore.getState().curriculum);
    setPrompt(next);
    setPeekPattern(false);
    setFeedback(null);
    setPhase('sending');
  }, [clearAutoAdvance, startFreshKeyerState]);

  const retryCurrentDrill = useCallback(() => {
    clearAutoAdvance();
    startFreshKeyerState();
    setFeedback(null);
    setPhase('sending');
  }, [clearAutoAdvance, startFreshKeyerState]);

  // Reset active drill cleanly if progress was reset
  useEffect(() => {
    if (prevTotalDrillsRef.current > 0 && curriculum.totalDrills === 0) {
      advanceToNextDrill();
    }
    prevTotalDrillsRef.current = curriculum.totalDrills;
  }, [curriculum.totalDrills, advanceToNextDrill]);

  const evaluateSend = useCallback(
    (rawActual: string) => {
      const actual = rawActual.trim().toUpperCase();
      if (!actual) return;

      const expected = prompt.target.trim().toUpperCase();
      const latencyMs = Math.max(0, Math.round(performance.now() - drillStartMsRef.current));
      const correct = actual === expected;

      instrumentRuntime.keyer.reset(performance.now());
      setKeyDown(false);
      setActiveElements('');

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
        }, 950);
      }
    },
    [prompt.target, prompt.kind, recordOutcome, clearAutoAdvance, advanceToNextDrill],
  );

  // Subscribe to KeyerEngine events while sending
  useEffect(() => {
    const unsubState = instrumentRuntime.keyer.on('stateChange', (ev) => {
      setKeyDown(ev.keyDown);
      setActiveElements(ev.activeBuffer);
    });

    const unsubElement = instrumentRuntime.keyer.on('element', (ev) => {
      setActiveElements(ev.pattern);
    });

    const unsubChar = instrumentRuntime.keyer.on('character', (ev) => {
      if (phase !== 'sending') return;
      if (prompt.kind === 'char') {
        evaluateSend(ev.char);
        return;
      }

      const nextWord = (keyedWordRef.current + ev.char).toUpperCase();
      keyedWordRef.current = nextWord;
      setKeyedWord(nextWord);
      setActiveElements('');

      if (nextWord.length >= prompt.target.length) {
        evaluateSend(nextWord);
      }
    });

    const unsubWord = instrumentRuntime.keyer.on('word', (ev) => {
      if (phase !== 'sending' || prompt.kind !== 'word') return;
      const candidate = (keyedWordRef.current || ev.word).trim();
      if (candidate.length > 0) {
        evaluateSend(candidate);
      }
    });

    return () => {
      unsubState();
      unsubElement();
      unsubChar();
      unsubWord();
    };
  }, [phase, prompt.kind, prompt.target, evaluateSend]);

  // Ensure keyer cleans up on unmount
  useEffect(() => {
    drillStartMsRef.current = performance.now();
    return () => {
      clearAutoAdvance();
      instrumentRuntime.keyer.reset(performance.now());
    };
  }, [clearAutoAdvance]);

  // Keyboard input capture into KeyerEngine
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) {
        return;
      }
      if (isEditableElement(document.activeElement)) {
        return;
      }

      if (phase === 'feedback') {
        if (event.key === 'Enter') {
          event.preventDefault();
          advanceToNextDrill();
        }
        return;
      }

      const ts = performance.now();
      if (!isIambic && event.code === straightKeyCode) {
        event.preventDefault();
        instrumentRuntime.handleKeyerInput({
          kind: 'straightDown',
          timestampMs: ts,
          source: 'keyboard',
        });
      } else if (isIambic && event.code === ditKeyCode) {
        event.preventDefault();
        instrumentRuntime.handleKeyerInput({
          kind: 'ditDown',
          timestampMs: ts,
          source: 'keyboard',
        });
      } else if (isIambic && event.code === dahKeyCode) {
        event.preventDefault();
        instrumentRuntime.handleKeyerInput({
          kind: 'dahDown',
          timestampMs: ts,
          source: 'keyboard',
        });
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (phase !== 'sending') return;
      const ts = performance.now();
      if (!isIambic && event.code === straightKeyCode) {
        event.preventDefault();
        instrumentRuntime.handleKeyerInput({
          kind: 'straightUp',
          timestampMs: ts,
          source: 'keyboard',
        });
      } else if (isIambic && event.code === ditKeyCode) {
        event.preventDefault();
        instrumentRuntime.handleKeyerInput({
          kind: 'ditUp',
          timestampMs: ts,
          source: 'keyboard',
        });
      } else if (isIambic && event.code === dahKeyCode) {
        event.preventDefault();
        instrumentRuntime.handleKeyerInput({
          kind: 'dahUp',
          timestampMs: ts,
          source: 'keyboard',
        });
      }
    };

    const handleBlur = () => {
      instrumentRuntime.keyer.reset(performance.now());
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [
    phase,
    isIambic,
    straightKeyCode,
    ditKeyCode,
    dahKeyCode,
    advanceToNextDrill,
  ]);

  const targetPattern = useMemo(
    () => encodeTextToMorseString(prompt.target),
    [prompt.target],
  );

  const sendPointerEvent = (
    kind: 'straightDown' | 'straightUp' | 'ditDown' | 'ditUp' | 'dahDown' | 'dahUp',
  ) => {
    if (phase !== 'sending') return;
    void instrumentRuntime.unlockAudio();
    instrumentRuntime.handleKeyerInput({
      kind,
      timestampMs: performance.now(),
      source: 'pointer',
    });
  };

  return (
    <section
      aria-label="Transmit Keying Drill"
      className="flex flex-col gap-4 rounded-xl border p-5 sm:p-6"
      style={{
        backgroundColor: 'var(--bg-panel)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-panel)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Radio
            className="h-4 w-4"
            style={{ color: 'var(--accent)' }}
            aria-hidden="true"
          />
          <span
            className="text-sm font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            {prompt.kind === 'word' ? 'Word Transmit Drill' : 'Character Transmit Drill'}
          </span>
          <span
            className="rounded border px-2 py-0.5 font-mono text-xs"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            {keyerMode}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPeekPattern((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: peekPattern ? 'var(--accent)' : 'var(--border-strong)',
              color: peekPattern ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            {peekPattern ? (
              <>
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                Hide Pattern
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Peek Pattern
              </>
            )}
          </button>
          <button
            type="button"
            onClick={advanceToNextDrill}
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs transition-colors hover:opacity-90"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
            Skip
          </button>
        </div>
      </div>

      {/* Target Display */}
      <div
        className="flex flex-col items-center justify-center gap-3 rounded-xl border px-4 py-6 text-center"
        style={{
          backgroundColor: 'var(--bg-recessed)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div
          className="text-xs font-medium uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          Key This {prompt.kind === 'word' ? 'Word' : 'Character'}
        </div>

        <div
          className="font-mono text-4xl font-bold tracking-widest sm:text-5xl"
          style={{ color: 'var(--text-primary)' }}
        >
          {prompt.target}
        </div>

        {peekPattern && (
          <div
            className="rounded-md border px-3 py-1 font-mono text-sm font-semibold tracking-widest"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--accent)',
            }}
          >
            {targetPattern}
          </div>
        )}

        {phase === 'sending' ? (
          <>
            {/* Live keyed echo */}
            <div className="mt-1 flex min-h-[28px] items-center gap-2 font-mono text-sm">
              {prompt.kind === 'word' && (
                <span
                  className="rounded px-2 py-0.5 tracking-widest"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {keyedWord || '—'}
                </span>
              )}
              {activeElements && (
                <span
                  className="rounded px-2 py-0.5 tracking-widest"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--accent)',
                  }}
                >
                  {activeElements}
                </span>
              )}
              {prompt.kind === 'word' && keyedWord.length > 0 && (
                <button
                  type="button"
                  onClick={startFreshKeyerState}
                  className="text-xs underline"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Clear
                </button>
              )}
            </div>

            {/* Tactile Virtual Key / Paddles */}
            <div className="instrument-surface mt-2 flex w-full max-w-md items-center justify-center gap-3">
              {!isIambic ? (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    sendPointerEvent('straightDown');
                  }}
                  onPointerUp={() => sendPointerEvent('straightUp')}
                  onPointerCancel={() => sendPointerEvent('straightUp')}
                  className="flex h-20 w-full items-center justify-center gap-3 rounded-xl border font-mono text-sm font-bold uppercase tracking-widest transition-all"
                  style={{
                    backgroundColor: keyDown ? 'var(--accent)' : 'var(--bg-elevated)',
                    borderColor: keyDown ? 'var(--accent)' : 'var(--border-strong)',
                    color: keyDown ? '#131618' : 'var(--text-primary)',
                    boxShadow: keyDown ? 'var(--accent-glow)' : 'var(--shadow-panel)',
                  }}
                >
                  <span>Tap Key</span>
                  <kbd
                    className="rounded px-1.5 py-0.5 text-xs"
                    style={{
                      backgroundColor: keyDown ? 'rgba(0,0,0,0.2)' : 'var(--bg-recessed)',
                      color: keyDown ? '#131618' : 'var(--text-secondary)',
                    }}
                  >
                    {formatKeyCodeLabel(straightKeyCode)}
                  </kbd>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      sendPointerEvent('ditDown');
                    }}
                    onPointerUp={() => sendPointerEvent('ditUp')}
                    onPointerCancel={() => sendPointerEvent('ditUp')}
                    className="flex h-20 flex-1 items-center justify-center gap-2 rounded-xl border font-mono text-sm font-bold uppercase tracking-wider transition-all"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <span>Dit ·</span>
                    <kbd
                      className="rounded px-1.5 py-0.5 text-xs"
                      style={{
                        backgroundColor: 'var(--bg-recessed)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {formatKeyCodeLabel(ditKeyCode)}
                    </kbd>
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      sendPointerEvent('dahDown');
                    }}
                    onPointerUp={() => sendPointerEvent('dahUp')}
                    onPointerCancel={() => sendPointerEvent('dahUp')}
                    className="flex h-20 flex-1 items-center justify-center gap-2 rounded-xl border font-mono text-sm font-bold uppercase tracking-wider transition-all"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <span>Dah —</span>
                    <kbd
                      className="rounded px-1.5 py-0.5 text-xs"
                      style={{
                        backgroundColor: 'var(--bg-recessed)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {formatKeyCodeLabel(dahKeyCode)}
                    </kbd>
                  </button>
                </>
              )}
            </div>
          </>
        ) : (
          feedback && (
            <div className="mt-2 flex flex-col items-center gap-2.5">
              <div className="flex items-center gap-2">
                {feedback.correct ? (
                  <CheckCircle2
                    className="h-5 w-5"
                    style={{ color: 'var(--signal-ok)' }}
                    aria-hidden="true"
                  />
                ) : (
                  <XCircle
                    className="h-5 w-5"
                    style={{ color: 'var(--signal-err)' }}
                    aria-hidden="true"
                  />
                )}
                <span
                  className="font-mono text-lg font-bold"
                  style={{
                    color: feedback.correct
                      ? 'var(--signal-ok)'
                      : 'var(--signal-err)',
                  }}
                >
                  {feedback.correct
                    ? `Clean Send — ${feedback.expected}`
                    : `Keyed ${feedback.actual} — expected ${feedback.expected}`}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                {!feedback.correct && (
                  <button
                    type="button"
                    onClick={retryCurrentDrill}
                    className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Retry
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
