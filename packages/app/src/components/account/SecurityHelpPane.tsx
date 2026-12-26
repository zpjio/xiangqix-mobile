import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  FileText,
  LogOut,
  Monitor,
  ShieldCheck,
} from 'lucide-react';
import {
  AccountSessionState,
  isValidEmailAddress,
  isValidEmailOtpCode,
  mapAppleAuthErrorCode,
  mapEmailAuthErrorCode,
} from '@xiangqix/core';
import { ApiProblemError, AppleSignInCanceledError } from '@/adapters/backendApi';
import { detectPlatformEnvironment, openExternalUrlCrossPlatform } from '@/adapters/platformBridge';
import { copyTextCrossPlatform } from '@/adapters/taroAdapter';
import { Button, GroupedCard } from '../ui';
import { OFFICIAL_WEBSITE_URL, WeappContactButton } from '../WeappContactButton';
import { EngineStatusBadge } from '../EngineStatusBadge';

export interface SecurityHelpPaneProps {
  session: AccountSessionState;
  showEmailBind: boolean;
  showAppleBind?: boolean;
  redeemUiEnabled: boolean;
  onBindEmail?: (email: string, code: string) => Promise<void>;
  onBindApple?: () => Promise<void>;
  onSendBindCode?: (email: string) => Promise<number>;
  onRedeemCode?: (code: string) => Promise<{ planCode: string; expiresAt?: number | null }>;
  onRedeemSuccessNotice: (notice: string) => void;
  onLogout: () => void;
  canDeleteAccount: boolean;
  onOpenDeleteAccount: () => void;
}

function formatBindEmailError(err: unknown, fallback: string): string {
  if (err instanceof ApiProblemError) {
    return mapEmailAuthErrorCode(err.code, err.status) || err.detail || err.message || fallback;
  }
  if (err instanceof Error) {
    return err.message || fallback;
  }
  return fallback;
}

function formatBindAppleError(err: unknown, fallback: string): string {
  if (err instanceof ApiProblemError) {
    return mapAppleAuthErrorCode(err.code, err.status) || err.detail || err.message || fallback;
  }
  if (err instanceof Error) {
    return err.message || fallback;
  }
  return fallback;
}

function formatPlanLabel(planCode?: string | null): string {
  switch (planCode) {
    case 'member_yearly':
      return '象棋X Pro 年卡/终身';
    case 'member':
      return '象棋X Pro';
    case 'free':
      return '免费账号';
    default:
      return planCode || '象棋X Pro';
  }
}

function formatExpiryDate(ms?: number | null): string | null {
  if (!ms) return null;
  try {
    return new Date(ms).toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return null;
  }
}

function formatRedeemError(err: unknown, fallback = '兑换失败，请稍后重试'): string {
  if (err instanceof ApiProblemError) {
    if (err.detail?.trim()) return err.detail.trim();
  }
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const codeMatch = trimmed.match(/^\[([a-z0-9_]+)\]\s*(.*)$/i);
  const code = codeMatch?.[1]?.toLowerCase() ?? '';
  const detail = codeMatch?.[2]?.trim() ?? '';
  if (detail) return detail;
  switch (code) {
    case 'redeem_code_revoked':
      return '该兑换码已作废';
    case 'already_lifetime_member':
      return '您已是终身版会员，永久享有全部权益，无需重复兑换';
    case 'redeem_code_expired':
      return '该兑换码已过期';
    case 'redeem_code_exhausted':
      return '该兑换码已被领完或已达使用次数上限';
    case 'already_redeemed':
      return '您的账号已使用过该兑换码';
    case 'redeem_rate_limited':
      return '兑换操作过于频繁，请稍后再试';
    case 'invalid_redeem_code':
      return '兑换码不存在或输入有误';
    default:
      return trimmed;
  }
}

