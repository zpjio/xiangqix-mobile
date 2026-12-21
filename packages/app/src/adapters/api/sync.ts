import {
  DEFAULT_PULL_LIMIT,
  EntityType,
  Mutation,
  PullMode,
  PullResponse,
  PushResponse,
  SyncRecord,
  TokenPair,
} from '@xiangqix/core';
import { httpRequestCrossPlatform } from '../taroAdapter';
import {
  authorizedJson,
  buildCloudUrl,
  getLogoutHandoffTokens,
  getOrCreateCloudDeviceId,
  isWeappEnv,
  updateLogoutHandoffTokens,
} from './client';

export async function pushSyncMutations(mutations: Mutation[]): Promise<PushResponse> {
  return await authorizedJson<PushResponse>({
    path: '/v1/sync/push',
    method: 'POST',
    data: {
      deviceId: getOrCreateCloudDeviceId(),
      mutations,
    },
    fallbackError: '上传云同步变更失败',
  });
}

export async function pullSyncRecords(
  cursor: number,
  limit = DEFAULT_PULL_LIMIT,
  mode?: PullMode
): Promise<PullResponse> {
  const effectiveMode: PullMode = mode ?? (isWeappEnv() ? 'summary' : 'full');
  return await authorizedJson<PullResponse>({
    path: `/v1/sync/pull?cursor=${encodeURIComponent(String(cursor))}&limit=${encodeURIComponent(
      String(limit)
    )}&mode=${effectiveMode}`,
    method: 'GET',
    fallbackError: '拉取云端增量数据失败',
  });
}

export async function fetchSyncRecord(
  entityType: EntityType,
  entityId: string
): Promise<SyncRecord> {
  return await authorizedJson<SyncRecord>({
    path: `/v1/sync/records/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`,
    method: 'GET',
    fallbackError: '按需拉取完整棋谱失败',
  });
}

/** 退出登录前使用已快照的 Bearer Token 做一次尽力补推（若 401 过期则凭 refreshToken 换新重试并接力给后续登出请求） */
export async function pushSyncMutationsWithToken(
  mutations: Mutation[],
  accessToken: string,
  refreshToken?: string | null
): Promise<void> {
  if (!mutations.length || !accessToken) return;
  const deviceId = getOrCreateCloudDeviceId();
  const sendPush = (bearer: string) =>
    httpRequestCrossPlatform({
      url: buildCloudUrl('/v1/sync/push'),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      data: {
        deviceId,
        mutations,
      },
    });

  const res = await sendPush(accessToken);
  if (res.status === 401) {
    const rt = refreshToken ?? getLogoutHandoffTokens(accessToken)?.refreshToken ?? null;
    if (!rt) return;
    const refRes = await httpRequestCrossPlatform<TokenPair>({
      url: buildCloudUrl('/v1/auth/refresh'),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      data: {
        refreshToken: rt,
        deviceId,
      },
    });
    if (refRes.ok && refRes.data?.accessToken) {
      const nextAccess = refRes.data.accessToken;
      const nextRefresh = refRes.data.refreshToken || rt;
      updateLogoutHandoffTokens(accessToken, {
        accessToken: nextAccess,
        refreshToken: nextRefresh,
      });
      await sendPush(nextAccess);
    }
  }
}
