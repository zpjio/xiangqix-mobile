import React, { lazy, Suspense } from 'react';
import {
  AccountSessionState,
  BoardMatrix,
  MoveRecord,
  SavedGameItem,
  UserPreferences,
  UserProgress,
} from '@xiangqix/core';
import { getRankForElo } from '@xiangqix/core/data/rankSystem';
import {
  ChessLibraryPanel,
  LibraryLoadToStudyPayload,
  LibraryShareTarget,
  LibrarySourceTab,
} from '../ChessLibraryPanel';
import { BottomSheetModal, SegmentedTabs } from '../ui';
import {
  OpeningAnalysisDock,
  OpeningAnalysisDockProps,
  OpeningDockTab,
} from './OpeningAnalysisDock';

const ShareChallengeModal = lazy(() =>
  import('../ShareChallengeModal').then((m) => ({ default: m.ShareChallengeModal }))
);

export interface OpeningOverlaysProps {
  analysisSheetOpen: boolean;
  onCloseAnalysisSheet: () => void;
  studyDockTab: OpeningDockTab;
  onChangeStudyDockTab: (tab: OpeningDockTab) => void;
  analysisDockProps: Omit<OpeningAnalysisDockProps, 'variant' | 'tab'>;

  libraryModal: { open: boolean; tab: LibrarySourceTab };
  onCloseLibraryModal: () => void;
  progress: UserProgress;
  accountSession?: AccountSessionState;
  isOnline?: boolean;
  onLoadFromLibrary: (payload: LibraryLoadToStudyPayload) => void;
  onSaveGame?: (payload: {
    title: string;
    source?: SavedGameItem['source'];
    baseFen: string;
    movesIccs: string[];
    redName: string;
    blackName: string;
    pgnText?: string;
    starred?: boolean;
    cloudCatalogId?: string;
    category?: SavedGameItem['category'];
    event?: string;
    result?: SavedGameItem['result'];
    folderId?: string;
  }) => void;
  onToggleStarSavedGame?: (id: string) => void;
  onRenameSavedGame?: (id: string, title: string) => void;
  onDeleteSavedGame?: (id: string) => void;
  onCreateFolder?: (name: string) => void;
  onDeleteFolder?: (folderId: string) => void;
  onAssignGameFolder?: (gameId: string, folderId: string | undefined) => void;
  onTriggerSync?: () => void;
  onOpenLogin?: () => void;
  onShareLibraryGame: (target: LibraryShareTarget) => void;

  shareOpen: boolean;
  onCloseShare: () => void;
  studyTitle: string;
  redName: string;
  blackName: string;
  activePly: number;
  moves: MoveRecord[];
  baseFen: string;
  currentBoard: BoardMatrix;
  flipped: boolean;
  boardMaterial: UserPreferences['boardMaterial'];

  libraryShareTarget: LibraryShareTarget | null;
  onCloseLibraryShare: () => void;
}

