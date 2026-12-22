import {
  appendShareSourceToPath,
  ShareSourceTag,
  trackShareOutbound,
} from './shareAnalytics';

export interface ActiveWeappSharePayload {
  title: string;
  path: string;
  imageUrl?: string;
  source?: ShareSourceTag;
}

const REFERRAL_CODE_RE = /^[A-Za-z0-9_-]{4,32}$/;

let activeSharePayload: ActiveWeappSharePayload | null = null;
let activeReferralCode: string | null = null;

export function setActiveWeappSharePayload(payload: ActiveWeappSharePayload | null): void {
  activeSharePayload = payload;
}

export function setActiveWeappShareReferralCode(code?: string | null): void {
  const clean = (code || '').trim();
  activeReferralCode = clean && REFERRAL_CODE_RE.test(clean) ? clean : null;
}

function appendRefToPath(path: string): string {
  if (!activeReferralCode) return path;
  if (/[?&]ref=/.test(path)) return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}ref=${encodeURIComponent(activeReferralCode)}`;
}

export function getActiveWeappSharePayload(): { title: string; path: string; imageUrl?: string } | null {
  if (!activeSharePayload) return null;
  const src: ShareSourceTag = activeSharePayload.source ?? 'page_default';
  trackShareOutbound(src, 'weapp_card');
  const payload: { title: string; path: string; imageUrl?: string } = {
    title: activeSharePayload.title,
    path: appendRefToPath(appendShareSourceToPath(activeSharePayload.path, src)),
  };
  if (activeSharePayload.imageUrl) {
    payload.imageUrl = activeSharePayload.imageUrl;
  }
  return payload;
}

export function buildDefaultWeappSharePayload(
  title: string,
  path = '/pages/index/index',
  source: ShareSourceTag = 'page_default'
): { title: string; path: string } {
  trackShareOutbound(source, 'weapp_card');
  return {
    title,
    path: appendRefToPath(appendShareSourceToPath(path, source)),
  };
}

export function getActiveWeappTimelineShare(
  defaultTitle: string,
  defaultSource: ShareSourceTag = 'page_default'
): { title: string; query?: string } {
  if (!activeSharePayload) {
    trackShareOutbound(defaultSource, 'weapp_timeline');
    const baseQuery = `src=${encodeURIComponent(defaultSource)}`;
    return {
      title: defaultTitle,
      query: activeReferralCode ? `${baseQuery}&ref=${encodeURIComponent(activeReferralCode)}` : baseQuery,
    };
  }
  const src: ShareSourceTag = activeSharePayload.source ?? defaultSource;
  trackShareOutbound(src, 'weapp_timeline');
  const fullPath = appendRefToPath(appendShareSourceToPath(activeSharePayload.path, src));
  const qIdx = fullPath.indexOf('?');
  const query = qIdx >= 0 ? fullPath.slice(qIdx + 1) : undefined;
  return query
    ? { title: activeSharePayload.title, query }
    : { title: activeSharePayload.title };
}
