import React, { useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import {
  AccountSessionState,
  EntitlementsResponse,
  UserProgress,
} from '@xiangqix/core';
import { Button, ToggleSwitch } from '../ui';
import { LinkedDevicesCard } from './LinkedDevicesCard';

export interface CloudSyncSummary {
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  color: string;
  title: string;
  detail: string;
  spinning: boolean;
}

export interface CloudSyncScopeItem {
  label: string;
  count: string;
  detail: string;
}

export interface CloudSyncPaneProps {
  session: AccountSessionState;
  progress: UserProgress;
  entitlements?: EntitlementsResponse | null;
  cloudSyncError?: string | null;
  syncSummary: CloudSyncSummary;
  syncScopeItems: CloudSyncScopeItem[];
  syncNotice: string | null;
  onSetSyncNotice: (notice: string | null) => void;
  canShowH5Billing: boolean;
  onOpenMembershipSheet: () => void;
  onOpenLogin: () => void;
  onTriggerSync: () => void;
  onToggleSyncPrefs: (enabled: boolean) => void;
  onResolveConflict: (strategy: 'merge' | 'cloud-override') => void;
  onRemoveDevice: (deviceId: string) => void;
  platformLabel: string;
}

function formatExpiryDate(ts: number): string {
  const dt = new Date(ts);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const CloudSyncPane: React.FC<CloudSyncPaneProps> = ({
  session,
  progress,
  entitlements,
  cloudSyncError,
  syncSummary,
  syncScopeItems,
  syncNotice,
  onSetSyncNotice,
  canShowH5Billing,
  onOpenMembershipSheet,
  onOpenLogin,
  onTriggerSync,
  onToggleSyncPrefs,
  onResolveConflict,
  onRemoveDevice,
  platformLabel,
}) => {
  const [showEntitlementDetails, setShowEntitlementDetails] = useState(false);
  const SyncIcon = syncSummary.icon;

  return (
    <div className="flex flex-col gap-3.5">
      {/* 同步状态与触发操作 */}
      <div
        className="p-4 rounded-2xl xq-surface border flex flex-col gap-3"
        style={{ borderColor: 'var(--xq-border-subtle)' }}
      >
        <div className="flex items-start gap-2.5">
          <SyncIcon
            className={`w-4 h-4 shrink-0 mt-0.5 ${syncSummary.spinning ? 'animate-spin' : ''}`}
            style={{ color: syncSummary.color }}
          />
          <div className="min-w-0">
            <div className="text-[13px] font-semibold xq-text-primary">{syncSummary.title}</div>
            <div className="text-xs xq-text-secondary mt-0.5 leading-relaxed">
              {syncSummary.detail}
            </div>
          </div>
        </div>

        {session.isLoggedIn ? (
          <>
            {entitlements && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold xq-text-primary truncate min-w-0">
                    {!canShowH5Billing && entitlements.planCode !== 'free'
                      ? '云端专业权益'
                      : entitlements.planName}
                  </span>
                  {entitlements.planCode !== 'free' && (
                    <span className="text-xs px-2 py-0.5 rounded-full xq-elevated xq-text-secondary font-mono-tabular whitespace-nowrap shrink-0">
                      {entitlements.expiresAt ? `${formatExpiryDate(entitlements.expiresAt)} 到期` : '永久有效'}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 text-xs font-mono-tabular xq-text-secondary">
                  <span>
                    云棋谱 {entitlements.usage.syncedGames}/{entitlements.features.maxSyncedGames}
                  </span>
                  <span className="shrink-0">
                    设备 {entitlements.usage.activeDevices}/{entitlements.features.maxDevices}
                  </span>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden xq-elevated">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(
                        100,
                        entitlements.features.maxSyncedGames > 0
                          ? Math.round(
                              (entitlements.usage.syncedGames / entitlements.features.maxSyncedGames) * 100
                            )
                          : 0
                      )}%`,
                      backgroundColor: 'var(--xq-accent-jade)',
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="xq-text-muted">双端账号权益实时互通</span>
                  <button
                    type="button"
                    onClick={() => setShowEntitlementDetails((v) => !v)}
                    className="xq-text-secondary hover:xq-text-primary cursor-pointer underline"
                  >
                    {showEntitlementDetails ? '收起权益明细' : '查看当前权益明细'}
                  </button>
                </div>
                {showEntitlementDetails && (
                  <div
                    className="p-2.5 rounded-xl xq-elevated border text-xs xq-text-secondary flex flex-col gap-1"
                    style={{ borderColor: 'var(--xq-border-subtle)' }}
                  >
                    <div>• 云同步棋谱上限：{entitlements.features.maxSyncedGames} 局（本机无限保存）</div>
                    <div>• 同时登录设备数：{entitlements.features.maxDevices} 台</div>
                    <div>• 整局引擎复盘同步：{entitlements.features.syncReview ? '已开启（桌面→手机）' : '仅本机保留'}</div>
                    <div>
                      • 精选谱库频道：
                      {entitlements.features.cloudBookChannel === 'pro'
                        ? canShowH5Billing
                          ? 'Pro 专业频道'
                          : '专业频道'
                        : '基础频道'}
                    </div>
                    <div>
                      • 手机/小程序支招、复盘、残局提示：
                      {entitlements.planCode !== 'free'
                        ? canShowH5Billing
                          ? 'Pro 专享免积分'
                          : '已同步专业权益（免积分）'
                        : '每日免费额度 + 积分'}
                    </div>
                    {(canShowH5Billing || entitlements.features.linkAutoPlay) && (
                      <div>
                        • 桌面端连线自动走棋：{entitlements.features.linkAutoPlay ? '已解锁' : '未解锁（观棋模式可用）'}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <Button
              variant="primary"
              fullWidth
              disabled={session.sync.status === 'syncing'}
              onClick={() => {
                onSetSyncNotice(null);
                onTriggerSync();
              }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${session.sync.status === 'syncing' ? 'animate-spin' : ''}`} />
              <span>{session.sync.status === 'syncing' ? '同步中…' : '立即同步'}</span>
            </Button>

            {canShowH5Billing && (
              <Button
                variant="secondary"
                fullWidth
                onClick={onOpenMembershipSheet}
                className="border-[var(--xq-accent-gold)]/50 text-[var(--xq-accent-gold)]"
              >
                <Award className="w-3.5 h-3.5" />
                <span>
                  {entitlements?.planCode && entitlements.planCode !== 'free'
                    ? '续费 / 升级 Pro（双端通用）'
                    : '升级象棋X Pro（双端通用）'}
                </span>
              </Button>
            )}
          </>
        ) : (
          <Button variant="primary" fullWidth onClick={onOpenLogin}>
            登录同步手机与电脑端记录
          </Button>
        )}

        {cloudSyncError && (
          <div className="text-xs flex items-start gap-1.5" style={{ color: 'var(--xq-accent-crimson)' }}>
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{cloudSyncError}</span>
          </div>
        )}

        {syncNotice && (
          <div className="text-xs flex items-center gap-1.5" style={{ color: 'var(--xq-accent-jade)' }}>
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{syncNotice}</span>
          </div>
        )}

        {/* 多端并发冲突决策区 */}
        {session.isLoggedIn && session.sync.status === 'conflict' && session.sync.conflict && (
          <div
            className="p-3 rounded-xl xq-elevated border flex flex-col gap-2"
            style={{ borderColor: 'var(--xq-radar-warn)' }}
          >
            <div className="text-xs font-semibold xq-text-primary">
              其他设备有新记录 · {session.sync.conflict.sourceDeviceName}
            </div>
            <div className="text-xs xq-text-secondary font-mono-tabular">
              云端：{session.sync.conflict.remoteElo} 分 · 收藏{' '}
              {session.sync.conflict.remoteSavedGamesCount} 局 · 破关{' '}
              {session.sync.conflict.remoteSolvedPuzzlesCount} 题
            </div>
            <div className="flex flex-col gap-1.5 pt-0.5">
              <Button
                variant="primary"
                fullWidth
                onClick={() => {
                  const remoteElo = session.sync.conflict?.remoteElo ?? progress.rankProfile.elo;
                  onResolveConflict('merge');
                  onSetSyncNotice(
                    `已合并双端记录，棋力分对齐至 ${Math.max(progress.rankProfile.elo, remoteElo)}`
                  );
                }}
              >
                保留双端全部记录
              </Button>
              <Button
                variant="secondary"
                fullWidth
                onClick={() => {
                  const remoteElo = session.sync.conflict?.remoteElo ?? progress.rankProfile.elo;
                  onResolveConflict('cloud-override');
                  onSetSyncNotice(`已按其他设备对齐，棋力分同步为 ${remoteElo}`);
                }}
              >
                以另一台设备为准
              </Button>
            </div>
          </div>
        )}

        {/* 跨端偏好同步开关 */}
        <div
          className="pt-3 border-t flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <button
            type="button"
            onClick={() => onToggleSyncPrefs(!session.sync.syncPrefsToCloud)}
            className="min-w-0 flex-1 text-left cursor-pointer"
          >
            <div className="text-xs font-medium xq-text-primary">同步对弈偏好</div>
            <div className="text-xs xq-text-muted mt-0.5">
              主题与音量按各设备独立保存
            </div>
          </button>
          <ToggleSwitch
            checked={session.sync.syncPrefsToCloud}
            onChange={onToggleSyncPrefs}
            ariaLabel="同步对弈偏好"
          />
        </div>
      </div>

      {/* 互通数据清单 */}
      <div
        className="rounded-2xl xq-surface border overflow-hidden"
        style={{ borderColor: 'var(--xq-border-subtle)' }}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <span className="text-xs font-semibold xq-text-primary">同步内容</span>
          <span className="text-xs xq-text-muted">自动合并</span>
        </div>
        <div>
          {syncScopeItems.map((item, idx) => (
            <div
              key={item.label}
              className={`px-4 py-2.5 flex items-center justify-between gap-3 ${idx > 0 ? 'border-t' : ''}`}
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <div className="min-w-0">
                <div className="text-xs font-medium xq-text-primary">{item.label}</div>
                <div className="text-xs xq-text-muted truncate">{item.detail}</div>
              </div>
              <span className="text-xs font-semibold font-mono-tabular xq-text-secondary whitespace-nowrap shrink-0">
                {item.count}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 已绑定终端列表 */}
      <LinkedDevicesCard
        devices={session.sync.devices}
        isLoggedIn={session.isLoggedIn}
        platformLabel={platformLabel}
        onRemoveDevice={onRemoveDevice}
      />
    </div>
  );
};
