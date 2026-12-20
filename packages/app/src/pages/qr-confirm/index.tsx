import React, { useEffect, useState } from 'react';
import Taro, { useLoad } from '@tarojs/taro';
import { Text, View } from '@tarojs/components';
import type { QrTicketPreviewResponse } from '@xiangqix/core';
import {
  confirmQrLoginTicket,
  getStoredAccessToken,
  previewQrLoginTicket,
} from '@/adapters/backendApi';
import { getTaroSystemSafeInsets } from '@/adapters/taroAdapter';
import { useAppStoreSelector } from '@/store/appStore';
import { getAppearanceClassName } from '@/styles/appearance';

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
  const appearance = useAppStoreSelector((s) => ({
    theme: s.prefs.theme,
    suite: s.prefs.boardThemeId || s.prefs.themeId,
  }));
  const insets = getTaroSystemSafeInsets();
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

  const showFallbackHome = !loading && !doneMessage && !preview && (!ticketId || Boolean(errorText));

  return (
    <View
      className={`xq-root ${getAppearanceClassName(appearance.theme, appearance.suite)} min-h-dvh xq-canvas px-5 flex flex-col justify-between`}
      style={{
        ['--xq-capsule-right-inset' as string]: `${insets.capsuleRightInsetPx}px`,
        ['--xq-status-bar-top' as string]: `${insets.statusBarTopPx}px`,
        ['--xq-safe-bottom' as string]: `${insets.safeBottomPx}px`,
        paddingTop: 'calc(56px + var(--xq-status-bar-top, 0px))',
        paddingBottom: 'max(24px, calc(16px + var(--xq-safe-bottom, 0px)))',
      }}
    >
      <View
        className="w-full max-w-md mx-auto mt-4 rounded-2xl border xq-card p-5"
        style={{ borderColor: 'var(--xq-border-subtle)' }}
      >
        <Text className="block text-lg font-bold xq-text-primary mb-1">象棋X · 跨端扫码登录</Text>
        <Text className="block text-xs xq-text-secondary leading-relaxed mb-4">
          确认后桌面端将与您当前账号同步自存棋谱、专题夹与错题复习记录
        </Text>

        {!ticketId && !loading && (
          <Text className="block text-sm py-4" style={{ color: 'var(--xq-accent-crimson)' }}>
            未检测到有效扫码参数，请回到电脑端重新生成二维码
          </Text>
        )}

        {loading && <Text className="block text-sm xq-text-secondary py-4">正在校验扫码信息…</Text>}

        {errorText && (
          <View
            className="p-3 rounded-xl border text-xs mb-3 leading-relaxed"
            style={{
              borderColor: 'var(--xq-accent-crimson)',
              color: 'var(--xq-accent-crimson)',
              backgroundColor: 'var(--xq-bg-elevated)',
            }}
          >
            <Text>{errorText}</Text>
          </View>
        )}

        {showFallbackHome && (
          <View
            hoverClass="button-hover"
            onClick={handleGoHome}
            className="w-full min-h-[46px] mt-2 px-4 rounded-xl xq-btn-secondary flex items-center justify-center text-sm font-medium cursor-pointer active:scale-[0.98] transition-[opacity,transform] duration-150"
          >
            <Text>返回象棋X 首页</Text>
          </View>
        )}

        {doneMessage ? (
          <View className="py-4 flex flex-col gap-4">
            <View
              className="p-3 rounded-xl border text-sm font-medium"
              style={{
                borderColor: 'var(--xq-accent-jade)',
                color: 'var(--xq-accent-jade)',
                backgroundColor: 'var(--xq-bg-elevated)',
              }}
            >
              <Text>{doneMessage}</Text>
            </View>
            <View
              hoverClass="button-hover"
              onClick={handleGoHome}
              className="w-full min-h-[46px] px-4 rounded-xl xq-btn-primary flex items-center justify-center text-sm font-semibold cursor-pointer active:scale-[0.98] transition-[opacity,transform] duration-150"
            >
              <Text>返回象棋X 首页</Text>
            </View>
          </View>
        ) : (
          preview &&
          !loading && (
            <View className="flex flex-col gap-4">
              <View
                className="p-3.5 rounded-xl xq-elevated border flex flex-col gap-1"
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              >
                <Text className="block text-xs xq-text-muted">请求登录设备</Text>
                <Text className="block text-sm font-semibold xq-text-primary">{preview.deviceName}</Text>
                <Text className="block text-xs xq-text-secondary">
                  {platformText(preview.platform)} · 版本 v{preview.appVersion}
                </Text>
                <Text className="block text-xs xq-text-muted pt-1">
                  单次授权码有效期约 2 分钟，仅限本人设备确认
                </Text>
              </View>

              <View className="flex flex-col gap-2.5 pt-2">
                <View
                  hoverClass={submitting ? '' : 'button-hover'}
                  onClick={() => {
                    if (!submitting) void handleDecision(true);
                  }}
                  className={`w-full min-h-[46px] px-4 rounded-xl xq-btn-primary flex items-center justify-center text-sm font-semibold transition-[opacity,transform] duration-150 ${
                    submitting ? 'opacity-60 pointer-events-none' : 'cursor-pointer active:scale-[0.98]'
                  }`}
                >
                  <Text>{submitting ? '正在确认授权…' : '确认登录电脑端'}</Text>
                </View>
                <View
                  hoverClass={submitting ? '' : 'button-hover'}
                  onClick={() => {
                    if (!submitting) void handleDecision(false);
                  }}
                  className={`w-full min-h-[46px] px-4 rounded-xl xq-btn-secondary flex items-center justify-center text-sm font-medium transition-[opacity,transform] duration-150 ${
                    submitting ? 'opacity-50 pointer-events-none' : 'cursor-pointer active:scale-[0.98]'
                  }`}
                >
                  <Text>取消</Text>
                </View>
              </View>
            </View>
          )
        )}
      </View>

      <Text className="text-center text-xs xq-text-muted pt-4">
        如非本人操作，请直接点击取消并妥善保管账号
      </Text>
    </View>
  );
}
