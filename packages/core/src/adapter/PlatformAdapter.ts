export type RuntimePlatform = 'weapp' | 'ios' | 'android' | 'harmony' | 'web';

export type HapticKind = 'select' | 'move' | 'capture' | 'check' | 'mate' | 'invalid';

export interface SystemSafeInsets {
  statusBarTopPx: number;
  capsuleRightInsetPx: number;
  safeBottomPx: number;
  windowWidth: number;
  windowHeight: number;
  isLowEndDevice: boolean;
}

export interface PlatformStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PlatformHttpRequestOptions {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  data?: unknown;
  timeoutMs?: number;
}

export interface PlatformHttpResponse<T = unknown> {
  status: number;
  ok: boolean;
  data: T;
}

export interface PlatformAdapter {
  readonly platform: RuntimePlatform;
  readonly storage: PlatformStorage;

  triggerHaptic(kind: HapticKind, enabled?: boolean): void;
  playMoveAudio(opts: {
    row: number;
    col: number;
    isCapture?: boolean;
    isCheck?: boolean;
    isMate?: boolean;
    enabled?: boolean;
  }): void;
  speakMoveNotation(
    notation: string,
    opts?: { isCapture?: boolean; isCheck?: boolean; isMate?: boolean; enabled?: boolean }
  ): void;

  getSystemSafeInsets(): SystemSafeInsets;
  setClipboardText(text: string): Promise<boolean>;
  saveCanvasImageToAlbum(tempFilePathOrDataUrl: string, filename?: string): Promise<boolean>;
  pickAndEncodeBoardImage?(): Promise<string | null>;
  pickTextFile?(extensions?: string[]): Promise<{ name: string; content: string } | null>;
  httpRequest?<T = unknown>(options: PlatformHttpRequestOptions): Promise<PlatformHttpResponse<T>>;
}

const memoryStorageMap = new Map<string, string>();

const memoryStorage: PlatformStorage = {
  getItem(key) {
    return memoryStorageMap.has(key) ? memoryStorageMap.get(key)! : null;
  },
  setItem(key, value) {
    memoryStorageMap.set(key, value);
  },
  removeItem(key) {
    memoryStorageMap.delete(key);
  },
};

function resolveDefaultStorage(): PlatformStorage {
  try {
    const g = globalThis as unknown as {
      localStorage?: {
        getItem?: (k: string) => string | null;
        setItem?: (k: string, v: string) => void;
        removeItem?: (k: string) => void;
      };
    };
    if (
      g?.localStorage &&
      typeof g.localStorage.getItem === 'function' &&
      typeof g.localStorage.setItem === 'function' &&
      typeof g.localStorage.removeItem === 'function'
    ) {
      return {
        getItem: (k) => g.localStorage!.getItem!(k),
        setItem: (k, v) => g.localStorage!.setItem!(k, v),
        removeItem: (k) => g.localStorage!.removeItem!(k),
      };
    }
  } catch {
    // ignore restricted storage access
  }
  return memoryStorage;
}

let activeCoreStorage: PlatformStorage = resolveDefaultStorage();
let activePlatformAdapter: PlatformAdapter | null = null;

export function setCoreStorage(storage: PlatformStorage): void {
  activeCoreStorage = storage;
}

export function getCoreStorage(): PlatformStorage {
  return activeCoreStorage;
}

export function setPlatformAdapter(adapter: PlatformAdapter): void {
  activePlatformAdapter = adapter;
  activeCoreStorage = adapter.storage;
}

export function getPlatformAdapter(): PlatformAdapter | null {
  return activePlatformAdapter;
}

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

type TextEncoderLike = new () => { encode(input: string): Uint8Array };
type TextDecoderLike = new () => { decode(input: Uint8Array): string };

export function utf8ToBytes(str: string): Uint8Array {
  const TE = (globalThis as unknown as { TextEncoder?: TextEncoderLike }).TextEncoder;
  if (typeof TE === 'function') {
    return new TE().encode(str);
  }
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(++i);
      const cp = 0x10000 + (((code & 0x3ff) << 10) | (next & 0x3ff));
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  const TD = (globalThis as unknown as { TextDecoder?: TextDecoderLike }).TextDecoder;
  if (typeof TD === 'function') {
    return new TD().decode(bytes);
  }
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0) {
      const b1 = bytes[i++] & 0x3f;
      out += String.fromCharCode(((b0 & 0x1f) << 6) | b1);
    } else if ((b0 & 0xf0) === 0xe0) {
      const b1 = bytes[i++] & 0x3f;
      const b2 = bytes[i++] & 0x3f;
      out += String.fromCharCode(((b0 & 0x0f) << 12) | (b1 << 6) | b2);
    } else {
      const b1 = bytes[i++] & 0x3f;
      const b2 = bytes[i++] & 0x3f;
      const b3 = bytes[i++] & 0x3f;
      const cp = (((b0 & 0x07) << 18) | (b1 << 12) | (b2 << 6) | b3) - 0x10000;
      out += String.fromCharCode(0xd800 | (cp >> 10), 0xdc00 | (cp & 0x3ff));
    }
  }
  return out;
}

export function utf8ToBase64Url(input: string): string {
  const bytes = utf8ToBytes(input);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += B64_ALPHABET[(triplet >> 18) & 0x3f];
    out += B64_ALPHABET[(triplet >> 12) & 0x3f];
    if (has1) out += B64_ALPHABET[(triplet >> 6) & 0x3f];
    if (has2) out += B64_ALPHABET[triplet & 0x3f];
  }
  return out.replace(/\+/g, '-').replace(/\//g, '_');
}

export function base64UrlToUtf8(b64url: string): string {
  const clean = b64url.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_ALPHABET.indexOf(clean[i]);
    const c1 = B64_ALPHABET.indexOf(clean[i + 1] || '');
    const c2 = i + 2 < clean.length ? B64_ALPHABET.indexOf(clean[i + 2]) : -1;
    const c3 = i + 3 < clean.length ? B64_ALPHABET.indexOf(clean[i + 3]) : -1;
    if (c0 < 0 || c1 < 0) throw new Error('Invalid base64url string');
    const n = (c0 << 18) | (c1 << 12) | ((c2 >= 0 ? c2 : 0) << 6) | (c3 >= 0 ? c3 : 0);
    bytes.push((n >> 16) & 0xff);
    if (c2 >= 0) bytes.push((n >> 8) & 0xff);
    if (c3 >= 0) bytes.push(n & 0xff);
  }
  return bytesToUtf8(new Uint8Array(bytes));
}
