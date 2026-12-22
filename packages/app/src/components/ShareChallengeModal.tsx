import React, { useEffect, useMemo, useState } from 'react';
import { Button as TaroButton } from '@tarojs/components';
import { Check, ChevronDown, Copy, ImageDown, Link2, QrCode, Share2 } from 'lucide-react';
import { BoardMaterial } from '@xiangqix/core';
import { resolveXiangqiThemeId } from '@xiangqix/core/data/xiangqiThemes';
import {
  renderQrDataUrlCrossPlatform,
  renderWeappShareBoardCover,
  resolvePosterShareCode,
  shareOrDownloadDuelPoster,
} from '@/adapters/shareCardCanvas';
import { trackShareOutbound } from '@/adapters/shareAnalytics';
import { setActiveWeappSharePayload } from '@/adapters/weappShareContext';
import {
  useWeappSubscribeSceneConfigured,
  requestWeappSubscribe,
} from '@/adapters/weappSubscribe';
import { copyTextCrossPlatform } from '@/adapters/taroAdapter';
import { buildDuelCommandText, buildDuelShareUrl, encodeDuelToken } from '@xiangqix/core';
import { BoardMatrix } from '@xiangqix/core';
import { useAppStoreSelector } from '@/store/appStore';
import { BottomSheetModal } from './ui';

interface ShareChallengeModalProps {
  open: boolean;
  title: string;
  subtitle: string;
  fen: string;
  movesIccs: string[];
  redName?: string;
  blackName?: string;
  board: BoardMatrix;
  flipped?: boolean;
  boardMaterial: BoardMaterial;
  rankLabel?: string;
  allowMysteryToggle?: boolean;
  defaultMode?: 'duel' | 'mystery';
  hintIdea?: string;
  onClose: () => void;
}

