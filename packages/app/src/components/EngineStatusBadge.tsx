import React, { useEffect, useState } from 'react';
import { Cpu, RefreshCw, ShieldCheck, AlertTriangle, Loader2 } from 'lucide-react';
import { NNUE_NET_MANIFEST, type NnueBackendStatus } from '@xiangqix/core/engine';
import { engineClient } from '@/adapters/engineClient';
import { BottomSheetModal } from './ui';

interface EngineStatusBadgeProps {
  /** 紧凑模式用于顶栏/分析栏；detail 模式用于设置页完整诊断卡 */
  variant?: 'pill' | 'card';
  /** 最近一次搜索的深度/节点（可选，用于向用户证明真实内核生效） */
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
  const ver = formatVersionShort(status.engineRef);
  const verNum = ver.replace(/^v/i, '');
  if (effective === 'nnue' || status.state === 'ready') {
    return {
      label: `引擎 ${ver}`,
      fullTitle: `象棋X ${verNum} 引擎已就绪`,
      backendLabel: 'NNUE 神经网络引擎',
      dotColor: 'var(--xq-accent-jade)',
      textColor: 'var(--xq-accent-jade)',
      borderColor: 'var(--xq-jade-border)',
      bgColor: 'var(--xq-jade-soft-bg)',
      canRetry: false,
      isLoading: false,
    };
  }
  if (status.state === 'loading') {
    const isHce = effective === 'wasm-hce';
    return {
      label: '引擎加速中',
      fullTitle: isHce
        ? `象棋X 标准引擎运行中，正在后台升级至 ${verNum} 引擎…`
        : `正在加载象棋X ${verNum} 引擎…`,
      backendLabel: isHce ? '标准加速引擎' : '基础引擎',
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
      label: '标准引擎',
      fullTitle: `象棋X 标准引擎已就绪（可升级至 ${verNum} NNUE 引擎）`,
      backendLabel: '标准加速引擎',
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
      label: hasHce ? '标准引擎' : '基础引擎',
      fullTitle: hasHce
        ? `当前以标准引擎运行（${verNum} 棋力包未就绪，点击可重试）`
        : `当前以基础引擎运行（${verNum} 棋力包加载失败，点击可重试）`,
      backendLabel: hasHce ? '标准加速引擎' : '基础引擎',
      dotColor: hasHce ? 'var(--xq-accent-gold)' : 'var(--xq-eval-red)',
      textColor: hasHce ? 'var(--xq-accent-gold)' : 'var(--xq-eval-red)',
      borderColor: hasHce ? 'var(--xq-gold-border)' : 'var(--xq-crimson-border)',
      bgColor: hasHce ? 'var(--xq-gold-soft-bg)' : 'var(--xq-crimson-soft-bg)',
      canRetry: true,
      isLoading: false,
    };
  }
  return {
    label: '引擎待命',
    fullTitle: '象棋X 本地引擎等待初始化',
    backendLabel: '待初始化',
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
  lastDepth,
  lastNodes,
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
        className="rounded-xl border p-3 flex flex-col gap-2"
        style={{
          borderColor: meta.borderColor,
          backgroundColor: meta.bgColor,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Cpu className="w-4 h-4 shrink-0" style={{ color: meta.textColor }} />
            <div className="min-w-0">
              <div className="text-xs font-semibold xq-text-primary truncate">{meta.fullTitle}</div>
              <div className="text-xs xq-text-secondary truncate">
                模式：{meta.backendLabel} · 棋力包：{status.net || NNUE_NET_MANIFEST.file}
                {status.state === 'ready' ? ' · 校验通过' : ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRetry}
            disabled={meta.isLoading}
            className="min-h-[38px] px-3 rounded-lg xq-btn-secondary text-xs font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${meta.isLoading ? 'animate-spin' : ''}`} />
            <span>{status.state === 'ready' ? '重新校验' : '重试加载'}</span>
          </button>
        </div>

        {status.url && (
          <div className="text-xs xq-text-muted break-all">
            权重源：{status.url}
          </div>
        )}
        {status.reason && status.state === 'failed' && (
          <div className="text-xs flex items-start gap-1.5" style={{ color: 'var(--xq-eval-red)' }}>
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span className="break-all">失败原因：{status.reason}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        title={meta.fullTitle}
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
        <span>{meta.label}</span>
        {typeof lastDepth === 'number' && lastDepth > 0 && (
          <span className="font-mono-tabular opacity-80">· D{lastDepth}</span>
        )}
      </button>

      <BottomSheetModal
        open={expanded}
        onClose={() => setExpanded(false)}
        title="象棋X 本地引擎状态"
        closeLabel="关闭引擎状态"
        maxWidthClass="sm:max-w-[380px]"
      >
        <div className="flex flex-col gap-3">
          <div
            className="rounded-xl border p-3 flex flex-col gap-1.5"
            style={{
              borderColor: meta.borderColor,
              backgroundColor: meta.bgColor,
            }}
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: meta.textColor }} />
              <span className="text-xs font-bold xq-text-primary">{meta.fullTitle}</span>
            </div>
            <div className="text-xs xq-text-secondary font-mono-tabular">
              模式：{meta.backendLabel}
              {typeof lastDepth === 'number' && lastDepth > 0 ? ` · 深度 ${lastDepth} 层` : ''}
              {typeof lastNodes === 'number' && lastNodes > 0 ? ` · ${lastNodes.toLocaleString()} 节点` : ''}
            </div>
            <div className="text-xs xq-text-muted">
              棋力包：{status.net || NNUE_NET_MANIFEST.file}
              {status.state === 'ready' ? ' · 校验通过' : ''}
            </div>
            {status.url && (
              <div className="text-xs xq-text-muted break-all">
                来源：{status.url}
              </div>
            )}
            {status.reason && status.state === 'failed' && (
              <div className="text-xs flex items-start gap-1.5 pt-1" style={{ color: 'var(--xq-eval-red)' }}>
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span className="break-all">原因：{status.reason}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={meta.isLoading}
            onClick={handleRetry}
            className="min-h-[44px] w-full rounded-xl xq-btn-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${meta.isLoading ? 'animate-spin' : ''}`} />
            <span>{status.state === 'ready' ? '重新校验棋力包' : '重试加载棋力包'}</span>
          </button>
        </div>
      </BottomSheetModal>
    </div>
  );
};
