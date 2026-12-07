import { useEffect, useRef } from 'react';
import { instrumentRuntime } from '../../audio/runtime';
import { useSettingsStore } from '../../store/useSettingsStore';

/**
 * Imperative signal lamp driven directly via DOM attributes on keyer
 * toneStart/toneEnd/stateChange events so keystrokes trigger zero React re-renders.
 */
export function SignalLamp() {
  const theme = useSettingsStore((s) => s.theme);
  const lampRef = useRef<HTMLDivElement>(null);
  const statusTextRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const applyState = (active: boolean) => {
      const el = lampRef.current;
      if (el) {
        el.dataset.active = active ? 'true' : 'false';
      }
      const textEl = statusTextRef.current;
      if (textEl) {
        textEl.textContent = active ? 'TX ACTIVE' : 'STANDBY';
      }
    };

    applyState(instrumentRuntime.keyer.getState().keyDown);

    const unsubStart = instrumentRuntime.keyer.on('toneStart', () => {
      applyState(true);
    });
    const unsubEnd = instrumentRuntime.keyer.on('toneEnd', () => {
      applyState(false);
    });
    const unsubState = instrumentRuntime.keyer.on('stateChange', (evt) => {
      applyState(evt.keyDown);
    });

    return () => {
      unsubStart();
      unsubEnd();
      unsubState();
    };
  }, []);

  const isVintage = theme === 'vintage-console';

  return (
    <div
      className="flex items-center gap-3 rounded-lg border px-3.5 py-2.5"
      style={{
        backgroundColor: 'var(--bg-recessed)',
        borderColor: 'var(--border-subtle)',
      }}
      role="status"
      aria-live="off"
      aria-label="Keying signal lamp"
    >
      <div className="relative flex items-center justify-center">
        {isVintage ? (
          <div
            ref={lampRef}
            data-active="false"
            className="group relative h-9 w-9 rounded-full border transition-all duration-75"
            style={{
              borderColor: 'var(--border-strong)',
              background:
                'radial-gradient(circle at 38% 34%, #2b2419 0%, #17130d 65%, #0b0c0d 100%)',
              boxShadow: 'inset 0 2px 5px rgba(0, 0, 0, 0.75)',
            }}
          >
            {/* Active amber phosphor core driven purely by CSS data-active attribute */}
            <div
              className="pointer-events-none absolute inset-1 rounded-full opacity-0 transition-opacity duration-75 group-data-[active=true]:opacity-100"
              style={{
                background:
                  'radial-gradient(circle at 40% 35%, #ffe6a3 0%, var(--accent) 52%, #8a4b04 100%)',
                boxShadow: 'var(--accent-glow)',
              }}
            />
            {/* Glass bezel specular highlight */}
            <div
              className="pointer-events-none absolute left-1.5 top-1 h-2.5 w-4 rounded-full opacity-25"
              style={{
                background:
                  'linear-gradient(180deg, rgba(255,255,255,0.65) 0%, rgba(255,255,255,0) 100%)',
                transform: 'rotate(-20deg)',
              }}
            />
          </div>
        ) : (
          <div
            ref={lampRef}
            data-active="false"
            className="h-7 w-7 rounded-md border transition-colors duration-75 data-[active=true]:border-[var(--accent)] data-[active=true]:bg-[var(--accent)]"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'var(--bg-panel)',
            }}
          />
        )}
      </div>

      <div className="flex flex-col leading-tight">
        <span
          className="text-[10px] font-semibold uppercase tracking-[0.16em]"
          style={{ color: 'var(--text-muted)' }}
        >
          Signal Lamp
        </span>
        <span
          ref={statusTextRef}
          className="font-mono text-xs font-medium tracking-wider"
          style={{ color: 'var(--text-secondary)' }}
        >
          STANDBY
        </span>
      </div>
    </div>
  );
}
