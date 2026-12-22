import {
  Camp,
  CloudContentPackListDto,
} from '@xiangqix/core';
import type { ProRepertoireTree } from '@xiangqix/core/data/proRepertoires';
import { httpRequestCrossPlatform } from '../taroAdapter';
import {
  buildCloudUrl,
  getCloudApiBase,
  getStoredAccessToken,
  optionalAuthGetJson,
  tryRefreshTokens,
} from './client';

export interface VisionBoardToFenResult {
  ok: boolean;
  code?: string;
  fen?: string;
  activeTurn?: Camp;
  wasFlipped?: boolean;
  title?: string;
  summary?: string;
  message?: string;
}

export async function recognizeBoardImageToFen(imageDataUrl: string): Promise<VisionBoardToFenResult> {
  let token = getStoredAccessToken();
  if (!token) {
    token = await tryRefreshTokens();
  }
  if (!token) {
    return {
      ok: false,
      code: 'auth_required',
      message: '请先登录云端账号后使用拍照识谱',
    };
  }

  const exec = (bearer: string) =>
    httpRequestCrossPlatform<VisionBoardToFenResult & { detail?: string }>({
      url: buildCloudUrl('/v1/vision/board-to-fen'),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      data: { imageDataUrl },
      timeoutMs: 35000,
    });

  try {
    let res = await exec(token);
    if (res.status === 401) {
      const nextToken = await tryRefreshTokens();
      if (!nextToken) {
        return {
          ok: false,
          code: 'auth_required',
          message: '登录状态已失效，请重新登录后使用拍照识谱',
        };
      }
      res = await exec(nextToken);
    }

    if (res.status === 401) {
      return {
        ok: false,
        code: 'auth_required',
        message: '登录状态已失效，请重新登录后使用拍照识谱',
      };
    }

    if (res.status === 429 || res.data?.code === 'quota_exceeded') {
      return {
        ok: false,
        code: 'quota_exceeded',
        message:
          res.data?.detail ||
          res.data?.message ||
          '今日免费识谱次数已用完，明日自动重置，或可在桌面/网页端升级 Pro 解锁更高额度',
      };
    }

    if (!res.ok || !res.data?.ok) {
      const serverMsg = res.data?.detail || res.data?.message;
      const fallbackMsg =
        res.status === 503
          ? '拍照识谱服务暂未启用，请稍后再试或使用手动摆局'
          : res.status === 504
            ? '识谱模型响应超时，请稍后重试或裁剪棋盘区域后上传'
            : res.status === 502
              ? '识谱服务暂时繁忙，请稍后重试'
              : `识谱请求未通过（状态码 ${res.status}）`;
      return {
        ok: false,
        code: res.data?.code,
        message: serverMsg || fallbackMsg,
      };
    }
    return res.data;
  } catch {
    return {
      ok: false,
      message: '当前处于离线或网络较慢环境，无法连接识谱服务，请检查网络或使用纯摆局手动摆盘',
    };
  }
}

export async function fetchCloudContentPacks(): Promise<CloudContentPackListDto> {
  return await optionalAuthGetJson<CloudContentPackListDto>(
    '/v1/content/packs',
    '获取云端精选谱包目录失败'
  );
}

export async function fetchCloudLibraryCatalog(
  fallbackTrees: ProRepertoireTree[] = []
): Promise<{
  items: ProRepertoireTree[];
  fromCloud: boolean;
}> {
  try {
    const packs = await fetchCloudContentPacks();
    if (packs.packs?.length) {
      return { items: fallbackTrees, fromCloud: true };
    }
  } catch {
    // Offline or unsigned catalog falls back to the caller-supplied built-in trees.
  }
  return { items: fallbackTrees, fromCloud: false };
}

export interface ShareSnapshotCreateResult {
  code: string;
  scene: string;
  wxacodeDataUrl?: string | null;
}

export function buildShareLandingUrl(code: string): string {
  const clean = code.trim();
  return `${getCloudApiBase()}/s/${encodeURIComponent(clean)}`;
}

export async function createShareSnapshot(
  token: string,
  withWxacode = false
): Promise<ShareSnapshotCreateResult | null> {
  const trimmed = token.trim();
  if (!trimmed) return null;
  try {
    const res = await httpRequestCrossPlatform<ShareSnapshotCreateResult>({
      url: `${getCloudApiBase()}/v1/share/snapshots`,
      method: 'POST',
      data: { token: trimmed, withWxacode },
      timeoutMs: withWxacode ? 8000 : 4500,
    });
    if (res.status >= 200 && res.status < 300 && res.data?.code) {
      return res.data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchShareSnapshot(code: string): Promise<string | null> {
  const clean = code.trim();
  if (!clean) return null;
  try {
    const res = await httpRequestCrossPlatform<{ code: string; token: string }>({
      url: `${getCloudApiBase()}/v1/share/snapshots/${encodeURIComponent(clean)}`,
      method: 'GET',
      timeoutMs: 5000,
    });
    if (res.status >= 200 && res.status < 300 && typeof res.data?.token === 'string') {
      return res.data.token;
    }
    return null;
  } catch {
    return null;
  }
}

export type CloudTrainingPuzzleKind = 'tactic' | 'endgame' | 'blindfold' | 'anti_trap' | 'daily';

export interface CloudTrainingPuzzleDto {
  itemKey: string;
  kind: CloudTrainingPuzzleKind;
  title: string;
  category: string;
  categoryLabel: string;
  fen: string;
  solutionIccs: string[];
  meta: Record<string, unknown>;
  accessTier?: 'free' | 'pro';
  packTag?: string;
  minClientVersion?: string;
  sortOrder: number;
  isActive: boolean;
  version: number;
}

export interface CloudTrainingCatalogResponse {
  version: number;
  items: CloudTrainingPuzzleDto[];
}

export async function fetchCloudTrainingPuzzles(params?: {
  kind?: CloudTrainingPuzzleKind;
  sinceVersion?: number;
  clientVersion?: string;
}): Promise<CloudTrainingCatalogResponse | null> {
  const qs: string[] = [];
  if (params?.kind) qs.push(`kind=${encodeURIComponent(params.kind)}`);
  if (typeof params?.sinceVersion === 'number' && params.sinceVersion > 0) {
    qs.push(`sinceVersion=${encodeURIComponent(String(params.sinceVersion))}`);
  }
  if (params?.clientVersion) {
    qs.push(`clientVersion=${encodeURIComponent(params.clientVersion)}`);
  }
  const suffix = qs.length > 0 ? `?${qs.join('&')}` : '';
  try {
    const res = await httpRequestCrossPlatform<CloudTrainingCatalogResponse>({
      url: `${getCloudApiBase()}/v1/content/training-puzzles${suffix}`,
      method: 'GET',
      timeoutMs: 5000,
    });
    if (res.status >= 200 && res.status < 300 && res.data && Array.isArray(res.data.items)) {
      return res.data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchCloudContentPackGames(packKey: string): Promise<Record<string, unknown> | null> {
  const clean = packKey.trim();
  if (!clean) return null;
  try {
    return await optionalAuthGetJson<Record<string, unknown>>(
      `/v1/content/packs/${encodeURIComponent(clean)}/games`,
      '获取云端精选谱包对局失败'
    );
  } catch {
    return null;
  }
}
