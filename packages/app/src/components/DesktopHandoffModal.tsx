import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, FileText, Link2, Monitor, Share2 } from 'lucide-react';
import { buildDesktopShareUrl, DuelSharePayload } from '@xiangqix/core';
import { sendDesktopHandoff } from '@/adapters/backendApi';
import { ensureNativeBridge } from '@/adapters/platformBridge';
import { copyTextCrossPlatform } from '@/adapters/taroAdapter';
import { setLoginModalOpen, useAppStoreSelector } from '@/store/appStore';
import { BottomSheetModal } from './ui';
import { OFFICIAL_WEBSITE_URL } from './WeappContactButton';

export interface DesktopHandoffPayload {
  title: string;
  baseFen: string;
  currentFen: string;
  movesIccs: string[];
  currentPly: number;
  flipped?: boolean;
  redName?: string;
  blackName?: string;
  branchCount: number;
  annotationCount: number;
  pgnText: string;
}

interface DesktopHandoffModalProps {
  open: boolean;
  payload: DesktopHandoffPayload | null;
  onClose: () => void;
}

export const DesktopHandoffModal: React.FC<DesktopHandoffModalProps> = ({
  open,
  payload,
  onClose,
}) => {
  const isLoggedIn = useAppStoreSelector((s) => s.accountSession.isLoggedIn);
  const [copiedKey, setCopiedKey] = useState<'link' | 'pgn' | 'website' | null>(null);
  const [sendingDesktop, setSendingDesktop] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null
  );
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!open) {
      setSendFeedback(null);
      setSendingDesktop(false);
    }
  }, [open]);

  useEffect(
    () => () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    },
    []
  );

  const desktopUrl = useMemo(() => {
    if (!payload) return '';
    const sharePayload: DuelSharePayload = {
      fen: payload.baseFen,
      movesIccs: payload.movesIccs,
      currentPly: payload.currentPly,
      flipped: payload.flipped,
      title: payload.title,
      redName: payload.redName || '红方',
      blackName: payload.blackName || '黑方',
      mode: 'duel',
    };
    return buildDesktopShareUrl(sharePayload);
  }, [payload]);

  const handleCopy = async (kind: 'link' | 'pgn' | 'website', text: string) => {
    if (!text) return;
    const ok = await copyTextCrossPlatform(text);
    if (!ok) return;
    setCopiedKey(kind);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => {
      setCopiedKey((prev) => (prev === kind ? null : prev));
      copiedTimerRef.current = null;
    }, 2200);
  };

  const handleSendToDesktop = async () => {
    if (!payload || sendingDesktop) return;
    if (!isLoggedIn) {
      setLoginModalOpen(true);
      return;
    }
    setSendingDesktop(true);
    setSendFeedback(null);
    try {
      await sendDesktopHandoff({
        title: payload.title,
        pgn: payload.pgnText,
        currentPly: payload.currentPly,
        flipped: Boolean(payload.flipped),
        totalMoves: payload.movesIccs.length,
        branchCount: payload.branchCount,
        annotationCount: payload.annotationCount,
      });
      setSendFeedback({
        kind: 'ok',
        text: '已推送到桌面版消息中心，切回电脑点顶栏铃铛即可直接打开',
      });
    } catch (err) {
      setSendFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : '推送失败，请改用下方复制链接',
      });
    } finally {
      setSendingDesktop(false);
    }
  };

  if (!payload) return null;

  if (typeof window !== 'undefined') ensureNativeBridge();
  const hasAppShareBridge = typeof window !== 'undefined' && typeof window.XiangqiNativeBridge?.shareText === 'function';
  const canNativeShare =
    hasAppShareBridge || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title="电脑续拆"
      titleIcon={<Monitor className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />}
      maxWidthClass="sm:max-w-md"
    >
      <div className="flex flex-col gap-3.5">
        {/* 当前棋局单行摘要 */}
        <div
          className="rounded-xl border xq-surface px-3.5 py-3"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <div className="truncate text-sm font-semibold xq-text-primary">{payload.title}</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs xq-text-secondary font-mono-tabular">
            <span>
              第 {payload.currentPly}/{payload.movesIccs.length} 手
            </span>
            {payload.branchCount > 0 && (
              <>
                <span className="opacity-40" aria-hidden="true">·</span>
                <span>{payload.branchCount} 条分支</span>
              </>
            )}
            {payload.annotationCount > 0 && (
              <>
                <span className="opacity-40" aria-hidden="true">·</span>
                <span>{payload.annotationCount} 条批注</span>
              </>
            )}
          </div>
        </div>

        {/* 核心操作：已登录一键直推桌面端消息中心；保留复制续拆链接/棋谱作为免登录兜底 */}
        <div className="flex flex-col gap-2.5">
          {isLoggedIn ? (
            <>
              <button
                type="button"
                disabled={sendingDesktop}
                onClick={() => void handleSendToDesktop()}
                className="w-full min-h-[46px] px-4 rounded-xl text-sm font-semibold xq-btn-primary transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {sendFeedback?.kind === 'ok' ? (
                  <Check className="w-4 h-4 shrink-0" />
                ) : (
                  <Monitor className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {sendingDesktop
                    ? '正在推送至桌面端…'
                    : sendFeedback?.kind === 'ok'
                    ? '已发送到桌面版消息中心'
                    : '一键发送到桌面版'}
                </span>
              </button>
              {sendFeedback && (
                <div
                  className="rounded-xl border px-3 py-2 text-xs leading-relaxed"
                  style={{
                    background: 'var(--xq-bg-surface)',
                    borderColor:
                      sendFeedback.kind === 'ok'
                        ? 'var(--xq-accent-jade)'
                        : 'var(--xq-accent-crimson)',
                    color:
                      sendFeedback.kind === 'ok'
                        ? 'var(--xq-accent-jade)'
                        : 'var(--xq-accent-crimson)',
                  }}
                >
                  {sendFeedback.text}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy('link', desktopUrl)}
                  className="min-h-[44px] px-3 rounded-xl xq-btn-secondary transition-colors inline-flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  {copiedKey === 'link' ? (
                    <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
                  ) : (
                    <Link2 className="w-4 h-4 shrink-0 xq-text-secondary" />
                  )}
                  <span>{copiedKey === 'link' ? '已复制链接' : '复制续拆链接'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy('pgn', payload.pgnText)}
                  className="min-h-[44px] px-3 rounded-xl xq-btn-secondary transition-colors inline-flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  {copiedKey === 'pgn' ? (
                    <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
                  ) : (
                    <FileText className="w-4 h-4 shrink-0 xq-text-secondary" />
                  )}
                  <span>{copiedKey === 'pgn' ? '已复制棋谱' : '复制棋谱'}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleCopy('link', desktopUrl)}
                className="w-full min-h-[46px] px-4 rounded-xl text-sm font-semibold xq-btn-primary transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                {copiedKey === 'link' ? <Check className="w-4 h-4 shrink-0" /> : <Link2 className="w-4 h-4 shrink-0" />}
                <span>{copiedKey === 'link' ? '已复制，在电脑端「导入」打开' : '复制续拆链接'}</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLoginModalOpen(true)}
                  className="min-h-[44px] px-3 rounded-xl xq-btn-secondary transition-colors inline-flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  <Monitor className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                  <span>登录直推电脑</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy('pgn', payload.pgnText)}
                  className="min-h-[44px] px-3 rounded-xl xq-btn-secondary transition-colors inline-flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  {copiedKey === 'pgn' ? (
                    <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
                  ) : (
                    <FileText className="w-4 h-4 shrink-0 xq-text-secondary" />
                  )}
                  <span>{copiedKey === 'pgn' ? '已复制棋谱' : '复制棋谱'}</span>
                </button>
              </div>
            </>
          )}

          {canNativeShare && (
            <button
              type="button"
              onClick={() => {
                const sharePayload = {
                  title: payload.title,
                  text: `${payload.title}（第 ${payload.currentPly}/${payload.movesIccs.length} 手）`,
                  url: desktopUrl,
                };
                if (typeof window !== 'undefined' && window.XiangqiNativeBridge?.shareText) {
                  void window.XiangqiNativeBridge.shareText(sharePayload);
                  return;
                }
                navigator.share?.(sharePayload).catch(() => {});
              }}
              className="w-full min-h-[44px] rounded-xl text-xs font-medium xq-text-secondary hover:text-[var(--xq-text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>系统分享</span>
            </button>
          )}

          <div className="pt-1 text-center text-xs xq-text-secondary">
            桌面版支持高深度引擎、AI 讲棋与手机摄像头连线观棋
          </div>

          <button
            type="button"
            onClick={() => void handleCopy('website', OFFICIAL_WEBSITE_URL)}
            className="w-full min-h-[44px] px-2 text-xs xq-text-muted hover:xq-text-primary text-center cursor-pointer transition-colors"
          >
            {copiedKey === 'website'
              ? `已复制 ${OFFICIAL_WEBSITE_URL}，请在电脑浏览器打开`
              : '复制官网 xiangqix.com 下载电脑版'}
          </button>
        </div>
      </div>
    </BottomSheetModal>
  );
};
