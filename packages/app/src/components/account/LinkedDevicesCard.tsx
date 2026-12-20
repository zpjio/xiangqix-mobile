import React, { useState } from 'react';
import { Laptop, Monitor, Smartphone, Trash2 } from 'lucide-react';
import { formatSyncRelativeTime, type LinkedDevice } from '@xiangqix/core';
import { Button } from '../ui';

export interface LinkedDevicesCardProps {
  devices: LinkedDevice[];
  isLoggedIn: boolean;
  platformLabel: string;
  onRemoveDevice: (deviceId: string) => void;
}

function renderDeviceIcon(platform: LinkedDevice['platform']) {
  if (platform === 'mobile') return Smartphone;
  if (platform === 'desktop-mac' || platform === 'desktop-win') return Laptop;
  return Monitor;
}

/**
 * 独立拆分的已绑定终端列表卡片：封装单台/批量下线二次确认态并复用统一 Button 原语。
 */
export const LinkedDevicesCard: React.FC<LinkedDevicesCardProps> = React.memo(({
  devices,
  isLoggedIn,
  platformLabel,
  onRemoveDevice,
}) => {
  const [confirmRemoveDeviceId, setConfirmRemoveDeviceId] = useState<string | null>(null);
  const [confirmRemoveAllOthers, setConfirmRemoveAllOthers] = useState(false);

  const otherDevices = devices.filter((d) => !d.isCurrent);

  return (
    <div
      className="rounded-2xl xq-surface border overflow-hidden"
      style={{ borderColor: 'var(--xq-border-subtle)' }}
    >
      <div
        className="px-4 py-3 border-b flex items-center justify-between gap-2"
        style={{ borderColor: 'var(--xq-border-subtle)' }}
      >
        <span className="text-xs font-semibold xq-text-primary">
          已绑定终端 ({devices.length})
        </span>
        {isLoggedIn && otherDevices.length >= 2 ? (
          confirmRemoveAllOthers ? (
            <div className="flex items-center gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setConfirmRemoveAllOthers(false)}
              >
                取消
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  for (const dev of otherDevices) onRemoveDevice(dev.id);
                  setConfirmRemoveAllOthers(false);
                }}
              >
                确认全下线
              </Button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmRemoveAllOthers(true)}
              className="min-h-[44px] sm:min-h-[32px] px-1 text-xs font-medium cursor-pointer"
              style={{ color: 'var(--xq-accent-crimson)' }}
            >
              下线其他全部
            </button>
          )
        ) : (
          <span className="text-xs xq-text-muted">{platformLabel}</span>
        )}
      </div>

      <div>
        {devices.map((dev, idx) => {
          const DevIcon = renderDeviceIcon(dev.platform);
          const confirmingThis = confirmRemoveDeviceId === dev.id;
          return (
            <div
              key={dev.id}
              className={`px-4 py-3 flex items-center justify-between gap-3 min-h-[56px] ${idx > 0 ? 'border-t' : ''}`}
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-9 h-9 rounded-xl xq-elevated border flex items-center justify-center shrink-0"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <DevIcon className="w-4 h-4 xq-text-secondary" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold xq-text-primary truncate">
                    {dev.name}
                    {dev.isCurrent && (
                      <span className="font-normal ml-1.5" style={{ color: 'var(--xq-accent-jade)' }}>
                        · 本机
                      </span>
                    )}
                  </div>
                  <div className="text-xs xq-text-muted truncate font-mono-tabular">
                    {dev.appLabel} · {dev.isCurrent ? dev.locationHint : formatSyncRelativeTime(dev.lastActiveAt)}
                  </div>
                </div>
              </div>

              {!dev.isCurrent && isLoggedIn && (
                confirmingThis ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setConfirmRemoveDeviceId(null)}
                    >
                      取消
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        setConfirmRemoveDeviceId(null);
                        onRemoveDevice(dev.id);
                      }}
                    >
                      确认下线
                    </Button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveDeviceId(dev.id)}
                    aria-label={`移除终端 ${dev.name}`}
                    className="min-w-[44px] min-h-[44px] -mr-1.5 rounded-xl xq-text-muted hover:text-[var(--xq-accent-crimson)] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
});
