import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  KeyRound,
  Mail,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ApiProblemError,
  AppleSignInCanceledError,
  type DeviceLimitPayload,
  fetchServerMeta,
  getBackendConnectionInfo,
  getCloudApiBase,
  loginWithApple,
  loginWithWeappCode,
  sendEmailOtp,
  setCloudApiBaseOverride,
  verifyEmailOtp,
} from '@/adapters/backendApi';
import { canUseNativeAppleSignIn } from '@/adapters/platformBridge';
import {
  AccountAuthMethod,
  AuthResponse,
  buildLocalArchiveDigest,
  isValidEmailAddress,
  isValidEmailOtpCode,
  mapAppleAuthErrorCode,
  mapEmailAuthErrorCode,
  MetaResponse,
  UserProgress,
} from '@xiangqix/core';
import { DeviceLimitPanel } from './DeviceLimitPanel';
import { BottomSheetModal } from './ui';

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

function formatEmailAuthError(err: unknown, fallback: string): string {
  if (err instanceof ApiProblemError) {
    return mapEmailAuthErrorCode(err.code, err.status) || err.detail || err.message || fallback;
  }
  if (err instanceof Error) {
    return err.message || fallback;
  }
  return fallback;
}

function formatAppleAuthError(err: unknown, fallback: string): string {
  if (err instanceof ApiProblemError) {
    return mapAppleAuthErrorCode(err.code, err.status) || err.detail || err.message || fallback;
  }
  if (err instanceof Error) {
    return err.message || fallback;
  }
  return fallback;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  open,
  progress,
  onClose,
  onLoginSuccess,
}) => {
  const isWeapp = process.env.TARO_ENV === 'weapp';
  const [agreed, setAgreed] = useState(false);
  const [deviceLimitContext, setDeviceLimitContext] = useState<{
    payload: DeviceLimitPayload;
    authMethod: AccountAuthMethod;
    rawIdentifier: string;
  } | null>(null);
  const [agreeShake, setAgreeShake] = useState(false);
  const [policyDoc, setPolicyDoc] = useState<'terms' | 'privacy' | null>(null);

  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
  const [otpSentEmail, setOtpSentEmail] = useState<string | null>(null);
  const hasRequestedOtpForCurrentEmail = Boolean(
    otpSentEmail && otpSentEmail === email.trim().toLowerCase()
  );

  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAppleSubmitting, setIsAppleSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [showAdvancedServer, setShowAdvancedServer] = useState(false);
  const [apiBaseInput, setApiBaseInput] = useState(() => getCloudApiBase());
  const [endpointLabel, setEndpointLabel] = useState(() => getBackendConnectionInfo().endpointLabel);
  const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const digest = useMemo(() => buildLocalArchiveDigest(progress), [progress]);
  const isCalibrated =
    progress.rankProfile.rankedGames > 0 ||
    Boolean(progress.rankProfile.quickAssessmentCompletedAt);

  useEffect(() => {
    if (!open) {
      setErrorText(null);
      setIsSubmitting(false);
      setIsAppleSubmitting(false);
      setSendingOtp(false);
      setAgreeShake(false);
      setPolicyDoc(null);
      setDeviceLimitContext(null);
      setOtp('');
      setOtpNotice(null);
      setOtpSentEmail(null);
      if (shakeTimerRef.current) {
        clearTimeout(shakeTimerRef.current);
        shakeTimerRef.current = null;
      }
      return;
    }
    setApiBaseInput(getCloudApiBase());
    setEndpointLabel(getBackendConnectionInfo().endpointLabel);
    void fetchServerMeta().then((m) => {
      if (m) setMeta(m);
    });
  }, [open]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setTimeout(() => setOtpCooldown((v) => Math.max(0, v - 1)), 1000);
    return () => clearTimeout(timer);
  }, [otpCooldown]);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current) {
        clearTimeout(shakeTimerRef.current);
      }
    };
  }, []);

  const ensureAgreed = (): boolean => {
    if (agreed) return true;
    setErrorText('请先阅读并勾选同意《用户协议》与《隐私政策》');
    setAgreeShake(true);
    if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = setTimeout(() => setAgreeShake(false), 600);
    return false;
  };

  const handleWeappLogin = async () => {
    if (isSubmitting) return;
    if (!ensureAgreed()) return;
    setErrorText(null);
    setIsSubmitting(true);
    try {
      const auth = await loginWithWeappCode({ agreedLegalVersion: LEGAL_VERSION });
      onLoginSuccess({
        authMethod: 'weapp',
        rawIdentifier: '',
        auth,
      });
    } catch (err) {
      if (err instanceof ApiProblemError && err.code === 'device_limit' && err.deviceLimit) {
        setDeviceLimitContext({
          payload: err.deviceLimit,
          authMethod: 'weapp',
          rawIdentifier: '',
        });
        setErrorText(null);
      } else {
        setErrorText(err instanceof Error ? err.message : '微信登录失败，请稍后重试');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendEmailOtp = async () => {
    if (sendingOtp || isSubmitting || otpCooldown > 0) return;
    const cleanEmail = email.trim();
    if (!isValidEmailAddress(cleanEmail)) {
      setErrorText('请输入有效的邮箱地址');
      return;
    }
    setErrorText(null);
    setOtpNotice(null);
    setSendingOtp(true);
    try {
      const res = await sendEmailOtp(cleanEmail, 'login');
      const ttlMin = Math.max(1, Math.round((res.expiresInSec || 300) / 60));
      setOtpSentEmail(cleanEmail.toLowerCase());
      setOtpCooldown(res.cooldownSec || 60);
      setOtpNotice(`验证码已发送至 ${cleanEmail}（约 ${ttlMin} 分钟内有效，如未收到请留意垃圾邮件箱）`);
    } catch (err) {
      setErrorText(formatEmailAuthError(err, '发送验证码失败，请稍后重试'));
    } finally {
      setSendingOtp(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!ensureAgreed()) return;
    const cleanEmail = email.trim();
    const cleanOtp = otp.trim();
    if (!isValidEmailAddress(cleanEmail)) {
      setErrorText('请输入有效的邮箱地址');
      return;
    }
    if (!hasRequestedOtpForCurrentEmail) {
      setErrorText('请先点击「获取验证码」获取邮箱验证码');
      return;
    }
    if (!isValidEmailOtpCode(cleanOtp)) {
      setErrorText('请输入邮箱收到的 4～8 位数字验证码');
      return;
    }
    setErrorText(null);
    setIsSubmitting(true);
    try {
      const auth = await verifyEmailOtp({
        email: cleanEmail,
        code: cleanOtp,
        agreedLegalVersion: LEGAL_VERSION,
      });
      onLoginSuccess({
        authMethod: 'email',
        rawIdentifier: cleanEmail,
        auth,
      });
    } catch (err) {
      if (err instanceof ApiProblemError && err.code === 'device_limit' && err.deviceLimit) {
        setDeviceLimitContext({
          payload: err.deviceLimit,
          authMethod: 'email',
          rawIdentifier: cleanEmail,
        });
        setErrorText(null);
      } else {
        setErrorText(formatEmailAuthError(err, '邮箱登录失败，请稍后重试'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAppleLogin = async () => {
    if (isSubmitting || isAppleSubmitting) return;
    if (!ensureAgreed()) return;
    setErrorText(null);
    setIsAppleSubmitting(true);
    try {
      const { auth, email: appleEmail } = await loginWithApple({
        agreedLegalVersion: LEGAL_VERSION,
      });
      onLoginSuccess({
        authMethod: 'apple',
        rawIdentifier: appleEmail,
        auth,
      });
    } catch (err) {
      if (err instanceof AppleSignInCanceledError) {
        return;
      }
      if (err instanceof ApiProblemError && err.code === 'device_limit' && err.deviceLimit) {
        setDeviceLimitContext({
          payload: err.deviceLimit,
          authMethod: 'apple',
          rawIdentifier: '',
        });
        setErrorText(null);
      } else {
        setErrorText(formatAppleAuthError(err, 'Apple 登录失败，请稍后重试'));
      }
    } finally {
      setIsAppleSubmitting(false);
    }
  };

  const handleSaveServerUrl = () => {
    setErrorText(null);
    try {
      const saved = setCloudApiBaseOverride(apiBaseInput);
      setApiBaseInput(saved);
      setEndpointLabel(getBackendConnectionInfo().endpointLabel);
      setShowAdvancedServer(false);
      void fetchServerMeta().then((m) => {
        if (m) setMeta(m);
      });
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '服务器地址无效');
    }
  };

  const weappLoginAllowed = isWeapp && (meta?.features.weappLoginEnabled ?? true);
  const appleLoginAllowed =
    !isWeapp &&
    canUseNativeAppleSignIn() &&
    (meta?.features.appleLoginEnabled ?? true);
  const emailLoginAllowed = !isWeapp && (meta?.features.emailLoginEnabled ?? true);

  const archiveParts = [isCalibrated ? `${digest.rankName}（${digest.elo}分）` : '待定级'];
  if (digest.savedGamesCount > 0) archiveParts.push(`收藏 ${digest.savedGamesCount} 局`);
  if (digest.mistakeCount > 0) archiveParts.push(`错题 ${digest.mistakeCount} 道`);

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title="登录象棋X"
      closeLabel="关闭登录窗口"
      maxWidthClass="sm:max-w-[420px]"
    >
      <div className="flex flex-col gap-3.5 pt-0.5">
        {/* 本机档案同步摘要卡 */}
        <div
          className="rounded-2xl border px-3.5 py-3 xq-surface flex items-start gap-2.5"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <Cloud
            className="w-4 h-4 shrink-0 mt-0.5"
            style={{ color: 'var(--xq-accent-gold)' }}
          />
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-semibold xq-text-primary leading-snug">
              登录后自动云端同步棋谱与段位
            </div>
            <div className="text-xs xq-text-secondary font-mono-tabular mt-1 leading-relaxed">
              将同步本机数据：{archiveParts.join(' · ')}
            </div>
          </div>
        </div>

        {deviceLimitContext ? (
          <DeviceLimitPanel
            payload={deviceLimitContext.payload}
            onResolved={(auth) => {
              const ctx = deviceLimitContext;
              setDeviceLimitContext(null);
              onLoginSuccess({
                authMethod: ctx.authMethod,
                rawIdentifier: ctx.rawIdentifier,
                auth,
              });
            }}
            onCancel={() => setDeviceLimitContext(null)}
          />
        ) : weappLoginAllowed ? (
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleWeappLogin()}
              className="w-full min-h-[46px] px-4 rounded-xl xq-btn-primary text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-opacity active:opacity-90 disabled:opacity-70 shadow-sm"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{isSubmitting ? '正在微信授权并同步…' : '微信一键登录'}</span>
            </button>

            <p className="text-xs xq-text-muted text-center leading-relaxed">
              本地功能永久离线免费 · 登录后可按需绑定邮箱跨端互通
            </p>
          </>
        ) : appleLoginAllowed || emailLoginAllowed ? (
          <div className="flex flex-col gap-3">
            {appleLoginAllowed && (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={isSubmitting || isAppleSubmitting}
                  onClick={() => void handleAppleLogin()}
                  className="w-full min-h-[48px] px-4 rounded-2xl text-[15px] font-semibold flex items-center justify-center gap-2 cursor-pointer transition-opacity active:opacity-90 disabled:opacity-60 shadow-sm border"
                  style={{
                    backgroundColor: '#000000',
                    color: '#FFFFFF',
                    borderColor: 'var(--xq-border-strong)',
                  }}
                >
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 17 20"
                    fill="currentColor"
                    aria-hidden="true"
                    className="shrink-0 -mt-0.5"
                  >
                    <path d="M13.54 10.58c-.02-2.16 1.77-3.2 1.85-3.25-1.01-1.48-2.58-1.68-3.14-1.7-1.33-.14-2.61.79-3.29.79-.68 0-1.72-.77-2.83-.75-1.45.02-2.8.85-3.55 2.15-1.52 2.63-.39 6.53 1.09 8.67.72 1.04 1.58 2.21 2.71 2.17 1.09-.04 1.5-.7 2.82-.7 1.32 0 1.69.7 2.84.68 1.17-.02 1.91-1.06 2.63-2.11.83-1.21 1.17-2.38 1.19-2.44-.03-.01-2.29-.88-2.32-3.51zM11.38 3.92c.6-.73 1.01-1.74.9-2.75-.87.04-1.93.58-2.55 1.31-.56.64-1.05 1.68-.92 2.67.97.08 1.97-.49 2.57-1.23z" />
                  </svg>
                  <span>{isAppleSubmitting ? '正在通过 Apple 登录…' : '通过 Apple 登录'}</span>
                </button>
                {emailLoginAllowed && (
                  <div className="flex items-center gap-2.5 pt-0.5">
                    <div className="flex-1 h-px" style={{ backgroundColor: 'var(--xq-border-subtle)' }} />
                    <span className="text-xs xq-text-muted whitespace-nowrap">或使用邮箱验证码登录</span>
                    <div className="flex-1 h-px" style={{ backgroundColor: 'var(--xq-border-subtle)' }} />
                  </div>
                )}
              </div>
            )}

            {emailLoginAllowed && (
          <form onSubmit={(e) => void handleEmailLogin(e)}>
            <div className="flex flex-col gap-3">
            {/* 防账号分裂引导卡 */}
            <div
              className="rounded-2xl border px-3.5 py-2.5 flex items-start gap-2.5 text-xs leading-relaxed"
              style={{
                borderColor: 'rgba(196, 134, 42, 0.36)',
                backgroundColor: 'rgba(196, 134, 42, 0.08)',
              }}
            >
              <Mail
                className="w-4 h-4 shrink-0 mt-0.5"
                style={{ color: 'var(--xq-accent-gold)' }}
              />
              <div className="min-w-0 xq-text-secondary">
                <span className="font-semibold xq-text-primary">已在微信小程序用过？</span>
                请先在小程序「个人中心 → 账号安全与帮助」绑定邮箱，再用
                <span className="font-semibold xq-text-primary">同一邮箱</span>
                登录即可自动互通棋谱与权益；未绑定过的新邮箱将直接创建云端账号。
              </div>
            </div>

            <div>
              <label
                htmlFor="xqx-login-email"
                className="text-xs font-medium xq-text-secondary block mb-1.5"
              >
                邮箱地址
              </label>
              <input
                id="xqx-login-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (otpNotice) setOtpNotice(null);
                  if (errorText) setErrorText(null);
                }}
                placeholder="name@example.com"
                className="w-full min-h-[44px] px-3 rounded-xl xq-elevated border text-sm xq-text-primary focus:outline-none focus:ring-2 focus:ring-[var(--xq-accent-gold)]"
                style={{ borderColor: 'var(--xq-border-strong)' }}
              />
            </div>

            <div>
              <label
                htmlFor="xqx-login-otp"
                className="text-xs font-medium xq-text-secondary block mb-1.5"
              >
                邮箱验证码
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="xqx-login-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  disabled={!hasRequestedOtpForCurrentEmail || isSubmitting || isAppleSubmitting}
                  value={otp}
                  onChange={(e) => {
                    setOtp(e.target.value);
                    if (errorText) setErrorText(null);
                  }}
                  placeholder={hasRequestedOtpForCurrentEmail ? '输入 6 位验证码' : '请先点击右侧获取验证码'}
                  className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl xq-elevated border text-sm xq-text-primary font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[var(--xq-accent-gold)] disabled:opacity-60 disabled:cursor-not-allowed"
                  style={{ borderColor: 'var(--xq-border-strong)' }}
                />
                <button
                  type="button"
                  disabled={sendingOtp || isSubmitting || isAppleSubmitting || otpCooldown > 0 || !email.trim()}
                  onClick={() => void handleSendEmailOtp()}
                  className="min-h-[44px] px-3.5 rounded-xl xq-btn-secondary text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {otpCooldown > 0
                    ? `${otpCooldown}s 后重发`
                    : sendingOtp
                    ? '发送中…'
                    : '获取验证码'}
                </button>
              </div>
              {otpNotice && (
                <div
                  className="mt-1.5 text-xs flex items-start gap-1.5 leading-relaxed"
                  style={{ color: 'var(--xq-accent-jade)' }}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{otpNotice}</span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting || isAppleSubmitting || !hasRequestedOtpForCurrentEmail}
              className="w-full min-h-[48px] mt-0.5 px-4 rounded-2xl xq-btn-primary text-[14.5px] font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            >
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>{isSubmitting ? '正在验证并同步…' : '登录并启用云同步'}</span>
            </button>
            </div>
          </form>
            )}
          </div>
        ) : (
          <div
            className="p-3.5 rounded-2xl xq-surface border text-xs leading-relaxed xq-text-secondary"
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            {isWeapp
              ? '当前同步网关暂未开放微信登录。请稍后重试，或点击下方「同步网关」切换为已开放登录的服务地址。'
              : '当前同步网关暂未开放邮箱登录。请稍后重试，或点击下方「同步网关」切换为已开放登录的服务地址。'}
          </div>
        )}

        {/* 自定义主题适配协议勾选行 */}
        {!deviceLimitContext && (
        <div className="flex flex-col gap-2">
          <div
            className="flex items-start gap-2.5 rounded-xl px-1 py-0.5 transition-colors"
            style={
              agreeShake
                ? { outline: '1px solid var(--xq-accent-crimson)', outlineOffset: '4px' }
                : undefined
            }
          >
            <button
              type="button"
              role="checkbox"
              aria-checked={agreed}
              aria-label="同意用户协议与隐私政策"
              onClick={() => {
                setAgreed((v) => !v);
                if (errorText) setErrorText(null);
              }}
              className="w-5 h-5 mt-0.5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              style={
                agreed
                  ? {
                      backgroundColor: 'var(--xq-accent-gold)',
                      borderColor: 'var(--xq-accent-gold)',
                      color: 'var(--xq-text-on-accent)',
                    }
                  : {
                      backgroundColor: 'var(--xq-bg-elevated)',
                      borderColor: 'var(--xq-border-strong)',
                    }
              }
            >
              {agreed && <Check className="w-3.5 h-3.5 stroke-[2.8]" />}
            </button>

            <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-0.5 gap-y-1 text-xs xq-text-secondary leading-snug select-none pt-0.5">
              <span
                onClick={() => {
                  setAgreed((v) => !v);
                  if (errorText) setErrorText(null);
                }}
                className="cursor-pointer whitespace-nowrap"
              >
                我已阅读并同意
              </span>
              <span
                role="button"
                tabIndex={0}
                onClick={() => setPolicyDoc((d) => (d === 'terms' ? null : 'terms'))}
                className="font-medium underline underline-offset-2 cursor-pointer whitespace-nowrap"
                style={{ color: 'var(--xq-text-primary)' }}
              >
                《用户协议》
              </span>
              <span className="whitespace-nowrap">与</span>
              <span
                role="button"
                tabIndex={0}
                onClick={() => setPolicyDoc((d) => (d === 'privacy' ? null : 'privacy'))}
                className="font-medium underline underline-offset-2 cursor-pointer whitespace-nowrap"
                style={{ color: 'var(--xq-text-primary)' }}
              >
                《隐私政策》
              </span>
            </div>
          </div>

          {policyDoc && (
            <div
              className="rounded-xl border px-3 py-2.5 xq-elevated text-xs xq-text-secondary leading-relaxed"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              {policyDoc === 'terms' ? (
                <>
                  <div className="font-semibold xq-text-primary mb-1">用户协议摘要（{LEGAL_VERSION}）</div>
                  象棋X 本地对弈、拆棋与离线学习功能永久免费。登录云端账号仅用于跨设备保存您的棋谱档案、段位与错题复习进度，您可随时导出或注销账号。
                </>
              ) : (
                <>
                  <div className="font-semibold xq-text-primary mb-1">隐私政策摘要（{LEGAL_VERSION}）</div>
                  我们严格遵循最小必要原则，仅在您主动登录后加密同步您保存的棋谱、收藏与训练记录，不采集通讯录、位置或与象棋学习无关的隐私数据。
                </>
              )}
            </div>
          )}

          {errorText && (
            <div
              className="text-xs flex items-center gap-1.5 px-1"
              style={{ color: 'var(--xq-accent-crimson)' }}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{errorText}</span>
            </div>
          )}
        </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="min-h-[42px] px-4 rounded-xl text-xs font-medium xq-text-secondary hover:text-[var(--xq-text-primary)] cursor-pointer transition-colors mx-auto"
        >
          暂不登录，继续离线使用
        </button>

        {/* 同步网关配置（正式生产构建全端隐藏，仅开发调试按需折叠展示） */}
        {process.env.NODE_ENV !== 'production' && (
          <div
            className="pt-3 border-t text-xs xq-text-muted flex flex-col gap-2"
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => setShowAdvancedServer((v) => !v)}
              className="flex items-center gap-1.5 xq-text-muted hover:text-[var(--xq-text-primary)] mx-auto cursor-pointer transition-colors"
            >
              <SlidersHorizontal className="w-3 h-3 shrink-0" />
              <span>同步网关：{endpointLabel}</span>
            </button>
            {showAdvancedServer && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="url"
                  value={apiBaseInput}
                  onChange={(e) => setApiBaseInput(e.target.value)}
                  placeholder="https://api.xiangqix.com"
                  className="flex-1 min-w-0 min-h-[38px] px-2.5 rounded-xl xq-elevated border text-xs font-mono-tabular xq-text-primary focus:outline-none focus:border-[var(--xq-accent-gold)]"
                  style={{ borderColor: 'var(--xq-border-strong)' }}
                />
                <button
                  type="button"
                  onClick={handleSaveServerUrl}
                  className="min-h-[38px] px-3 rounded-xl xq-btn-secondary text-xs font-medium cursor-pointer shrink-0"
                >
                  保存
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </BottomSheetModal>
  );
};
