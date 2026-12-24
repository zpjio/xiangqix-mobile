import React, { useEffect, useState } from 'react';
import { FileText, ShieldCheck } from 'lucide-react';
import { detectPlatformEnvironment, openExternalUrlCrossPlatform } from '@/adapters/platformBridge';
import { BottomSheetModal, Button } from './ui';

const CONSENT_STORAGE_KEY = 'xiangqix_native_privacy_consent_v1';
const CONSENT_VERSION = '2026-12';

export interface NativePrivacyConsentModalProps {
  /** 可选外部回调：用户同意后触发，可用于延迟初始化网络同步或统计 */
  onAgreed?: () => void;
  /** 可选外部回调：用户选择仅离线单机模式时触发 */
  onOfflineOnly?: () => void;
}

export function hasNativePrivacyConsent(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(CONSENT_STORAGE_KEY) === CONSENT_VERSION;
  } catch {
    return false;
  }
}

export function shouldRequireNativePrivacyConsent(): boolean {
  if (process.env.TARO_ENV === 'weapp') return false;
  const env = detectPlatformEnvironment();
  if (!env.isNativeApp) return false;
  // 鸿蒙端已在 ArkTS 原生入口 Index.ets 挂载 <Web> 前完成首启隐私同意拦截，避免二次弹窗
  return env.nativeOs === 'android' || env.nativeOs === 'ios';
}

/**
 * Android 与 iOS 原生壳首启隐私政策同意弹窗（鸿蒙端由 ArkTS 原生侧首启拦截）：
 * - 首次启动在未同意前展示《隐私政策》与《用户协议》摘要与直达链接；
 * - 提供「同意并继续」与「仅离线单机体验」两个对等选项，不强制索权；
 * - 仅在用户点击同意后写入本地标记并触发 onAgreed。
 */
export const NativePrivacyConsentModal: React.FC<NativePrivacyConsentModalProps> = ({
  onAgreed,
  onOfflineOnly,
}) => {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (shouldRequireNativePrivacyConsent() && !hasNativePrivacyConsent()) {
      setOpen(true);
    }
  }, []);

  if (!open) return null;

  const handleAgree = () => {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, CONSENT_VERSION);
    } catch {
      // ignore storage errors
    }
    setOpen(false);
    onAgreed?.();
  };

  const handleOfflineContinue = () => {
    setOpen(false);
    onOfflineOnly?.();
  };

  return (
    <BottomSheetModal
      open={open}
      onClose={handleOfflineContinue}
      title="隐私保护提示"
      titleIcon={
        <ShieldCheck
          className="w-4 h-4 shrink-0"
          style={{ color: 'var(--xq-accent-jade)' }}
        />
      }
      closeLabel="暂不同意，进入离线模式"
      maxWidthClass="sm:max-w-[420px]"
      zIndexClass="z-[var(--xq-z-dialog,70)]"
      alignMobileCenter
    >
      <div className="flex flex-col gap-3.5 pt-0.5">
        <div className="text-xs leading-relaxed xq-text-secondary flex flex-col gap-2">
          <div>
            欢迎使用「象棋X练棋」。我们非常重视您的个人信息与隐私保护，在您使用联网云同步等服务前，请仔细阅读并了解：
          </div>
          <div
            className="rounded-xl border px-3 py-2.5 xq-surface flex flex-col gap-1.5"
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            <div>• 人机对弈、残局/杀法训练与本地棋谱管理均可完全离线运行，不收集任何个人信息。</div>
            <div>• 仅在您主动使用邮箱验证码登录并开启云同步时，才会在加密传输下保存邮箱地址与棋谱同步记录。</div>
            <div>• 相机与相册权限仅在您主动拍照识谱或保存战报海报时按需申请，绝不后台静默采集。</div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openExternalUrlCrossPlatform('https://xiangqix.com/privacy')}
            className="flex-1 min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>《隐私政策》</span>
          </button>
          <button
            type="button"
            onClick={() => openExternalUrlCrossPlatform('https://xiangqix.com/terms')}
            className="flex-1 min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>《用户协议》</span>
          </button>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <Button variant="primary" fullWidth onClick={handleAgree} className="min-h-[46px]">
            同意并继续使用
          </Button>
          <Button variant="secondary" fullWidth onClick={handleOfflineContinue}>
            暂不同意，仅离线单机练棋
          </Button>
        </div>
      </div>
    </BottomSheetModal>
  );
};
