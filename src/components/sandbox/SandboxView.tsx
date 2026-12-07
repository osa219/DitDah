import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Check, Download, Radio, Trash2 } from 'lucide-react';
import { createWavBlob } from '../../core/audio';
import { SANDBOX_PRESETS, type DispatchCategory } from '../../core/curriculum';
import {
  buildTimeline,
  calculateTiming,
  decodeMorseStringToText,
  encodeTextToMorseString,
} from '../../core/morse';
import { getPlatformAdapter } from '../../platform';
import { useSettingsStore } from '../../store/useSettingsStore';
import { TimelineControls } from './TimelineControls';

const CATEGORY_LABELS: Record<'all' | DispatchCategory, string> = {
  all: 'All',
  callsigns: 'Callsigns',
  phrases: 'Phrases',
  curiosities: 'Curiosities',
  practice: 'Practice',
};

export function SandboxView() {
  const sandboxText = useSettingsStore((s) => s.sandboxText);
  const setSandboxText = useSettingsStore((s) => s.setSandboxText);
  const characterWpm = useSettingsStore((s) => s.characterWpm);
  const effectiveWpm = useSettingsStore((s) => s.effectiveWpm);
  const wordGapMultiplier = useSettingsStore((s) => s.wordGapMultiplier);
  const pitchHz = useSettingsStore((s) => s.pitchHz);
  const timbre = useSettingsStore((s) => s.timbre);
  const volume = useSettingsStore((s) => s.volume);

  const [morseText, setMorseText] = useState<string>(() =>
    encodeTextToMorseString(sandboxText),
  );
  const [selectedCategory, setSelectedCategory] = useState<'all' | DispatchCategory>('all');
  const [exportStatus, setExportStatus] = useState<'idle' | 'exporting' | 'done'>('idle');

  const lastDecodedFromMorseRef = useRef<string | null>(null);
  const exportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync Morse field when sandboxText changes from outside the Morse editor
  useEffect(() => {
    if (lastDecodedFromMorseRef.current === sandboxText) {
      lastDecodedFromMorseRef.current = null;
      return;
    }
    lastDecodedFromMorseRef.current = null;
    setMorseText(encodeTextToMorseString(sandboxText));
  }, [sandboxText]);

  useEffect(() => {
    return () => {
      if (exportTimerRef.current !== null) {
        clearTimeout(exportTimerRef.current);
      }
    };
  }, []);

  const timeline = useMemo(() => {
    const timing = calculateTiming({
      characterWpm,
      effectiveWpm,
      wordGapMultiplier,
    });
    return buildTimeline(sandboxText, timing);
  }, [sandboxText, characterWpm, effectiveWpm, wordGapMultiplier]);

  const filteredPresets = useMemo(() => {
    if (selectedCategory === 'all') return SANDBOX_PRESETS;
    return SANDBOX_PRESETS.filter((preset) => preset.category === selectedCategory);
  }, [selectedCategory]);

  const handlePlainTextChange = (nextText: string) => {
    lastDecodedFromMorseRef.current = null;
    setSandboxText(nextText);
    setMorseText(encodeTextToMorseString(nextText));
  };

  const handleMorseChange = (nextMorse: string) => {
    setMorseText(nextMorse);
    const decoded = decodeMorseStringToText(nextMorse);
    lastDecodedFromMorseRef.current = decoded;
    setSandboxText(decoded);
  };

  const handleSelectPreset = (presetText: string) => {
    lastDecodedFromMorseRef.current = null;
    setSandboxText(presetText);
    setMorseText(encodeTextToMorseString(presetText));
  };

  const handleClear = () => {
    lastDecodedFromMorseRef.current = null;
    setSandboxText('');
    setMorseText('');
  };

  const handleExportWav = async () => {
    if (timeline.events.length === 0 || exportStatus === 'exporting') return;
    setExportStatus('exporting');
    try {
      const blob = createWavBlob(timeline, {
        pitchHz,
        timbre,
        volume,
      });
      await getPlatformAdapter().shell.downloadBlob(blob, 'ditdah-signal.wav');
      setExportStatus('done');
      if (exportTimerRef.current !== null) {
        clearTimeout(exportTimerRef.current);
      }
      exportTimerRef.current = setTimeout(() => {
        setExportStatus('idle');
      }, 2200);
    } catch {
      setExportStatus('idle');
    }
  };

  const canExport = timeline.events.length > 0 && timeline.totalDurationMs > 0;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      {/* Header & One-Click WAV Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Radio
            className="h-4 w-4"
            style={{ color: 'var(--accent)' }}
            aria-hidden="true"
          />
          <h2
            className="text-sm font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            Signal Sandbox
          </h2>
          <span
            className="rounded border px-2 py-0.5 font-mono text-xs"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            {characterWpm} / {effectiveWpm} WPM · {pitchHz} Hz
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleClear}
            disabled={sandboxText.length === 0 && morseText.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-opacity disabled:opacity-40"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </button>

          <button
            type="button"
            disabled={!canExport || exportStatus === 'exporting'}
            onClick={() => void handleExportWav()}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-opacity disabled:opacity-40"
            style={{
              backgroundColor:
                exportStatus === 'done' ? 'var(--signal-ok)' : 'var(--bg-elevated)',
              borderColor:
                exportStatus === 'done' ? 'var(--signal-ok)' : 'var(--border-strong)',
              color: exportStatus === 'done' ? '#131618' : 'var(--text-primary)',
            }}
          >
            {exportStatus === 'done' ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Exported ditdah-signal.wav
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {exportStatus === 'exporting' ? 'Rendering…' : 'Export .wav'}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Bi-directional Plain Text <-> Morse Code Composer */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div
          className="flex flex-col gap-2 rounded-xl border p-4"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-panel)',
          }}
        >
          <div className="flex items-center justify-between">
            <label
              htmlFor="sandbox-plain-text"
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              Plain Text
            </label>
            <span
              className="font-mono text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              Supports prosigns (&lt;AR&gt;, &lt;BT&gt;, &lt;SK&gt;)
            </span>
          </div>
          <textarea
            id="sandbox-plain-text"
            rows={4}
            value={sandboxText}
            onChange={(e) => handlePlainTextChange(e.target.value)}
            placeholder="Type message or callsign..."
            spellCheck={false}
            className="w-full resize-y rounded-lg border p-3 font-mono text-sm leading-relaxed"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div
          className="flex flex-col gap-2 rounded-xl border p-4"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-panel)',
          }}
        >
          <div className="flex items-center justify-between">
            <label
              htmlFor="sandbox-morse-code"
              className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ArrowLeftRight
                className="h-3.5 w-3.5"
                style={{ color: 'var(--accent)' }}
                aria-hidden="true"
              />
              Morse Signal
            </label>
            <span
              className="font-mono text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              Space between chars · / between words
            </span>
          </div>
          <textarea
            id="sandbox-morse-code"
            rows={4}
            value={morseText}
            onChange={(e) => handleMorseChange(e.target.value)}
            placeholder="-.-. --.- / -.-. --.- / -.. ."
            spellCheck={false}
            className="w-full resize-y rounded-lg border p-3 font-mono text-sm leading-relaxed tracking-wider"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor: 'var(--border-strong)',
              color: 'var(--accent)',
            }}
          />
        </div>
      </div>

      {/* Synchronized Timeline Playback & Word/Char Pills */}
      <TimelineControls timeline={timeline} />

      {/* Starter Dispatches & Preset Chips */}
      <section
        aria-label="Starter Dispatches"
        className="flex flex-col gap-3 rounded-xl border p-4 sm:p-5"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-panel)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            Starter Dispatches
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(CATEGORY_LABELS) as Array<'all' | DispatchCategory>).map(
              (cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: active
                        ? 'var(--bg-elevated)'
                        : 'var(--bg-recessed)',
                      borderColor: active
                        ? 'var(--accent)'
                        : 'var(--border-subtle)',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                );
              },
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {filteredPresets.map((preset) => {
            const isSelected =
              sandboxText.trim().toUpperCase() === preset.text.trim().toUpperCase();
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.text)}
                className="flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors hover:opacity-90"
                style={{
                  backgroundColor: isSelected
                    ? 'var(--bg-elevated)'
                    : 'var(--bg-recessed)',
                  borderColor: isSelected
                    ? 'var(--accent)'
                    : 'var(--border-subtle)',
                }}
              >
                <span
                  className="text-xs font-semibold"
                  style={{
                    color: isSelected ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  {preset.title}
                </span>
                <span
                  className="mt-0.5 font-mono text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {preset.text}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
