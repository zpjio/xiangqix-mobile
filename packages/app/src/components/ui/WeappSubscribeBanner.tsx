import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, Check } from 'lucide-react';
import {
  getConfiguredWeappSubscribeScenes,
  requestWeappSubscribe,
  useAcceptedWeappSubscribeCount,
  useHasAcceptedWeappSubscribe,
  type WeappSubscribeScene,
} from '@/adapters/weappSubscribe';

export interface WeappSubscribeBannerProps {
  /** 指定场景；不传或为空时自动订阅当前已配置的全部模板 */
  scenes?: WeappSubscribeScene[];
  title: string;
  description: string;
  acceptedDescription?: string;
  className?: string;
}

/**
 * 微信小程序服务通知订阅卡片：
 * - 未开启态：暖金描边 + 铃铛徽标 + 高对比主按钮「开启提醒」
 * - 已开启态：青玉描边 + 对勾徽标 +「已开启」状态标 + 累计授权次数 + 次按钮「再添一次」
 * - 点击后即时展示明确反馈（即使已勾选微信「总是保持」无弹窗也有清晰状态变化）
 * - 点击事件内同步直调 requestWeappSubscribe，严格遵守微信 TAP 手势要求
 */
export const WeappSubscribeBanner: React.FC<WeappSubscribeBannerProps> = ({
  scenes,
  title,
  description,
  acceptedDescription = '已开启 · 勾选「总是保持」可持续接收',
  className = '',
}) => {
  const [subscribing, setSubscribing] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const accepted = useHasAcceptedWeappSubscribe(scenes);
  const acceptedCount = useAcceptedWeappSubscribeCount(scenes);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const handleClick = useCallback(() => {
    if (subscribing) return;
    setSubscribing(true);
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    const targetScenes =
      scenes && scenes.length > 0 ? scenes : getConfiguredWeappSubscribeScenes();
    void requestWeappSubscribe(targetScenes)
      .then((res) => {
        setFeedback({ text: res.message, ok: res.ok });
        if (res.ok) {
          feedbackTimerRef.current = setTimeout(() => {
            setFeedback(null);
          }, 3500);
        }
      })
      .finally(() => setSubscribing(false));
  }, [scenes, subscribing]);

  const defaultAcceptedText =
    acceptedCount > 0 ? `已累计授权 ${acceptedCount} 次 · 可持续接收` : acceptedDescription;

  return (
    <div
      className={`rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3 transition-colors ${className}`}
      style={{
        background: accepted ? 'var(--xq-jade-soft-bg)' : 'var(--xq-gold-soft-bg)',
        borderColor: accepted ? 'var(--xq-jade-border)' : 'var(--xq-gold-border)',
      }}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={{
            background: accepted ? 'var(--xq-jade-soft-bg)' : 'var(--xq-gold-soft-bg)',
            border: `1px solid ${accepted ? 'var(--xq-jade-border)' : 'var(--xq-gold-border)'}`,
            color: accepted ? 'var(--xq-accent-jade)' : 'var(--xq-accent-gold)',
          }}
        >
          {accepted ? <Check className="w-4 h-4" /> : <BellRing className="w-4 h-4" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-semibold xq-text-primary truncate">{title}</span>
            {accepted && (
              <span
                className="px-1.5 py-0.5 rounded text-xs font-semibold leading-none shrink-0"
                style={{
                  background: 'var(--xq-jade-soft-bg)',
                  color: 'var(--xq-accent-jade)',
                  border: '1px solid var(--xq-jade-border)',
                }}
              >
                已开启
              </span>
            )}
          </div>
          <div
            className="text-xs mt-0.5 leading-snug"
            style={
              feedback
                ? { color: feedback.ok ? 'var(--xq-accent-jade)' : 'var(--xq-text-secondary)' }
                : { color: 'var(--xq-text-muted)' }
            }
          >
            {feedback ? feedback.text : accepted ? defaultAcceptedText : description}
          </div>
        </div>
      </div>
      <button
        type="button"
        disabled={subscribing}
        onClick={handleClick}
        className={`min-h-[34px] px-3 rounded-lg text-xs shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-50 ${
          accepted ? 'xq-btn-secondary font-medium' : 'xq-btn-primary font-semibold'
        }`}
      >
        {subscribing ? '授权中…' : accepted ? '再添一次' : '开启提醒'}
      </button>
    </div>
  );
};