export const ShareChallengeModal: React.FC<ShareChallengeModalProps> = ({
  open,
  title,
  subtitle,
  fen,
  movesIccs,
  redName,
  blackName,
  board,
  flipped = false,
  boardMaterial,
  rankLabel,
  allowMysteryToggle = false,
  defaultMode = 'duel',
  hintIdea,
  onClose,
}) => {
  const useTraditionalChar = useAppStoreSelector((s) => s.prefs.useTraditionalChar !== false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedMode, setCopiedMode] = useState<'cmd' | 'url' | 'desktop' | 'err' | null>(null);
  const [exportingPoster, setExportingPoster] = useState(false);
  const [challengeSubNote, setChallengeSubNote] = useState<string | null>(null);
  const [subscribingChallenge, setSubscribingChallenge] = useState(false);
  const [showMoreShare, setShowMoreShare] = useState(process.env.TARO_ENV !== 'weapp');
  const showChallengeSubscribe = useWeappSubscribeSceneConfigured('challenge');
  const resolvedDefaultMode: 'duel' | 'mystery' = allowMysteryToggle ? defaultMode : 'duel';
  const [shareMode, setShareMode] = useState<'duel' | 'mystery'>(resolvedDefaultMode);
  const copyTimerRef = React.useRef<number | null>(null);

  useEffect(() => {
    if (open) {
      setShareMode(resolvedDefaultMode);
      setCopiedMode(null);
      setShowMoreShare(process.env.TARO_ENV !== 'weapp');
    } else if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, [open, resolvedDefaultMode]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const isMystery = shareMode === 'mystery';

  const shareInfo = React.useMemo(() => {
    if (!open) {
      return { commandText: '', url: '', desktopShareUrl: '', token: '' };
    }
    return buildDuelCommandText({
      fen,
      movesIccs: isMystery ? [] : movesIccs,
      flipped,
      title,
      redName,
      blackName,
      mode: shareMode,
      hintIdea: isMystery ? hintIdea : undefined,
    });
  }, [open, fen, movesIccs, flipped, title, redName, blackName, shareMode, isMystery, hintIdea]);

  const sideToMove = useMemo(() => (fen.trim().split(/\s+/)[1] === 'b' ? '黑先' : '红先'), [fen]);
  const [weappCoverUrl, setWeappCoverUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!open || process.env.TARO_ENV !== 'weapp') {
      setWeappCoverUrl(undefined);
      return;
    }
    let cancelled = false;
    void renderWeappShareBoardCover({
      board,
      flipped,
      themeId: resolveXiangqiThemeId(undefined, boardMaterial),
      useTraditionalChar,
      badge: isMystery ? `${sideToMove}破局` : '棋局拆招',
      headline: title || (isMystery ? '悬念残局' : '精彩对局'),
      subline: isMystery ? '隐藏答案 · 独立破局' : '打开即看当前盘面',
      accent: isMystery ? 'crimson' : 'gold',
    })
      .then((filePath) => {
        if (!cancelled) setWeappCoverUrl(filePath);
      })
      .catch(() => {
        if (!cancelled) setWeappCoverUrl(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [open, board, flipped, boardMaterial, useTraditionalChar, isMystery, sideToMove, title]);

  useEffect(() => {
    if (!open || !shareInfo.token) {
      setActiveWeappSharePayload(null);
      return;
    }
    setActiveWeappSharePayload({
      title: isMystery
        ? `${title}，${sideToMove}你能几步破局？`
        : movesIccs.length > 0
        ? `走到第 ${movesIccs.length} 手，${sideToMove}这步怎么走最狠？`
        : `这盘「${title}」${sideToMove}，帮我看看怎么走`,
      path: `/pages/index/index?xqx=${encodeURIComponent(shareInfo.token)}`,
      imageUrl: weappCoverUrl,
      source: isMystery ? 'mystery_card' : 'duel_card',
    });
    return () => {
      setActiveWeappSharePayload(null);
    };
  }, [open, isMystery, title, sideToMove, movesIccs.length, shareInfo.token, weappCoverUrl]);

  // 二维码使用紧凑令牌（长局仅编入当前局面 FEN，避免 180px 码点过密无法识别）
  const compactQrToken = useMemo(() => {
    if (movesIccs.length <= 12) return shareInfo.token;
    return encodeDuelToken({
      fen,
      movesIccs: [],
      flipped,
      title,
      redName,
      blackName,
      mode: isMystery ? 'mystery' : 'duel',
      hintIdea,
    });
  }, [fen, flipped, hintIdea, isMystery, movesIccs.length, redName, blackName, shareInfo.token, title]);

  const compactQrUrl = useMemo(() => buildDuelShareUrl(compactQrToken), [compactQrToken]);
  const [weappSunCodeUrl, setWeappSunCodeUrl] = useState<string | null>(null);
  const [shortShareUrl, setShortShareUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setWeappSunCodeUrl(null);
    setShortShareUrl(null);
    const loadCode = async () => {
      const resolved = await resolvePosterShareCode(compactQrToken, compactQrUrl);
      if (cancelled) return;
      if (resolved.shortUrl) {
        setShortShareUrl(resolved.shortUrl);
      }
      if (resolved.sunCodeUrl) {
        setWeappSunCodeUrl(resolved.sunCodeUrl);
        setQrDataUrl(resolved.sunCodeUrl);
        return;
      }
      const url = await renderQrDataUrlCrossPlatform(resolved.qrUrl, 240, '#2D2821', '#FAF6EE');
      if (!cancelled) setQrDataUrl(url);
    };
    void loadCode().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, compactQrToken, compactQrUrl]);

  const handleCopy = async (text: string, mode: 'cmd' | 'url' | 'desktop') => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    try {
      const ok = await copyTextCrossPlatform(text);
      if (!ok) throw new Error('copy failed');
      setCopiedMode(mode);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedMode(null);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      setCopiedMode('err');
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedMode(null);
        copyTimerRef.current = null;
      }, 2500);
    }
  };

  const handleExportPoster = async () => {
    if (exportingPoster) return;
    setExportingPoster(true);
    try {
      await shareOrDownloadDuelPoster({
        title,
        subtitle,
        board,
        flipped,
        themeId: resolveXiangqiThemeId(undefined, boardMaterial),
        qrUrl: shortShareUrl || compactQrUrl,
        shareToken: compactQrToken,
        qrImageDataUrl: weappSunCodeUrl,
        rankLabel,
        mystery: isMystery,
        hintIdea,
        fen,
        useTraditionalChar,
      });
      trackShareOutbound(isMystery ? 'mystery_card' : 'duel_card', 'poster');
    } finally {
      setExportingPoster(false);
    }
  };

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title={isMystery ? '残局考题' : '分享棋局'}
      closeLabel="关闭分享窗口"
      titleIcon={<QrCode className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />}
    >
      <div className="flex flex-col gap-4">
        {allowMysteryToggle && (
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl xq-elevated">
            <button
              type="button"
              onClick={() => setShareMode('mystery')}
              className={`min-h-[44px] px-2 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                isMystery ? 'xq-btn-primary font-semibold' : 'xq-text-secondary'
              }`}
            >
              <span className="sm:hidden">悬念卡（藏答案）</span>
              <span className="hidden sm:inline">悬念残局卡（隐藏答案）</span>
            </button>
            <button
              type="button"
              onClick={() => setShareMode('duel')}
              className={`min-h-[44px] px-2 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                !isMystery ? 'xq-btn-primary font-semibold' : 'xq-text-secondary'
              }`}
            >
              跨端拆棋分享
            </button>
          </div>
        )}

        <div className="flex flex-col items-center gap-2 p-4 rounded-2xl xq-surface">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={isMystery ? '悬念残局二维码' : '局面分享二维码'}
              className="w-40 h-40 sm:w-44 sm:h-44 rounded-xl border"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            />
          ) : (
            <div className="w-40 h-40 sm:w-44 sm:h-44 rounded-xl xq-elevated flex items-center justify-center text-xs xq-text-muted">
              二维码生成中…
            </div>
          )}
          <div className="text-xs font-serif-sc font-semibold xq-text-primary text-center">
            {isMystery ? `${title} · ${sideToMove}几步能绝杀？` : title}
          </div>
          <div className="text-xs xq-text-muted text-center">
            {isMystery
              ? '扫码独立破局，走对后揭晓答案'
              : process.env.TARO_ENV === 'weapp'
              ? '转发微信好友，或长按小程序码打开'
              : '扫码或打开链接即可查看棋盘并复盘拆招'}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {process.env.TARO_ENV === 'weapp' && (
            <TaroButton
              openType="share"
              className="w-full min-h-[46px] px-4 rounded-xl xq-btn-primary text-xs font-semibold flex items-center justify-center gap-2"
              style={{ margin: 0, lineHeight: 'normal' }}
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span>{isMystery ? '考考微信棋友' : '发给微信棋友'}</span>
            </TaroButton>
          )}

          <button
            type="button"
            disabled={exportingPoster}
            onClick={handleExportPoster}
            className={`w-full min-h-[46px] px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 ${
              process.env.TARO_ENV === 'weapp' ? 'xq-btn-secondary' : 'xq-btn-primary'
            }`}
          >
            <ImageDown className="w-4 h-4" />
            <span>
              {exportingPoster
                ? '生成图片中…'
                : isMystery
                ? '保存出题图'
                : '保存局面图'}
            </span>
          </button>
        </div>

        {showChallengeSubscribe && (
          <button
            type="button"
            disabled={subscribingChallenge}
            onClick={() => {
              setSubscribingChallenge(true);
              void requestWeappSubscribe(['challenge'])
                .then((res) => setChallengeSubNote(res.message))
                .finally(() => setSubscribingChallenge(false));
            }}
            className="w-full min-h-[38px] px-4 rounded-xl xq-btn-secondary text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {subscribingChallenge
              ? '正在调起微信订阅…'
              : challengeSubNote || '好友应战时通过微信「服务通知」提醒我'}
          </button>
        )}

        {process.env.TARO_ENV === 'weapp' && (
          <button
            type="button"
            onClick={() => setShowMoreShare((v) => !v)}
            className="w-full py-1.5 text-xs xq-text-muted hover:xq-text-primary inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <span>{showMoreShare ? '收起口令与短链' : '更多方式（复制口令 / 分享短链）'}</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showMoreShare ? 'rotate-180' : ''}`} />
          </button>
        )}

        {showMoreShare && (
          <div className="flex flex-col gap-2">
            {process.env.TARO_ENV !== 'weapp' && (
              <div className="p-3 rounded-xl xq-surface text-xs xq-text-secondary break-all leading-relaxed select-all">
                {shareInfo.commandText}
              </div>
            )}

            {copiedMode === 'err' && (
              <div className="text-xs" style={{ color: 'var(--xq-accent-crimson)' }}>
                当前环境限制自动剪贴板写入，请长按或全选上方口令文本手动复制
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleCopy(shareInfo.commandText, 'cmd')}
                className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedMode === 'cmd' ? <Check className="w-4 h-4" style={{ color: 'var(--xq-accent-jade)' }} /> : <Copy className="w-4 h-4" />}
                <span>{copiedMode === 'cmd' ? '口令已复制' : isMystery ? '复制自测口令' : '复制分享口令'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    shortShareUrl || (isMystery ? shareInfo.url : shareInfo.desktopShareUrl || shareInfo.url),
                    'desktop'
                  )
                }
                className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedMode === 'desktop' ? <Check className="w-4 h-4" style={{ color: 'var(--xq-accent-jade)' }} /> : <Link2 className="w-4 h-4" />}
                <span>
                  {copiedMode === 'desktop'
                    ? '短链已复制'
                    : isMystery
                    ? '复制挑战短链'
                    : '复制分享短链'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </BottomSheetModal>
  );
};
