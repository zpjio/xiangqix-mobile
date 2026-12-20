import React from 'react';
import { AlertTriangle, Compass, Copy, RotateCcw } from 'lucide-react';
import { copyTextCrossPlatform } from '@/adapters/taroAdapter';
import { Button } from './Button';

export interface WorkspaceErrorBoundaryProps {
  /** 模块名称，用于错误页提示与摘要归属 */
  scopeLabel?: string;
  /** 变更时自动重置错误状态（例如切换 Tab） */
  resetKey?: string | number;
  /** workspace: 整页可恢复错误卡片；overlay: 静默隔离弹层异常，不拖垮主棋盘 */
  mode?: 'workspace' | 'overlay';
  onReturnHome?: () => void;
  children: React.ReactNode;
}

interface WorkspaceErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  copied: boolean;
}

/**
 * 跨端工作区/弹层错误边界：防止异常 PGN/FEN、损坏缓存或偶发渲染报错导致 H5/小程序整页白屏。
 */
export class WorkspaceErrorBoundary extends React.Component<
  WorkspaceErrorBoundaryProps,
  WorkspaceErrorBoundaryState
> {
  state: WorkspaceErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    copied: false,
  };

  static getDerivedStateFromError(error: unknown): Partial<WorkspaceErrorBoundaryState> {
    const msg =
      error instanceof Error
        ? error.message || error.name
        : typeof error === 'string'
        ? error
        : '页面渲染异常';
    return {
      hasError: true,
      errorMessage: msg.slice(0, 220),
      copied: false,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    const scope = this.props.scopeLabel || '工作区';
    console.error(`[WorkspaceErrorBoundary:${scope}]`, error, info?.componentStack);
  }

  componentDidUpdate(prevProps: WorkspaceErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '', copied: false });
    }
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '', copied: false });
  };

  private handleReturnHome = (): void => {
    this.setState({ hasError: false, errorMessage: '', copied: false });
    this.props.onReturnHome?.();
  };

  private handleCopyDigest = (): void => {
    const scope = this.props.scopeLabel || '工作区';
    const digest = `[象棋X 异常摘要] 模块=${scope} 时间=${new Date().toISOString()} 信息=${this.state.errorMessage}`;
    void copyTextCrossPlatform(digest).then((ok) => {
      if (ok) {
        this.setState({ copied: true });
      }
    });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.mode === 'overlay') {
      return null;
    }

    const scope = this.props.scopeLabel || '当前页面';
    return (
      <div
        role="alert"
        className="w-full max-w-md mx-auto my-8 px-4 py-6 rounded-2xl border xq-card flex flex-col items-center text-center gap-3.5"
        style={{ borderColor: 'var(--xq-crimson-border)' }}
      >
        <div
          className="w-11 h-11 rounded-full flex items-center justify-center"
          style={{
            backgroundColor: 'var(--xq-crimson-soft-bg)',
            color: 'var(--xq-accent-crimson)',
          }}
        >
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div className="flex flex-col gap-1">
          <div className="text-sm font-bold font-serif-sc xq-text-primary">
            {scope}遇到临时异常
          </div>
          <p className="text-xs xq-text-secondary leading-relaxed">
            您的棋谱与本地进度已保留，点击下方即可安全恢复页面。
          </p>
          {this.state.errorMessage && (
            <p className="text-xs xq-text-muted break-all px-2 py-1.5 rounded-lg xq-elevated mt-1.5">
              {this.state.errorMessage}
            </p>
          )}
        </div>
        <div className="w-full flex flex-col gap-2 pt-1">
          <Button variant="primary" fullWidth onClick={this.handleRetry}>
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>重新加载{scope}</span>
          </Button>
          {this.props.onReturnHome && (
            <Button variant="secondary" fullWidth onClick={this.handleReturnHome}>
              <Compass className="w-4 h-4 shrink-0" />
              <span>返回首页</span>
            </Button>
          )}
          <Button variant="ghost" size="sm" fullWidth onClick={this.handleCopyDigest}>
            <Copy className="w-3.5 h-3.5 shrink-0" />
            <span>{this.state.copied ? '已复制错误摘要' : '复制错误摘要反馈'}</span>
          </Button>
        </div>
      </div>
    );
  }
}
