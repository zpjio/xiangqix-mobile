import Taro from '@tarojs/taro';
import { getCloudApiBase } from './api/client';

export type ShareSourceTag =
  | 'duel_card'
  | 'mystery_card'
  | 'endgame_share'
  | 'battle_report'
  | 'mbti_card'
  | 'quick_assessment'
  | 'micro_practice'
  | 'desktop_share'
  | 'page_default'
  | 'unknown';

export type ShareChannelTag = 'weapp_card' | 'weapp_timeline' | 'poster' | 'inbound';

export interface ShareFunnelEvent {
  direction: 'outbound' | 'inbound';
  src: ShareSourceTag;
  channel: ShareChannelTag;
  scene?: number;
  at: number;
}

export interface ShareFunnelSnapshot {
  outbound: Partial<Record<ShareSourceTag, number>>;
  inbound: Partial<Record<ShareSourceTag, number>>;
  lastOutboundAt?: number;
  lastInboundAt?: number;
  recentEvents: ShareFunnelEvent[];
}

const STORAGE_KEY = 'xq_share_funnel_v1';
const MAX_RECENT_EVENTS = 24;
const VALID_SOURCES = new Set<ShareSourceTag>([
  'duel_card',
  'mystery_card',
  'endgame_share',
  'battle_report',
  'mbti_card',
  'quick_assessment',
  'micro_practice',
  'desktop_share',
  'page_default',
  'unknown',
]);

let lastInboundKey = '';
let lastInboundTs = 0;

function normalizeSourceTag(raw?: string | null): ShareSourceTag | null {
  const val = String(raw || '').trim() as ShareSourceTag;
  if (!val) return null;
  return VALID_SOURCES.has(val) ? val : null;
}

function readSnapshot(): ShareFunnelSnapshot {
  const fallback: ShareFunnelSnapshot = { outbound: {}, inbound: {}, recentEvents: [] };
  try {
    let raw: unknown = null;
    if (process.env.TARO_ENV === 'weapp' && typeof Taro.getStorageSync === 'function') {
      raw = Taro.getStorageSync(STORAGE_KEY);
    } else if (typeof window !== 'undefined' && window.localStorage) {
      raw = window.localStorage.getItem(STORAGE_KEY);
    }
    if (!raw) return fallback;
    const parsed = typeof raw === 'string' ? (JSON.parse(raw) as Partial<ShareFunnelSnapshot>) : (raw as Partial<ShareFunnelSnapshot>);
    return {
      outbound: parsed.outbound && typeof parsed.outbound === 'object' ? { ...parsed.outbound } : {},
      inbound: parsed.inbound && typeof parsed.inbound === 'object' ? { ...parsed.inbound } : {},
      lastOutboundAt: typeof parsed.lastOutboundAt === 'number' ? parsed.lastOutboundAt : undefined,
      lastInboundAt: typeof parsed.lastInboundAt === 'number' ? parsed.lastInboundAt : undefined,
      recentEvents: Array.isArray(parsed.recentEvents) ? parsed.recentEvents.slice(-MAX_RECENT_EVENTS) : [],
    };
  } catch {
    return fallback;
  }
}

function writeSnapshot(snapshot: ShareFunnelSnapshot): void {
  try {
    const serialized = JSON.stringify(snapshot);
    if (process.env.TARO_ENV === 'weapp' && typeof Taro.setStorageSync === 'function') {
      Taro.setStorageSync(STORAGE_KEY, serialized);
    } else if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, serialized);
    }
  } catch {
    // 静默忽略存储异常，不干扰分享主流程
  }
}

function reportToWechatAnalytics(event: ShareFunnelEvent): void {
  if (process.env.TARO_ENV !== 'weapp') return;
  try {
    const wxGlobal = (globalThis as unknown as {
      wx?: { reportEvent?: (eventId: string, data: Record<string, string | number>) => void };
    }).wx;
    if (typeof wxGlobal?.reportEvent === 'function') {
      wxGlobal.reportEvent('xqx_share_funnel', {
        direction: event.direction,
        src: event.src,
        channel: event.channel,
        scene: typeof event.scene === 'number' ? event.scene : 0,
      });
    }
  } catch {
    // 微信基础库未配置自定义事件时静默降级
  }
}

