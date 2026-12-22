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

let activeSharePayload: ActiveWeappSharePayload | null = null;

export function setActiveWeappSharePayload(payload: ActiveWeappSharePayload | null): void {
  activeSharePayload = payload;
}

export function getActiveWeappSharePayload(): { title: string; path: string; imageUrl?: string } | null {
  if (!activeSharePayload) return null;
  const src: ShareSourceTag = activeSharePayload.source ?? 'page_default';
  trackShareOutbound(src, 'weapp_card');
  const payload: { title: string; path: string; imageUrl?: string } = {
    title: activeSharePayload.title,
    path: appendShareSourceToPath(activeSharePayload.path, src),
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
    path: appendShareSourceToPath(path, source),
  };
}

export function getActiveWeappTimelineShare(
  defaultTitle: string,
  defaultSource: ShareSourceTag = 'page_default'
): { title: string; query?: string } {
  if (!activeSharePayload) {
    trackShareOutbound(defaultSource, 'weapp_timeline');
    return { title: defaultTitle, query: `src=${encodeURIComponent(defaultSource)}` };
  }
  const src: ShareSourceTag = activeSharePayload.source ?? defaultSource;
  trackShareOutbound(src, 'weapp_timeline');
  const fullPath = appendShareSourceToPath(activeSharePayload.path, src);
  const qIdx = fullPath.indexOf('?');
  const query = qIdx >= 0 ? fullPath.slice(qIdx + 1) : undefined;
  return query
    ? { title: activeSharePayload.title, query }
    : { title: activeSharePayload.title };
}
