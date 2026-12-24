import React, { useState } from 'react';
import { Button as TaroButton } from '@tarojs/components';
import { Check, ChevronRight, MessageSquarePlus } from 'lucide-react';
import { copyTextCrossPlatform } from '@/adapters/taroAdapter';
import { detectPlatformEnvironment, openExternalUrlCrossPlatform } from '@/adapters/platformBridge';

export const OFFICIAL_WEBSITE_URL = 'https://xiangqix.com';
export const NATIVE_SUPPORT_URL = 'https://xiangqix.com/support';

interface WeappContactButtonProps {
  className?: string;
  /** 'card-btn' 独立圆角按钮（默认）；'row' 嵌入分组卡片的整行无框列表项 */
  variant?: 'card-btn' | 'row';
}

/**
 * Compliant customer-service & feedback entry:
 * - In WeChat Mini Program (`weapp`), renders native `<Button openType="contact">`
 *   to open the official WeChat customer service session.
 * - In H5 / browser, opens or copies the official website support URL.
 */
export const WeappContactButton: React.FC<WeappContactButtonProps> = ({
  className = '',
  variant = 'card-btn',
}) => {
  const [copiedHelp, setCopiedHelp] = useState(false);
  const isRow = variant === 'row';

  if (process.env.TARO_ENV === 'weapp') {
    return (
      <TaroButton
        openType="contact"
        sendMessageTitle="象棋X 使用咨询与桌面端协同"
        sendMessagePath="/pages/index/index"
        showMessageCard
        hoverClass="none"
        className={
          isRow
            ? `w-full min-h-[52px] px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 cursor-pointer border-0 after:border-0 ${className}`
            : `w-full min-h-[44px] px-3.5 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-between gap-2 cursor-pointer border-0 after:border-0 ${className}`
        }
        style={{
          margin: 0,
          lineHeight: 'normal',
          textAlign: 'left',
          background: isRow ? 'transparent' : 'var(--xq-bg-elevated)',
          color: 'var(--xq-text-primary)',
          borderRadius: isRow ? 0 : undefined,
        }}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <MessageSquarePlus className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
          <span className="flex flex-col min-w-0">
            <span className="text-[13px] font-medium xq-text-primary truncate">在线客服与反馈</span>
            <span className="text-xs xq-text-muted mt-0.5 truncate">使用咨询 · 桌面端安装协助</span>
          </span>
        </span>
        <ChevronRight className="w-4 h-4 xq-text-muted shrink-0" />
      </TaroButton>
    );
  }

  const isNativeApp = detectPlatformEnvironment().isNativeApp;
  const targetSupportUrl = isNativeApp ? NATIVE_SUPPORT_URL : OFFICIAL_WEBSITE_URL;

  return (
    <button
      type="button"
      onClick={() => {
        void copyTextCrossPlatform(targetSupportUrl).then((ok) => {
          if (ok) {
            setCopiedHelp(true);
            setTimeout(() => setCopiedHelp(false), 2200);
          }
        });
        openExternalUrlCrossPlatform(targetSupportUrl);
      }}
      className={
        isRow
          ? `w-full min-h-[52px] px-4 py-3 text-left flex items-center justify-between gap-3 cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors ${className}`
          : `w-full min-h-[44px] px-3.5 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-between gap-2 cursor-pointer ${className}`
      }
    >
      <span className="flex items-center gap-2.5 min-w-0">
        {copiedHelp ? (
          <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
        ) : (
          <MessageSquarePlus className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
        )}
        <span className="flex flex-col min-w-0">
          <span className="text-[13px] font-medium xq-text-primary truncate">
            {copiedHelp ? '已复制官网帮助地址' : '帮助与意见反馈'}
          </span>
          <span className="text-xs xq-text-muted mt-0.5 truncate">{isNativeApp ? '支持与隐私帮助 · 使用咨询与问题反馈' : 'xiangqix.com · 使用咨询与问题反馈'}</span>
        </span>
      </span>
      <ChevronRight className="w-4 h-4 xq-text-muted shrink-0" />
    </button>
  );
};
