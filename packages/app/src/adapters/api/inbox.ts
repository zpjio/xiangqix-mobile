import {
  InboxListResponse,
  MessageSource,
  UnreadCountResponse,
} from '@xiangqix/core';
import { authorizedJson, getClientPlatform, isWeappEnv } from './client';

function resolveInboxPlatformQuery(): 'weapp' | 'h5' {
  return isWeappEnv() ? 'weapp' : 'h5';
}

export async function fetchInboxMessages(limit = 40): Promise<InboxListResponse> {
  const platform = resolveInboxPlatformQuery();
  return await authorizedJson<InboxListResponse>({
    path: `/v1/messages?platform=${platform}&limit=${limit}`,
    method: 'GET',
    fallbackError: '加载站内信失败',
  });
}

export async function fetchInboxUnreadCount(): Promise<UnreadCountResponse> {
  const platform = resolveInboxPlatformQuery();
  return await authorizedJson<UnreadCountResponse>({
    path: `/v1/messages/unread-count?platform=${platform}`,
    method: 'GET',
    fallbackError: '获取未读消息数失败',
  });
}

export async function markInboxMessagesRead(params: {
  all?: boolean;
  items?: { id: string; source: MessageSource }[];
}): Promise<UnreadCountResponse> {
  const platform = resolveInboxPlatformQuery();
  return await authorizedJson<UnreadCountResponse>({
    path: `/v1/messages/read?platform=${platform}`,
    method: 'POST',
    data: {
      all: Boolean(params.all),
      items: params.items ?? [],
    },
    fallbackError: '标记已读失败',
  });
}

export interface DesktopHandoffApiRequest {
  title: string;
  pgn: string;
  currentPly?: number;
  flipped?: boolean;
  totalMoves?: number;
  branchCount?: number;
  annotationCount?: number;
}

export async function sendDesktopHandoff(
  payload: DesktopHandoffApiRequest
): Promise<{ ok: boolean; messageId: string }> {
  return await authorizedJson<{ ok: boolean; messageId: string }>({
    path: '/v1/messages/handoff',
    method: 'POST',
    data: payload,
    fallbackError: '发送到桌面端失败，请稍后重试',
  });
}

export async function reportWeappSubscriptions(
  subscriptions: Array<{ templateId: string; scene: string }>
): Promise<boolean> {
  if (subscriptions.length === 0) return false;
  try {
    await authorizedJson<{ ok?: boolean }>({
      path: '/v1/messages/subscribe',
      method: 'POST',
      data: {
        platform: getClientPlatform(),
        subscriptions,
      },
      fallbackError: '上报订阅消息状态失败',
    });
    return true;
  } catch {
    return false;
  }
}

export async function deleteInboxMessage(
  source: MessageSource,
  id: string
): Promise<void> {
  await authorizedJson<void>({
    path: `/v1/messages/${source}/${encodeURIComponent(id)}`,
    method: 'DELETE',
    fallbackError: '删除消息失败',
  });
}
