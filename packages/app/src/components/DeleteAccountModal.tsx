import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, ShieldAlert, Trash2 } from 'lucide-react';
import {
  AccountProfile,
  EntitlementsResponse,
  mapDeleteAccountErrorCode,
} from '@xiangqix/core';
import { ApiProblemError } from '@/adapters/backendApi';
import { detectPlatformEnvironment } from '@/adapters/platformBridge';
import { BottomSheetModal, Button } from './ui';

interface DeleteAccountModalProps {
  open: boolean;
  profile: AccountProfile | null;
  entitlements?: EntitlementsResponse | null;
  onClose: () => void;
  onConfirmDelete: (options: { clearLocalData: boolean }) => Promise<void>;
  onDeleted: (clearedLocalData: boolean) => void;
}

function formatDeleteAccountError(err: unknown): string {
  if (err instanceof ApiProblemError) {
    return (
      mapDeleteAccountErrorCode(err.code, err.status) ||
      err.detail ||
      err.message ||
      '注销云端账号失败，请稍后重试'
    );
  }
  if (err instanceof Error) {
    return err.message || '注销云端账号失败，请稍后重试';
  }
  return '注销云端账号失败，请稍后重试';
}

export const DeleteAccountModal: React.FC<DeleteAccountModalProps> = ({
  open,
  profile,
  entitlements,
  onClose,
  onConfirmDelete,
  onDeleted,
}) => {
  const [clearLocalData, setClearLocalData] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setClearLocalData(false);
      setAcknowledged(false);
      setSubmitting(false);
      setErrorText(null);
    }
  }, [open]);

  const hasPaidPlan = Boolean(entitlements?.planCode && entitlements.planCode !== 'free');
  const hasAppleContext =
    process.env.TARO_ENV !== 'weapp' &&
    (detectPlatformEnvironment().isIosNative ||
      profile?.authMethod === 'apple' ||
      Boolean(profile?.providers?.includes('apple')));

  const handleConfirm = async () => {
    if (!acknowledged || submitting || !profile) return;
    setErrorText(null);
    setSubmitting(true);
    try {
      await onConfirmDelete({ clearLocalData });
      onDeleted(clearLocalData);
      onClose();
    } catch (err) {
      setErrorText(formatDeleteAccountError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheetModal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="永久注销云端账号"
      titleIcon={
        <ShieldAlert
          className="w-4 h-4 shrink-0"
          style={{ color: 'var(--xq-accent-crimson)' }}
        />
      }
      closeLabel="关闭注销账号窗口"
      maxWidthClass="sm:max-w-[420px]"
      zIndexClass="z-[var(--xq-z-dialog,70)]"
    >
      <div className="flex flex-col gap-3.5 pt-0.5">
        {profile && (
          <div
            className="rounded-2xl border px-3.5 py-3 xq-surface flex items-center justify-between gap-2.5"
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold xq-text-primary truncate">
                {profile.nickname}
              </div>
              <div className="text-xs xq-text-muted font-mono-tabular truncate mt-0.5">
                {profile.identifierMask || profile.uid}
              </div>
            </div>
            {hasPaidPlan && entitlements && (
              <span
                className="px-2 py-0.5 rounded-full text-xs font-semibold shrink-0"
                style={{
                  backgroundColor: 'var(--xq-crimson-soft-bg)',
                  color: 'var(--xq-accent-crimson)',
                }}
              >
                {entitlements.planName}将被清除
              </span>
            )}
          </div>
        )}

        <div
          className="rounded-2xl border px-3.5 py-3 flex flex-col gap-2 text-xs leading-relaxed"
          style={{
            borderColor: 'rgba(182, 54, 47, 0.36)',
            backgroundColor: 'rgba(182, 54, 47, 0.08)',
          }}
        >
          <div
            className="font-semibold flex items-center gap-1.5"
            style={{ color: 'var(--xq-accent-crimson)' }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>注销前请确认以下不可逆影响：</span>
          </div>
          <div className="flex flex-col gap-1.5 xq-text-secondary">
            <div>
              {hasAppleContext
                ? '• 云端保存的全部棋谱、错题档案、段位战绩及绑定微信/Apple/邮箱身份将被永久删除，已关联的 Apple 登录授权也会同步撤销且无法恢复。'
                : '• 云端保存的全部棋谱、错题档案、段位战绩及绑定微信/邮箱身份将被永久删除且无法恢复。'}
            </div>
            <div>• 当前已登录的所有手机、网页与桌面端设备会话会立即下线失效。</div>
            <div>
              {process.env.TARO_ENV === 'weapp' || detectPlatformEnvironment().isNativeApp
                ? '• 账号下剩余的积分与站内消息将一并清除且不可恢复。'
                : '• 账号下剩余的会员时长、权益配额与站内消息将一并清除且不可退还或找回。'}
            </div>
          </div>
        </div>

        {/* 可选：是否同时清理本机离线缓存 */}
        <button
          type="button"
          role="checkbox"
          aria-checked={clearLocalData}
          onClick={() => setClearLocalData((v) => !v)}
          className="w-full rounded-xl border px-3 py-2.5 xq-surface flex items-start gap-2.5 text-left cursor-pointer"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <span
            className="w-5 h-5 mt-0.5 rounded-md border flex items-center justify-center shrink-0 transition-colors"
            style={
              clearLocalData
                ? {
                    backgroundColor: 'var(--xq-accent-gold)',
                    borderColor: 'var(--xq-accent-gold)',
                    color: 'var(--xq-text-on-danger)',
                  }
                : {
                    backgroundColor: 'var(--xq-bg-elevated)',
                    borderColor: 'var(--xq-border-strong)',
                  }
            }
          >
            {clearLocalData && <Check className="w-3.5 h-3.5 stroke-[2.8]" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium xq-text-primary">
              同时清空本机离线棋谱、错题与段位记录
            </div>
            <div className="text-xs xq-text-muted mt-0.5 leading-relaxed">
              默认不勾选，仅删除云端账号并保留本机离线数据供继续单机练棋。
            </div>
          </div>
        </button>

        {/* 必选：确认已知晓不可撤销 */}
        <button
          type="button"
          role="checkbox"
          aria-checked={acknowledged}
          onClick={() => {
            setAcknowledged((v) => !v);
            if (errorText) setErrorText(null);
          }}
          className="w-full rounded-xl px-1 py-1 flex items-start gap-2.5 text-left cursor-pointer"
        >
          <span
            className="w-5 h-5 mt-0.5 rounded-md border flex items-center justify-center shrink-0 transition-colors"
            style={
              acknowledged
                ? {
                    backgroundColor: 'var(--xq-accent-crimson)',
                    borderColor: 'var(--xq-accent-crimson)',
                    color: 'var(--xq-text-on-danger)',
                  }
                : {
                    backgroundColor: 'var(--xq-bg-elevated)',
                    borderColor: 'var(--xq-border-strong)',
                  }
            }
          >
            {acknowledged && <Check className="w-3.5 h-3.5 stroke-[2.8]" />}
          </span>
          <span className="text-xs xq-text-secondary leading-relaxed select-none">
            我已知晓注销账号不可撤销，云端数据与权益将永久删除
          </span>
        </button>

        {errorText && (
          <div
            className="text-xs flex items-start gap-1.5 px-1 leading-relaxed"
            style={{ color: 'var(--xq-accent-crimson)' }}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{errorText}</span>
          </div>
        )}

        <div className="flex flex-col gap-2 pt-1">
          <Button
            variant="danger"
            fullWidth
            disabled={!acknowledged || submitting || !profile}
            onClick={() => void handleConfirm()}
            className="min-h-[46px]"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>{submitting ? '正在永久注销…' : '确认永久注销账号'}</span>
          </Button>
          <Button
            variant="secondary"
            fullWidth
            disabled={submitting}
            onClick={onClose}
          >
            取消
          </Button>
        </div>
      </div>
    </BottomSheetModal>
  );
};
