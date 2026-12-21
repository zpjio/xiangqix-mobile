import { base64UrlToUtf8, utf8ToBase64Url } from '../adapter/PlatformAdapter';
import { coordsToIccs, iccsToCoords, STANDARD_FEN } from '../rules/xiangqiRules';

export interface DuelSharePayload {
  fen: string;
  movesIccs: string[];
  currentPly?: number;
  flipped?: boolean;
  title?: string;
  redName?: string;
  blackName?: string;
  mode?: 'duel' | 'mystery';
  hintIdea?: string;
  fromDesktopShare?: boolean;
}

/**
 * 桌面端 xiangqix-ui `#share=` 紧凑分享载荷契约 (v1)
 */
export interface DesktopCompactSharePayload {
  v: 1;
  bf?: string;
  m: [number, number, number, number][];
  p: number;
  fl?: 1;
  r?: string;
  b?: string;
  e?: string;
  o?: string;
  res?: string;
}

function toBase64Url(str: string): string {
  return utf8ToBase64Url(str);
}

function fromBase64Url(b64url: string): string {
  return base64UrlToUtf8(b64url);
}

export function encodeDuelToken(payload: DuelSharePayload): string {
  const compact: Record<string, unknown> = {};
  if (payload.fen && payload.fen !== STANDARD_FEN) {
    compact.f = payload.fen;
  }
  if (payload.movesIccs.length > 0) {
    compact.m = payload.movesIccs.join('');
  }
  if (typeof payload.currentPly === 'number' && payload.currentPly >= 0) {
    compact.p = payload.currentPly;
  }
  if (payload.flipped) {
    compact.fl = 1;
  }
  if (payload.title) compact.t = payload.title.slice(0, 40);
  if (payload.redName) compact.r = payload.redName.slice(0, 20);
  if (payload.blackName) compact.b = payload.blackName.slice(0, 20);
  if (payload.mode === 'mystery') compact.k = 'm';
  if (payload.hintIdea) compact.h = payload.hintIdea.slice(0, 60);
  return `XQX1_${toBase64Url(JSON.stringify(compact))}`;
}

