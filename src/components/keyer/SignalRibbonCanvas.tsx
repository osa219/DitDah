import { useEffect, useRef } from 'react';
import { instrumentRuntime } from '../../audio/runtime';
import { useSettingsStore } from '../../store/useSettingsStore';

interface CanvasPalette {
  bgRecessed: string;
  accent: string;
  signalOk: string;
  borderSubtle: string;
  textMuted: string;
  labelFont: string;
}

const DEFAULT_PALETTE: CanvasPalette = {
  bgRecessed: '#0e1113',
  accent: '#f5a524',
  signalOk: '#34d399',
  borderSubtle: 'rgba(239, 230, 213, 0.08)',
  textMuted: '#6f767c',
  labelFont: '600 11px monospace',
};

const WINDOW_MS = 4500;
const GRID_STEP_MS = 500;
const LABEL_DOT = '·';
const LABEL_DAH = '—';

/**
 * High-DPI 60fps telegraph pulse ribbon oscilloscope rendered on canvas
 * directly from the keyer's ring buffer without React re-renders.
 */
export function SignalRibbonCanvas() {
  const theme = useSettingsStore((s) => s.theme);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paletteRef = useRef<CanvasPalette>(DEFAULT_PALETTE);
  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 640,
    height: 112,
    dpr: 1,
  });

  useEffect(() => {
    const styles = getComputedStyle(document.documentElement);
    const readVar = (name: string, fallback: string) => {
      const value = styles.getPropertyValue(name).trim();
      return value || fallback;
    };

    const fontMono = readVar('--font-mono', 'monospace');

    paletteRef.current = {
      bgRecessed: readVar('--bg-recessed', DEFAULT_PALETTE.bgRecessed),
      accent: readVar('--accent', DEFAULT_PALETTE.accent),
      signalOk: readVar('--signal-ok', DEFAULT_PALETTE.signalOk),
      borderSubtle: readVar('--border-subtle', DEFAULT_PALETTE.borderSubtle),
      textMuted: readVar('--text-muted', DEFAULT_PALETTE.textMuted),
      labelFont: `600 11px ${fontMono}`,
    };
  }, [theme]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const updateCanvasSize = (width: number, height: number) => {
      if (width <= 0 || height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      sizeRef.current = { width, height, dpr };
      const targetWidth = Math.round(width * dpr);
      const targetHeight = Math.round(height * dpr);
      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
      }
    };

    const rect = container.getBoundingClientRect();
    updateCanvasSize(rect.width, rect.height);

    const observer = new ResizeObserver((entries) => {
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        updateCanvasSize(entry.contentRect.width, entry.contentRect.height);
      }
    });
    observer.observe(container);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return () => observer.disconnect();
    }

    let rafId = 0;

    const renderFrame = () => {
      rafId = window.requestAnimationFrame(renderFrame);

      const { width, height, dpr } = sizeRef.current;
      if (width <= 0 || height <= 0) return;

      const palette = paletteRef.current;
      const nowMs = performance.now();
      const windowStartMs = nowMs - WINDOW_MS;
      const padTop = 20;
      const padBottom = 14;
      const yLow = height - padBottom;
      const yHigh = padTop;
      const pulseHeight = Math.max(8, yLow - yHigh);
      const pxPerMs = width / WINDOW_MS;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Recessed oscilloscope background
      ctx.globalAlpha = 1;
      ctx.fillStyle = palette.bgRecessed;
      ctx.fillRect(0, 0, width, height);

      // Horizontal guide rails (HIGH / MID / LOW)
      ctx.strokeStyle = palette.borderSubtle;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, yHigh);
      ctx.lineTo(width, yHigh);
      ctx.moveTo(0, (yHigh + yLow) * 0.5);
      ctx.lineTo(width, (yHigh + yLow) * 0.5);
      ctx.moveTo(0, yLow);
      ctx.lineTo(width, yLow);

      // Rolling vertical time ticks every 500ms
      const firstTickMs = Math.ceil(windowStartMs / GRID_STEP_MS) * GRID_STEP_MS;
      for (let t = firstTickMs; t <= nowMs; t += GRID_STEP_MS) {
        const gx = Math.round((t - windowStartMs) * pxPerMs) + 0.5;
        ctx.moveTo(gx, 4);
        ctx.lineTo(gx, height - 4);
      }
      ctx.stroke();

      const intervals = instrumentRuntime.keyer.buffer.getIntervals(windowStartMs);
      const isKeyDown = instrumentRuntime.keyer.getState().keyDown;

      // Filled pulse bodies
      ctx.fillStyle = palette.accent;
      for (let i = 0; i < intervals.length; i++) {
        const interval = intervals[i];
        const clampedStart =
          interval.startMs > windowStartMs ? interval.startMs : windowStartMs;
        const rawEnd = interval.endMs === null ? nowMs : interval.endMs;
        const clampedEnd = rawEnd < nowMs ? rawEnd : nowMs;
        if (clampedEnd <= clampedStart) continue;

        const x1 = (clampedStart - windowStartMs) * pxPerMs;
        const x2 = (clampedEnd - windowStartMs) * pxPerMs;
        const w = Math.max(1.5, x2 - x1);

        ctx.globalAlpha = interval.endMs === null ? 0.34 : 0.22;
        ctx.fillRect(x1, yHigh, w, pulseHeight);
      }

      // Crisp square-wave signal trace
      ctx.globalAlpha = 1;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, yLow);

      let cursorX = 0;
      let hasLiveEdge = false;
      for (let i = 0; i < intervals.length; i++) {
        const interval = intervals[i];
        const clampedStart =
          interval.startMs > windowStartMs ? interval.startMs : windowStartMs;
        const rawEnd = interval.endMs === null ? nowMs : interval.endMs;
        const clampedEnd = rawEnd < nowMs ? rawEnd : nowMs;
        if (clampedEnd <= clampedStart) continue;

        const x1 = (clampedStart - windowStartMs) * pxPerMs;
        const x2 = (clampedEnd - windowStartMs) * pxPerMs;

        if (x1 > cursorX) {
          ctx.lineTo(x1, yLow);
        }
        ctx.lineTo(x1, yHigh);
        ctx.lineTo(x2, yHigh);
        if (interval.endMs !== null) {
          ctx.lineTo(x2, yLow);
        } else {
          hasLiveEdge = true;
        }
        cursorX = x2;
      }

      if (!hasLiveEdge && cursorX < width) {
        ctx.lineTo(width, yLow);
      }
      ctx.stroke();

      // Element glyphs above closed intervals when wide enough
      ctx.font = palette.labelFont;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.textMuted;
      for (let i = 0; i < intervals.length; i++) {
        const interval = intervals[i];
        if (!interval.element || interval.endMs === null) continue;
        const clampedStart =
          interval.startMs > windowStartMs ? interval.startMs : windowStartMs;
        const clampedEnd = interval.endMs < nowMs ? interval.endMs : nowMs;
        const x1 = (clampedStart - windowStartMs) * pxPerMs;
        const x2 = (clampedEnd - windowStartMs) * pxPerMs;
        if (x2 - x1 >= 10) {
          const label = interval.element === '.' ? LABEL_DOT : LABEL_DAH;
          ctx.fillText(label, (x1 + x2) * 0.5, 10);
        }
      }

      // Live leading-edge indicator at right margin while key is held
      if (isKeyDown || hasLiveEdge) {
        ctx.fillStyle = palette.signalOk;
        ctx.beginPath();
        ctx.arc(width - 4, yHigh, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between px-0.5">
        <span
          className="text-[10px] font-semibold uppercase tracking-[0.16em]"
          style={{ color: 'var(--text-muted)' }}
        >
          Signal Tape (4.5s Window)
        </span>
        <span
          className="font-mono text-[10px]"
          style={{ color: 'var(--text-muted)' }}
        >
          60 Hz Live Trace
        </span>
      </div>
      <div
        ref={containerRef}
        className="relative h-28 w-full overflow-hidden rounded-lg border"
        style={{
          backgroundColor: 'var(--bg-recessed)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
          aria-label="Live telegraph signal pulse oscilloscope"
        />
      </div>
    </div>
  );
}
