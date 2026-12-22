import { useSyncExternalStore } from 'react';
import Taro from '@tarojs/taro';
import { fetchServerMeta, getStoredAccessToken, reportWeappSubscriptions } from './backendApi';
import { taroStorage } from './taroAdapter';

const PENDING_SUBS_KEY = 'xqx_pending_weapp_subs_v1';

interface PendingWeappSubscription {
  templateId: string;
  scene: WeappSubscribeScene;
}

function readPendingSubs(): PendingWeappSubscription[] {
  try {
    const raw = taroStorage.getItem(PENDING_SUBS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingWeappSubscription =>
        Boolean(item && typeof item.templateId === 'string' && typeof item.scene === 'string')
    );
  } catch {
    return [];
  }
}

function writePendingSubs(items: PendingWeappSubscription[]): void {
  try {
    if (items.length === 0) {
      taroStorage.removeItem(PENDING_SUBS_KEY);
    } else {
      taroStorage.setItem(PENDING_SUBS_KEY, JSON.stringify(items.slice(-20)));
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * 将未登录或弱网期间暂存的微信订阅授权补报到服务端（登录成功或网络恢复时自动调用）。
 */
const MAX_SUBSCRIBE_BATCH = 10;

export async function flushPendingWeappSubscriptions(): Promise<boolean> {
  if (process.env.TARO_ENV !== 'weapp' || !getStoredAccessToken()) return false;
  let pending = readPendingSubs();
  if (pending.length === 0) return false;
  let anyReported = false;
  while (pending.length > 0) {
    const batch = pending.slice(0, MAX_SUBSCRIBE_BATCH);
    const ok = await reportWeappSubscriptions(batch);
    if (!ok) {
      writePendingSubs(pending);
      return anyReported;
    }
    anyReported = true;
    pending = pending.slice(MAX_SUBSCRIBE_BATCH);
  }
  writePendingSubs([]);
  return true;
}

export type WeappSubscribeScene = 'daily_train' | 'challenge' | 'account';

const REMOTE_TMPLS_KEY = 'xqx_weapp_sub_tmpls_v1';
const SUB_STATE_KEY = 'xqx_weapp_sub_state_v1';
const PIGGYBACK_COOLDOWN_MS = 12 * 60 * 60 * 1000;

interface SceneSubState {
  lastAcceptedAt?: number;
  lastPiggybackAt?: number;
  acceptedCount?: number;
}

function readSceneSubState(): Partial<Record<WeappSubscribeScene, SceneSubState>> {
  try {
    const raw = taroStorage.getItem(SUB_STATE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSceneSubState(state: Partial<Record<WeappSubscribeScene, SceneSubState>>): void {
  try {
    taroStorage.setItem(SUB_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function markScenesAccepted(scenes: WeappSubscribeScene[]): void {
  if (scenes.length === 0) return;
  const now = Date.now();
  const state = readSceneSubState();
  for (const scene of scenes) {
    const prev = state[scene];
    const prevCount = typeof prev?.acceptedCount === 'number' && Number.isFinite(prev.acceptedCount)
      ? prev.acceptedCount
      : prev?.lastAcceptedAt
      ? 1
      : 0;
    state[scene] = { ...prev, lastAcceptedAt: now, acceptedCount: prevCount + 1 };
  }
  writeSceneSubState(state);
  notifySubscribeListeners();
}

const ENV_TEMPLATE_IDS: Record<WeappSubscribeScene, string> = {
  daily_train: (process.env.TARO_APP_WX_TMPL_DAILY_TRAIN || '').trim(),
  challenge: (process.env.TARO_APP_WX_TMPL_CHALLENGE || '').trim(),
  account: (process.env.TARO_APP_WX_TMPL_ACCOUNT || '').trim(),
};

interface RemoteTemplateCache {
  synced: boolean;
  ids: Record<WeappSubscribeScene, string>;
}

function readRemoteTemplates(): RemoteTemplateCache {
  try {
    const raw = taroStorage.getItem(REMOTE_TMPLS_KEY);
    if (!raw) {
      return { synced: false, ids: { daily_train: '', challenge: '', account: '' } };
    }
    const parsed = JSON.parse(raw) as Partial<Record<WeappSubscribeScene, unknown>>;
    return {
      synced: true,
      ids: {
        daily_train: typeof parsed.daily_train === 'string' ? parsed.daily_train.trim() : '',
        challenge: typeof parsed.challenge === 'string' ? parsed.challenge.trim() : '',
        account: typeof parsed.account === 'string' ? parsed.account.trim() : '',
      },
    };
  } catch {
    return { synced: false, ids: { daily_train: '', challenge: '', account: '' } };
  }
}

let remoteCache: RemoteTemplateCache = readRemoteTemplates();
let remoteCacheVersion = 0;
const templateListeners = new Set<() => void>();

function notifySubscribeListeners(): void {
  remoteCacheVersion += 1;
  templateListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeWeappTemplateConfig(listener: () => void): () => void {
  templateListeners.add(listener);
  return () => {
    templateListeners.delete(listener);
  };
}

export function applyRemoteWeappSubscribeTemplates(
  templates?: { dailyTrain?: string; challenge?: string; account?: string } | null
): void {
  const next: Record<WeappSubscribeScene, string> = {
    daily_train: (templates?.dailyTrain || '').trim(),
    challenge: (templates?.challenge || '').trim(),
    account: (templates?.account || '').trim(),
  };
  const hasAny = Boolean(next.daily_train || next.challenge || next.account);
  remoteCache = { synced: hasAny, ids: next };
  try {
    if (hasAny) {
      taroStorage.setItem(REMOTE_TMPLS_KEY, JSON.stringify(next));
    } else {
      taroStorage.removeItem(REMOTE_TMPLS_KEY);
    }
  } catch {
    // ignore storage errors
  }
  notifySubscribeListeners();
}

export async function syncWeappSubscribeTemplatesFromServer(): Promise<boolean> {
  if (process.env.TARO_ENV !== 'weapp') return false;
  const meta = await fetchServerMeta();
  if (!meta) return false;
  applyRemoteWeappSubscribeTemplates(meta.weappSubscribeTemplates);
  return true;
}

function resolveTemplateId(scene: WeappSubscribeScene): string {
  if (remoteCache.synced) {
    return remoteCache.ids[scene];
  }
  return ENV_TEMPLATE_IDS[scene];
}

const ALL_SCENES: WeappSubscribeScene[] = ['daily_train', 'challenge', 'account'];

export function getConfiguredWeappSubscribeScenes(): WeappSubscribeScene[] {
  return ALL_SCENES.filter((scene) => resolveTemplateId(scene).length > 0);
}

export function hasConfiguredWeappSubscribeTemplates(): boolean {
  return process.env.TARO_ENV === 'weapp' && getConfiguredWeappSubscribeScenes().length > 0;
}

export function isWeappSubscribeSceneConfigured(scene: WeappSubscribeScene): boolean {
  return process.env.TARO_ENV === 'weapp' && resolveTemplateId(scene).length > 0;
}

function getRemoteCacheVersion(): number {
  return remoteCacheVersion;
}

export function useHasConfiguredWeappSubscribeTemplates(): boolean {
  useSyncExternalStore(subscribeWeappTemplateConfig, getRemoteCacheVersion, getRemoteCacheVersion);
  return hasConfiguredWeappSubscribeTemplates();
}

export function useWeappSubscribeSceneConfigured(scene: WeappSubscribeScene): boolean {
  useSyncExternalStore(subscribeWeappTemplateConfig, getRemoteCacheVersion, getRemoteCacheVersion);
  return isWeappSubscribeSceneConfigured(scene);
}

export function hasAcceptedWeappSubscribe(scenes?: WeappSubscribeScene[]): boolean {
  if (process.env.TARO_ENV !== 'weapp') return false;
  const targetScenes =
    scenes && scenes.length > 0 ? scenes : getConfiguredWeappSubscribeScenes();
  if (targetScenes.length === 0) return false;
  const state = readSceneSubState();
  return targetScenes.some((scene) => Boolean(state[scene]?.lastAcceptedAt));
}

export function useHasAcceptedWeappSubscribe(scenes?: WeappSubscribeScene[]): boolean {
  useSyncExternalStore(subscribeWeappTemplateConfig, getRemoteCacheVersion, getRemoteCacheVersion);
  return hasAcceptedWeappSubscribe(scenes);
}

export function getAcceptedWeappSubscribeCount(scenes?: WeappSubscribeScene[]): number {
  if (process.env.TARO_ENV !== 'weapp') return 0;
  const targetScenes =
    scenes && scenes.length > 0 ? scenes : getConfiguredWeappSubscribeScenes();
  if (targetScenes.length === 0) return 0;
  const state = readSceneSubState();
  let total = 0;
  for (const scene of targetScenes) {
    const entry = state[scene];
    if (typeof entry?.acceptedCount === 'number' && Number.isFinite(entry.acceptedCount)) {
      total += entry.acceptedCount;
    } else if (entry?.lastAcceptedAt) {
      total += 1;
    }
  }
  return total;
}

export function useAcceptedWeappSubscribeCount(scenes?: WeappSubscribeScene[]): number {
  useSyncExternalStore(subscribeWeappTemplateConfig, getRemoteCacheVersion, getRemoteCacheVersion);
  return getAcceptedWeappSubscribeCount(scenes);
}

export interface WeappSubscribeResult {
  ok: boolean;
  acceptedScenes: WeappSubscribeScene[];
  message: string;
  addedCount?: number;
}

/**
 * 微信小程序一次性订阅消息授权（须在用户点击事件内触发）。
 * 同意后自动上报至服务端记录可下发次数；未配置模板 ID 时安全降级。
 */
export async function requestWeappSubscribe(
  scenes: WeappSubscribeScene[]
): Promise<WeappSubscribeResult> {
  if (process.env.TARO_ENV !== 'weapp' || typeof Taro.requestSubscribeMessage !== 'function') {
    return { ok: false, acceptedScenes: [], message: '当前环境不支持微信订阅消息' };
  }

  const pairs = scenes
    .map((scene) => ({ scene, templateId: resolveTemplateId(scene) }))
    .filter((item) => item.templateId.length > 0);
  if (pairs.length === 0) {
    return { ok: false, acceptedScenes: [], message: '暂未配置微信订阅消息模板' };
  }

  const tmplIds = Array.from(new Set(pairs.map((p) => p.templateId))).slice(0, 3);
  try {
    // Taro 类型定义误将 entityIds 标为必填；微信普通一次性订阅模板运行时仅传 tmplIds，避免真机报参数错
    const requestSub = Taro.requestSubscribeMessage as unknown as (opt: {
      tmplIds: string[];
    }) => Promise<Record<string, string>>;
    const res = await requestSub({ tmplIds });
    const accepted = pairs.filter((p) => res?.[p.templateId] === 'accept');
    if (accepted.length === 0) {
      const hasBanned = pairs.some((p) => res?.[p.templateId] === 'ban');
      return {
        ok: false,
        acceptedScenes: [],
        message: hasBanned
          ? '已在微信设置中关闭，请点右上角「··· → 设置 → 通知管理」开启'
          : '未开启，可随时点击重新订阅',
      };
    }
    markScenesAccepted(accepted.map((a) => a.scene));
    const loggedIn = Boolean(getStoredAccessToken());
    const reported = loggedIn ? await reportWeappSubscriptions(accepted) : false;
    if (!reported) {
      writePendingSubs([...readPendingSubs(), ...accepted]);
    }
    return {
      ok: true,
      acceptedScenes: accepted.map((a) => a.scene),
      addedCount: accepted.length,
      message: loggedIn
        ? `已补充 +${accepted.length} 次通知授权`
        : `已记录 +${accepted.length} 次授权，登录后生效`,
    };
  } catch {
    return {
      ok: false,
      acceptedScenes: [],
      message: '订阅授权未完成，请稍后重试',
    };
  }
}

/**
 * 无感蓄水订阅：仅对曾主动开启过该场景提醒的用户生效（12 小时冷却），
 * 须在常规按钮的同步点击事件内调用（不阻塞主流程）。若用户此前勾选了
 * 微信「总是保持以上选择」，本次调用将零弹窗静默累加服务端可下发配额。
 */
export function tryPiggybackWeappSubscribe(scene: WeappSubscribeScene): void {
  if (process.env.TARO_ENV !== 'weapp' || typeof Taro.requestSubscribeMessage !== 'function') {
    return;
  }
  const templateId = resolveTemplateId(scene);
  if (!templateId) return;

  const state = readSceneSubState();
  const entry = state[scene];
  if (!entry?.lastAcceptedAt) return;
  const now = Date.now();
  if (entry.lastPiggybackAt && now - entry.lastPiggybackAt < PIGGYBACK_COOLDOWN_MS) {
    return;
  }
  state[scene] = { ...entry, lastPiggybackAt: now };
  writeSceneSubState(state);

  const requestSub = Taro.requestSubscribeMessage as unknown as (opt: {
    tmplIds: string[];
  }) => Promise<Record<string, string>>;
  void requestSub({ tmplIds: [templateId] })
    .then(async (res) => {
      if (res?.[templateId] !== 'accept') return;
      const accepted = [{ scene, templateId }];
      markScenesAccepted([scene]);
      const loggedIn = Boolean(getStoredAccessToken());
      const reported = loggedIn ? await reportWeappSubscriptions(accepted) : false;
      if (!reported) {
        writePendingSubs([...readPendingSubs(), ...accepted]);
      }
    })
    .catch(() => {
      // ignore silent piggyback errors
    });
}
