import React, { useEffect, useState } from 'react';
import { Cpu, RefreshCw, ShieldCheck, Loader2 } from 'lucide-react';
import { type NnueBackendStatus } from '@xiangqix/core/engine';
import { engineClient } from '@/adapters/engineClient';
import { BottomSheetModal } from './ui';

interface EngineStatusBadgeProps {
  /** 紧凑模式用于顶栏/分析栏；card 模式用于设置页状态卡 */
  variant?: 'pill' | 'card';
  lastDepth?: number;
  lastNodes?: number;
  lastBackend?: 'nnue' | 'wasm-hce' | 'ts';
}

function formatVersionShort(engineRef?: string): string {
  const raw = (engineRef || 'v4.0').trim();
  const match = raw.match(/v?(\d+\.\d+)/i);
  return match ? `v${match[1]}` : 'v4.0';
}

function getStatusMeta(status: NnueBackendStatus, lastBackend?: 'nnue' | 'wasm-hce' | 'ts') {
  const effective = lastBackend || status.backend || 'ts';
  const version = formatVersionShort(status.engineRef);

  if (effective === 'nnue' || status.state === 'ready') {
    return {
      version,
      statusText: '已就绪',
      pillLabel: `引擎 ${version}`,
      dotColor: 'var(--xq-accent-jade)',
      textColor: 'var(--xq-accent-jade)',
      borderColor: 'var(--xq-jade-border)',
      bgColor: 'var(--xq-jade-soft-bg)',
      canRetry: false,
      isLoading: false,
    };
  }
  if (status.state === 'loading') {
    return {
      version,
      statusText: '加载中…',
      pillLabel: '加载中',
      dotColor: 'var(--xq-accent-gold)',
      textColor: 'var(--xq-accent-gold)',
      borderColor: 'var(--xq-gold-border)',
      bgColor: 'var(--xq-gold-soft-bg)',
      canRetry: false,
      isLoading: true,
    };
  }
  if (status.state === 'wasm-hce') {
    return {
      version,
      statusText: '基础就绪',
      pillLabel: '基础就绪',
      dotColor: 'var(--xq-accent-gold)',
      textColor: 'var(--xq-accent-gold)',
      borderColor: 'var(--xq-gold-border)',
      bgColor: 'var(--xq-gold-soft-bg)',
      canRetry: true,
      isLoading: false,
    };
  }
  if (status.state === 'failed') {
    const hasHce = effective === 'wasm-hce';
    return {
      version,
      statusText: hasHce ? '基础就绪' : '未就绪',
      pillLabel: hasHce ? '基础就绪' : '未就绪',
      dotColor: hasHce ? 'var(--xq-accent-gold)' : 'var(--xq-eval-red)',
      textColor: hasHce ? 'var(--xq-accent-gold)' : 'var(--xq-eval-red)',
      borderColor: hasHce ? 'var(--xq-gold-border)' : 'var(--xq-crimson-border)',
      bgColor: hasHce ? 'var(--xq-gold-soft-bg)' : 'var(--xq-crimson-soft-bg)',
      canRetry: true,
      isLoading: false,
    };
  }
  return {
    version,
    statusText: '待初始化',
    pillLabel: '待初始化',
    dotColor: 'var(--xq-text-muted)',
    textColor: 'var(--xq-text-muted)',
    borderColor: 'var(--xq-border-subtle)',
    bgColor: 'transparent',
    canRetry: true,
    isLoading: false,
  };
}

export const EngineStatusBadge: React.FC<EngineStatusBadgeProps> = ({
  variant = 'pill',
  lastBackend,
}) => {
  const [status, setStatus] = useState<NnueBackendStatus>(() => engineClient.getNnueStatus());
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    return engineClient.subscribeNnueStatus(setStatus);
  }, []);

  const meta = getStatusMeta(status, lastBackend);

  const handleRetry = (e: React.MouseEvent) => {
    e.stopPropagation();
    engineClient.retryNnueLoad();
  };

  if (variant === 'card') {
    return (
      <div
        className="rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2"
        style={{
          borderColor: meta.borderColor,
          backgroundColor: meta.bgColor,
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          {meta.isLoading ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" style={{ color: meta.textColor }} />
          ) : (
            <Cpu className="w-4 h-4 shrink-0" style={{ color: meta.textColor }} />
          )}
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <span className="font-semibold xq-text-primary whitespace-nowrap">
              本地引擎 {meta.version}
            </span>
            <span className="font-medium whitespace-nowrap" style={{ color: meta.textColor }}>
              {meta.statusText}
            </span>
          </div>
        </div>
        {meta.canRetry && (
          <button
            type="button"
            onClick={handleRetry}
            className="min-h-[38px] px-3 rounded-lg xq-btn-secondary text-xs font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>重试</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        title={`本地引擎 ${meta.version} · ${meta.statusText}`}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium whitespace-nowrap cursor-pointer transition-opacity hover:opacity-90"
        style={{
          color: meta.textColor,
          borderColor: meta.borderColor,
          backgroundColor: meta.bgColor,
        }}
      >
        {meta.isLoading ? (
          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
        ) : (
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: meta.dotColor }}
          />
        )}
        <span>{meta.pillLabel}</span>
      </button>

      <BottomSheetModal
        open={expanded}
        onClose={() => setExpanded(false)}
        title="本地引擎状态"
        closeLabel="关闭引擎状态"
        maxWidthClass="sm:max-w-[380px]"
      >
        <div className="flex flex-col gap-3">
          <div
            className="rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2"
            style={{
              borderColor: meta.borderColor,
              backgroundColor: meta.bgColor,
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: meta.textColor }} />
              <span className="text-xs font-semibold xq-text-primary whitespace-nowrap">
                本地引擎 {meta.version}
              </span>
            </div>
            <span className="text-xs font-medium whitespace-nowrap" style={{ color: meta.textColor }}>
              {meta.statusText}
            </span>
          </div>

          {meta.canRetry && (
            <button
              type="button"
              onClick={handleRetry}
              className="min-h-[44px] w-full rounded-xl xq-btn-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>重试加载</span>
            </button>
          )}
        </div>
      </BottomSheetModal>
    </div>
  );
};
