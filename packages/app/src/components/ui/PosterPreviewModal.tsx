import React, { useEffect, useState } from 'react';
import Taro from '@tarojs/taro';
import { Image as TaroImage } from '@tarojs/components';
import { Check, Download, Share2, Smartphone, X } from 'lucide-react';
import {
  detectPlatformEnvironment,
  PosterPreviewEventDetail,
  subscribePosterPreviewModal,
} from '@/adapters/platformBridge';
import { saveImageToAlbumCrossPlatform, shareImageViaWeappMenu } from '@/adapters/taroAdapter';
import { decrementOpenModalCount, incrementOpenModalCount } from '@/store/appStore';

export const PosterPreviewModal: React.FC = () => {
  const [poster, setPoster] = useState<PosterPreviewEventDetail | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const env = detectPlatformEnvironment();

  useEffect(() => {
    return subscribePosterPreviewModal((detail) => {
      setSaveNotice(null);
      setPoster(detail);
    });
  }, []);

  useEffect(() => {
    if (!poster || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPoster(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener('keydown', onKeyDown);
      }
    };
  }, [poster]);

  useEffect(() => {
    if (process.env.TARO_ENV !== 'weapp' || !poster) return;
    incrementOpenModalCount();
    return () => {
      decrementOpenModalCount();
    };
  }, [poster]);

  if (!poster) return null;

  const handleSaveViaNativeOrDownload = async () => {
    if (typeof window !== 'undefined' && window.XiangqiNativeBridge?.saveImageBase64) {
      try {
        const ok = await window.XiangqiNativeBridge.saveImageBase64({
          base64: poster.dataUrl,
          filename: poster.filename,
          title: poster.title,
        });
        if (ok) {
          setSaveNotice('已通过原生接口保存至系统相册');
          return;
        }
      } catch {
        // fallback
      }
    }

    const saved = await saveImageToAlbumCrossPlatform(
      poster.tempFilePath || poster.dataUrl,
      poster.filename
    );
    if (process.env.TARO_ENV === 'weapp') {
      setSaveNotice(
        saved
          ? '已保存或已打开微信图片保存/转发菜单'
          : '已取消保存，也可长按上方海报图直接保存或转发'
      );
      return;
    }

    setSaveNotice(
      env.isWeChat || env.isMobileTouch
        ? '若未自动下载，请直接长按上方海报图片保存或转发好友'
        : '已触发原图下载'
    );
  };

  const handleShareViaWeapp = async () => {
    const ok = await shareImageViaWeappMenu(
      poster.tempFilePath || poster.dataUrl,
      poster.filename
    );
    setSaveNotice(
      ok
        ? '已打开微信转发/保存菜单'
        : '已取消转发，也可长按上方海报图直接发送好友'
    );
  };

  const isWeapp = process.env.TARO_ENV === 'weapp';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={poster.title || '分享海报预览'}
      className="fixed inset-0 z-[var(--xq-z-dialog,70)] flex items-center justify-center px-3 sm:px-5 animate-backdrop-fade"
      style={{
        backgroundColor: 'rgba(16, 14, 12, 0.82)',
        boxSizing: 'border-box',
        paddingTop: isWeapp
          ? 'calc(var(--xq-status-bar-top, 0px) + 52px)'
          : 'max(0.75rem, env(safe-area-inset-top, 0px))',
        paddingBottom: isWeapp
          ? 'max(0.75rem, var(--xq-safe-bottom, 0px))'
          : 'max(0.75rem, env(safe-area-inset-bottom, 0px))',
      }}
      onClick={() => setPoster(null)}
    >
      <div
        className="w-full max-w-[400px] max-h-full rounded-2xl border xq-elevated shadow-2xl flex flex-col overflow-hidden animate-sheet-up"
        style={{ borderColor: 'var(--xq-border-strong)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶栏 */}
        <div
          className="px-4 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <div className="min-w-0">
            <div className="text-xs font-bold font-serif-sc xq-text-primary truncate">
              {poster.title || '象棋X · 高清战报海报'}
            </div>
            <div className="text-xs xq-text-secondary truncate">
              微信与手机 App 内可直接长按下方图片保存或转发
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPoster(null)}
            aria-label="关闭海报预览"
            className="min-w-[40px] min-h-[40px] -mr-1 rounded-xl xq-btn-secondary flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 海报主体（微信小程序使用原生 Image + showMenuByLongpress；H5 开启 webkit-touch-callout 支持长按保存） */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-3 flex flex-col items-center justify-center bg-[#1B1815]">
          {process.env.TARO_ENV === 'weapp' ? (
            <TaroImage
              src={poster.tempFilePath || poster.dataUrl}
              mode="widthFix"
              showMenuByLongpress
              onClick={() => {
                if (poster.tempFilePath) {
                  void Taro.previewImage({
                    current: poster.tempFilePath,
                    urls: [poster.tempFilePath],
                  });
                }
              }}
              className="w-full max-w-[330px] rounded-xl shadow-lg block"
            />
          ) : (
            <img
              src={poster.dataUrl}
              alt={poster.title || '象棋X 分享海报'}
              className="w-full max-w-[330px] h-auto rounded-xl shadow-lg block select-auto"
              style={{
                WebkitTouchCallout: 'default',
                userSelect: 'auto',
              }}
            />
          )}
        </div>

        {/* 底部操作与微信长按提示 */}
        <div
          className="px-4 py-3 border-t flex flex-col gap-2 shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]"
          style={{ borderColor: 'var(--xq-border-subtle)', backgroundColor: 'var(--xq-bg-surface)' }}
        >
          <div className="flex items-center justify-between gap-2 text-xs xq-text-secondary">
            <span className="flex items-center gap-1 font-medium" style={{ color: 'var(--xq-accent-jade)' }}>
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span>长按上方图片：一键发微信好友 / 保存相册</span>
            </span>
            {saveNotice && (
              <span className="flex items-center gap-1 text-xs shrink-0" style={{ color: 'var(--xq-accent-gold)' }}>
                <Check className="w-3 h-3" />
                <span>已就绪</span>
              </span>
            )}
          </div>

          {saveNotice && (
            <div className="text-xs xq-text-muted leading-snug">{saveNotice}</div>
          )}

          <div className="grid grid-cols-2 gap-2">
            {isWeapp ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleShareViaWeapp()}
                  className="min-h-[44px] px-3 rounded-xl xq-btn-primary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  <span>转发给微信好友</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveViaNativeOrDownload()}
                  className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>保存至相册</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handleSaveViaNativeOrDownload()}
                  className="min-h-[44px] px-3 rounded-xl xq-btn-primary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>{env.isNativeApp ? '保存至相册' : '下载高清原图'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPoster(null)}
                  className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  <span>完成并返回</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