export const OpeningOverlays: React.FC<OpeningOverlaysProps> = ({
  analysisSheetOpen,
  onCloseAnalysisSheet,
  studyDockTab,
  onChangeStudyDockTab,
  analysisDockProps,
  libraryModal,
  onCloseLibraryModal,
  progress,
  accountSession,
  isOnline,
  onLoadFromLibrary,
  onSaveGame,
  onToggleStarSavedGame,
  onRenameSavedGame,
  onDeleteSavedGame,
  onCreateFolder,
  onDeleteFolder,
  onAssignGameFolder,
  onTriggerSync,
  onOpenLogin,
  onShareLibraryGame,
  shareOpen,
  onCloseShare,
  studyTitle,
  redName,
  blackName,
  activePly,
  moves,
  baseFen,
  currentBoard,
  flipped,
  boardMaterial,
  libraryShareTarget,
  onCloseLibraryShare,
}) => {
  const rankLabel = getRankForElo(progress.rankProfile.elo).current.name;

  return (
    <>
      {/* 移动端底部抽屉 1：与桌面端完全一致的 算路 / 复盘 / 定式 聚合分析舱 */}
      <BottomSheetModal
        open={analysisSheetOpen}
        onClose={onCloseAnalysisSheet}
        mobileOnly
        title="复盘分析"
        closeLabel="关闭复盘分析"
        headerExtra={
          <SegmentedTabs
            size="sm"
            ariaLabel="移动端复盘分析切换"
            value={
              studyDockTab === 'book' && analysisDockProps.bookLookup.continuations.length === 0
                ? 'engine'
                : studyDockTab
            }
            onChange={onChangeStudyDockTab}
            items={[
              { id: 'engine', label: '实时分析' },
              {
                id: 'review',
                label:
                  analysisDockProps.mistakeList.length > 0
                    ? `全盘分析(${analysisDockProps.mistakeList.length})`
                    : '全盘分析',
              },
              ...(analysisDockProps.bookLookup.continuations.length > 0
                ? [
                    {
                      id: 'book' as const,
                      label: `定式(${analysisDockProps.bookLookup.continuations.length})`,
                    },
                  ]
                : []),
            ]}
          />
        }
      >
        {analysisSheetOpen && (
        <OpeningAnalysisDock
          variant="mobile"
          tab={studyDockTab === 'book' && analysisDockProps.bookLookup.continuations.length === 0 ? 'engine' : studyDockTab}
          {...analysisDockProps}
          onSelectPly={(ply) => {
            analysisDockProps.onSelectPly(ply);
            onCloseAnalysisSheet();
          }}
          onPlayPvMove={(iccs) => {
            analysisDockProps.onPlayPvMove(iccs);
            onCloseAnalysisSheet();
          }}
          onPlayBookMove={(iccs) => {
            analysisDockProps.onPlayBookMove(iccs);
            onCloseAnalysisSheet();
          }}
          onStartRetryMistake={(move) => {
            analysisDockProps.onStartRetryMistake(move);
            onCloseAnalysisSheet();
          }}
          onTryBestMove={(move) => {
            analysisDockProps.onTryBestMove(move);
            onCloseAnalysisSheet();
          }}
        />
        )}
      </BottomSheetModal>

      {/* 统一棋谱库抽屉（与桌面端同名同分类，同账号自动同步） */}
      <BottomSheetModal
        open={libraryModal.open}
        onClose={onCloseLibraryModal}
        title="棋谱库"
        closeLabel="关闭棋谱库"
        maxWidthClass="sm:max-w-3xl"
      >
        {libraryModal.open && (
        <ChessLibraryPanel
          variant="drawer"
          initialTab={libraryModal.tab}
          progress={progress}
          accountSession={accountSession}
          isOnline={isOnline}
          onLoadToStudy={onLoadFromLibrary}
          onSaveGame={(payload) => onSaveGame?.(payload)}
          onToggleStarSavedGame={onToggleStarSavedGame}
          onRenameSavedGame={(id, title) => onRenameSavedGame?.(id, title)}
          onDeleteSavedGame={(id) => onDeleteSavedGame?.(id)}
          onCreateFolder={onCreateFolder}
          onDeleteFolder={onDeleteFolder}
          onAssignGameFolder={onAssignGameFolder}
          onTriggerSync={onTriggerSync}
          onOpenLogin={onOpenLogin}
          onShareGame={onShareLibraryGame}
        />
        )}
      </BottomSheetModal>

      {shareOpen && (
        <Suspense fallback={null}>
          <ShareChallengeModal
            open
            title={studyTitle}
            subtitle={`${redName} vs ${blackName} · 第 ${activePly}/${moves.length} 手`}
            fen={baseFen}
            movesIccs={moves.map((m) => m.iccs)}
            redName={redName}
            blackName={blackName}
            board={currentBoard}
            flipped={flipped}
            boardMaterial={boardMaterial}
            rankLabel={rankLabel}
            onClose={onCloseShare}
          />
        </Suspense>
      )}

      {libraryShareTarget && (
        <Suspense fallback={null}>
          <ShareChallengeModal
            open
            title={libraryShareTarget.title}
            subtitle={libraryShareTarget.subtitle}
            fen={libraryShareTarget.fen}
            movesIccs={libraryShareTarget.movesIccs}
            redName={libraryShareTarget.redName}
            blackName={libraryShareTarget.blackName}
            board={libraryShareTarget.board}
            flipped={flipped}
            boardMaterial={boardMaterial}
            rankLabel={rankLabel}
            allowMysteryToggle={libraryShareTarget.movesIccs.length > 0}
            onClose={onCloseLibraryShare}
          />
        </Suspense>
      )}
    </>
  );
};
