import {
  BillingChannel,
  BillingOrderDto,
  BillingSkusResponse,
  MarkPaidResponse,
} from '@xiangqix/core';
import { httpRequestCrossPlatform } from '../taroAdapter';
import { authorizedJson, buildCloudUrl, parseProblemMessage } from './client';
import { fetchRemoteEntitlements } from './auth';

export function buildBillingQrImageUrl(channel: BillingChannel): string {
  return buildCloudUrl(`/v1/billing/qrcode/${channel}`);
}

export interface BillingCatalogPlanFeatures {
  maxGames?: number;
  maxDevices?: number;
  snapshotDays?: number;
  syncReview?: boolean;
  cloudBookChannel?: string;
  aiCoachDaily?: number;
  aiOcrDaily?: number;
  linkAutoPlay?: boolean;
  liveBroadcast?: boolean;
}

export interface BillingCatalogPlanDto {
  code: string;
  name?: string;
  features?: BillingCatalogPlanFeatures;
}

export interface BillingCatalogResponse extends BillingSkusResponse {
  plans?: BillingCatalogPlanDto[];
}

export async function fetchBillingSkus(): Promise<BillingSkusResponse> {
  const res = await httpRequestCrossPlatform<BillingSkusResponse>({
    url: buildCloudUrl('/v1/billing/skus'),
    method: 'GET',
  });
  if (!res.ok) {
    throw new Error(parseProblemMessage(res.status, res.data, '获取会员方案失败'));
  }
  return res.data;
}

export async function fetchBillingCatalog(): Promise<BillingCatalogResponse> {
  try {
    const res = await httpRequestCrossPlatform<BillingCatalogResponse>({
      url: buildCloudUrl('/v1/billing/catalog'),
      method: 'GET',
    });
    if (res.ok && res.data && Array.isArray(res.data.skus)) {
      return res.data;
    }
  } catch {
    // 兼容旧版服务端，自动回退 /v1/billing/skus
  }
  const fallback = await fetchBillingSkus();
  return { ...fallback, plans: [] };
}

export async function createBillingOrder(
  skuCode: string,
  channel: BillingChannel,
  returnUrl?: string
): Promise<BillingOrderDto> {
  return await authorizedJson<BillingOrderDto>({
    path: '/v1/billing/orders',
    method: 'POST',
    data: { skuCode, channel, ...(returnUrl ? { returnUrl } : {}) },
    fallbackError: '创建续费订单失败',
  });
}

export async function markBillingOrderPaid(orderId: string): Promise<MarkPaidResponse> {
  return await authorizedJson<MarkPaidResponse>({
    path: `/v1/billing/orders/${encodeURIComponent(orderId)}/mark-paid`,
    method: 'POST',
    fallbackError: '发送核销提醒失败',
  });
}

export async function fetchBillingOrderStatus(orderId: string): Promise<BillingOrderDto> {
  const order = await authorizedJson<BillingOrderDto>({
    path: `/v1/billing/orders/${encodeURIComponent(orderId)}`,
    method: 'GET',
    fallbackError: '查询订单状态失败',
  });
  if (order.status === 'paid') {
    await fetchRemoteEntitlements().catch(() => null);
  }
  return order;
}
