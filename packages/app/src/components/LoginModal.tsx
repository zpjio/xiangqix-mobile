import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  fetchServerMeta,
  getBackendConnectionInfo,
  getCloudApiBase,
  loginWithWeappCode,
  sendEmailOtp,
  setCloudApiBaseOverride,
  verifyEmailOtp,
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
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpMessage, setOtpMessage] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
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
      setSendingOtp(false);
      setOtp('');
      setOtpSent(false);
      setOtpMessage(null);
      setCountdown(0);
      return;
    }
    setApiBaseInput(getCloudApiBase());
    void fetchServerMeta().then((m) => {
      if (m) setMeta(m);
    });
  }, [open]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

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

  const handleSendOtp = async () => {
    if (sendingOtp || countdown > 0) return;
    setErrorText(null);
    if (!agreedLegal) {
      setErrorText('请先勾选同意《用户协议》与《隐私政策》');
      return;
    }
    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorText('请输入有效的电子邮箱地址');
      return;
    }
    setSendingOtp(true);
    try {
      const res = await sendEmailOtp(cleanEmail);
      setOtpSent(true);
      setOtpMessage(`验证码已发送至 ${cleanEmail}（${Math.round((res.expiresInSec || 300) / 60)} 分钟内有效）`);
      setCountdown(res.cooldownSec || 60);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '发送验证码失败，请检查网络与邮箱地址');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSubmitEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorText(null);
    if (!agreedLegal) {
      setErrorText('请先勾选同意《用户协议》与《隐私政策》');
      return;
    }
    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorText('请输入格式正确的电子邮箱地址');
      return;
    }
    const cleanCode = otp.trim();
    if (!/^\d{4,8}$/.test(cleanCode)) {
      setErrorText('请输入收到的邮箱验证码');
      return;
    }
    setIsSubmitting(true);
    try {
      const auth = await verifyEmailOtp({
        email: cleanEmail,
        code: cleanCode,
        agreedLegalVersion: LEGAL_VERSION,
      });
      onLoginSuccess({
        authMethod: 'email',
        rawIdentifier: cleanEmail,
        auth,
      });
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '验证码验证失败，请核对后重试');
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
              本机档案：{digest.rankName} ({digest.elo} 分) · 珍藏 {digest.savedGamesCount} 局 · 错题 {digest.mistakeCount} 道
            </div>
          </div>
        </div>

        {weappLoginAllowed && (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handleWeappLogin()}
            className="w-full min-h-[46px] rounded-xl xq-btn-engine-on text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{isSubmitting ? '正在微信授权并同步...' : '微信一键登录'}</span>
          </button>
        )}

        {weappLoginAllowed && (
          <div className="text-[11px] leading-relaxed xq-text-muted px-1">
            登录后可在「个人中心 → 统一账号与备份」绑定常用邮箱，换设备或微信变动时可用邮箱验证码找回云端棋谱。
          </div>
        )}

        <form onSubmit={(e) => void handleSubmitEmail(e)} className="flex flex-col gap-3">
          {/* 微信一键登录可用时不再展示邮箱入口，避免两套登录方式在一屏内互相干扰 */}
          {!weappLoginAllowed && (
            <>
              <div>
                <label htmlFor="xqx-login-email" className="text-xs font-medium xq-text-secondary block mb-1.5">
                  邮箱验证码登录
                </label>
                <input
                  id="xqx-login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full min-h-[44px] px-3 rounded-xl xq-elevated border text-sm xq-text-primary focus:outline-none focus:ring-2 focus:ring-[var(--xq-accent-gold)]"
                  style={{ borderColor: 'var(--xq-border-strong)' }}
                />
              </div>

              <div>
                <label htmlFor="xqx-login-otp" className="text-xs font-medium xq-text-secondary block mb-1.5">
                  邮箱验证码
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="xqx-login-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="输入 6 位验证码"
                    className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl xq-elevated border text-sm xq-text-primary font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[var(--xq-accent-gold)]"
                    style={{ borderColor: 'var(--xq-border-strong)' }}
                  />
                  <button
                    type="button"
                    disabled={sendingOtp || countdown > 0 || !email.trim()}
                    onClick={() => void handleSendOtp()}
                    className="min-h-[44px] px-3.5 rounded-xl xq-btn-secondary text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {countdown > 0 ? `${countdown}s 后重发` : sendingOtp ? '发送中...' : '获取验证码'}
                  </button>
                </div>
                {otpSent && otpMessage && (
                  <div className="mt-1.5 text-[11px] flex items-center gap-1" style={{ color: 'var(--xq-accent-jade)' }}>
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{otpMessage}</span>
                  </div>
                )}
              </div>
            </>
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

          {!weappLoginAllowed && (
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[46px] mt-0.5 rounded-xl xq-btn-primary text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
            >
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>{isSubmitting ? '正在验证并同步...' : '登录并启用云同步'}</span>
            </button>
          )}
        </form>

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
