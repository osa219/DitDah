export type {
  RuntimeTarget,
  IStorageAdapter,
  IShellAdapter,
  IPlatformAdapter,
} from './adapter';
export { detectRuntimeTarget, getPlatformAdapter } from './adapter';
export { createWebAdapter, createWebStorageAdapter, createWebShellAdapter } from './webAdapter';
export { createTauriAdapter } from './tauriAdapter';
