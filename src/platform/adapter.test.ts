import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createTauriAdapter,
  createWebAdapter,
  createWebStorageAdapter,
  detectRuntimeTarget,
} from './index';

describe('platform adapter boundary', () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
    vi.restoreAllMocks();
  });

  it('detects web when __TAURI_INTERNALS__ is absent and tauri when present', () => {
    expect(detectRuntimeTarget()).toBe('web');

    (globalThis as { window?: unknown }).window = {};
    expect(detectRuntimeTarget()).toBe('web');

    (globalThis as { window?: unknown }).window = {
      __TAURI_INTERNALS__: { invoke: vi.fn() },
    };
    expect(detectRuntimeTarget()).toBe('tauri');
  });

  it('stores, exports, and validates JSON imports in web storage', async () => {
    const storage = createWebStorageAdapter();
    await storage.set('settings', { wpm: 18, theme: 'vintage-console' });
    expect(await storage.get<{ wpm: number; theme: string }>('settings')).toEqual({
      wpm: 18,
      theme: 'vintage-console',
    });

    const exported = await storage.exportAllJson();
    const parsed = JSON.parse(exported) as {
      app: string;
      version: number;
      entries: Record<string, unknown>;
    };
    expect(parsed.app).toBe('ditdah');
    expect(parsed.version).toBe(1);
    expect(parsed.entries.settings).toEqual({ wpm: 18, theme: 'vintage-console' });

    await storage.remove('settings');
    expect(await storage.get('settings')).toBeNull();

    await storage.importAllJson(exported);
    expect(await storage.get('settings')).toEqual({ wpm: 18, theme: 'vintage-console' });

    await expect(storage.importAllJson('{bad json')).rejects.toThrow(/Invalid JSON/i);
    await expect(storage.importAllJson(JSON.stringify({ app: 'other', version: 1, entries: {} }))).rejects.toThrow(
      /unrecognized application/i,
    );
    await expect(storage.importAllJson(JSON.stringify({ app: 'ditdah', version: 99, entries: {} }))).rejects.toThrow(
      /Unsupported backup payload version/i,
    );
  });

  it('bridges tauri window controls dynamically without static imports and degrades safely outside Tauri', async () => {
    const adapterOutside = createTauriAdapter();
    await expect(adapterOutside.shell.minimize()).resolves.toBeUndefined();
    await expect(adapterOutside.shell.toggleMaximize()).resolves.toBeUndefined();
    await expect(adapterOutside.shell.close()).resolves.toBeUndefined();
    await expect(adapterOutside.shell.toggleFullscreen()).resolves.toBe(false);

    const invokeMock = vi.fn(async (cmd: string) => {
      if (cmd === 'plugin:window|is_fullscreen') return false;
      return undefined;
    });
    (globalThis as { window?: unknown }).window = {
      __TAURI_INTERNALS__: {
        invoke: invokeMock,
        metadata: { currentWindow: { label: 'main' } },
      },
    };

    const adapterInside = createTauriAdapter();
    await adapterInside.shell.minimize();
    await adapterInside.shell.toggleMaximize();
    const fsResult = await adapterInside.shell.toggleFullscreen();

    expect(fsResult).toBe(true);
    expect(adapterInside.shell.isFullscreen()).toBe(true);
    expect(invokeMock).toHaveBeenCalledWith('plugin:window|minimize', { label: 'main' });
    expect(invokeMock).toHaveBeenCalledWith('plugin:window|toggle_maximize', { label: 'main' });
    expect(invokeMock).toHaveBeenCalledWith('plugin:window|set_fullscreen', {
      label: 'main',
      value: true,
    });
  });

  it('provides safe web shell defaults in non-DOM environments', async () => {
    const web = createWebAdapter();
    expect(web.target).toBe('web');
    expect(web.shell.supportsWindowControls).toBe(false);
    expect(web.shell.isFullscreen()).toBe(false);
    await expect(web.shell.toggleFullscreen()).resolves.toBe(false);
  });
});
