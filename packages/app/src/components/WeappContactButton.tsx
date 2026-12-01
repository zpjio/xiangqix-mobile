import React, { useState } from 'react';
import { Button as TaroButton } from '@tarojs/components';
import { Check, MessageSquarePlus } from 'lucide-react';
import { copyTextCrossPlatform } from '@/adapters/taroAdapter';

export const OFFICIAL_WEBSITE_URL = 'https://xiangqix.com';

interface WeappContactButtonProps {
  className?: string;
}

/**
 * Compliant customer-service & feedback entry:
 * - In WeChat Mini Program (`weapp`), renders native `<Button openType="contact">`
 *   to open the official WeChat customer service session.
 * - In H5 / browser, opens or copies the official website support URL.
 */
export const WeappContactButton: React.FC<WeappContactButtonProps> = ({ className = '' }) => {
  const [copiedHelp, setCopiedHelp] = useState(false);

  if (process.env.TARO_ENV === 'weapp') {
    return (
      <TaroButton
        openType="contact"
        sendMessageTitle="象棋X 使用咨询与桌面端协同"
        sendMessagePath="/pages/index/index"
        showMessageCard
        hoverClass="none"
        className={`w-full min-h-[44px] px-3.5 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-between gap-2 cursor-pointer border-0 after:border-0 ${className}`}
        style={{
          margin: 0,
          lineHeight: 'normal',
          textAlign: 'left',
          background: 'var(--xq-bg-elevated)',
          color: 'var(--xq-text-primary)',
        }}
      >
        <span className="flex items-center gap-2 min-w-0">
          <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
          <span className="truncate">在线客服与反馈</span>
        </span>
        <span className="text-[11px] xq-text-muted shrink-0">使用咨询 · 桌面安装协助</span>
      </TaroButton>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        void copyTextCrossPlatform(OFFICIAL_WEBSITE_URL).then((ok) => {
          if (ok) {
            setCopiedHelp(true);
            setTimeout(() => setCopiedHelp(false), 2200);
          }
        });
        if (typeof window !== 'undefined') {
          window.open(OFFICIAL_WEBSITE_URL, '_blank', 'noopener,noreferrer');
        }
      }}
      className={`w-full min-h-[44px] px-3.5 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-between gap-2 cursor-pointer ${className}`}
    >
      <span className="flex items-center gap-2 min-w-0">
        {copiedHelp ? (
          <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
        ) : (
          <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
        )}
        <span className="truncate">{copiedHelp ? '已复制官网帮助地址' : '帮助与意见反馈'}</span>
      </span>
      <span className="text-[11px] xq-text-muted shrink-0">xiangqix.com</span>
    </button>
  );
};
