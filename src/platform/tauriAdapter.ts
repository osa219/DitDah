import type { IPlatformAdapter, IShellAdapter, IStorageAdapter, RuntimeTarget } from './adapter';
import { createWebStorageAdapter, downloadBrowserBlob } from './webAdapter';

interface TauriInternalsMetadata {
  currentWindow?: {
    label?: string;
  };
}

export interface TauriInternalsBridge {
  invoke<T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T>;
  metadata?: TauriInternalsMetadata;
}

interface TauriWindowGlobal {
  __TAURI_INTERNALS__?: TauriInternalsBridge;
}

function getTauriInternals(): TauriInternalsBridge | null {
  if (typeof globalThis === 'undefined') return null;
  const win = (globalThis as { window?: TauriWindowGlobal }).window;
  const internals = win?.__TAURI_INTERNALS__;
  if (internals && typeof internals.invoke === 'function') {
    return internals;
  }
  return null;
}

function getWindowLabel(internals: TauriInternalsBridge): string {
  return internals.metadata?.currentWindow?.label || 'main';
}

async function safeInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T | undefined> {
  const internals = getTauriInternals();
  if (!internals) return undefined;
  try {
    return await internals.invoke<T>(cmd, args);
  } catch {
    return undefined;
  }
}

function createTauriStorageAdapter(): IStorageAdapter {
  // Uses the IndexedDB / localStorage storage backend in the Tauri WebView
  // while remaining ready for native Rust persistence commands via invoke.
  return createWebStorageAdapter();
}

function createTauriShellAdapter(): IShellAdapter {
  const target: RuntimeTarget = 'tauri';
  let cachedFullscreen = false;

  void safeInvoke<boolean>('plugin:window|is_fullscreen', {
    label: getTauriInternals() ? getWindowLabel(getTauriInternals()!) : 'main',
  }).then((value) => {
    if (typeof value === 'boolean') {
      cachedFullscreen = value;
    }
  });

  const invokeWindow = async <T>(cmd: string, extraArgs?: Record<string, unknown>): Promise<T | undefined> => {
    const internals = getTauriInternals();
    if (!internals) return undefined;
    return safeInvoke<T>(cmd, {
      label: getWindowLabel(internals),
      ...extraArgs,
    });
  };

  return {
    target,
    supportsWindowControls: true,
    supportsFullscreen: true,
    async minimize(): Promise<void> {
      await invokeWindow('plugin:window|minimize');
    },
    async toggleMaximize(): Promise<void> {
      await invokeWindow('plugin:window|toggle_maximize');
    },
    async close(): Promise<void> {
      await invokeWindow('plugin:window|close');
    },
    isFullscreen(): boolean {
      if (typeof document !== 'undefined' && document.fullscreenElement) {
        return true;
      }
      return cachedFullscreen;
    },
    async toggleFullscreen(): Promise<boolean> {
      const current = await invokeWindow<boolean>('plugin:window|is_fullscreen');
      const next = !(typeof current === 'boolean' ? current : cachedFullscreen);
      const result = await invokeWindow('plugin:window|set_fullscreen', { value: next });
      if (result !== undefined || getTauriInternals() !== null) {
        cachedFullscreen = next;
        return next;
      }
      return cachedFullscreen;
    },
    async downloadBlob(blob: Blob, filename: string): Promise<void> {
      downloadBrowserBlob(blob, filename);
    },
  };
}

export function createTauriAdapter(): IPlatformAdapter {
  return {
    target: 'tauri',
    storage: createTauriStorageAdapter(),
    shell: createTauriShellAdapter(),
  };
}
