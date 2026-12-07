import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Download,
  Maximize2,
  Minimize2,
  Minus,
  Radio,
  Square,
  SunMoon,
  Upload,
  X,
} from 'lucide-react';
import { getPlatformAdapter } from '../../platform';
import { useProgressStore, useSettingsStore, type ActiveModule } from '../../store';

interface NavTab {
  id: ActiveModule;
  label: string;
  subtitle: string;
}

const NAV_TABS: readonly NavTab[] = [
  { id: 'desk-key', label: 'Desk Key', subtitle: 'Keyer & Scope' },
  { id: 'ear-academy', label: 'Ear Academy', subtitle: 'Adaptive Drills' },
  { id: 'daily-wire', label: 'Daily Wire', subtitle: 'Masked Stream' },
  { id: 'signal-sandbox', label: 'Signal Sandbox', subtitle: 'Composer & WAV' },
];

export function TopBar() {
  const activeModule = useSettingsStore((s) => s.activeModule);
  const setActiveModule = useSettingsStore((s) => s.setActiveModule);
  const theme = useSettingsStore((s) => s.theme);
  const toggleTheme = useSettingsStore((s) => s.toggleTheme);

  const exportProfileJson = useProgressStore((s) => s.exportProfileJson);
  const importProfileJson = useProgressStore((s) => s.importProfileJson);

  const shell = getPlatformAdapter().shell;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(() => shell.isFullscreen());
  const [backupNotice, setBackupNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (!shell.supportsFullscreen || typeof document === 'undefined') {
      return;
    }
    const onFullscreenChange = () => {
      setIsFullscreen(shell.isFullscreen());
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, [shell]);

  useEffect(() => {
    if (!backupNotice) return;
    const id = window.setTimeout(() => setBackupNotice(null), 3200);
    return () => window.clearTimeout(id);
  }, [backupNotice]);

  const handleToggleFullscreen = useCallback(async () => {
    const next = await shell.toggleFullscreen();
    setIsFullscreen(next);
  }, [shell]);

  const handleExportProfile = useCallback(async () => {
    try {
      const json = await exportProfileJson();
      const blob = new Blob([json], { type: 'application/json' });
      const dateStamp = new Date().toISOString().slice(0, 10);
      await shell.downloadBlob(blob, `ditdah-profile-${dateStamp}.json`);
      setBackupNotice({ kind: 'ok', text: 'Backup exported' });
    } catch {
      setBackupNotice({ kind: 'err', text: 'Export failed' });
    }
  }, [exportProfileJson, shell]);

  const handleImportClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleImportFile = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        await importProfileJson(text);
        setBackupNotice({ kind: 'ok', text: 'Profile restored' });
      } catch (err) {
        setBackupNotice({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Invalid backup file',
        });
      }
    },
    [importProfileJson],
  );

  const themeLabel = theme === 'vintage-console' ? 'Vintage Console' : 'Minimalist Focus';

  return (
    <header
      className="w-full border-b px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
      style={{
        backgroundColor: 'var(--bg-panel)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-panel)',
      }}
      data-tauri-drag-region={shell.supportsWindowControls ? '' : undefined}
    >
      {/* Instrument Brand */}
      <div className="flex items-center gap-3 select-none">
        <div
          className="h-9 w-9 rounded-lg flex items-center justify-center border"
          style={{
            backgroundColor: 'var(--bg-recessed)',
            borderColor: 'var(--border-strong)',
            boxShadow: theme === 'vintage-console' ? 'var(--accent-glow)' : 'none',
          }}
          aria-hidden="true"
        >
          <Radio className="h-4 w-4" style={{ color: 'var(--accent)' }} />
        </div>
        <div className="leading-tight">
          <div className="flex items-center gap-2">
            <span
              className="text-base font-semibold tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              DitDah
            </span>
            <span
              className="text-[10px] font-mono uppercase tracking-widest px-1.5 py-0.5 rounded border"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--accent)',
              }}
            >
              CW Studio
            </span>
          </div>
          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Precision Telegraph &amp; Adaptive Ear Academy
          </p>
        </div>
      </div>

      {/* Module Selector Tabs */}
      <nav
        aria-label="Primary studio modules"
        className="flex items-center gap-1 p-1 rounded-lg border"
        style={{
          backgroundColor: 'var(--bg-recessed)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {NAV_TABS.map((tab) => {
          const isActive = activeModule === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveModule(tab.id)}
              className="px-3 py-1.5 rounded-md text-left transition-colors cursor-pointer"
              style={{
                backgroundColor: isActive ? 'var(--bg-elevated)' : 'transparent',
                color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                border: isActive
                  ? '1px solid var(--border-strong)'
                  : '1px solid transparent',
                boxShadow:
                  isActive && theme === 'vintage-console'
                    ? '0 0 0 1px rgba(245, 165, 36, 0.14)'
                    : 'none',
              }}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="h-1.5 w-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: isActive ? 'var(--accent)' : 'var(--text-muted)',
                    opacity: isActive ? 1 : 0.45,
                  }}
                />
                <span className="text-xs font-semibold tracking-wide">{tab.label}</span>
              </div>
            </button>
          );
        })}
      </nav>

      {/* Utility Controls: Theme, Profile Backup, Fullscreen / Window Controls */}
      <div className="flex items-center gap-2">
        {backupNotice && (
          <span
            role="status"
            className="text-[11px] font-mono px-2 py-1 rounded border"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor:
                backupNotice.kind === 'ok' ? 'var(--signal-ok)' : 'var(--signal-err)',
              color: backupNotice.kind === 'ok' ? 'var(--signal-ok)' : 'var(--signal-err)',
            }}
          >
            {backupNotice.text}
          </span>
        )}

        <button
          type="button"
          onClick={toggleTheme}
          title="Switch console visual theme"
          aria-label={`Switch theme (current: ${themeLabel})`}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <SunMoon className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
          <span>{themeLabel}</span>
        </button>

        <div
          className="flex items-center rounded-md border overflow-hidden"
          style={{
            backgroundColor: 'var(--bg-recessed)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <button
            type="button"
            onClick={() => void handleExportProfile()}
            title="Export settings and academy progress JSON"
            aria-label="Export profile backup JSON"
            className="flex items-center gap-1 px-2.5 py-1.5 text-xs transition-colors cursor-pointer hover:opacity-90"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Backup</span>
          </button>
          <div
            className="w-px h-4"
            style={{ backgroundColor: 'var(--border-subtle)' }}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={handleImportClick}
            title="Import settings and academy progress JSON"
            aria-label="Import profile backup JSON"
            className="flex items-center gap-1 px-2.5 py-1.5 text-xs transition-colors cursor-pointer hover:opacity-90"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Restore</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
            aria-hidden="true"
            tabIndex={-1}
          />
        </div>

        {shell.supportsFullscreen && (
          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            title={isFullscreen ? 'Exit Zen Fullscreen' : 'Enter Zen Fullscreen'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="p-1.5 rounded-md border transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              borderColor: 'var(--border-subtle)',
              color: isFullscreen ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
        )}

        {shell.supportsWindowControls && (
          <div
            className="flex items-center gap-1 pl-1 border-l"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => void shell.minimize()}
              aria-label="Minimize window"
              className="p-1.5 rounded hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void shell.toggleMaximize()}
              aria-label="Toggle maximize window"
              className="p-1.5 rounded hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Square className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => void shell.close()}
              aria-label="Close window"
              className="p-1.5 rounded hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--signal-err)' }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
