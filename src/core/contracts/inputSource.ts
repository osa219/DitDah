/**
 * Portable contract for telegraph key and paddle input sources.
 * Abstracts keyboard, pointer/touch, WebHID, WebSerial, and native HID adapters
 * into a uniform stream of timestamped keying events.
 */

export type KeyerEventKind =
  | 'straightDown'
  | 'straightUp'
  | 'ditDown'
  | 'ditUp'
  | 'dahDown'
  | 'dahUp';

export type KeyerInputSourceKind =
  | 'keyboard'
  | 'pointer'
  | 'webhid'
  | 'webserial'
  | 'native-hid'
  | 'virtual';

export interface KeyerInputEvent {
  kind: KeyerEventKind;
  timestampMs: number;
  source: string;
}

export type KeyerInputListener = (event: KeyerInputEvent) => void;

export interface IKeyerInputSource {
  readonly id: string;
  readonly name: string;
  readonly kind: KeyerInputSourceKind;
  isConnected(): boolean;
  start(onEvent: KeyerInputListener): Promise<void> | void;
  stop(): Promise<void> | void;
}
