import { useId } from 'react';
import type { AudioTimbre } from '../../core/audio';
import { useSettingsStore } from '../../store';

const TIMBRE_OPTIONS: ReadonlyArray<{ value: AudioTimbre; label: string }> = [
  { value: 'sine', label: 'Sine' },
  { value: 'warm-triangle', label: 'Warm Tube' },
  { value: 'soft-square', label: 'Soft Square' },
];

export function AudioControlsBar() {
  const characterWpm = useSettingsStore((s) => s.characterWpm);
  const effectiveWpm = useSettingsStore((s) => s.effectiveWpm);
  const pitchHz = useSettingsStore((s) => s.pitchHz);
  const timbre = useSettingsStore((s) => s.timbre);
  const volume = useSettingsStore((s) => s.volume);
  const ambience = useSettingsStore((s) => s.ambience);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const charWpmId = useId();
  const effWpmId = useId();
  const pitchId = useId();
  const volumeId = useId();
  const ambienceId = useId();

  const volumePct = Math.round(volume * 100);
  const ambiencePct = Math.round(ambience * 100);

  return (
    <section
      aria-label="Instrument audio and timing controls"
      className="w-full border-b px-4 py-2"
      style={{
        backgroundColor: 'var(--bg-recessed)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="max-w-7xl mx-auto grid grid-cols-2 md:grid-cols-3 lg:grid-cols-[1fr_1fr_1fr_auto_1fr_1fr] gap-3 items-center">
        {/* Character Speed */}
        <div
          className="rounded-md px-2.5 py-1.5 border"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between text-[11px] mb-1">
            <label htmlFor={charWpmId} style={{ color: 'var(--text-secondary)' }}>
              Char Speed
            </label>
            <span
              className="font-mono font-semibold tabular-nums"
              style={{ color: 'var(--accent)' }}
            >
              {characterWpm} WPM
            </span>
          </div>
          <input
            id={charWpmId}
            type="range"
            min={10}
            max={35}
            step={1}
            value={characterWpm}
            onChange={(e) => updateSettings({ characterWpm: Number(e.target.value) })}
            className="w-full accent-[var(--accent)] cursor-pointer h-1.5"
          />
        </div>

        {/* Farnsworth Effective Speed */}
        <div
          className="rounded-md px-2.5 py-1.5 border"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between text-[11px] mb-1">
            <label htmlFor={effWpmId} style={{ color: 'var(--text-secondary)' }}>
              Farnsworth
            </label>
            <span
              className="font-mono font-semibold tabular-nums"
              style={{ color: 'var(--text-primary)' }}
            >
              {effectiveWpm} WPM
            </span>
          </div>
          <input
            id={effWpmId}
            type="range"
            min={5}
            max={characterWpm}
            step={1}
            value={effectiveWpm}
            onChange={(e) => updateSettings({ effectiveWpm: Number(e.target.value) })}
            className="w-full accent-[var(--accent)] cursor-pointer h-1.5"
          />
        </div>

        {/* Sidetone Pitch */}
        <div
          className="rounded-md px-2.5 py-1.5 border"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between text-[11px] mb-1">
            <label htmlFor={pitchId} style={{ color: 'var(--text-secondary)' }}>
              Pitch
            </label>
            <span
              className="font-mono font-semibold tabular-nums"
              style={{ color: 'var(--text-primary)' }}
            >
              {pitchHz} Hz
            </span>
          </div>
          <input
            id={pitchId}
            type="range"
            min={400}
            max={900}
            step={10}
            value={pitchHz}
            onChange={(e) => updateSettings({ pitchHz: Number(e.target.value) })}
            className="w-full accent-[var(--accent)] cursor-pointer h-1.5"
          />
        </div>

        {/* Timbre Selector */}
        <div
          className="col-span-2 md:col-span-1 rounded-md px-2.5 py-1.5 border"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span style={{ color: 'var(--text-secondary)' }}>Timbre</span>
            <span className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
              TONE
            </span>
          </div>
          <div className="flex items-center gap-1" role="group" aria-label="Sidetone timbre">
            {TIMBRE_OPTIONS.map((opt) => {
              const selected = timbre === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => updateSettings({ timbre: opt.value })}
                  className="flex-1 px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer"
                  style={{
                    backgroundColor: selected ? 'var(--accent)' : 'var(--bg-recessed)',
                    color: selected ? '#111315' : 'var(--text-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Master Volume */}
        <div
          className="rounded-md px-2.5 py-1.5 border"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between text-[11px] mb-1">
            <label htmlFor={volumeId} style={{ color: 'var(--text-secondary)' }}>
              Gain
            </label>
            <span
              className="font-mono font-semibold tabular-nums"
              style={{ color: 'var(--text-primary)' }}
            >
              {volumePct}%
            </span>
          </div>
          <input
            id={volumeId}
            type="range"
            min={0}
            max={100}
            step={1}
            value={volumePct}
            onChange={(e) => updateSettings({ volume: Number(e.target.value) / 100 })}
            className="w-full accent-[var(--accent)] cursor-pointer h-1.5"
          />
        </div>

        {/* Receiver Ambience */}
        <div
          className="rounded-md px-2.5 py-1.5 border"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between text-[11px] mb-1">
            <label htmlFor={ambienceId} style={{ color: 'var(--text-secondary)' }}>
              Ambience
            </label>
            <span
              className="font-mono font-semibold tabular-nums"
              style={{ color: ambiencePct > 0 ? 'var(--signal-ok)' : 'var(--text-muted)' }}
            >
              {ambiencePct}%
            </span>
          </div>
          <input
            id={ambienceId}
            type="range"
            min={0}
            max={100}
            step={1}
            value={ambiencePct}
            onChange={(e) => updateSettings({ ambience: Number(e.target.value) / 100 })}
            className="w-full accent-[var(--accent)] cursor-pointer h-1.5"
          />
        </div>
      </div>
    </section>
  );
}
