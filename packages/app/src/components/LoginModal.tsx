import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ApiProblemError,
  type DeviceLimitPayload,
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

export const LoginModal: React.FC<LoginModalProps> = ({
  open,
  progress,
  onClose,
  onLoginSuccess,
}) => {
  const isWeapp = process.env.TARO_ENV === 'weapp';
  const [agreed, setAgreed] = useState(false);
  const [deviceLimit, setDeviceLimit] = useState<DeviceLimitPayload | null>(null);
  const [agreeShake, setAgreeShake] = useState(false);
  const [policyDoc, setPolicyDoc] = useState<'terms' | 'privacy' | null>(null);

  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [showAdvancedServer, setShowAdvancedServer] = useState(false);
  const [apiBaseInput, setApiBaseInput] = useState(() => getCloudApiBase());
  const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const digest = useMemo(() => buildLocalArchiveDigest(progress), [progress]);
  const connInfo = useMemo(() => getBackendConnectionInfo(), []);
  const isCalibrated =
    progress.rankProfile.rankedGames > 0 ||
    Boolean(progress.rankProfile.quickAssessmentCompletedAt);

  useEffect(() => {
    if (!open) {
      setErrorText(null);
      setIsSubmitting(false);
      setAgreeShake(false);
      setPolicyDoc(null);
      if (shakeTimerRef.current) {
        clearTimeout(shakeTimerRef.current);
        shakeTimerRef.current = null;
      }
      return;
    }
    setApiBaseInput(getCloudApiBase());
    void fetchServerMeta().then((m) => {
      if (m) setMeta(m);
    });
  }, [open]);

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
        setDeviceLimit(err.deviceLimit);
        setErrorText(null);
      } else {
        setErrorText(err instanceof Error ? err.message : '微信登录失败，请稍后重试');
      }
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
      maxWidthClass="sm:max-w-[420px]"
    >
      <div className="flex flex-col gap-4 pt-0.5">
        {/* 本机档案保障摘要卡 */}
        <div
          className="rounded-2xl border px-3.5 py-3 xq-surface flex items-start gap-2.5"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <ShieldCheck
            className="w-5 h-5 shrink-0 mt-0.5"
            style={{ color: 'var(--xq-accent-jade)' }}
          />
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-semibold xq-text-primary leading-snug">
              本地功能永久离线免费 · 登录后可跨电脑与手机增量同步
            </div>
            <div className="text-xs xq-text-secondary font-mono-tabular mt-1 leading-relaxed">
              本机档案：
              {isCalibrated ? `${digest.rankName}（${digest.elo} 分）` : '待定级'}
              {' · '}收藏 {digest.savedGamesCount} 局{' · '}错题 {digest.mistakeCount} 道
            </div>
          </div>
        </div>

        {deviceLimit ? (
          <DeviceLimitPanel
            payload={deviceLimit}
            onResolved={(auth) => {
              setDeviceLimit(null);
              onLoginSuccess({
                authMethod: 'weapp',
                rawIdentifier: '',
                auth,
              });
            }}
            onCancel={() => setDeviceLimit(null)}
          />
        ) : weappLoginAllowed ? (
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleWeappLogin()}
              className="w-full min-h-[50px] px-4 rounded-2xl text-[15px] font-semibold text-white flex items-center justify-center gap-2 cursor-pointer transition-opacity active:opacity-90 disabled:opacity-70 shadow-sm"
              style={{ backgroundColor: '#1F9D6B' }}
            >
              <ShieldCheck className="w-5 h-5 shrink-0" />
              <span>{isSubmitting ? '正在微信授权并同步…' : '微信一键登录'}</span>
            </button>

            <p className="text-xs xq-text-secondary leading-relaxed">
              登录后可在「个人中心 → 多端同步」绑定常用邮箱，换设备或微信变动时可用邮箱验证码找回云端棋谱。
            </p>
          </>
        ) : (
          <div
            className="p-3.5 rounded-2xl xq-surface border text-xs leading-relaxed xq-text-secondary"
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            当前环境不支持微信登录。请打开「象棋X」微信小程序完成登录；登录后可在个人中心绑定邮箱作为找回凭证。邮箱验证码不再用于新建账号登录。
          </div>
        )}

        {/* 自定义主题适配协议勾选行 */}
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
                      backgroundColor: '#1F9D6B',
                      borderColor: '#1F9D6B',
                      color: '#FFFFFF',
                    }
                  : {
                      backgroundColor: 'var(--xq-bg-elevated)',
                      borderColor: 'var(--xq-border-strong)',
                    }
              }
            >
              {agreed && <Check className="w-3.5 h-3.5 stroke-[2.8]" />}
            </button>

            <div className="text-xs xq-text-secondary leading-relaxed select-none">
              <span
                onClick={() => {
                  setAgreed((v) => !v);
                  if (errorText) setErrorText(null);
                }}
                className="cursor-pointer"
              >
                我已阅读并同意
              </span>
              <button
                type="button"
                onClick={() => setPolicyDoc((d) => (d === 'terms' ? null : 'terms'))}
                className="font-medium underline-offset-2 hover:underline cursor-pointer mx-0.5"
                style={{ color: 'var(--xq-text-primary)' }}
              >
                《用户协议》
              </button>
              <span>与</span>
              <button
                type="button"
                onClick={() => setPolicyDoc((d) => (d === 'privacy' ? null : 'privacy'))}
                className="font-medium underline-offset-2 hover:underline cursor-pointer mx-0.5"
                style={{ color: 'var(--xq-text-primary)' }}
              >
                《隐私政策》
              </button>
              <span
                onClick={() => {
                  setAgreed((v) => !v);
                  if (errorText) setErrorText(null);
                }}
                className="cursor-pointer"
              >
                （版本 {LEGAL_VERSION}），仅同步我主动保存的棋谱与学习进度。
              </span>
            </div>
          </div>

          {policyDoc && (
            <div
              className="rounded-xl border px-3 py-2.5 xq-elevated text-[11.5px] xq-text-secondary leading-relaxed"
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

        <button
          type="button"
          onClick={onClose}
          className="min-h-[42px] px-4 rounded-xl text-xs font-medium xq-text-secondary hover:text-[var(--xq-text-primary)] cursor-pointer transition-colors mx-auto"
        >
          暂不登录，继续离线使用
        </button>

        {/* 同步网关配置（可折叠） */}
        <div
          className="pt-3 border-t text-[11px] xq-text-muted space-y-2"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <button
            type="button"
            onClick={() => setShowAdvancedServer((v) => !v)}
            className="flex items-center gap-1.5 xq-text-muted hover:text-[var(--xq-text-primary)] mx-auto cursor-pointer transition-colors"
          >
            <SlidersHorizontal className="w-3 h-3 shrink-0" />
            <span>同步网关：{connInfo.endpointLabel}</span>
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
      </div>
    </BottomSheetModal>
  );
};
