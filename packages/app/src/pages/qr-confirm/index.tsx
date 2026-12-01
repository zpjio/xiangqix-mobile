import React, { useEffect, useState } from 'react';
import Taro, { useLoad } from '@tarojs/taro';
import { Text, View } from '@tarojs/components';
import type { QrTicketPreviewResponse } from '@xiangqix/core';
import {
  confirmQrLoginTicket,
  getStoredAccessToken,
  previewQrLoginTicket,
} from '@/adapters/backendApi';

function normalizeTicketId(rawScene?: string, rawTicket?: string): string {
  const raw = decodeURIComponent((rawScene || rawTicket || '').trim());
  const clean = raw.startsWith('qr:') ? raw.slice(3) : raw;
  if (/^[0-9a-fA-F]{32}$/.test(clean)) {
    return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(
      16,
      20
    )}-${clean.slice(20, 32)}`.toLowerCase();
  }
  return clean;
}

function platformText(platform: string): string {
  switch (platform) {
    case 'desktop-mac':
      return 'macOS 桌面端';
    case 'desktop-win':
      return 'Windows 桌面端';
    case 'desktop-linux':
      return 'Linux 桌面端';
    case 'h5':
      return '浏览器网页端';
    default:
      return platform;
  }
}

// QR tickets are short-lived (2 min) and single-use. The raw backend error
// ([qr_ticket_not_found] ...) is confusing on mobile — map it to an actionable hint.
function friendlyQrError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const code = raw.match(/^\[([^\]]+)\]/)?.[1];
  switch (code) {
    case 'qr_ticket_not_found':
    case 'qr_ticket_expired':
      return '二维码已过期（有效期约 2 分钟）。请回到电脑端点击「刷新二维码」后重新扫码。';
    case 'qr_ticket_already_consumed':
      return '该二维码已被使用。如非本人操作，请回到电脑端重新生成二维码。';
    case 'device_limit':
      return '当前账号登录设备数量已达上限（免费版 3 台 / Pro 会员 5 台）。请先在「个人中心 → 多端同步」中下线一台闲置设备后再扫码登录。';
    default:
      return raw || '加载登录信息失败，请稍后重试';
  }
}

export default function QrConfirmPage() {
  const [ticketId, setTicketId] = useState('');
  const [preview, setPreview] = useState<QrTicketPreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  useLoad((params) => {
    const id = normalizeTicketId(params?.scene, params?.ticketId || params?.id);
    setTicketId(id);
  });

  useEffect(() => {
    const instParams = Taro.getCurrentInstance().router?.params;
    if (!ticketId && instParams) {
      const id = normalizeTicketId(instParams.scene, instParams.ticketId || instParams.id);
      if (id) setTicketId(id);
    }
  }, [ticketId]);

  useEffect(() => {
    if (!ticketId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setErrorText(null);
    void previewQrLoginTicket(ticketId)
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch((err) => {
        if (!cancelled) setErrorText(friendlyQrError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ticketId]);

  const handleDecision = async (approve: boolean) => {
    if (!ticketId || submitting) return;
    setSubmitting(true);
    setErrorText(null);
    try {
      let weappCode: string | undefined;
      if (approve && !getStoredAccessToken()) {
        try {
          const wxRes = await Taro.login();
          if (wxRes?.code) weappCode = wxRes.code;
        } catch {
          // fallback: let server evaluate Bearer token if present
        }
      }
      await confirmQrLoginTicket(ticketId, approve, weappCode);
      setDoneMessage(approve ? '已确认授权桌面端登录，请在电脑上查看同步状态' : '已取消本次扫码登录');
    } catch (err) {
      setErrorText(friendlyQrError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoHome = () => {
    Taro.reLaunch({ url: '/pages/index/index' }).catch(() => {
      Taro.navigateBack().catch(() => {});
    });
  };

  return (
    <View className="min-h-screen px-5 py-8 flex flex-col justify-between bg-[#F3EEDF] text-[#2D2821]">
      <View className="mt-6 rounded-2xl border border-[#D4CBB8] bg-[#FAF6EE] p-5 shadow-xs">
        <Text className="block text-lg font-bold mb-1">象棋X · 跨端扫码登录</Text>
        <Text className="block text-xs text-[#6B6257] mb-4">
          确认后桌面端将与您当前账号同步自存棋谱、专题夹与错题复习记录
        </Text>

        {!ticketId && !loading && (
          <Text className="block text-sm text-[#A62E28] py-4">
            未检测到有效扫码参数，请回到电脑端重新生成二维码
          </Text>
        )}

        {loading && <Text className="block text-sm text-[#6B6257] py-4">正在校验扫码信息…</Text>}

        {errorText && (
          <View className="p-3 rounded-xl bg-[#A62E28]/10 text-[#A62E28] text-xs mb-3">
            <Text>{errorText}</Text>
          </View>
        )}

        {doneMessage ? (
          <View className="py-4 space-y-4">
            <View className="p-3 rounded-xl bg-[#2B6E4F]/12 text-[#2B6E4F] text-sm font-medium">
              <Text>{doneMessage}</Text>
            </View>
            <View
              onClick={handleGoHome}
              className="w-full py-3 rounded-xl bg-[#A62E28] text-[#FAF6EE] text-center text-sm font-semibold"
            >
              <Text>返回象棋X 首页</Text>
            </View>
          </View>
        ) : (
          preview &&
          !loading && (
            <View className="space-y-4">
              <View className="p-3.5 rounded-xl bg-[#EFE9DA] border border-[#D4CBB8] space-y-1">
                <Text className="block text-xs text-[#6B6257]">请求登录设备</Text>
                <Text className="block text-sm font-semibold">{preview.deviceName}</Text>
                <Text className="block text-xs text-[#6B6257]">
                  {platformText(preview.platform)} · 版本 v{preview.appVersion}
                </Text>
              </View>

              <View className="space-y-2.5 pt-2">
                <View
                  onClick={() => {
                    if (!submitting) void handleDecision(true);
                  }}
                  className="w-full py-3 rounded-xl bg-[#A62E28] text-[#FAF6EE] text-center text-sm font-semibold"
                >
                  <Text>{submitting ? '处理中…' : '确认登录电脑端'}</Text>
                </View>
                <View
                  onClick={() => {
                    if (!submitting) void handleDecision(false);
                  }}
                  className="w-full py-3 rounded-xl border border-[#C6BBA5] bg-[#FAF6EE] text-[#5C5449] text-center text-sm"
                >
                  <Text>取消</Text>
                </View>
              </View>
            </View>
          )
        )}
      </View>

      <Text className="text-center text-[11px] text-[#8B8174]">
        如非本人操作，请直接点击取消并妥善保管账号
      </Text>
    </View>
  );
}
