import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Send, Trash2 } from 'lucide-react';
import { instrumentRuntime } from '../../audio/runtime';
import type { KeyerEventKind } from '../../core/contracts';
import type { KeyerMode } from '../../core/morse';
import { useSettingsStore } from '../../store/useSettingsStore';
import { SignalLamp } from './SignalLamp';
import { SignalRibbonCanvas } from './SignalRibbonCanvas';
import { TimingGauge } from './TimingGauge';

interface ModeOption {
  id: KeyerMode;
  label: string;
  hint: string;
}

const KEYER_MODES: readonly ModeOption[] = [
  { id: 'straight-adaptive', label: 'Straight Adaptive', hint: 'Tracks your fist speed' },
  { id: 'straight-strict', label: 'Straight Strict', hint: 'Fixed 1:3 PARIS ratios' },
  { id: 'iambic-a', label: 'Iambic A', hint: 'Stops on paddle release' },
  { id: 'iambic-b', label: 'Iambic B', hint: 'Completes squeezed opposite' },
];

function isStraightMode(mode: KeyerMode): boolean {
  return mode === 'straight-adaptive' || mode === 'straight-strict';
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable || target.closest('[contenteditable="true"]') !== null;
}

function formatKeyCodeLabel(code: string): string {
  if (code === 'Space') return 'Space';
  if (code === 'BracketLeft') return '[';
  if (code === 'BracketRight') return ']';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

function formatCodeList(primary: string, extras: readonly string[]): string {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const code of [primary, ...extras]) {
    if (!seen.has(code)) {
      seen.add(code);
      labels.push(formatKeyCodeLabel(code));
    }
  }
  return labels.join(' / ');
}

/**
 * Module 1 ("The Desk Key"): zero-latency keyboard and pointer telegraph keyer
 * with live signal lamp, timing symmetry gauge, oscilloscope ribbon, and decoded tape.
 */