function reportToCloudAnalytics(event: ShareFunnelEvent): void {
  const apiBase = getCloudApiBase().replace(/\/$/, '');
  if (!apiBase) return;
  const endpoint = `${apiBase}/v1/analytics/share-event`;
  const payload = {
    direction: event.direction,
    src: event.src,
    channel: event.channel,
    scene: typeof event.scene === 'number' ? event.scene : 0,
    platform: process.env.TARO_ENV === 'weapp' ? 'weapp' : 'h5',
    at: event.at,
  };
  try {
    if (process.env.TARO_ENV === 'weapp' && typeof Taro.request === 'function') {
      void Taro.request({
        url: endpoint,
        method: 'POST',
        data: payload,
        timeout: 3000,
      }).catch(() => {});
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      navigator.sendBeacon(endpoint, blob);
      return;
    }
    if (typeof fetch === 'function') {
      void fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    // 静默忽略网络或未上线接口异常，不干扰分享与回流主流程
  }
}

/** 为小程序分享路径统一追加 src 来源标记，便于统计不同入口的回流打开量 */
export function appendShareSourceToPath(path: string, source: ShareSourceTag): string {
  const trimmed = (path || '/pages/index/index').trim();
  if (!source || /(?:[?&])src=/.test(trimmed)) return trimmed;
  const sep = trimmed.includes('?') ? '&' : '?';
  return `${trimmed}${sep}src=${encodeURIComponent(source)}`;
}

/** 记录一次对外分享触发（微信转发卡片 / 朋友圈 / 海报导出） */
export function trackShareOutbound(source: ShareSourceTag, channel: 'weapp_card' | 'weapp_timeline' | 'poster'): void {
  const now = Date.now();
  const snap = readSnapshot();
  snap.outbound[source] = (snap.outbound[source] ?? 0) + 1;
  snap.lastOutboundAt = now;
  const evt: ShareFunnelEvent = { direction: 'outbound', src: source, channel, at: now };
  snap.recentEvents = [...snap.recentEvents, evt].slice(-MAX_RECENT_EVENTS);
  writeSnapshot(snap);
  reportToWechatAnalytics(evt);
  reportToCloudAnalytics(evt);
}

/** 记录一次分享回流打开（自动去重冷启动 useLaunch + 首页 useLoad 重复触发） */
export function trackShareInbound(
  query: Record<string, string | undefined> | undefined | null,
  launchScene?: number
): ShareSourceTag | null {
  if (!query) return null;
  const explicit = normalizeSourceTag(query.src ? decodeURIComponent(query.src) : '');
  const rawScene = query.scene ? decodeURIComponent(query.scene).trim() : '';
  const hasToken = Boolean(query.xqx || query.share || query.q);

  let resolved: ShareSourceTag | null = explicit;
  if (!resolved) {
    if (query.mbti) {
      resolved = 'mbti_card';
    } else if (query.assess_elo || query.assess) {
      resolved = 'quick_assessment';
    } else if (rawScene.startsWith('s_') && rawScene.length > 2) {
      resolved = 'battle_report';
    } else if (hasToken) {
      resolved = 'duel_card';
    }
  }
  if (!resolved) return null;

  const dedupeKey = `${resolved}|${rawScene}|${query.mbti || query.assess_elo || query.xqx || query.share || query.q || ''}`;
  const now = Date.now();
  if (dedupeKey === lastInboundKey && now - lastInboundTs < 3000) {
    return resolved;
  }
  lastInboundKey = dedupeKey;
  lastInboundTs = now;

  const snap = readSnapshot();
  snap.inbound[resolved] = (snap.inbound[resolved] ?? 0) + 1;
  snap.lastInboundAt = now;
  const evt: ShareFunnelEvent = {
    direction: 'inbound',
    src: resolved,
    channel: 'inbound',
    scene: launchScene,
    at: now,
  };
  snap.recentEvents = [...snap.recentEvents, evt].slice(-MAX_RECENT_EVENTS);
  writeSnapshot(snap);
  reportToWechatAnalytics(evt);
  reportToCloudAnalytics(evt);
  return resolved;
}

export function getShareFunnelSummary(): ShareFunnelSnapshot {
  return readSnapshot();
}
