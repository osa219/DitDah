import { useEffect, useMemo, useState } from 'react';
import { Award, Lock, Sparkles, X } from 'lucide-react';
import {
  getMasteryHeatmap,
  getTopConfusion,
  type AdaptiveCurriculumState,
  type CharMasteryStats,
} from '../../core/curriculum';
import { KOCH_SEQUENCE } from '../../core/morse';

const UNLOCK_MIN_ATTEMPTS = 6;
const UNLOCK_MIN_CONFIDENCE = 0.78;

function isCharMastered(stat: CharMasteryStats): boolean {
  return (
    stat.unlocked &&
    stat.attempts >= UNLOCK_MIN_ATTEMPTS &&
    stat.confidence >= UNLOCK_MIN_CONFIDENCE
  );
}

export interface MasteryHeatmapProps {
  curriculum: AdaptiveCurriculumState;
  lastNewlyUnlockedChar: string | null;
  onClearNewlyUnlocked: () => void;
  activeFocusChar?: string;
}

export function MasteryHeatmap({
  curriculum,
  lastNewlyUnlockedChar,
  onClearNewlyUnlocked,
  activeFocusChar,
}: MasteryHeatmapProps) {
  const cells = useMemo(() => getMasteryHeatmap(curriculum), [curriculum]);

  const [selectedChar, setSelectedChar] = useState<string>(() => {
    return (
      lastNewlyUnlockedChar ??
      activeFocusChar ??
      curriculum.unlockedChars[curriculum.unlockedChars.length - 1] ??
      KOCH_SEQUENCE[0]
    );
  });

  useEffect(() => {
    if (lastNewlyUnlockedChar) {
      setSelectedChar(lastNewlyUnlockedChar);
    }
  }, [lastNewlyUnlockedChar]);

  const inspected = useMemo(() => {
    const found = cells.find((c) => c.char === selectedChar && c.unlocked);
    if (found) return found;
    const fallback = cells.find((c) => c.unlocked);
    return fallback ?? cells[0];
  }, [cells, selectedChar]);

  const topConfusion = useMemo(
    () => getTopConfusion(curriculum, inspected.char),
    [curriculum, inspected.char],
  );

  const masteredCount = useMemo(
    () => cells.filter(isCharMastered).length,
    [cells],
  );

  const accuracyPct =
    inspected.attempts > 0
      ? Math.round((inspected.correct / inspected.attempts) * 100)
      : null;
  const confidencePct = Math.round(inspected.confidence * 100);
  const avgLatencyDisplay =
    inspected.attempts > 0 ? `${Math.round(inspected.avgLatencyMs)} ms` : '—';

  return (
    <section
      aria-label="Koch Mastery Grid"
      className="rounded-xl border p-4 sm:p-5"
      style={{
        backgroundColor: 'var(--bg-panel)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-panel)',
      }}
    >
      {lastNewlyUnlockedChar && (
        <div
          role="status"
          aria-live="polite"
          className="mb-4 flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--accent)',
            boxShadow: 'var(--accent-glow)',
          }}
        >
          <div className="flex items-center gap-2.5">
            <Sparkles
              className="h-4 w-4 shrink-0"
              style={{ color: 'var(--accent)' }}
              aria-hidden="true"
            />
            <div className="text-sm">
              <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                Character Unlocked:{' '}
              </span>
              <span
                className="inline-flex items-center rounded px-1.5 py-0.5 font-mono text-sm font-bold"
                style={{
                  backgroundColor: 'var(--bg-recessed)',
                  color: 'var(--accent)',
                }}
              >
                {lastNewlyUnlockedChar}
              </span>
              <span className="ml-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                {curriculum.unlockedWordCount} real words ready
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClearNewlyUnlocked}
            aria-label="Dismiss unlock notice"
            className="rounded p-1 transition-colors hover:opacity-80"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2
            className="text-sm font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            Koch Mastery Grid
          </h2>
          <span
            className="rounded-md border px-2 py-0.5 font-mono text-xs"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {curriculum.unlockedChars.length}/{KOCH_SEQUENCE.length} active ·{' '}
            {masteredCount} mastered
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor: 'var(--border-subtle)',
              color:
                curriculum.unlockedWordCount >= 2
                  ? 'var(--signal-ok)'
                  : 'var(--text-muted)',
            }}
          >
            <Award className="h-3 w-3" aria-hidden="true" />
            {curriculum.unlockedWordCount} words ready
          </span>
        </div>

        <div
          className="flex items-center gap-3 text-xs"
          style={{ color: 'var(--text-secondary)' }}
        >
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: 'var(--signal-ok)' }}
            />
            Mastered
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: 'var(--accent)' }}
            />
            Unlocked
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: 'var(--text-muted)' }}
            />
            Locked
          </span>
        </div>
      </div>

      <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-8 md:grid-cols-10">
        {cells.map((stat) => {
          const mastered = isCharMastered(stat);
          const pct = Math.round(stat.confidence * 100);
          const isInspected = inspected.char === stat.char && stat.unlocked;
          const isActiveTarget = activeFocusChar === stat.char && stat.unlocked;

          const statusColor = !stat.unlocked
            ? 'var(--text-muted)'
            : mastered
              ? 'var(--signal-ok)'
              : 'var(--accent)';

          if (!stat.unlocked) {
            return (
              <div
                key={stat.char}
                aria-label={`${stat.char} locked`}
                className="relative flex flex-col items-center justify-between rounded-lg border px-1.5 py-2 opacity-55"
                style={{
                  backgroundColor: 'var(--bg-recessed)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                <span className="font-mono text-sm font-semibold">{stat.char}</span>
                <span className="mt-1 inline-flex items-center gap-0.5 font-mono text-[10px]">
                  <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                  <span>0%</span>
                </span>
                <div
                  className="mt-1 h-1 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--bg-elevated)' }}
                />
              </div>
            );
          }

          return (
            <button
              key={stat.char}
              type="button"
              onClick={() => setSelectedChar(stat.char)}
              onFocus={() => setSelectedChar(stat.char)}
              aria-pressed={isInspected}
              aria-label={`${stat.char} ${mastered ? 'mastered' : 'unlocked'}, confidence ${pct}%`}
              className="relative flex flex-col items-center justify-between rounded-lg border px-1.5 py-2 text-center transition-colors"
              style={{
                backgroundColor: isInspected
                  ? 'var(--bg-elevated)'
                  : 'var(--bg-recessed)',
                borderColor: isInspected
                  ? statusColor
                  : isActiveTarget
                    ? 'var(--border-strong)'
                    : 'var(--border-subtle)',
                boxShadow: isInspected ? `0 0 0 1px ${statusColor}` : 'none',
              }}
            >
              <span
                className="font-mono text-sm font-bold"
                style={{ color: 'var(--text-primary)' }}
              >
                {stat.char}
              </span>
              <span
                className="mt-1 font-mono text-[10px] font-medium"
                style={{ color: statusColor }}
              >
                {pct}%
              </span>
              <div
                className="mt-1 h-1 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--bg-panel)' }}
              >
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: statusColor,
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Inspected cell telemetry */}
      <div
        className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs"
        style={{
          backgroundColor: 'var(--bg-recessed)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <span
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border font-mono text-base font-bold"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: isCharMastered(inspected)
                ? 'var(--signal-ok)'
                : 'var(--accent)',
              color: isCharMastered(inspected)
                ? 'var(--signal-ok)'
                : 'var(--accent)',
            }}
          >
            {inspected.char}
          </span>
          <div>
            <div
              className="font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              {isCharMastered(inspected) ? 'Mastered' : 'Active Training'}
            </div>
            <div style={{ color: 'var(--text-muted)' }}>
              Streak: {inspected.streak}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <div>
            <div style={{ color: 'var(--text-muted)' }}>Accuracy</div>
            <div
              className="font-mono text-sm font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              {accuracyPct !== null ? `${accuracyPct}%` : '—'}
            </div>
          </div>
          <div>
            <div style={{ color: 'var(--text-muted)' }}>Attempts</div>
            <div
              className="font-mono text-sm font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              {inspected.attempts}
            </div>
          </div>
          <div>
            <div style={{ color: 'var(--text-muted)' }}>Avg Latency</div>
            <div
              className="font-mono text-sm font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              {avgLatencyDisplay}
            </div>
          </div>
          <div>
            <div style={{ color: 'var(--text-muted)' }}>Confidence</div>
            <div
              className="font-mono text-sm font-semibold"
              style={{
                color: isCharMastered(inspected)
                  ? 'var(--signal-ok)'
                  : 'var(--accent)',
              }}
            >
              {confidencePct}%
            </div>
          </div>
          <div>
            <div style={{ color: 'var(--text-muted)' }}>Top Confusion</div>
            <div
              className="font-mono text-sm font-semibold"
              style={{
                color: topConfusion ? 'var(--signal-err)' : 'var(--text-secondary)',
              }}
            >
              {topConfusion
                ? `${topConfusion.char} (${topConfusion.count}×)`
                : 'None'}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
