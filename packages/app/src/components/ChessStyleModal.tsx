import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button as TaroButton } from '@tarojs/components';
import { ArrowLeft, ArrowRight, Compass, ImageDown, RefreshCw, Share2, Sparkles, Swords } from 'lucide-react';
import {
  applyQuizAnswersToProfile,
  evaluateChessMbtiCompatibility,
  getChessMbtiArchetype,
  getChessMbtiArchetypeByCode,
  MBTI_QUIZ_SCENARIOS,
  MbtiQuizOption,
} from '@xiangqix/core/data/chessMbti';
import { getRankForElo } from '@xiangqix/core/data/rankSystem';
import { ChessStyleProfile, RankProfile } from '@xiangqix/core';
import { trackShareOutbound } from '@/adapters/shareAnalytics';
import { setActiveWeappSharePayload } from '@/adapters/weappShareContext';
import { setActiveTab } from '@/store/appStore';
import { BottomSheetModal } from './ui';

interface ChessStyleModalProps {
  open: boolean;
  inviterCode?: string | null;
  styleProfile: ChessStyleProfile;
  rankProfile: RankProfile;
  onUpdateStyleProfile: (next: ChessStyleProfile) => void;
  onStartCalibrationPlay?: () => void;
  onClose: () => void;
}

export const ChessStyleModal: React.FC<ChessStyleModalProps> = ({
  open,
  inviterCode,
  styleProfile,
  rankProfile,
  onUpdateStyleProfile,
  onStartCalibrationPlay,
  onClose,
}) => {
  const CALIBRATION_TARGET_GAMES = 3;
  const gamesSampled = styleProfile.gamesSampled || 0;
  const remainingCalibrationGames = Math.max(0, CALIBRATION_TARGET_GAMES - gamesSampled);
  const isCalibrated = remainingCalibrationGames === 0;
  const needsColdStartQuiz = !styleProfile.quizCompleted && gamesSampled < CALIBRATION_TARGET_GAMES;
  const [mode, setMode] = useState<'profile' | 'quiz'>(needsColdStartQuiz ? 'quiz' : 'profile');
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedOptions, setSelectedOptions] = useState<MbtiQuizOption[]>([]);
  const [exporting, setExporting] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setQuizIndex(0);
      setSelectedOptions([]);
      setShareNote(null);
      setMode(!styleProfile.quizCompleted && styleProfile.gamesSampled < 3 ? 'quiz' : 'profile');
    }
    prevOpenRef.current = open;
  }, [open, styleProfile.quizCompleted, styleProfile.gamesSampled]);

  const archetype = useMemo(() => getChessMbtiArchetype(styleProfile), [styleProfile]);
  const inviterArchetype = useMemo(() => getChessMbtiArchetypeByCode(inviterCode), [inviterCode]);
  const compatibility = useMemo(
    () => (inviterArchetype ? evaluateChessMbtiCompatibility(archetype, inviterArchetype) : null),
    [archetype, inviterArchetype]
  );
  const rankName = useMemo(() => getRankForElo(rankProfile.elo).current.name, [rankProfile.elo]);

  useEffect(() => {
    if (process.env.TARO_ENV !== 'weapp') return;
    if (!open || mode !== 'profile') {
      setActiveWeappSharePayload(null);
      return;
    }
    setActiveWeappSharePayload({
      title: `我是「${archetype.title}」(${archetype.code})，测测咱俩是知音还是劲敌？`,
      path: `/pages/index/index?mbti=${encodeURIComponent(archetype.code)}`,
      source: 'mbti_card',
    });
    return () => {
      setActiveWeappSharePayload(null);
    };
  }, [open, mode, archetype.title, archetype.code]);

  const handleStartCalibrationPlay = () => {
    onClose();
    if (onStartCalibrationPlay) {
      onStartCalibrationPlay();
    } else {
      setActiveTab('play');
    }
  };

  const startQuiz = () => {
    setQuizIndex(0);
    setSelectedOptions([]);
    setShareNote(null);
    setMode('quiz');
  };

  const handleAnswer = (opt: MbtiQuizOption) => {
    const nextList = [...selectedOptions, opt];
    if (quizIndex + 1 < MBTI_QUIZ_SCENARIOS.length) {
      setSelectedOptions(nextList);
      setQuizIndex(quizIndex + 1);
    } else {
      const updated = applyQuizAnswersToProfile(styleProfile, nextList);
      onUpdateStyleProfile(updated);
      setMode('profile');
      setShareNote('初版棋风画像已生成！再下几局有效实战，画像会自动校准得更准。');
    }
  };

  const handleExportCard = async () => {
    if (exporting) return;
    setExporting(true);
    setShareNote(null);
    try {
      const { shareOrDownloadMbtiCard } = await import('@/adapters/share/mbtiCard');
      const outcome = await shareOrDownloadMbtiCard({
        code: archetype.code,
        title: archetype.title,
        badge: archetype.badge,
        tagline: archetype.tagline,
        verse: archetype.verse,
        pieceChar: archetype.pieceChar,
        classicEcho: archetype.classicEcho,
        description: archetype.description,
        strength: archetype.strength,
        blindspot: archetype.blindspot,
        soulmate: archetype.soulmate,
        nemesis: archetype.nemesis,
        axes: styleProfile.axes,
        rankName,
        elo: rankProfile.elo,
        gamesSampled: styleProfile.gamesSampled,
      });
      trackShareOutbound('mbti_card', 'poster');
      setShareNote(
        process.env.TARO_ENV === 'weapp'
          ? '已生成高清棋风名片，可直接转发好友或保存相册'
          : outcome === 'shared'
            ? '已调起系统分享棋风人格卡'
            : '高清宣纸棋风名片已保存至本地'
      );
    } catch (err) {
      console.warn('[ChessStyleModal] export mbti card failed:', err);
      setShareNote('名片生成失败，请稍后重试');
    } finally {
      setExporting(false);
    }
  };

  const dimensionRows = [
    {
      left: 'A 猛攻型',
      right: 'D 稳守型',
      val: styleProfile.axes.aggression,
      color: 'var(--xq-eval-red)',
    },
    {
      left: 'T 杀伐型',
      right: 'S 阵地型',
      val: styleProfile.axes.tactical,
      color: 'var(--xq-accent-gold)',
    },
    {
      left: 'R 奇袭型',
      right: 'C 精密型',
      val: styleProfile.axes.risk,
      color: 'var(--xq-accent-azure)',
    },
    {
      left: 'F 闪电型',
      right: 'M 深思型',
      val: styleProfile.axes.pace,
      color: 'var(--xq-accent-jade)',
    },
  ];

  const currentQ = MBTI_QUIZ_SCENARIOS[quizIndex];

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title="棋风画像"
      closeLabel="关闭棋风画像"
      maxWidthClass="sm:max-w-lg"
      titleIcon={<Compass className="w-5 h-5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />}
    >
      {mode === 'quiz' ? (
        <div className="flex flex-col gap-4">
          {inviterArchetype && (
            <div
              className="px-3.5 py-2.5 rounded-xl border text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--xq-gold-soft-bg)',
                borderColor: 'var(--xq-gold-border)',
              }}
            >
              <span className="font-semibold xq-text-primary">
                棋友的棋风是「{inviterArchetype.title}」({inviterArchetype.code})
              </span>
              <span className="xq-text-secondary"> · 答完 5 题，看看你俩是棋逢知音还是宿命劲敌</span>
            </div>
          )}
          <div className="flex items-center justify-between text-xs xq-text-muted">
            <span>情景初测 · 15 秒测出你的棋风轮廓</span>
            <span className="font-mono-tabular font-semibold xq-text-primary">
              {quizIndex + 1} / {MBTI_QUIZ_SCENARIOS.length}
            </span>
          </div>

          <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--xq-bg-hover)' }}>
            <div
              className="h-full rounded-full transition-[width] duration-200"
              style={{
                width: `${((quizIndex + 1) / MBTI_QUIZ_SCENARIOS.length) * 100}%`,
                backgroundColor: 'var(--xq-accent-gold)',
              }}
            />
          </div>

          <div className="p-4 rounded-2xl xq-surface">
            <div className="text-xs xq-text-muted mb-1">{currentQ.sceneHint}</div>
            <h3 className="text-base font-bold font-serif-sc xq-text-primary leading-snug">
              {currentQ.question}
            </h3>
          </div>

          <div className="flex flex-col gap-2">
            {currentQ.options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleAnswer(opt)}
                className="w-full text-left p-4 rounded-2xl xq-surface hover:bg-[var(--xq-bg-hover)] active:scale-[0.985] transition-[background-color,transform] cursor-pointer flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold xq-text-primary">{opt.label}</div>
                  <div className="text-xs xq-text-secondary mt-1">{opt.subtext}</div>
                </div>
                <ArrowRight className="w-4 h-4 shrink-0 xq-text-muted" />
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {quizIndex > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedOptions((prev) => prev.slice(0, -1));
                  setQuizIndex((i) => Math.max(0, i - 1));
                }}
                className="min-h-[44px] px-2 text-xs xq-text-muted hover:text-[var(--xq-text-primary)] py-1 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>上一题</span>
              </button>
            ) : (
              <span />
            )}

            {(styleProfile.quizCompleted || styleProfile.gamesSampled > 0) && (
              <button
                type="button"
                onClick={() => setMode('profile')}
                className="min-h-[44px] px-2 text-xs xq-text-muted hover:text-[var(--xq-text-primary)] py-1 cursor-pointer whitespace-nowrap"
              >
                跳过测试，直接查看当前画像
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {inviterArchetype && compatibility && (
            <div
              className="p-3.5 rounded-2xl border flex flex-col gap-1.5"
              style={{
                backgroundColor: 'var(--xq-gold-soft-bg)',
                borderColor: 'var(--xq-gold-border)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold xq-text-primary">
                  与棋友「{inviterArchetype.title}」的契合度
                </span>
                <span
                  className="px-2 py-0.5 rounded-full text-xs font-bold shrink-0"
                  style={{
                    backgroundColor:
                      compatibility.relation === 'nemesis'
                        ? 'var(--xq-crimson-soft-bg)'
                        : 'var(--xq-jade-soft-bg)',
                    color:
                      compatibility.relation === 'nemesis'
                        ? 'var(--xq-eval-red)'
                        : 'var(--xq-accent-jade)',
                  }}
                >
                  {compatibility.label}
                </span>
              </div>
              <p className="text-xs xq-text-secondary leading-relaxed">{compatibility.summary}</p>
            </div>
          )}
          {/* 单层主卡，不再多层套框 */}
          <div className="p-4 rounded-2xl xq-surface flex flex-col gap-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs xq-text-muted">
                  {archetype.badge}
                  {' · '}
                  {isCalibrated
                    ? `历 ${gamesSampled} 局实战 · 随对弈演化`
                    : gamesSampled > 0
                      ? `实战校准中 ${gamesSampled}/${CALIBRATION_TARGET_GAMES} 局`
                      : '情景初测 · 实战 3 局见真章'}
                </div>
                <h3 className="text-2xl font-bold font-serif-sc xq-text-primary mt-1">
                  {archetype.title}
                </h3>
                <div className="text-xs font-semibold mt-0.5" style={{ color: 'var(--xq-accent-crimson)' }}>
                  「{archetype.tagline}」
                </div>
              </div>
              <div
                className="px-3 py-2 rounded-xl font-mono-tabular font-bold text-lg tracking-wider shrink-0"
                style={{ backgroundColor: 'var(--xq-eval-red)', color: 'var(--xq-text-on-accent)' }}
              >
                {archetype.code}
              </div>
            </div>

            <p className="text-xs xq-text-secondary leading-relaxed">{archetype.description}</p>
          </div>

          <div className="p-4 rounded-2xl xq-surface flex flex-col gap-3">
            <div className="text-xs font-semibold xq-text-primary">四维棋风分布</div>
            {dimensionRows.map((d) => {
              const isLeft = d.val >= 50;
              const dominantPct = isLeft ? d.val : 100 - d.val;
              return (
                <div key={d.left} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className={isLeft ? 'font-bold xq-text-primary' : 'xq-text-muted'}>{d.left}</span>
                    <span className="font-mono-tabular text-xs font-semibold xq-text-secondary">
                      {isLeft ? d.left.slice(0, 1) : d.right.slice(0, 1)} {dominantPct}%
                    </span>
                    <span className={!isLeft ? 'font-bold xq-text-primary' : 'xq-text-muted'}>{d.right}</span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--xq-bg-hover)' }}>
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{ width: `${d.val}%`, backgroundColor: d.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-4 rounded-2xl xq-surface flex flex-col gap-3 text-xs">
            <div>
              <div className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--xq-accent-jade)' }}>
                <Sparkles className="w-3.5 h-3.5" />
                <span>所长</span>
              </div>
              <p className="xq-text-secondary mt-1 leading-relaxed">{archetype.strength}</p>
            </div>
            <div className="pt-2.5 border-t" style={{ borderColor: 'var(--xq-border-subtle)' }}>
              <div className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--xq-accent-amber)' }}>
                <Swords className="w-3.5 h-3.5" />
                <span>宜戒</span>
              </div>
              <p className="xq-text-secondary mt-1 leading-relaxed">{archetype.blindspot}</p>
            </div>
            <div
              className="pt-2.5 border-t grid grid-cols-2 gap-3"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <div>
                <div className="text-xs xq-text-muted">棋逢知音</div>
                <div className="font-serif-sc font-bold mt-0.5" style={{ color: 'var(--xq-accent-jade)' }}>
                  {archetype.soulmate}
                </div>
              </div>
              <div>
                <div className="text-xs xq-text-muted">宿命劲敌</div>
                <div className="font-serif-sc font-bold mt-0.5" style={{ color: 'var(--xq-eval-red)' }}>
                  {archetype.nemesis}
                </div>
              </div>
            </div>
          </div>

          {!isCalibrated && (
            <div
              className="p-3.5 rounded-2xl border flex items-center justify-between gap-3"
              style={{
                backgroundColor: 'var(--xq-gold-soft-bg)',
                borderColor: 'var(--xq-gold-border)',
              }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold xq-text-primary">
                    {gamesSampled === 0
                      ? '纸上初测 · 实战 3 局见真章'
                      : `实战校准进度 ${gamesSampled}/${CALIBRATION_TARGET_GAMES} 局`}
                  </span>
                  <div className="flex items-center gap-1">
                    {[0, 1, 2].map((dot) => (
                      <span
                        key={dot}
                        className="w-1.5 h-1.5 rounded-full"
                        style={{
                          backgroundColor:
                            dot < gamesSampled ? 'var(--xq-accent-jade)' : 'var(--xq-border-subtle)',
                        }}
                      />
                    ))}
                  </div>
                </div>
                <p className="text-xs xq-text-secondary mt-1 leading-relaxed">
                  {gamesSampled === 0
                    ? '问答只是初步轮廓，下满 3 局有效对弈（≥10手）后自动校准出真实棋风。'
                    : `再下 ${remainingCalibrationGames} 局有效对弈，海报即升级为正式实战落款。`}
                </p>
              </div>
              <button
                type="button"
                onClick={handleStartCalibrationPlay}
                className="shrink-0 min-h-[38px] px-3 rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                去下一局校准
              </button>
            </div>
          )}

          {shareNote && (
            <div
              className="px-3 py-2 rounded-xl border text-xs xq-text-primary text-center"
              style={{ borderColor: 'var(--xq-accent-gold)', backgroundColor: 'var(--xq-bg-surface)' }}
            >
              {shareNote}
            </div>
          )}

          {process.env.TARO_ENV === 'weapp' ? (
            <div className="flex flex-col gap-2">
              <TaroButton
                openType="share"
                className="w-full min-h-[46px] px-4 rounded-xl xq-btn-primary text-xs font-semibold flex items-center justify-center gap-1.5"
                style={{ margin: 0, lineHeight: 'normal' }}
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>测测好友棋风</span>
              </TaroButton>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={startQuiz}
                  className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>重新快测</span>
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={handleExportCard}
                  className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-40"
                >
                  <ImageDown className="w-3.5 h-3.5 shrink-0" />
                  <span>{exporting ? '生成中…' : '保存棋风卡'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={startQuiz}
                className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>重新快测</span>
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={handleExportCard}
                className="min-h-[44px] px-3 rounded-xl xq-btn-primary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-40"
              >
                <ImageDown className="w-4 h-4 shrink-0" />
                <span>{exporting ? '生成中…' : '保存棋风卡'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </BottomSheetModal>
  );
};
