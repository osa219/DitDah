import { useEffect, useState } from 'react';
import { instrumentRuntime } from '../../audio/runtime';
import type { TimingSymmetryResult } from '../../core/morse';
import { useSettingsStore } from '../../store/useSettingsStore';

interface LiveWpmState {
  characterWpm: number;
  effectiveWpm: number;
  ditMs: number;
}

const RATING_COPY: Record<
  TimingSymmetryResult['rating'],
  { label: string; symbol: string; colorVar: string }
> = {
  short: { label: 'Too Short', symbol: '−', colorVar: 'var(--signal-err)' },
  locked: { label: 'Locked In', symbol: '✓', colorVar: 'var(--signal-ok)' },
  long: { label: 'Too Long', symbol: '+', colorVar: 'var(--signal-err)' },
};

/**
 * Real-time element timing symmetry gauge showing dit/dah duration accuracy
 * against the active PARIS target alongside live adapted/configured WPM.
 */
export function TimingGauge() {
  const storeCharWpm = useSettingsStore((s) => s.characterWpm);
  const storeEffWpm = useSettingsStore((s) => s.effectiveWpm);

  const [symmetry, setSymmetry] = useState<TimingSymmetryResult | null>(null);
  const [wpm, setWpm] = useState<LiveWpmState>(() => {
    const timing = instrumentRuntime.keyer.getTiming();
    const ditMs = instrumentRuntime.keyer.getEstimatedDitMs();
    return {
      characterWpm: 1200 / ditMs,
      effectiveWpm: timing.effectiveWpm,
      ditMs,
    };
  });

  useEffect(() => {
    setWpm({
      characterWpm: storeCharWpm,
      effectiveWpm: Math.min(storeEffWpm, storeCharWpm),
      ditMs: 1200 / storeCharWpm,
    });
  }, [storeCharWpm, storeEffWpm]);

  useEffect(() => {
    const unsubSymmetry = instrumentRuntime.keyer.on('symmetry', (result) => {
      setSymmetry(result);
    });
    const unsubWpm = instrumentRuntime.keyer.on('wpmUpdate', (next) => {
      setWpm(next);
    });

    return () => {
      unsubSymmetry();
      unsubWpm();
    };
  }, []);

  const ratingInfo = symmetry ? RATING_COPY[symmetry.rating] : null;
  const markerPercent = symmetry
    ? Math.max(0, Math.min(100, ((symmetry.normalizedOffset + 1) / 2) * 100))
    : 50;

  const elementLabel = symmetry
    ? symmetry.element === '.'
      ? 'Dit (·)'
      : 'Dah (—)'
    : 'Awaiting Key';

  const deviationStr = symmetry
    ? `${symmetry.deviationMs >= 0 ? '+' : ''}${Math.round(symmetry.deviationMs)} ms`
    : '—';

  return (
    <div
      className="flex flex-1 flex-col justify-between gap-2.5 rounded-lg border px-4 py-3"
      style={{
        backgroundColor: 'var(--bg-recessed)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Top telemetry row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            className="text-[10px] font-semibold uppercase tracking-[0.16em]"
            style={{ color: 'var(--text-muted)' }}
          >
            Timing Symmetry
          </span>
          <span
            className="rounded border px-2 py-0.5 font-mono text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {elementLabel}
          </span>
          {ratingInfo ? (
            <span
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-xs font-semibold"
              style={{
                backgroundColor: 'var(--bg-panel)',
                border: `1px solid ${ratingInfo.colorVar}`,
                color: ratingInfo.colorVar,
              }}
            >
              <span aria-hidden="true">{ratingInfo.symbol}</span>
              <span>{ratingInfo.label}</span>
            </span>
          ) : (
            <span
              className="rounded border px-2 py-0.5 font-mono text-xs"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              Standby
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
          {symmetry && (
            <span style={{ color: 'var(--text-secondary)' }}>
              <strong style={{ color: 'var(--text-primary)' }}>
                {Math.round(symmetry.actualMs)} ms
              </strong>{' '}
              / {Math.round(symmetry.targetMs)} ms ({deviationStr})
            </span>
          )}
          <span
            className="rounded border px-2 py-0.5"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            Char{' '}
            <strong style={{ color: 'var(--accent)' }}>
              {wpm.characterWpm.toFixed(1)}
            </strong>{' '}
            WPM · Eff{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {wpm.effectiveWpm.toFixed(1)}
            </strong>{' '}
            WPM
          </span>
        </div>
      </div>

      {/* Position groove meter */}
      <div className="flex flex-col gap-1">
        <div
          className="relative h-3.5 w-full overflow-hidden rounded border"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-subtle)',
          }}
          role="meter"
          aria-label="Timing symmetry offset"
          aria-valuemin={-100}
          aria-valuemax={100}
          aria-valuenow={symmetry ? Math.round(symmetry.normalizedOffset * 100) : 0}
          aria-valuetext={
            symmetry && ratingInfo
              ? `${ratingInfo.label}, ${Math.round(symmetry.actualMs)} milliseconds versus ${Math.round(symmetry.targetMs)} milliseconds target`
              : 'Standby'
          }
        >
          {/* Target locked-in groove band: normalizedOffset -0.2..+0.2 -> 40%..60% */}
          <div
            className="absolute inset-y-0 border-x"
            style={{
              left: '40%',
              width: '20%',
              backgroundColor: 'rgba(52, 211, 153, 0.14)',
              borderColor: 'rgba(52, 211, 153, 0.4)',
            }}
          />

          {/* Center target hairline */}
          <div
            className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2"
            style={{ backgroundColor: 'var(--signal-ok)', opacity: 0.65 }}
          />

          {/* Active position needle */}
          <div
            className="absolute inset-y-0.5 w-1.5 -translate-x-1/2 rounded-sm transition-[left] duration-75"
            style={{
              left: `${markerPercent}%`,
              backgroundColor: ratingInfo ? ratingInfo.colorVar : 'var(--text-muted)',
              opacity: symmetry ? 1 : 0.35,
            }}
          />
        </div>

        <div
          className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          <span>− Too Short</span>
          <span>Target Groove (1:3)</span>
          <span>Too Long +</span>
        </div>
      </div>
    </div>
  );
}