export const SecurityHelpPane: React.FC<SecurityHelpPaneProps> = ({
  session,
  showEmailBind,
  showAppleBind = false,
  redeemUiEnabled,
  onBindEmail,
  onBindApple,
  onSendBindCode,
  onRedeemCode,
  onRedeemSuccessNotice,
  onLogout,
  canDeleteAccount,
  onOpenDeleteAccount,
}) => {
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [showRedeem, setShowRedeem] = useState(false);
  const [redeemInput, setRedeemInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeemSuccess, setRedeemSuccess] = useState<string | null>(null);
  const [showBindEmail, setShowBindEmail] = useState(false);
  const [bindEmailInput, setBindEmailInput] = useState('');
  const [bindCode, setBindCode] = useState('');
  const [bindCodeSentEmail, setBindCodeSentEmail] = useState<string | null>(null);
  const [bindSending, setBindSending] = useState(false);
  const [bindSubmitting, setBindSubmitting] = useState(false);
  const [bindCooldown, setBindCooldown] = useState(0);
  const [bindError, setBindError] = useState<string | null>(null);
  const [bindSuccess, setBindSuccess] = useState<string | null>(null);
  const [appleBinding, setAppleBinding] = useState(false);
  const [appleBindError, setAppleBindError] = useState<string | null>(null);
  const [appleBindSuccess, setAppleBindSuccess] = useState<string | null>(null);
  const [copiedDesktopUrl, setCopiedDesktopUrl] = useState(false);
  const [showEngineDiagnostics, setShowEngineDiagnostics] = useState(false);

  const platformEnv = detectPlatformEnvironment();
  const isNativeApp = platformEnv.isNativeApp;
  const isMiniProgram = platformEnv.isMiniProgram;
  const effectiveRedeemUiEnabled = redeemUiEnabled && !isNativeApp;
  const icpFilingNo = (process.env.TARO_APP_ICP_FILING_NO || '').trim();
  const profile = session.profile;
  const emailBound = Boolean(profile?.providers?.includes('email'));
  const appleBound = Boolean(profile?.providers?.includes('apple') || profile?.authMethod === 'apple');
  const boundEmailMask =
    profile?.authMethod === 'email'
      ? profile.identifierMask
      : profile?.maskedEmail || null;

  useEffect(() => {
    if (bindCooldown <= 0) return;
    const timer = setTimeout(() => setBindCooldown((v) => Math.max(0, v - 1)), 1000);
    const handleBindAppleClick = async () => {
    if (!onBindApple || appleBinding || appleBound) return;
    setAppleBindError(null);
    setAppleBindSuccess(null);
    setAppleBinding(true);
    try {
      await onBindApple();
      setAppleBindSuccess('已绑定 Apple ID，后续可直接使用「通过 Apple 登录」一键登录。');
    } catch (err) {
      if (err instanceof AppleSignInCanceledError) {
        return;
      }
      setAppleBindError(formatBindAppleError(err, '绑定 Apple ID 失败，请稍后重试'));
    } finally {
      setAppleBinding(false);
    }
  };

  return () => clearTimeout(timer);
  }, [bindCooldown]);

  const normalizedBindEmail = bindEmailInput.trim().toLowerCase();
  const hasSentBindCodeForEmail =
    Boolean(bindCodeSentEmail) && bindCodeSentEmail === normalizedBindEmail;

  const handleSendBindCodeClick = async () => {
    if (!onSendBindCode || bindSending || bindCooldown > 0) return;
    const clean = bindEmailInput.trim();
    if (!isValidEmailAddress(clean)) {
      setBindError('请输入有效的邮箱地址');
      return;
    }
    setBindError(null);
    setBindSuccess(null);
    setBindSending(true);
    try {
      const cooldown = await onSendBindCode(clean);
      setBindCodeSentEmail(clean.toLowerCase());
      setBindCooldown(cooldown || 60);
    } catch (err) {
      setBindError(formatBindEmailError(err, '发送验证码失败'));
    } finally {
      setBindSending(false);
    }
  };

  const handleBindSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onBindEmail) return;
    const clean = bindEmailInput.trim();
    if (!isValidEmailAddress(clean)) {
      setBindError('请输入有效的邮箱地址');
      return;
    }
    if (!hasSentBindCodeForEmail) {
      setBindError('请先点击右侧「验证码」获取邮箱验证码');
      return;
    }
    if (!isValidEmailOtpCode(bindCode)) {
      setBindError('请输入邮箱收到的验证码');
      return;
    }
    const wasBound = emailBound;
    setBindError(null);
    setBindSuccess(null);
    setBindSubmitting(true);
    try {
      await onBindEmail(clean, bindCode.trim());
      setBindCode('');
      setBindEmailInput('');
      setBindCodeSentEmail(null);
      setBindCooldown(0);
      setShowBindEmail(false);
      setBindSuccess(
        wasBound
          ? `已将关联邮箱更换为 ${clean}，旧邮箱不再关联当前账号。`
          : '已绑定，今后换设备或微信变动都能用邮箱验证码找回账号。'
      );
    } catch (err) {
      setBindError(formatBindEmailError(err, '绑定失败'));
    } finally {
      setBindSubmitting(false);
    }
  };

  const handleBindAppleClick = async () => {
    if (!onBindApple || appleBinding || appleBound) return;
    setAppleBindError(null);
    setAppleBindSuccess(null);
    setAppleBinding(true);
    try {
      await onBindApple();
      setAppleBindSuccess('已绑定 Apple ID，后续可直接使用「通过 Apple 登录」一键登录。');
    } catch (err) {
      if (err instanceof AppleSignInCanceledError) {
        return;
      }
      setAppleBindError(formatBindAppleError(err, '绑定 Apple ID 失败，请稍后重试'));
    } finally {
      setAppleBinding(false);
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      {!session.isLoggedIn && (
        <div
          className="px-4 py-3 rounded-2xl border xq-surface flex items-start gap-2.5"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--xq-accent-jade)' }} />
          <div className="min-w-0">
            <div className="text-[13px] font-semibold xq-text-primary">当前为本机游客模式</div>
            <div className="text-xs xq-text-muted mt-0.5 leading-relaxed">
              {onRedeemCode && effectiveRedeemUiEnabled
                ? '登录账号后可管理找回邮箱、激活码兑换与云端账号安全设置。'
                : '登录账号后可管理找回邮箱与云端账号安全设置。'}
            </div>
          </div>
        </div>
      )}

      {/* 找回邮箱绑定、Apple ID 绑定 & 激活码兑换 */}
      {session.isLoggedIn &&
        ((onBindEmail && showEmailBind) ||
          (onBindApple && showAppleBind) ||
          (onRedeemCode && effectiveRedeemUiEnabled)) && (
        <div
          className="rounded-2xl xq-surface border overflow-hidden"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          {onBindEmail && showEmailBind && (
            <div className="px-4 py-3 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowBindEmail((v) => !v);
                  setBindError(null);
                  setBindSuccess(null);
                }}
                className="w-full flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium xq-text-primary">
                    {profile?.authMethod === 'email' ? '登录邮箱' : '找回邮箱'}
                  </div>
                  <div className="text-xs xq-text-muted mt-0.5">
                    {profile?.authMethod === 'email'
                      ? `已关联 ${profile.identifierMask} · 可随时换绑新邮箱`
                      : emailBound
                      ? `${boundEmailMask ? `已绑定 ${boundEmailMask} · ` : '已绑定 · '}换设备或登录方式变动时可换绑新邮箱`
                      : profile?.authMethod === 'apple'
                      ? '可选绑定常用邮箱，以便在电脑端、安卓或微信小程序登录同一账号'
                      : '可选绑定常用邮箱，换设备或微信变动时找回云端棋谱'}
                  </div>
                </div>
                <span
                  className="text-xs whitespace-nowrap shrink-0"
                  style={{ color: emailBound ? 'var(--xq-accent-jade)' : 'var(--xq-accent-gold)' }}
                >
                  {showBindEmail ? '收起' : emailBound ? '已绑定 · 换绑' : '去绑定'}
                </span>
              </button>

              {bindSuccess && (
                <div className="text-xs" style={{ color: 'var(--xq-accent-jade)' }}>
                  {bindSuccess}
                </div>
              )}

              {showBindEmail && (
                <form onSubmit={(e) => void handleBindSubmit(e)}>
                  <div className="flex flex-col gap-2.5 pb-1">
                  <div className="flex items-center gap-2">
                    <input
                      type="email"
                      value={bindEmailInput}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setBindEmailInput(nextVal);
                        if (bindCodeSentEmail && bindCodeSentEmail !== nextVal.trim().toLowerCase()) {
                          setBindCodeSentEmail(null);
                          setBindCode('');
                        }
                      }}
                      placeholder={emailBound ? '输入新的找回邮箱' : '输入常用邮箱'}
                      className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl xq-elevated border text-sm xq-text-primary focus:outline-none focus:border-[var(--xq-accent-gold)]"
                      style={{ borderColor: 'var(--xq-border-strong)' }}
                    />
                    <Button
                      variant="secondary"
                      disabled={!onSendBindCode || bindSending || bindSubmitting || bindCooldown > 0 || !bindEmailInput.trim()}
                      onClick={() => void handleSendBindCodeClick()}
                      className="shrink-0"
                    >
                      {bindCooldown > 0 ? `${bindCooldown}s` : bindSending ? '发送中' : '验证码'}
                    </Button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    disabled={!hasSentBindCodeForEmail}
                    value={bindCode}
                    onChange={(e) => setBindCode(e.target.value)}
                    placeholder={hasSentBindCodeForEmail ? '输入邮箱验证码' : '请先点击右侧获取验证码'}
                    className={`w-full box-border min-h-[44px] px-3 rounded-xl xq-elevated border text-sm font-mono-tabular xq-text-primary focus:outline-none focus:border-[var(--xq-accent-gold)] ${
                      !hasSentBindCodeForEmail ? 'opacity-60 cursor-not-allowed' : ''
                    }`}
                    style={{ borderColor: 'var(--xq-border-strong)' }}
                  />
                  {bindError && (
                    <div className="text-xs" style={{ color: 'var(--xq-accent-crimson)' }}>{bindError}</div>
                  )}
                  <Button
                    type="submit"
                    variant="primary"
                    fullWidth
                    disabled={bindSubmitting || !hasSentBindCodeForEmail || !bindCode.trim()}
                  >
                    {bindSubmitting ? '提交中...' : emailBound ? '确认换绑' : '确认绑定'}
                  </Button>
                  </div>
                </form>
              )}
            </div>
          )}

          {onBindApple && showAppleBind && (
            <div
              className={`px-4 py-3 flex flex-col gap-2 ${onBindEmail && showEmailBind ? 'border-t' : ''}`}
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <button
                type="button"
                disabled={appleBound || appleBinding}
                onClick={() => void handleBindAppleClick()}
                className="w-full flex items-center justify-between gap-3 text-left min-h-[44px] cursor-pointer disabled:cursor-default"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium xq-text-primary">Apple ID 一键登录</div>
                  <div className="text-xs xq-text-muted mt-0.5">
                    {appleBound
                      ? '已关联 Apple ID · 可在 iOS 端直接一键登录'
                      : '关联后可在 iPhone / iPad 通过面容或触控 ID 一键登录'}
                  </div>
                </div>
                <span
                  className="text-xs whitespace-nowrap shrink-0"
                  style={{ color: appleBound ? 'var(--xq-accent-jade)' : 'var(--xq-accent-gold)' }}
                >
                  {appleBound ? '已绑定' : appleBinding ? '授权中…' : '去绑定'}
                </span>
              </button>
              {appleBindSuccess && (
                <div className="text-xs" style={{ color: 'var(--xq-accent-jade)' }}>
                  {appleBindSuccess}
                </div>
              )}
              {appleBindError && (
                <div className="text-xs" style={{ color: 'var(--xq-accent-crimson)' }}>
                  {appleBindError}
                </div>
              )}
            </div>
          )}

          {onRedeemCode && effectiveRedeemUiEnabled && (
            <div
              className={`px-4 py-3 flex flex-col gap-2 ${(onBindEmail && showEmailBind) || (onBindApple && showAppleBind) ? 'border-t' : ''}`}
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <button
                type="button"
                onClick={() => {
                  setShowRedeem((v) => !v);
                  setRedeemError(null);
                  setRedeemSuccess(null);
                }}
                className="w-full flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium xq-text-primary">激活码 / 早鸟码兑换</div>
                  <div className="text-xs xq-text-muted mt-0.5">升级云端额度与设备数</div>
                </div>
                <span className="text-xs whitespace-nowrap shrink-0" style={{ color: 'var(--xq-accent-gold)' }}>
                  {showRedeem ? '收起' : '兑换'}
                </span>
              </button>
              {redeemSuccess && (
                <div className="text-xs font-medium flex items-center gap-1.5" style={{ color: 'var(--xq-accent-jade)' }}>
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>{redeemSuccess}</span>
                </div>
              )}
              {showRedeem && (
                <div className="flex items-center gap-2 pb-1">
                  <input
                    type="text"
                    value={redeemInput}
                    onChange={(e) => setRedeemInput(e.target.value)}
                    placeholder="输入激活码 / 早鸟码 / 棋友邀请码 (REF-...)"
                    className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl xq-elevated border text-xs xq-text-primary focus:outline-none focus:border-[var(--xq-accent-gold)]"
                    style={{ borderColor: 'var(--xq-border-strong)' }}
                  />
                  <Button
                    variant="primary"
                    disabled={redeeming || !redeemInput.trim()}
                    onClick={() => {
                      const submitted = redeemInput.trim();
                      if (!submitted || redeeming) return;
                      setRedeeming(true);
                      setRedeemError(null);
                      setRedeemSuccess(null);
                      void onRedeemCode(submitted)
                        .then((res) => {
                          setRedeemInput('');
                          setShowRedeem(false);
                          const expiryText = formatExpiryDate(res.expiresAt);
                          const msg = submitted.toUpperCase().startsWith('REF')
                            ? '邀请码绑定成功，双方已各获赠 7 天 Pro 体验与 20 AI 算力积分'
                            : `兑换成功：已开通${formatPlanLabel(res.planCode)}${expiryText ? `，有效期至 ${expiryText}` : ''}`;
                          setRedeemSuccess(msg);
                          onRedeemSuccessNotice(msg);
                        })
                        .catch((err) => {
                          setRedeemError(formatRedeemError(err));
                        })
                        .finally(() => setRedeeming(false));
                    }}
                    className="shrink-0"
                  >
                    {redeeming ? '兑换中…' : '兑换'}
                  </Button>
                </div>
              )}
              {redeemError && (
                <div className="text-xs" style={{ color: 'var(--xq-accent-crimson)' }}>{redeemError}</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 象棋X 电脑桌面端协同卡片 */}
      <div
        className="rounded-2xl border xq-surface p-4 flex flex-col gap-3"
        style={{ borderColor: 'var(--xq-border-subtle)' }}
      >
        <div className="flex items-start gap-2.5">
          <Monitor className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--xq-accent-gold)' }} />
          <div className="min-w-0 flex-1 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[13.5px] font-semibold xq-text-primary">象棋X 电脑桌面版</span>
              <span className="px-2 py-0.5 rounded-full xq-elevated text-xs xq-text-muted font-mono-tabular whitespace-nowrap">
                Win · macOS · Linux
              </span>
            </div>
            <div className="text-xs xq-text-secondary leading-relaxed">
              支持多路专业引擎深算、整局复盘与棋盘自动连线；同一账号登录，手机与电脑棋谱实时互通。
            </div>
          </div>
        </div>
        <Button
          variant="secondary"
          size="sm"
          fullWidth
          onClick={() => {
            void copyTextCrossPlatform(OFFICIAL_WEBSITE_URL).then((ok) => {
              if (!ok) return;
              setCopiedDesktopUrl(true);
              setTimeout(() => setCopiedDesktopUrl(false), 2200);
            });
          }}
        >
          {copiedDesktopUrl ? (
            <>
              <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
              <span>已复制 {OFFICIAL_WEBSITE_URL}，电脑浏览器打开即可</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 shrink-0 xq-text-muted" />
              <span>复制官网地址 · xiangqix.com</span>
            </>
          )}
        </Button>
      </div>

      {/* 帮助与合规统一分组（合并客服、隐私与协议，消除碎片化多卡叠罗汉） */}
      <GroupedCard title="帮助与协议">
        <WeappContactButton variant="row" />
        {!isMiniProgram && (
          <button
            type="button"
            onClick={() => openExternalUrlCrossPlatform('https://xiangqix.com/privacy')}
            className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <FileText className="w-4 h-4 shrink-0 xq-text-muted" />
              <span className="text-xs font-medium xq-text-primary truncate">《隐私政策》</span>
            </span>
            <ChevronRight className="w-4 h-4 shrink-0 xq-text-muted" />
          </button>
        )}
        {!isMiniProgram && (
          <button
            type="button"
            onClick={() => openExternalUrlCrossPlatform('https://xiangqix.com/terms')}
            className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <FileText className="w-4 h-4 shrink-0 xq-text-muted" />
              <span className="text-xs font-medium xq-text-primary truncate">《用户协议》</span>
            </span>
            <ChevronRight className="w-4 h-4 shrink-0 xq-text-muted" />
          </button>
        )}
        {!isMiniProgram && (
          <button
            type="button"
            onClick={() => openExternalUrlCrossPlatform('https://xiangqix.com/privacy#sdk')}
            className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <ShieldCheck className="w-4 h-4 shrink-0 xq-text-muted" />
              <span className="text-xs font-medium xq-text-primary truncate">《第三方 SDK 清单》</span>
            </span>
            <ChevronRight className="w-4 h-4 shrink-0 xq-text-muted" />
          </button>
        )}
        {!isMiniProgram && icpFilingNo && (
          <button
            type="button"
            onClick={() => openExternalUrlCrossPlatform('https://beian.miit.gov.cn')}
            className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
          >
            <span className="text-xs xq-text-muted truncate">APP 备案号：{icpFilingNo}</span>
            <ChevronRight className="w-4 h-4 shrink-0 xq-text-muted" />
          </button>
        )}
      </GroupedCard>

      {/* 账号操作统一分组（退出登录 + 永久注销，置于底部防误触） */}
      {session.isLoggedIn && (
        <GroupedCard title="账号操作">
          {confirmLogout ? (
            <div className="px-4 py-3 flex flex-col gap-2.5">
              <span className="text-xs xq-text-secondary">退出后本机棋谱、段位与收藏仍会保留</span>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={() => setConfirmLogout(false)}>
                  取消
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    setConfirmLogout(false);
                    onLogout();
                  }}
                >
                  确认退出登录
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer min-h-[52px] hover:bg-[var(--xq-bg-hover)] transition-colors"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium xq-text-primary">退出登录</div>
                <div className="text-xs xq-text-muted mt-0.5">切换其他账号，本地数据不会丢失</div>
              </div>
              <LogOut className="w-4 h-4 shrink-0 xq-text-muted" />
            </button>
          )}
          {canDeleteAccount && (
            <button
              type="button"
              onClick={onOpenDeleteAccount}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer min-h-[52px] hover:bg-[var(--xq-bg-hover)] transition-colors"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium xq-text-primary">注销云端账号</div>
                <div className="text-xs xq-text-muted mt-0.5">
                  永久删除云端棋谱、关联身份与所有设备会话
                </div>
              </div>
              <span
                className="text-xs font-medium whitespace-nowrap shrink-0"
                style={{ color: 'var(--xq-accent-crimson)' }}
              >
                去注销
              </span>
            </button>
          )}
        </GroupedCard>
      )}

      {/* 本地引擎运行状态（默认折叠，置于页尾供诊断核验） */}
      <div className="pt-1 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => setShowEngineDiagnostics((prev) => !prev)}
          aria-expanded={showEngineDiagnostics}
          className="w-full min-h-[44px] px-2 py-1 flex items-center justify-center gap-1 text-xs xq-text-muted hover:text-[var(--xq-text-secondary)] cursor-pointer transition-colors"
        >
          <span>{showEngineDiagnostics ? '收起本地引擎状态' : '本地引擎状态'}</span>
          <ChevronRight
            className={`w-3.5 h-3.5 shrink-0 transition-transform ${showEngineDiagnostics ? 'rotate-90' : ''}`}
          />
        </button>
        {showEngineDiagnostics && <EngineStatusBadge variant="card" />}
      </div>
    </div>
  );
};
