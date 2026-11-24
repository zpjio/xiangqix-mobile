import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  fetchServerMeta,
  getBackendConnectionInfo,
  getCloudApiBase,
  loginWithWeappCode,
  setCloudApiBaseOverride,
} from '@/adapters/backendApi';
import {
  AccountAuthMethod,
  AuthResponse,
  buildLocalArchiveDigest,
  MetaResponse,
  UserProgress,
} from '@xiangqix/core';
import { BottomSheetModal } from './ui/BottomSheetModal';

const LEGAL_VERSION = '2026-11';

interface LoginModalProps {
  open: boolean;
  progress: UserProgress;
  onClose: () => void;
  onLoginSuccess: (payload: {
    authMethod: AccountAuthMethod;
    rawIdentifier: string;
    auth: AuthResponse;
    nickname?: string;
  }) => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  open,
  progress,
  onClose,
  onLoginSuccess,
}) => {
  const isWeapp = process.env.TARO_ENV === 'weapp';
  const [agreedLegal, setAgreedLegal] = useState(false);

  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [showAdvancedServer, setShowAdvancedServer] = useState(false);
  const [apiBaseInput, setApiBaseInput] = useState(() => getCloudApiBase());

  const digest = useMemo(() => buildLocalArchiveDigest(progress), [progress]);
  const connInfo = useMemo(() => getBackendConnectionInfo(), []);

  useEffect(() => {
    if (!open) {
      setErrorText(null);
      setIsSubmitting(false);
      return;
    }
    setApiBaseInput(getCloudApiBase());
    void fetchServerMeta().then((m) => {
      if (m) setMeta(m);
    });
  }, [open]);

  const handleWeappLogin = async () => {
    if (isSubmitting) return;
    setErrorText(null);
    if (!agreedLegal) {
      setErrorText('请先勾选同意《用户协议》与《隐私政策》');
      return;
    }
    setIsSubmitting(true);
    try {
      const auth = await loginWithWeappCode({ agreedLegalVersion: LEGAL_VERSION });
      onLoginSuccess({
        authMethod: 'weapp',
        rawIdentifier: '',
        auth,
      });
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '微信登录失败，请稍后重试');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveServerUrl = () => {
    setErrorText(null);
    try {
      const saved = setCloudApiBaseOverride(apiBaseInput);
      setApiBaseInput(saved);
      setShowAdvancedServer(false);
      void fetchServerMeta().then((m) => {
        if (m) setMeta(m);
      });
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '服务器地址无效');
    }
  };

  const weappLoginAllowed = isWeapp && (meta?.features.weappLoginEnabled ?? true);

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title="登录象棋X 云端账号"
      closeLabel="关闭登录窗口"
      maxWidthClass="sm:max-w-[440px]"
    >
      <div className="flex flex-col gap-4">
        <div
          className="p-3 rounded-xl xq-surface border flex items-start gap-2.5"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--xq-accent-jade)' }} />
          <div className="min-w-0">
            <div className="text-xs font-semibold xq-text-primary">
              本地功能永久离线免费 · 登录后可跨电脑与手机增量同步
            </div>
            <div className="text-[11px] xq-text-secondary font-mono-tabular mt-0.5">
              本机档案：{digest.rankName} ({digest.elo} 分) · 收藏 {digest.savedGamesCount} 局 · 错题 {digest.mistakeCount} 道
            </div>
          </div>
        </div>

        {weappLoginAllowed ? (
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleWeappLogin()}
              className="w-full min-h-[46px] rounded-xl xq-btn-engine-on text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{isSubmitting ? '正在微信授权并同步...' : '微信一键登录'}</span>
            </button>
            <div className="text-[11px] leading-relaxed xq-text-muted px-1">
              登录后可在「个人中心 → 统一账号与备份」绑定常用邮箱，换设备或微信变动时可用邮箱验证码找回云端棋谱。
            </div>
          </>
        ) : (
          <div
            className="p-3 rounded-xl xq-surface border text-[12px] leading-relaxed xq-text-secondary"
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            当前环境不支持微信登录。请打开「象棋X」微信小程序完成登录；登录后可在个人中心绑定邮箱作为找回凭证。邮箱验证码不再用于新建账号登录。
          </div>
        )}

        <label className="flex items-start gap-2 text-[11px] xq-text-secondary cursor-pointer select-none pt-0.5">
          <input
            type="checkbox"
            checked={agreedLegal}
            onChange={(e) => setAgreedLegal(e.target.checked)}
            className="mt-0.5 accent-[var(--xq-accent-jade)] shrink-0"
          />
          <span>
            我已阅读并同意《用户协议》与《隐私政策》（版本 {LEGAL_VERSION}），仅同步我主动保存的棋谱与学习进度。
          </span>
        </label>

        {errorText && (
          <div className="text-xs flex items-start gap-1.5 p-2.5 rounded-lg bg-red-500/10" style={{ color: 'var(--xq-accent-crimson)' }}>
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{errorText}</span>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2 text-xs xq-text-muted hover:underline text-center cursor-pointer"
        >
          暂不登录，继续离线使用
        </button>

        <div
          className="pt-2 border-t text-[11px] xq-text-muted space-y-2"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <button
            type="button"
            onClick={() => setShowAdvancedServer((v) => !v)}
            className="flex items-center gap-1 xq-text-muted hover:underline mx-auto cursor-pointer"
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>同步网关：{connInfo.endpointLabel}</span>
          </button>
          {showAdvancedServer && (
            <div className="flex items-center gap-2 pt-1">
              <input
                type="url"
                value={apiBaseInput}
                onChange={(e) => setApiBaseInput(e.target.value)}
                placeholder="https://api.xiangqix.com"
                className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-lg xq-elevated border text-xs font-mono-tabular xq-text-primary"
                style={{ borderColor: 'var(--xq-border-strong)' }}
              />
              <button
                type="button"
                onClick={handleSaveServerUrl}
                className="min-h-[36px] px-3 rounded-lg xq-btn-secondary text-xs cursor-pointer"
              >
                保存
              </button>
            </div>
          )}
        </div>
      </div>
    </BottomSheetModal>
  );
};
