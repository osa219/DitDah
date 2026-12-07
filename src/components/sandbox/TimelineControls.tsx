import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Square,
} from 'lucide-react';
import { instrumentRuntime } from '../../audio/runtime';
import type { HighlightEvent, SchedulerPlaybackState } from '../../core/audio';
import type { MorseCharToken, MorseTimeline } from '../../core/morse';

interface IndexedWord {
  wordIndex: number;
  chars: Array<{
    charIndex: number;
    token: MorseCharToken;
  }>;
}

function formatDurationMs(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalSec = safeMs / 1000;
  if (totalSec < 60) {
    return `${totalSec.toFixed(1)}s`;
  }
  const mins = Math.floor(totalSec / 60);
  const remSec = Math.floor(totalSec % 60);
  return `${mins}:${remSec.toString().padStart(2, '0')}`;
}

export interface TimelineControlsProps {
  timeline: MorseTimeline;
}

export function TimelineControls({ timeline }: TimelineControlsProps) {
  const [playbackState, setPlaybackState] = useState<SchedulerPlaybackState>('idle');
  const [loop, setLoop] = useState<boolean>(() => instrumentRuntime.scheduler.isLoop());
  const [highlight, setHighlight] = useState<HighlightEvent | null>(null);
  const [progress, setProgress] = useState(0);

  const loadedTimelineRef = useRef<MorseTimeline | null>(null);
  const rafRef = useRef<number | null>(null);

  const indexedWords = useMemo<IndexedWord[]>(() => {
    const playable = timeline.ast.words
      .map((w) => w.chars.filter((c) => c.elements.length > 0))
      .filter((chars) => chars.length > 0);

    let globalCharIndex = 0;
    return playable.map((chars, wordIndex) => ({
      wordIndex,
      chars: chars.map((token) => ({
        charIndex: globalCharIndex++,
        token,
      })),
    }));
  }, [timeline]);

  const hasPlayableEvents =
    timeline.events.length > 0 && timeline.totalDurationMs > 0;

  // Subscribe to scheduler events
  useEffect(() => {
    const scheduler = instrumentRuntime.scheduler;

    const unsubState = scheduler.on('stateChange', (nextState) => {
      setPlaybackState(nextState);
      if (nextState === 'idle') {
        setHighlight(null);
        setProgress(0);
      }
    });

    const unsubHighlight = scheduler.on('highlight', (ev) => {
      setHighlight(ev);
      if (scheduler.getState() !== 'playing') {
        setProgress(ev.progress);
      }
    });

    const unsubComplete = scheduler.on('complete', () => {
      setHighlight(null);
      setProgress(0);
      setPlaybackState('idle');
    });

    return () => {
      unsubState();
      unsubHighlight();
      unsubComplete();
      scheduler.setLoop(false);
      instrumentRuntime.stopPlayback();
    };
  }, []);

  // Reload scheduler cleanly when timeline changes
  useEffect(() => {
    loadedTimelineRef.current = timeline;
    instrumentRuntime.scheduler.load(timeline);
    setHighlight(null);
    setProgress(0);
  }, [timeline]);

  // Smooth RAF progress bar while playing
  useEffect(() => {
    if (playbackState !== 'playing' || timeline.totalDurationMs <= 0) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const updateProgress = () => {
      const posMs = instrumentRuntime.scheduler.getPositionMs();
      const ratio = Math.min(1, Math.max(0, posMs / timeline.totalDurationMs));
      setProgress(ratio);
      rafRef.current = requestAnimationFrame(updateProgress);
    };

    rafRef.current = requestAnimationFrame(updateProgress);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [playbackState, timeline.totalDurationMs]);

  const ensureTimelineLoaded = () => {
    if (loadedTimelineRef.current !== timeline) {
      instrumentRuntime.scheduler.load(timeline);
      loadedTimelineRef.current = timeline;
    }
  };

  const handlePlayPause = async () => {
    if (!hasPlayableEvents) return;
    const scheduler = instrumentRuntime.scheduler;
    if (playbackState === 'playing') {
      scheduler.pause();
      return;
    }
    ensureTimelineLoaded();
    await instrumentRuntime.unlockAudio();
    scheduler.play();
  };

  const handleStop = () => {
    instrumentRuntime.scheduler.stop();
    setHighlight(null);
    setProgress(0);
  };

  const handleToggleLoop = () => {
    const next = !loop;
    setLoop(next);
    instrumentRuntime.scheduler.setLoop(next);
  };

  const handleStepWord = (delta: -1 | 1) => {
    if (!hasPlayableEvents) return;
    ensureTimelineLoaded();
    instrumentRuntime.scheduler.stepWord(delta);
  };

  const handleSeekWord = (wordIndex: number) => {
    if (!hasPlayableEvents) return;
    ensureTimelineLoaded();
    instrumentRuntime.scheduler.seekToWord(wordIndex);
  };

  const currentMs = progress * timeline.totalDurationMs;

  return (
    <section
      aria-label="Signal Playback Timeline"
      className="flex flex-col gap-4 rounded-xl border p-4 sm:p-5"
      style={{
        backgroundColor: 'var(--bg-panel)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-panel)',
      }}
    >
      {/* Transport Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!hasPlayableEvents}
            onClick={() => void handlePlayPause()}
            className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-bold uppercase tracking-wider transition-opacity disabled:opacity-40"
            style={{
              backgroundColor: 'var(--accent)',
              borderColor: 'var(--accent)',
              color: '#131618',
              boxShadow: playbackState === 'playing' ? 'var(--accent-glow)' : 'none',
            }}
          >
            {playbackState === 'playing' ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Pause
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {playbackState === 'paused' ? 'Resume' : 'Play'}
              </>
            )}
          </button>

          <button
            type="button"
            disabled={playbackState === 'idle' && progress === 0}
            onClick={handleStop}
            aria-label="Stop playback"
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-opacity disabled:opacity-40"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <Square className="h-3.5 w-3.5" aria-hidden="true" />
            Stop
          </button>

          <button
            type="button"
            disabled={!hasPlayableEvents}
            onClick={() => handleStepWord(-1)}
            aria-label="Step back word"
            title="Step Back Word"
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs transition-opacity disabled:opacity-40"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <SkipBack className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Word</span>
          </button>

          <button
            type="button"
            disabled={!hasPlayableEvents}
            onClick={() => handleStepWord(1)}
            aria-label="Step forward word"
            title="Step Forward Word"
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs transition-opacity disabled:opacity-40"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <span className="hidden sm:inline">Word</span>
            <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-pressed={loop}
            onClick={handleToggleLoop}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors"
            style={{
              backgroundColor: loop ? 'var(--bg-elevated)' : 'var(--bg-recessed)',
              borderColor: loop ? 'var(--accent)' : 'var(--border-subtle)',
              color: loop ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
            Loop
          </button>
        </div>

        <div className="flex items-center gap-3 font-mono text-xs">
          {highlight && (
            <span
              className="rounded border px-2 py-0.5 font-semibold"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--accent)',
                color: 'var(--accent)',
              }}
            >
              {highlight.char} · {highlight.symbol}
            </span>
          )}
          <span style={{ color: 'var(--text-secondary)' }}>
            {formatDurationMs(currentMs)} / {formatDurationMs(timeline.totalDurationMs)}
          </span>
        </div>
      </div>

      {/* Live Progress Bar */}
      <div
        role="progressbar"
        aria-label="Playback progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        className="h-2 w-full overflow-hidden rounded-full border"
        style={{
          backgroundColor: 'var(--bg-recessed)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div
          className="h-full rounded-full transition-[width] duration-75"
          style={{
            width: `${Math.round(progress * 1000) / 10}%`,
            backgroundColor: 'var(--accent)',
            boxShadow: playbackState === 'playing' ? 'var(--accent-glow)' : 'none',
          }}
        />
      </div>

      {/* Synchronized Word & Character Highlight Pills */}
      <div
        className="flex min-h-[56px] flex-wrap items-center gap-2.5 rounded-lg border p-3"
        style={{
          backgroundColor: 'var(--bg-recessed)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {indexedWords.length === 0 ? (
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Enter text or Morse code above to build a playable signal timeline.
          </span>
        ) : (
          indexedWords.map((wordGroup) => {
            const isActiveWord =
              highlight !== null && highlight.wordIndex === wordGroup.wordIndex;
            return (
              <div
                key={wordGroup.wordIndex}
                onClick={() => handleSeekWord(wordGroup.wordIndex)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSeekWord(wordGroup.wordIndex);
                  }
                }}
                aria-label={`Seek to word ${wordGroup.wordIndex + 1}`}
                className="inline-flex cursor-pointer flex-wrap items-center gap-1 rounded-lg border px-2 py-1 transition-colors"
                style={{
                  backgroundColor: isActiveWord
                    ? 'var(--bg-elevated)'
                    : 'var(--bg-panel)',
                  borderColor: isActiveWord
                    ? 'var(--border-strong)'
                    : 'var(--border-subtle)',
                }}
              >
                {wordGroup.chars.map(({ charIndex, token }) => {
                  const isActiveChar =
                    highlight !== null && highlight.charIndex === charIndex;
                  return (
                    <span
                      key={charIndex}
                      className="inline-flex min-w-[24px] flex-col items-center rounded px-1.5 py-0.5 font-mono transition-colors"
                      style={{
                        backgroundColor: isActiveChar
                          ? 'var(--accent)'
                          : 'transparent',
                        color: isActiveChar ? '#131618' : 'var(--text-primary)',
                        boxShadow: isActiveChar ? 'var(--accent-glow)' : 'none',
                      }}
                    >
                      <span className="text-xs font-bold leading-tight">
                        {token.char}
                      </span>
                      <span
                        className="text-[10px] leading-tight"
                        style={{
                          color: isActiveChar ? '#131618' : 'var(--text-muted)',
                        }}
                      >
                        {token.symbol}
                      </span>
                    </span>
                  );
                })}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
