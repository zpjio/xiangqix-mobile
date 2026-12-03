import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { decrementOpenModalCount, incrementOpenModalCount } from '@/store/appStore';

const IS_WEAPP = process.env.TARO_ENV === 'weapp';

interface BottomSheetModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  titleIcon?: React.ReactNode;
  headerExtra?: React.ReactNode;
  closeLabel?: string;
  maxWidthClass?: string;
  mobileOnly?: boolean;
  alignMobileCenter?: boolean;
  children: React.ReactNode;
}

export const BottomSheetModal: React.FC<BottomSheetModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  titleIcon,
  headerExtra,
  closeLabel = '关闭窗口',
  maxWidthClass = 'sm:max-w-md',
  mobileOnly = false,
  alignMobileCenter = false,
  children,
}) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartYRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      setDragOffsetY(0);
      setIsDragging(false);
      dragStartYRef.current = null;
      return;
    }
    incrementOpenModalCount();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };

    const body = typeof document !== 'undefined' ? document.body : null;
    const prevOverflow = body?.style.overflow;
    if (body) body.style.overflow = 'hidden';
    const hasWinEvents = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (hasWinEvents) window.addEventListener('keydown', handleKeyDown);

    return () => {
      decrementOpenModalCount();
      if (body && prevOverflow !== undefined) body.style.overflow = prevOverflow;
      if (hasWinEvents && typeof window.removeEventListener === 'function') {
        window.removeEventListener('keydown', handleKeyDown);
      }
    };
  }, [open]);

  const handleSheetTouchStart = (e: React.TouchEvent) => {
    if (alignMobileCenter) return;
    const y = e.touches?.[0]?.clientY;
    if (typeof y === 'number') {
      dragStartYRef.current = y;
      setIsDragging(true);
    }
  };

  const handleSheetTouchMove = (e: React.TouchEvent) => {
    if (dragStartYRef.current === null) return;
    const y = e.touches?.[0]?.clientY;
    if (typeof y !== 'number') return;
    const delta = Math.max(0, y - dragStartYRef.current);
    setDragOffsetY(delta);
  };

  const handleSheetTouchEnd = () => {
    if (dragStartYRef.current === null) return;
    const shouldClose = dragOffsetY >= 72;
    dragStartYRef.current = null;
    setIsDragging(false);
    setDragOffsetY(0);
    if (shouldClose) {
      onCloseRef.current();
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className={`${mobileOnly ? 'lg:hidden ' : ''}fixed inset-0 z-50 flex ${
        alignMobileCenter ? 'items-center p-4' : 'items-end sm:items-center p-0 sm:p-4'
      } justify-center animate-backdrop-fade ${IS_WEAPP ? '' : 'backdrop-blur-[2px]'}`}
      style={{ backgroundColor: 'var(--xq-bg-backdrop)' }}
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidthClass} ${
          alignMobileCenter ? 'rounded-2xl' : 'rounded-t-3xl sm:rounded-2xl'
        } max-h-[90dvh] flex flex-col xq-float animate-sheet-up overflow-hidden`}
        style={
          dragOffsetY > 0 || isDragging
            ? {
                transform: `translate3d(0, ${dragOffsetY}px, 0)`,
                transition: isDragging ? 'none' : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
              }
            : undefined
        }
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶部抓取条（移动端底部抽屉支持跟手下滑关闭） */}
        {!alignMobileCenter && (
          <div
            className="pt-2.5 pb-1 flex justify-center sm:hidden shrink-0 touch-none"
            onTouchStart={handleSheetTouchStart}
            onTouchMove={handleSheetTouchMove}
            onTouchEnd={handleSheetTouchEnd}
            onTouchCancel={handleSheetTouchEnd}
          >
            <div
              className="w-9 h-1 rounded-full opacity-75"
              style={{ backgroundColor: 'var(--xq-border-strong)' }}
            />
          </div>
        )}

        {/* 粘性标题栏（移动端同样支持下滑关闭） */}
        <div
          className="px-4 sm:px-5 py-3 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
          onTouchStart={handleSheetTouchStart}
          onTouchMove={handleSheetTouchMove}
          onTouchEnd={handleSheetTouchEnd}
          onTouchCancel={handleSheetTouchEnd}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              {titleIcon}
              <h2 className="text-[15.5px] font-bold font-serif-sc xq-text-primary truncate">{title}</h2>
              {headerExtra}
            </div>
            {subtitle && (
              <p className="text-xs xq-text-muted mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl flex items-center justify-center shrink-0 cursor-pointer xq-text-secondary hover:bg-[var(--xq-bg-hover)] hover:text-[var(--xq-text-primary)] active:scale-[0.96] transition-[background-color,color,transform] duration-150"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 内容滚动区 + 全面屏安全区底部留白（兼容安卓微信 --xq-safe-bottom） */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 sm:px-5 pt-4 pb-[calc(1.25rem+max(env(safe-area-inset-bottom,0px),var(--xq-safe-bottom,0px)))] sm:pb-5">
          {children}
        </div>
      </div>
    </div>
  );
};
