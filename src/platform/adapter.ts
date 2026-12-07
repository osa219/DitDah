import { createTauriAdapter } from './tauriAdapter';
import { createWebAdapter } from './webAdapter';

export type RuntimeTarget = 'web' | 'tauri';

export interface IStorageAdapter {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  exportAllJson(): Promise<string>;
  importAllJson(json: string): Promise<void>;
}

export interface IShellAdapter {
  readonly target: RuntimeTarget;
  readonly supportsWindowControls: boolean;
  readonly supportsFullscreen: boolean;
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  close(): Promise<void>;
  toggleFullscreen(): Promise<boolean>;
  isFullscreen(): boolean;
  downloadBlob(blob: Blob, filename: string): Promise<void>;
}

export interface IPlatformAdapter {
  readonly target: RuntimeTarget;
  readonly storage: IStorageAdapter;
  readonly shell: IShellAdapter;
}

export function detectRuntimeTarget(): RuntimeTarget {
  if (typeof globalThis === 'undefined') {
    return 'web';
  }
  const maybeWindow = (globalThis as { window?: { __TAURI_INTERNALS__?: unknown } }).window;
  if (maybeWindow && maybeWindow.__TAURI_INTERNALS__ != null) {
    return 'tauri';
  }
  return 'web';
}

let cachedAdapter: IPlatformAdapter | null = null;
let cachedTarget: RuntimeTarget | null = null;

export function getPlatformAdapter(): IPlatformAdapter {
  const target = detectRuntimeTarget();
  if (!cachedAdapter || cachedTarget !== target) {
    cachedTarget = target;
    cachedAdapter = target === 'tauri' ? createTauriAdapter() : createWebAdapter();
  }
  return cachedAdapter;
}