export function DeskKeyView() {
  const theme = useSettingsStore((s) => s.theme);
  const keyerMode = useSettingsStore((s) => s.keyerMode);
  const straightKeyCode = useSettingsStore((s) => s.straightKeyCode);
  const ditKeyCode = useSettingsStore((s) => s.ditKeyCode);
  const dahKeyCode = useSettingsStore((s) => s.dahKeyCode);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const setSandboxText = useSettingsStore((s) => s.setSandboxText);
  const setActiveModule = useSettingsStore((s) => s.setActiveModule);

  const [tapeText, setTapeText] = useState('');
  const [activeBuffer, setActiveBuffer] = useState('');
  const [straightPressed, setStraightPressed] = useState(false);
  const [ditPressed, setDitPressed] = useState(false);
  const [dahPressed, setDahPressed] = useState(false);

  const activeKeyboardCodesRef = useRef<Map<string, KeyerEventKind>>(new Map());
  const straightPointerIdRef = useRef<number | null>(null);
  const ditPointerIdRef = useRef<number | null>(null);
  const dahPointerIdRef = useRef<number | null>(null);
  const tapeEndRef = useRef<HTMLSpanElement>(null);

  const straightMode = isStraightMode(keyerMode);
  const isVintage = theme === 'vintage-console';

  const emitKeyer = useCallback((kind: KeyerEventKind, source: 'keyboard' | 'pointer') => {
    instrumentRuntime.handleKeyerInput({
      kind,
      timestampMs: performance.now(),
      source,
    });
  }, []);

  const releaseAllActiveInputs = useCallback(() => {
    const activeCodes = activeKeyboardCodesRef.current;
    for (const [, downKind] of activeCodes) {
      if (downKind === 'straightDown') emitKeyer('straightUp', 'keyboard');
      else if (downKind === 'ditDown') emitKeyer('ditUp', 'keyboard');
      else if (downKind === 'dahDown') emitKeyer('dahUp', 'keyboard');
    }
    activeCodes.clear();

    if (straightPointerIdRef.current !== null) {
      straightPointerIdRef.current = null;
      emitKeyer('straightUp', 'pointer');
    }
    if (ditPointerIdRef.current !== null) {
      ditPointerIdRef.current = null;
      emitKeyer('ditUp', 'pointer');
    }
    if (dahPointerIdRef.current !== null) {
      dahPointerIdRef.current = null;
      emitKeyer('dahUp', 'pointer');
    }

    setStraightPressed(false);
    setDitPressed(false);
    setDahPressed(false);
  }, [emitKeyer]);

  // Subscribe to decoded characters, words, and active element buffer from KeyerEngine
  useEffect(() => {
    const unsubChar = instrumentRuntime.keyer.on('character', (evt) => {
      setTapeText((prev) => prev + evt.char);
    });
    const unsubWord = instrumentRuntime.keyer.on('word', () => {
      setTapeText((prev) => (prev.length === 0 || prev.endsWith(' ') ? prev : `${prev} `));
    });
    const unsubState = instrumentRuntime.keyer.on('stateChange', (evt) => {
      setActiveBuffer(evt.activeBuffer);
    });

    return () => {
      unsubChar();
      unsubWord();
      unsubState();
    };
  }, []);

  // Auto-scroll decoded tape end into view as characters arrive
  useEffect(() => {
    tapeEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [tapeText, activeBuffer]);

  // Reset pressed indicators whenever keyerMode switches
  useEffect(() => {
    releaseAllActiveInputs();
  }, [keyerMode, releaseAllActiveInputs]);

  // Direct <2ms window keyboard capture for straight key & iambic paddles
  useEffect(() => {
    const resolveDownKind = (code: string): KeyerEventKind | null => {
      if (straightMode) {
        if (code === straightKeyCode || code === 'ArrowDown') {
          return 'straightDown';
        }
        return null;
      }

      if (
        code === ditKeyCode ||
        code === 'BracketLeft' ||
        code === 'KeyZ' ||
        code === 'ArrowLeft'
      ) {
        return 'ditDown';
      }
      if (
        code === dahKeyCode ||
        code === 'BracketRight' ||
        code === 'KeyX' ||
        code === 'ArrowRight'
      ) {
        return 'dahDown';
      }
      return null;
    };

    const downToUp = (kind: KeyerEventKind): KeyerEventKind => {
      if (kind === 'straightDown') return 'straightUp';
      if (kind === 'ditDown') return 'ditUp';
      return 'dahUp';
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      const downKind = resolveDownKind(e.code);
      if (!downKind) return;

      e.preventDefault();
      if (activeKeyboardCodesRef.current.has(e.code)) return;

      activeKeyboardCodesRef.current.set(e.code, downKind);
      void instrumentRuntime.unlockAudio();
      emitKeyer(downKind, 'keyboard');

      if (downKind === 'straightDown') setStraightPressed(true);
      else if (downKind === 'ditDown') setDitPressed(true);
      else if (downKind === 'dahDown') setDahPressed(true);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const capturedDown = activeKeyboardCodesRef.current.get(e.code);
      if (!capturedDown) {
        if (!isEditableTarget(e.target) && resolveDownKind(e.code)) {
          e.preventDefault();
        }
        return;
      }

      e.preventDefault();
      activeKeyboardCodesRef.current.delete(e.code);
      const upKind = downToUp(capturedDown);
      emitKeyer(upKind, 'keyboard');

      if (upKind === 'straightUp') setStraightPressed(false);
      else if (upKind === 'ditUp') setDitPressed(false);
      else if (upKind === 'dahUp') setDahPressed(false);
    };

    const onWindowBlur = () => {
      releaseAllActiveInputs();
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener('keyup', onKeyUp, { capture: true });
    window.addEventListener('blur', onWindowBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('keyup', onKeyUp, { capture: true });
      window.removeEventListener('blur', onWindowBlur);
      releaseAllActiveInputs();
    };
  }, [straightMode, straightKeyCode, ditKeyCode, dahKeyCode, emitKeyer, releaseAllActiveInputs]);

  const handleModeChange = (mode: KeyerMode) => {
    if (mode === keyerMode) return;
    releaseAllActiveInputs();
    updateSettings({ keyerMode: mode });
  };

  const handleClearTape = () => {
    setTapeText('');
    setActiveBuffer('');
    instrumentRuntime.keyer.reset();
  };

  const handleSendToSandbox = () => {
    const trimmed = tapeText.trim();
    if (!trimmed) return;
    setSandboxText(trimmed);
    setActiveModule('signal-sandbox');
  };

  const handleStraightPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    if (straightPointerIdRef.current !== null) return;
    straightPointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    void instrumentRuntime.unlockAudio();
    setStraightPressed(true);
    emitKeyer('straightDown', 'pointer');
  };

  const handleStraightPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (straightPointerIdRef.current !== e.pointerId) return;
    straightPointerIdRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setStraightPressed(false);
    emitKeyer('straightUp', 'pointer');
  };

  const handlePaddlePointerDown = (
    paddle: 'dit' | 'dah',
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    const pointerRef = paddle === 'dit' ? ditPointerIdRef : dahPointerIdRef;
    if (pointerRef.current !== null) return;
    pointerRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    void instrumentRuntime.unlockAudio();
    if (paddle === 'dit') {
      setDitPressed(true);
      emitKeyer('ditDown', 'pointer');
    } else {
      setDahPressed(true);
      emitKeyer('dahDown', 'pointer');
    }
  };

  const handlePaddlePointerUp = (
    paddle: 'dit' | 'dah',
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    const pointerRef = paddle === 'dit' ? ditPointerIdRef : dahPointerIdRef;
    if (pointerRef.current !== e.pointerId) return;
    pointerRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (paddle === 'dit') {
      setDitPressed(false);
      emitKeyer('ditUp', 'pointer');
    } else {
      setDahPressed(false);
      emitKeyer('dahUp', 'pointer');
    }
  };

  const straightBindingsLabel = formatCodeList(straightKeyCode, ['ArrowDown']);
  const ditBindingsLabel = formatCodeList(ditKeyCode, ['BracketLeft', 'KeyZ', 'ArrowLeft']);
  const dahBindingsLabel = formatCodeList(dahKeyCode, ['BracketRight', 'KeyX', 'ArrowRight']);
  const activeModeInfo = KEYER_MODES.find((m) => m.id === keyerMode) ?? KEYER_MODES[0];

  return (
    <div className="flex w-full flex-col gap-4">
      {/* Mode selector strip + Signal Lamp & Timing Symmetry row */}
      <section
        className="flex flex-col gap-3 rounded-xl border p-4"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-panel)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Keyer mode">
            {KEYER_MODES.map((mode) => {
              const selected = mode.id === keyerMode;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => handleModeChange(mode.id)}
                  className="cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: selected ? 'var(--bg-elevated)' : 'var(--bg-recessed)',
                    borderColor: selected ? 'var(--accent)' : 'var(--border-subtle)',
                    color: selected ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          <div
            className="flex items-center gap-2 font-mono text-xs"
            style={{ color: 'var(--text-muted)' }}
          >
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            {straightMode ? (
              <span>
                Key: <strong style={{ color: 'var(--text-primary)' }}>{straightBindingsLabel}</strong>
              </span>
            ) : (
              <span>
                Dit: <strong style={{ color: 'var(--text-primary)' }}>{ditBindingsLabel}</strong> ·
                Dah: <strong style={{ color: 'var(--text-primary)' }}>{dahBindingsLabel}</strong>
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3 md:flex-row md:items-stretch">
          <SignalLamp />
          <TimingGauge />
        </div>

        <SignalRibbonCanvas />
      </section>

      {/* Tactile Keyer Hardware Deck + Live Decoded Output Tape */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Virtual Telegraph Key / Dual Paddles */}
        <section
          className="instrument-surface flex flex-col justify-between gap-3 rounded-xl border p-4 lg:col-span-6"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-panel)',
          }}
        >
          <div className="flex items-center justify-between">
            <div>
              <h2
                className="text-xs font-semibold uppercase tracking-[0.16em]"
                style={{ color: 'var(--text-muted)' }}
              >
                {straightMode ? 'Desk Straight Key' : 'Dual Iambic Paddles'}
              </h2>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                {activeModeInfo.hint}
              </p>
            </div>
            <span
              className="rounded border px-2 py-0.5 font-mono text-[11px]"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {activeModeInfo.label}
            </span>
          </div>

          {straightMode ? (
            <button
              type="button"
              onPointerDown={handleStraightPointerDown}
              onPointerUp={handleStraightPointerUp}
              onPointerCancel={handleStraightPointerUp}
              aria-pressed={straightPressed}
              aria-label="Telegraph straight key"
              className="instrument-surface group relative flex h-44 w-full cursor-pointer flex-col items-center justify-center rounded-xl border transition-transform duration-75"
              style={{
                backgroundColor: straightPressed ? 'var(--bg-elevated)' : 'var(--bg-recessed)',
                borderColor: straightPressed ? 'var(--accent)' : 'var(--border-strong)',
                boxShadow:
                  straightPressed && isVintage
                    ? 'var(--accent-glow), inset 0 3px 10px rgba(0, 0, 0, 0.65)'
                    : isVintage
                      ? 'inset 0 1px 0 rgba(255, 240, 214, 0.06), 0 6px 16px rgba(0, 0, 0, 0.4)'
                      : 'none',
                transform: straightPressed ? 'translateY(2px)' : 'translateY(0)',
              }}
            >
              {isVintage && (
                <div
                  aria-hidden="true"
                  className="mb-3 h-2.5 w-32 rounded-full border transition-colors"
                  style={{
                    backgroundColor: straightPressed ? 'var(--accent)' : '#3a352c',
                    borderColor: 'var(--border-strong)',
                    boxShadow: straightPressed ? 'var(--accent-glow)' : 'none',
                  }}
                />
              )}
              <div
                className="flex h-14 w-14 items-center justify-center rounded-full border-2 font-mono text-sm font-bold tracking-widest transition-colors"
                style={{
                  backgroundColor: straightPressed ? 'var(--accent)' : 'var(--bg-panel)',
                  borderColor: straightPressed ? 'var(--accent)' : 'var(--border-strong)',
                  color: straightPressed ? '#131618' : 'var(--text-primary)',
                }}
              >
                KEY
              </div>
              <span
                className="mt-3 font-mono text-xs uppercase tracking-[0.14em]"
                style={{ color: straightPressed ? 'var(--accent)' : 'var(--text-secondary)' }}
              >
                {straightPressed ? 'Contact Closed' : `Press & Hold (${straightBindingsLabel})`}
              </span>
            </button>
          ) : (
            <div className="grid h-44 grid-cols-2 gap-3">
              {/* Dit Paddle */}
              <button
                type="button"
                onPointerDown={(e) => handlePaddlePointerDown('dit', e)}
                onPointerUp={(e) => handlePaddlePointerUp('dit', e)}
                onPointerCancel={(e) => handlePaddlePointerUp('dit', e)}
                aria-pressed={ditPressed}
                aria-label="Dit paddle"
                className="instrument-surface flex cursor-pointer flex-col items-center justify-center rounded-xl border transition-transform duration-75"
                style={{
                  backgroundColor: ditPressed ? 'var(--bg-elevated)' : 'var(--bg-recessed)',
                  borderColor: ditPressed ? 'var(--accent)' : 'var(--border-strong)',
                  boxShadow:
                    ditPressed && isVintage
                      ? 'var(--accent-glow), inset 0 3px 10px rgba(0,0,0,0.6)'
                      : 'none',
                  transform: ditPressed ? 'translateY(2px)' : 'translateY(0)',
                }}
              >
                <span
                  className="font-mono text-3xl font-bold leading-none"
                  style={{ color: ditPressed ? 'var(--accent)' : 'var(--text-primary)' }}
                >
                  ·
                </span>
                <span
                  className="mt-2 font-mono text-xs font-semibold uppercase tracking-[0.16em]"
                  style={{ color: ditPressed ? 'var(--accent)' : 'var(--text-secondary)' }}
                >
                  DIT
                </span>
                <span
                  className="mt-1 font-mono text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {ditBindingsLabel}
                </span>
              </button>

              {/* Dah Paddle */}
              <button
                type="button"
                onPointerDown={(e) => handlePaddlePointerDown('dah', e)}
                onPointerUp={(e) => handlePaddlePointerUp('dah', e)}
                onPointerCancel={(e) => handlePaddlePointerUp('dah', e)}
                aria-pressed={dahPressed}
                aria-label="Dah paddle"
                className="instrument-surface flex cursor-pointer flex-col items-center justify-center rounded-xl border transition-transform duration-75"
                style={{
                  backgroundColor: dahPressed ? 'var(--bg-elevated)' : 'var(--bg-recessed)',
                  borderColor: dahPressed ? 'var(--accent)' : 'var(--border-strong)',
                  boxShadow:
                    dahPressed && isVintage
                      ? 'var(--accent-glow), inset 0 3px 10px rgba(0,0,0,0.6)'
                      : 'none',
                  transform: dahPressed ? 'translateY(2px)' : 'translateY(0)',
                }}
              >
                <span
                  className="font-mono text-3xl font-bold leading-none"
                  style={{ color: dahPressed ? 'var(--accent)' : 'var(--text-primary)' }}
                >
                  —
                </span>
                <span
                  className="mt-2 font-mono text-xs font-semibold uppercase tracking-[0.16em]"
                  style={{ color: dahPressed ? 'var(--accent)' : 'var(--text-secondary)' }}
                >
                  DAH
                </span>
                <span
                  className="mt-1 font-mono text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {dahBindingsLabel}
                </span>
              </button>
            </div>
          )}
        </section>

        {/* Live Decoded Output Tape */}
        <section
          className="flex flex-col justify-between gap-3 rounded-xl border p-4 lg:col-span-6"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-panel)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                className="text-xs font-semibold uppercase tracking-[0.16em]"
                style={{ color: 'var(--text-muted)' }}
              >
                Decoded Output Tape
              </h2>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                Live character decode & active element buffer
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearTape}
                disabled={tapeText.length === 0 && activeBuffer.length === 0}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45"
                style={{
                  backgroundColor: 'var(--bg-recessed)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>

              <button
                type="button"
                onClick={handleSendToSandbox}
                disabled={tapeText.trim().length === 0}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: tapeText.trim().length > 0 ? 'var(--accent)' : 'var(--border-subtle)',
                  color: tapeText.trim().length > 0 ? 'var(--accent)' : 'var(--text-muted)',
                }}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Send to Sandbox</span>
              </button>
            </div>
          </div>

          <div
            className="flex h-44 flex-col justify-between overflow-y-auto rounded-lg border p-3.5 font-mono"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor: 'var(--border-subtle)',
            }}
            aria-live="polite"
            aria-label="Decoded Morse output tape"
          >
            <div className="whitespace-pre-wrap break-words text-lg leading-relaxed tracking-wide">
              {tapeText ? (
                <span style={{ color: 'var(--text-primary)' }}>{tapeText}</span>
              ) : (
                !activeBuffer && (
                  <span className="text-sm" style={{ color: 'var(--text-muted)' }}>
                    Key dits and dahs to print characters onto the tape...
                  </span>
                )
              )}
              {activeBuffer && (
                <span
                  className="ml-1 inline-block rounded border px-1.5 py-0.5 align-middle text-sm font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--accent)',
                    color: 'var(--accent)',
                  }}
                >
                  {activeBuffer}
                </span>
              )}
              <span
                ref={tapeEndRef}
                aria-hidden="true"
                className="ml-0.5 inline-block h-5 w-0.5 align-middle"
                style={{ backgroundColor: 'var(--accent)', opacity: 0.7 }}
              />
            </div>

            <div
              className="mt-3 flex items-center justify-between border-t pt-2 text-[11px]"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              <span>
                Buffer:{' '}
                <strong style={{ color: 'var(--text-secondary)' }}>
                  {activeBuffer || 'empty'}
                </strong>
              </span>
              <span>
                Chars: <strong style={{ color: 'var(--text-secondary)' }}>{tapeText.length}</strong>
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