export function decodeDuelToken(rawToken: string): DuelSharePayload | null {
  try {
    const clean = rawToken.trim().replace(/^XQX1_/, '');
    if (!clean) return null;
    const obj = JSON.parse(fromBase64Url(clean)) as {
      f?: string;
      m?: string;
      p?: number;
      fl?: number;
      t?: string;
      r?: string;
      b?: string;
      k?: string;
      h?: string;
    };
    const fen = typeof obj.f === 'string' && obj.f.includes('/') ? obj.f : STANDARD_FEN;
    const movesIccs: string[] = [];
    if (typeof obj.m === 'string') {
      for (let i = 0; i + 4 <= obj.m.length; i += 4) {
        movesIccs.push(obj.m.slice(i, i + 4));
      }
    }
    return {
      fen,
      movesIccs,
      currentPly: typeof obj.p === 'number' ? obj.p : undefined,
      flipped: obj.fl === 1,
      title: typeof obj.t === 'string' ? obj.t : undefined,
      redName: typeof obj.r === 'string' ? obj.r : undefined,
      blackName: typeof obj.b === 'string' ? obj.b : undefined,
      mode: obj.k === 'm' ? 'mystery' : 'duel',
      hintIdea: typeof obj.h === 'string' ? obj.h : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * 编码为桌面版 xiangqix-ui 原生兼容的 `#share=<Base64URL>` Token
 */
export function encodeDesktopShareToken(payload: DuelSharePayload): string {
  const coordTuples: [number, number, number, number][] = [];
  for (const iccs of payload.movesIccs) {
    const c = iccsToCoords(iccs);
    if (c) {
      coordTuples.push([c.fromRow, c.fromCol, c.toRow, c.toCol]);
    }
  }
  const desktopPayload: DesktopCompactSharePayload = {
    v: 1,
    m: coordTuples,
    p:
      typeof payload.currentPly === 'number'
        ? Math.max(0, Math.min(coordTuples.length, payload.currentPly))
        : coordTuples.length,
  };
  if (payload.fen && payload.fen !== STANDARD_FEN) {
    desktopPayload.bf = payload.fen;
  }
  if (payload.flipped) {
    desktopPayload.fl = 1;
  }
  if (payload.redName) desktopPayload.r = payload.redName.slice(0, 24);
  if (payload.blackName) desktopPayload.b = payload.blackName.slice(0, 24);
  if (payload.title) desktopPayload.e = payload.title.slice(0, 40);
  return toBase64Url(JSON.stringify(desktopPayload));
}

/**
 * 解码桌面版 xiangqix-ui `#share=<Base64URL>` Token
 */
export function decodeDesktopShareToken(rawB64Url: string): DuelSharePayload | null {
  try {
    const clean = rawB64Url.trim().replace(/^[#?&]?share=/, '');
    if (!clean) return null;
    const obj = JSON.parse(fromBase64Url(clean)) as Partial<DesktopCompactSharePayload>;
    if (obj.v !== 1 || !Array.isArray(obj.m)) return null;

    const fen = typeof obj.bf === 'string' && obj.bf.includes('/') ? obj.bf : STANDARD_FEN;
    const movesIccs: string[] = [];
    for (const item of obj.m) {
      if (Array.isArray(item) && item.length === 4) {
        const [r1, c1, r2, c2] = item;
        if (
          typeof r1 === 'number' &&
          typeof c1 === 'number' &&
          typeof r2 === 'number' &&
          typeof c2 === 'number'
        ) {
          movesIccs.push(coordsToIccs(r1, c1, r2, c2));
        }
      }
    }
    const currentPly =
      typeof obj.p === 'number' ? Math.max(0, Math.min(movesIccs.length, obj.p)) : movesIccs.length;

    return {
      fen,
      movesIccs,
      currentPly,
      flipped: obj.fl === 1,
      title: typeof obj.e === 'string' ? obj.e : typeof obj.o === 'string' ? obj.o : '桌面端分享棋谱',
      redName: typeof obj.r === 'string' ? obj.r : '红方',
      blackName: typeof obj.b === 'string' ? obj.b : '黑方',
      mode: 'duel',
      fromDesktopShare: true,
    };
  } catch {
    return null;
  }
}

export const DEFAULT_PUBLIC_SHARE_BASE_URL = 'https://app.xiangqix.com';

type UrlConstructorLike = new (u: string) => { search: string; hash: string; toString(): string };

function isLocalOrPrivateHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.localhost') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.')
  ) {
    return true;
  }
  const m172 = host.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function extractHostname(url: string): string {
  const m = url.match(/^https?:\/\/(\[[^\]]+\]|[^/:?#]+)/i);
  return m?.[1] || '';
}

function resolveShareBaseHref(baseHref?: string): string {
  const envPublic = (
    (globalThis as unknown as {
      process?: { env?: Record<string, string | undefined> };
    }).process?.env?.TARO_APP_PUBLIC_SHARE_URL ?? ''
  ).trim();
  const raw =
    baseHref ||
    envPublic ||
    ((globalThis as unknown as { location?: { href?: string } }).location?.href ?? '');
  if (raw && /^https?:\/\//i.test(raw) && !isLocalOrPrivateHostname(extractHostname(raw))) {
    return raw;
  }
  return DEFAULT_PUBLIC_SHARE_BASE_URL;
}

export function buildDuelShareUrl(token: string, baseHref?: string): string {
  const href = resolveShareBaseHref(baseHref);
  const UrlCtor = (globalThis as unknown as { URL?: UrlConstructorLike }).URL;
  if (typeof UrlCtor !== 'function') {
    const origin = href.replace(/[?#].*$/, '').replace(/\/+$/, '');
    return `${origin}/?xqx=${encodeURIComponent(token)}`;
  }
  try {
    const url = new UrlCtor(href);
    url.search = `?xqx=${encodeURIComponent(token)}`;
    url.hash = '';
    return url.toString();
  } catch {
    return `${DEFAULT_PUBLIC_SHARE_BASE_URL}/?xqx=${encodeURIComponent(token)}`;
  }
}

export function buildDesktopShareUrl(payload: DuelSharePayload, baseHref?: string): string {
  const desktopToken = encodeDesktopShareToken(payload);
  const href = resolveShareBaseHref(baseHref);
  const UrlCtor = (globalThis as unknown as { URL?: UrlConstructorLike }).URL;
  if (typeof UrlCtor !== 'function') {
    const origin = href.replace(/[?#].*$/, '').replace(/\/+$/, '');
    return `${origin}/#share=${desktopToken}`;
  }
  try {
    const url = new UrlCtor(href);
    url.search = '';
    url.hash = `share=${desktopToken}`;
    return url.toString();
  } catch {
    return `${DEFAULT_PUBLIC_SHARE_BASE_URL}/#share=${desktopToken}`;
  }
}

export function buildDuelCommandText(payload: DuelSharePayload): {
  token: string;
  url: string;
  desktopShareUrl: string;
  commandText: string;
} {
  const token = encodeDuelToken(payload);
  const url = buildDuelShareUrl(token);
  const desktopShareUrl = buildDesktopShareUrl(payload);
  const label = payload.title || (payload.mode === 'mystery' ? '悬念残局自测' : '棋局推演');
  const commandText =
    payload.mode === 'mystery'
      ? `【象棋X·悬念残局】《${label}》来试试几步能破局？点链接直接载入推演：${url}（口令 ${token}）`
      : `【象棋X·一方雅案】《${label}》打开直链或粘贴至「局面编辑→导入导出」即刻进入拆棋复盘：${desktopShareUrl}（口令 ${token}）`;
  return { token, url, desktopShareUrl, commandText };
}

export function extractDuelFromTextOrUrl(input: string): DuelSharePayload | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // 1. 优先识别桌面版 #share=<Base64URL> 或 ?share=<Base64URL>
  const desktopShareMatch = trimmed.match(/[#?&]share=([A-Za-z0-9_-]+)/);
  if (desktopShareMatch?.[1]) {
    const decodedDesktop = decodeDesktopShareToken(decodeURIComponent(desktopShareMatch[1]));
    if (decodedDesktop) return decodedDesktop;
  }

  // 2. 识别移动端 ?xqx=XQX1_...
  const urlMatch = trimmed.match(/[?&#]xqx=([A-Za-z0-9_-]+)/);
  if (urlMatch?.[1]) {
    const decoded = decodeDuelToken(decodeURIComponent(urlMatch[1]));
    if (decoded) return decoded;
  }

  // 3. 识别文本中内嵌的 XQX1_ 口令
  const tokenMatch = trimmed.match(/XQX1_[A-Za-z0-9_-]+/);
  if (tokenMatch?.[0]) {
    const decoded = decodeDuelToken(tokenMatch[0]);
    if (decoded) return decoded;
  }

  return null;
}
