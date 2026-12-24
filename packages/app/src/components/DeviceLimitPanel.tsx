import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Laptop, LogOut, Smartphone } from 'lucide-react';
import type { AuthResponse, DeviceInfo } from '@xiangqix/core';
import { evictDevicesAndLogin, type DeviceLimitPayload } from '@/adapters/backendApi';
import { detectPlatformEnvironment } from '@/adapters/platformBridge';

interface DeviceLimitPanelProps {
  payload: DeviceLimitPayload;
  onResolved: (auth: AuthResponse) => void;
  onCancel: () => void;
}

function toTimestampMs(val: string | number | undefined): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function formatLastSeen(val: string | number | undefined): string {
  const ts = toTimestampMs(val);
  if (!ts) return '近期活跃';
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 2) return '刚刚活跃';
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} 天前`;
}

function platformLabel(platform: DeviceInfo['platform']): string {
  switch (platform) {
    case 'weapp':
      return '微信小程序';
    case 'desktop-mac':
      return 'macOS 桌面端';
    case 'desktop-win':
      return 'Windows 桌面端';
    case 'desktop-linux':
      return 'Linux 桌面端';
    case 'ios':
      return 'iOS 端';
    case 'android':
      return 'Android 端';
    default:
      return 'H5 网页端';
  }
}

export const DeviceLimitPanel: React.FC<DeviceLimitPanelProps> = ({
  payload,
  onResolved,
  onCancel,
}) => {
  // 按最近活跃时间升序排列，默认预选最久未活跃的一台设备
  const sortedDevices = useMemo(() => {
    return [...payload.devices]
      .filter((d) => Boolean(d.sessionId))
      .sort((a, b) => toTimestampMs(a.lastSeenAt) - toTimestampMs(b.lastSeenAt));
  }, [payload.devices]);

  // 兼容会员降级后超出多台设备的场景（如 Pro 5台降级为免费 3台，需至少下线 3 台）
  const minRequired = Math.max(1, payload.currentActive - payload.limit + 1);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    const initial = sortedDevices
      .slice(0, minRequired)
      .map((d) => d.sessionId)
      .filter((id): id is string => Boolean(id));
    return new Set(initial);
  });
  const [submitting, setSubmitting] = useState(false);
  const [errText, setErrText] = useState<string | null>(null);

  const canEvict = Boolean(payload.evictionToken) && sortedDevices.length > 0;

  const toggleSelect = (sessionId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(sessionId)) next.delete(sessionId);
      else next.add(sessionId);
      return next;
    });
  };

  const handleConfirmEvict = async (evictAll = false) => {
    if (!payload.evictionToken || submitting) return;
    const ids = evictAll
      ? sortedDevices.map((d) => d.sessionId).filter((id): id is string => Boolean(id))
      : Array.from(selectedIds);
    if (!evictAll && ids.length < minRequired) {
      setErrText(`当前超出设备上限，请至少选择 ${minRequired} 台旧设备下线`);
      return;
    }
    setSubmitting(true);
    setErrText(null);
    try {
      const auth = await evictDevicesAndLogin({
        evictionToken: payload.evictionToken,
        evictSessionIds: ids,
        evictAll,
      });
      onResolved(auth);
    } catch (err) {
      setErrText(err instanceof Error ? err.message : '下线旧设备失败，请返回重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        className="rounded-xl border p-3 flex items-start gap-2.5"
        style={{
          borderColor: 'rgba(196, 134, 42, 0.36)',
          backgroundColor: 'rgba(196, 134, 42, 0.08)',
        }}
      >
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--xq-accent-gold)' }} />
        <div className="min-w-0 text-xs leading-relaxed">
          <div className="font-semibold xq-text-primary">
            当前账号已登录 {payload.currentActive} 台设备（上限 {payload.limit} 台）
          </div>
          <div className="xq-text-secondary mt-0.5">
            {canEvict
              ? `请至少选择 ${minRequired} 台需要下线的旧设备（已默认勾选最久未使用的设备），下线后即可在当前设备登录。`
              : '请先在任意已登录设备的「个人中心 → 多端同步」中移除一台旧设备后，再重新登录。'}
          </div>
        </div>
      </div>

      {canEvict && (
        <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto">
          {sortedDevices.map((dev, idx) => {
            const sid = dev.sessionId || dev.deviceId;
            const checked = selectedIds.has(sid);
            const isDesktop = dev.platform.startsWith('desktop');
            return (
              <button
                key={sid}
                type="button"
                onClick={() => toggleSelect(sid)}
                className={`w-full min-h-[48px] p-2.5 rounded-xl border text-left flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
                  checked ? 'xq-option-selected' : 'xq-elevated hover:bg-[var(--xq-bg-hover)]'
                }`}
                style={{
                  borderColor: checked ? 'var(--xq-accent-gold)' : 'var(--xq-border-subtle)',
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {isDesktop ? (
                    <Laptop className="w-4 h-4 shrink-0 xq-text-secondary" />
                  ) : (
                    <Smartphone className="w-4 h-4 shrink-0 xq-text-secondary" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold xq-text-primary truncate flex items-center gap-1.5">
                      <span>{dev.deviceName || platformLabel(dev.platform)}</span>
                      {idx === 0 && (
                        <span
                          className="text-xs px-1.5 py-0.5 rounded font-medium shrink-0"
                          style={{
                            backgroundColor: 'var(--xq-gold-soft-bg)',
                            color: 'var(--xq-accent-gold)',
                          }}
                        >
                          最久未用
                        </span>
                      )}
                    </div>
                    <div className="text-xs xq-text-muted truncate">
                      {platformLabel(dev.platform)} · {formatLastSeen(dev.lastSeenAt)}
                    </div>
                  </div>
                </div>
                <span
                  className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0"
                  style={{
                    borderColor: checked ? 'var(--xq-accent-gold)' : 'var(--xq-border-strong)',
                    backgroundColor: checked ? 'var(--xq-accent-gold)' : 'transparent',
                    color: '#fff',
                  }}
                >
                  {checked && <Check className="w-3.5 h-3.5" />}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {errText && (
        <div className="text-xs px-1" style={{ color: 'var(--xq-eval-red)' }}>
          {errText}
        </div>
      )}

      {canEvict ? (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={submitting || selectedIds.size < minRequired}
            onClick={() => void handleConfirmEvict(false)}
            className="min-h-[44px] w-full rounded-xl xq-btn-primary text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{submitting ? '正在下线并登录…' : `下线所选 ${selectedIds.size} 台设备并登录`}</span>
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleConfirmEvict(true)}
              className="min-h-[44px] rounded-xl xq-btn-secondary text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              下线全部旧设备
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              className="min-h-[44px] rounded-xl xq-btn-secondary text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              返回
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] w-full rounded-xl xq-btn-secondary text-xs font-semibold cursor-pointer"
        >
          我知道了，返回登录
        </button>
      )}

      <div className="text-xs xq-text-muted text-center">
        {process.env.TARO_ENV === 'weapp' || detectPlatformEnvironment().isNativeApp
          ? '提示：同一账号支持最多 3 台设备同时在线。'
          : '提示：免费账号支持 3 台设备同时在线，象棋X Pro 会员可支持最多 5 台设备。'}
      </div>
    </div>
  );
};
