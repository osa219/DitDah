import { useState } from 'react';
import { Headphones, Radio, RotateCcw } from 'lucide-react';
import { useProgressStore } from '../../store/useProgressStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { CopyDrillPanel } from './CopyDrillPanel';
import { MasteryHeatmap } from './MasteryHeatmap';
import { TransmitDrillPanel } from './TransmitDrillPanel';

type AcademyTab = 'copy' | 'transmit';

export function AcademyView() {
  const [activeTab, setActiveTab] = useState<AcademyTab>('copy');
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [activeFocusChar, setActiveFocusChar] = useState<string | undefined>(undefined);

  const curriculum = useProgressStore((s) => s.curriculum);
  const lastNewlyUnlockedChar = useProgressStore((s) => s.lastNewlyUnlockedChar);
  const clearNewlyUnlocked = useProgressStore((s) => s.clearNewlyUnlocked);
  const resetProgress = useProgressStore((s) => s.resetProgress);

  const showHintsOnNewChar = useSettingsStore((s) => s.showHintsOnNewChar);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const handleConfirmReset = () => {
    resetProgress();
    setConfirmingReset(false);
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      {/* Mode switcher & Academy toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Ear Academy Drill Mode"
          className="inline-flex rounded-xl border p-1"
          style={{
            backgroundColor: 'var(--bg-recessed)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'copy'}
            onClick={() => setActiveTab('copy')}
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors"
            style={{
              backgroundColor:
                activeTab === 'copy' ? 'var(--bg-elevated)' : 'transparent',
              color:
                activeTab === 'copy' ? 'var(--accent)' : 'var(--text-secondary)',
              boxShadow:
                activeTab === 'copy' ? 'var(--shadow-panel)' : 'none',
            }}
          >
            <Headphones className="h-4 w-4" aria-hidden="true" />
            Copy (Listen)
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'transmit'}
            onClick={() => setActiveTab('transmit')}
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors"
            style={{
              backgroundColor:
                activeTab === 'transmit' ? 'var(--bg-elevated)' : 'transparent',
              color:
                activeTab === 'transmit' ? 'var(--accent)' : 'var(--text-secondary)',
              boxShadow:
                activeTab === 'transmit' ? 'var(--shadow-panel)' : 'none',
            }}
          >
            <Radio className="h-4 w-4" aria-hidden="true" />
            Transmit (Key)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span
            className="rounded-lg border px-2.5 py-1.5 font-mono text-xs"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            Drills: {curriculum.totalDrills}
          </span>

          {activeTab === 'copy' && (
            <label
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs select-none"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <input
                type="checkbox"
                checked={showHintsOnNewChar}
                onChange={(e) =>
                  updateSettings({ showHintsOnNewChar: e.target.checked })
                }
                className="accent-[var(--accent)]"
              />
              <span>Intro Hints</span>
            </label>
          )}

          {!confirmingReset ? (
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-90"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Progress
            </button>
          ) : (
            <div
              className="inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-xs"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--signal-err)',
              }}
            >
              <span style={{ color: 'var(--text-primary)' }}>
                Reset mastery?
              </span>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="rounded px-2 py-0.5 font-semibold"
                style={{
                  backgroundColor: 'var(--signal-err)',
                  color: '#ffffff',
                }}
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="rounded px-2 py-0.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Active Drill Panel */}
      {activeTab === 'copy' ? (
        <CopyDrillPanel onFocusCharChange={setActiveFocusChar} />
      ) : (
        <TransmitDrillPanel onFocusCharChange={setActiveFocusChar} />
      )}

      {/* Keybr-style Koch Mastery Heatmap */}
      <MasteryHeatmap
        curriculum={curriculum}
        lastNewlyUnlockedChar={lastNewlyUnlockedChar}
        onClearNewlyUnlocked={clearNewlyUnlocked}
        activeFocusChar={activeFocusChar}
      />
    </div>
  );
}
