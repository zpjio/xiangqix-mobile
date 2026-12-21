import {
  DEFAULT_PULL_LIMIT,
  EntityType,
  Mutation,
  PullMode,
  PullResponse,
  PushResponse,
  SyncRecord,
} from '@xiangqix/core';
import { httpRequestCrossPlatform } from '../taroAdapter';
import { authorizedJson, buildCloudUrl, getOrCreateCloudDeviceId, isWeappEnv } from './client';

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

/** 退出登录前使用已快照的 Bearer Token 做一次尽力补推（不依赖本地尚未清理的存储态） */
export async function pushSyncMutationsWithToken(
  mutations: Mutation[],
  accessToken: string
): Promise<void> {
  if (!mutations.length || !accessToken) return;
  await httpRequestCrossPlatform({
    url: buildCloudUrl('/v1/sync/push'),
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    data: {
      deviceId: getOrCreateCloudDeviceId(),
      mutations,
    },
  });
}
