import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { decrementOpenModalCount, incrementOpenModalCount } from '@/store/appStore';

const IS_WEAPP = process.env.TARO_ENV === 'weapp';

let activeSheetCount = 0;

export function syncSheetBodyScrollLock(delta: 1 | -1): void {
  activeSheetCount = Math.max(0, activeSheetCount + delta);
  if (IS_WEAPP || typeof document === 'undefined' || !document.body) return;
  document.body.style.overflow = activeSheetCount > 0 ? 'hidden' : '';
}

interface BottomSheetModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  titleIcon?: React.ReactNode;
  headerExtra?: React.ReactNode;
  closeLabel?: string;
  maxWidthClass?: string;
  zIndexClass?: string;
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
  zIndexClass = 'z-[var(--xq-z-sheet,60)]',
  mobileOnly = false,
  alignMobileCenter = false,
  children,
}) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // weapp 无直接 DOM style 句柄，保留轻量 state 回退；H5 全程通过 ref + rAF 零重渲染跟手拖拽
  const [weappDragOffsetY, setWeappDragOffsetY] = useState(0);
  const [weappIsDragging, setWeappIsDragging] = useState(false);

  const backdropRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const dragStartTimeRef = useRef<number>(0);
  const dragOffsetYRef = useRef<number>(0);
  const dragRafRef = useRef<number | null>(null);
  const lastWeappDragEmitRef = useRef<{ time: number; offset: number }>({ time: 0, offset: 0 });

  const cancelPendingDragFrame = () => {
    if (dragRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
  };

  const applyH5DragStyles = (offsetY: number, dragging: boolean) => {
    const backdrop = backdropRef.current;
    const sheet = sheetRef.current;
    if (backdrop) {
      backdrop.style.transition = dragging ? 'none' : 'opacity 200ms ease-out';
      backdrop.style.opacity = offsetY > 0 ? String(Math.max(0.25, 1 - offsetY / 320)) : '1';
    }
    if (sheet && !alignMobileCenter) {
      sheet.style.transition = dragging ? 'none' : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)';
      sheet.style.transform = `translate3d(0, ${offsetY}px, 0)`;
    }
  };

  useEffect(() => {
    if (!open) {
      cancelPendingDragFrame();
      dragStartYRef.current = null;
      dragOffsetYRef.current = 0;
      if (IS_WEAPP) {
        setWeappDragOffsetY(0);
        setWeappIsDragging(false);
      } else {
        applyH5DragStyles(0, false);
      }
      return;
    }
    incrementOpenModalCount();
    syncSheetBodyScrollLock(1);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };

    const hasWinEvents = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (hasWinEvents) window.addEventListener('keydown', handleKeyDown);

    return () => {
      cancelPendingDragFrame();
      decrementOpenModalCount();
      syncSheetBodyScrollLock(-1);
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
      dragStartTimeRef.current = Date.now();
      dragOffsetYRef.current = 0;
      if (IS_WEAPP) {
        lastWeappDragEmitRef.current = { time: Date.now(), offset: 0 };
        setWeappIsDragging(true);
      } else {
        applyH5DragStyles(0, true);
      }
    }
  };

  const handleSheetTouchMove = (e: React.TouchEvent) => {
    if (dragStartYRef.current === null) return;
    const y = e.touches?.[0]?.clientY;
    if (typeof y !== 'number') return;
    const delta = Math.max(0, y - dragStartYRef.current);
    dragOffsetYRef.current = delta;
    if (IS_WEAPP) {
      const now = Date.now();
      const prev = lastWeappDragEmitRef.current;
      if (now - prev.time >= 16 && Math.abs(delta - prev.offset) >= 3) {
        lastWeappDragEmitRef.current = { time: now, offset: delta };
        setWeappDragOffsetY(delta);
      }
      return;
    }
    if (typeof requestAnimationFrame === 'function') {
      if (dragRafRef.current === null) {
        dragRafRef.current = requestAnimationFrame(() => {
          dragRafRef.current = null;
          if (dragStartYRef.current !== null) {
            applyH5DragStyles(dragOffsetYRef.current, true);
          }
        });
      }
    } else {
      applyH5DragStyles(delta, true);
    }
  };

  const handleSheetTouchEnd = () => {
    if (dragStartYRef.current === null) return;
    cancelPendingDragFrame();
    const offsetY = dragOffsetYRef.current;
    const elapsedMs = Math.max(1, Date.now() - dragStartTimeRef.current);
    const velocityY = offsetY / elapsedMs;
    const shouldClose = offsetY >= 72 || (offsetY >= 24 && velocityY >= 0.45);
    dragStartYRef.current = null;
    dragOffsetYRef.current = 0;
    if (IS_WEAPP) {
      setWeappIsDragging(false);
      setWeappDragOffsetY(0);
    } else {
      applyH5DragStyles(0, false);
    }
    if (shouldClose) {
      onCloseRef.current();
    }
  };

  if (!open) return null;

  return (
    <div
      ref={backdropRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className={`${mobileOnly ? 'lg:hidden ' : ''}fixed inset-0 ${zIndexClass} flex ${
        alignMobileCenter ? 'items-center p-4' : 'items-end sm:items-center p-0 sm:p-4'
      } justify-center animate-backdrop-fade ${IS_WEAPP ? '' : 'backdrop-blur-[2px]'}`}
      style={{
        backgroundColor: 'var(--xq-bg-backdrop)',
        boxSizing: 'border-box',
        ...(IS_WEAPP
          ? {
              paddingTop: 'calc(var(--xq-status-bar-top, 0px) + 52px)',
            }
          : {}),
        opacity: IS_WEAPP && weappDragOffsetY > 0 ? Math.max(0.25, 1 - weappDragOffsetY / 320) : 1,
        transition: IS_WEAPP && weappIsDragging ? 'none' : 'opacity 200ms ease-out',
      }}
      onClick={onClose}
    >
      <div
        ref={sheetRef}
        className={`w-full ${maxWidthClass} ${
          alignMobileCenter ? 'rounded-2xl' : 'rounded-t-3xl sm:rounded-2xl'
        } ${IS_WEAPP ? 'max-h-full' : 'max-h-[90dvh]'} flex flex-col xq-float animate-sheet-up overflow-hidden`}
        style={
          !alignMobileCenter
            ? {
                transform: `translate3d(0, ${IS_WEAPP ? weappDragOffsetY : 0}px, 0)`,
                transition:
                  IS_WEAPP && weappIsDragging
                    ? 'none'
                    : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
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
