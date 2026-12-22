import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image as TaroImage } from '@tarojs/components';
import {
  Activity,
  ArrowUpDown,
  BookmarkPlus,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ClipboardPaste,
  Copy,
  Eraser,
  FileUp,
  FlipHorizontal,
  GitBranch,
  GraduationCap,
  Loader2,
  Monitor,
  MoreHorizontal,
  Play,
  QrCode,
  RotateCcw,
  Star,
  Swords,
  X,
} from 'lucide-react';
import { getRankForElo } from '@xiangqix/core/data/rankSystem';
import { recognizeBoardImageToFen } from '@/adapters/backendApi';
import {
  AccountSessionState,
  Camp,
  MistakePuzzleItem,
  ParsedBranchPgnResult,
  Piece,
  PieceType,
  ProRepertoireTree,
  SavedGameItem,
  UserPreferences,
  UserProgress,
} from '@xiangqix/core';
import { parseBranchedPgn } from '@xiangqix/core';
import { extractDuelFromTextOrUrl } from '@xiangqix/core';
import { playInvalidTapSound, playWoodClackSound, speakXiangqiMove, triggerHapticFeedback } from '@/adapters/soundEffects';
import {
  copyTextCrossPlatform,
  pickAndEncodeBoardImageCrossPlatform,
  pickTextFileCrossPlatform,
  readClipboardTextCrossPlatform,
  showWeappToast,
} from '@/adapters/taroAdapter';
import {
  applyMoveOnBoard,
  BoardMatrix,
  cloneBoard,
  createEmptyBoard,
  exportPgnText,
  formatChineseMove,
  getLegalMovesForSquare,
  iccsToCoords,
  isCampInCheck,
  isSetupPiecePlacementAllowed,
  parseFen,
  parseImportText,
  PIECE_LABELS,
  PIECE_LIMITS,
  serializeFen,
  STANDARD_FEN,
  validateSetupPosition,
} from '@xiangqix/core';
import { findSavedGameMatch } from '@/store/appStore';
import { ChessLibraryPanel } from './ChessLibraryPanel';
import { DesktopHandoffPayload } from './DesktopHandoffModal';
import { BoardActionDock, BoardStageHeader, BottomSheetModal, SegmentedTabs } from './ui';
import { XiangqiBoard } from '@/components/board/XiangqiBoard';

const loadShareChallengeModal = () =>
  import('./ShareChallengeModal').then((m) => ({ default: m.ShareChallengeModal }));

const ShareChallengeModal = lazy(loadShareChallengeModal);

interface StudioWorkspaceProps {
  prefs: UserPreferences;
  progress: UserProgress;
  accountSession?: AccountSessionState;
  isOnline?: boolean;
  quickShortcut?: { id: number; target: 'archive' } | null;
  onConsumeQuickShortcut?: () => void;
  onAddMistakes?: (items: MistakePuzzleItem[]) => void;
  onSendToPlay: (payload: {
    baseFen: string;
    movesIccs: string[];
    redName?: string;
    blackName?: string;
    enableAnalysis?: boolean;
    opponentMode?: 'ai' | 'local-pvp';
  }) => void;
  onTransferToStudy?: (payload: {
    baseFen: string;
    movesIccs: string[];
    currentPly?: number;
    flipped?: boolean;
    title?: string;
    redName?: string;
    blackName?: string;
    autoRunReview?: boolean;
    pgnText?: string;
  }) => void;
  onSaveToArchive: (item: {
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
  onSaveToRepertoire?: (tree: ProRepertoireTree) => void;
  onToggleStarSavedGame?: (id: string) => void;
  onRenameSavedGame: (id: string, title: string) => void;
  onDeleteSavedGame: (id: string) => void;
  onCreateFolder?: (name: string) => void;
  onDeleteFolder?: (folderId: string) => void;
  onAssignGameFolder?: (gameId: string, folderId: string | undefined) => void;
  onTriggerSync?: () => void;
  onOpenLogin?: () => void;
  onOpenDesktopHandoff?: (payload: DesktopHandoffPayload) => void;
  onSyncHandoffProvider?: (getter: () => DesktopHandoffPayload) => void;
}

type StudioSubTab = 'setup' | 'import' | 'archive';

const PIECE_ORDER: PieceType[] = ['rook', 'horse', 'cannon', 'elephant', 'advisor', 'pawn', 'general'];

function createKingsOnlyBoard(): BoardMatrix {
  const b = createEmptyBoard();
  // 错开中路，避免一键「仅留将帅」直接落入将帅照面的非法局面
  b[0][3] = { id: 'setup-black-general', camp: 'black', type: 'general', row: 0, col: 3 };
  b[9][4] = { id: 'setup-red-general', camp: 'red', type: 'general', row: 9, col: 4 };
  return b;
}

async function compressBoardImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('无法读取图片文件'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('图片内容为空'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(src);
      img.onload = () => {
        const maxDim = 1152;
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w <= 0 || h <= 0) {
          resolve(src);
          return;
        }
        if (w > maxDim || h > maxDim) {
          const scale = maxDim / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  prefs,
  progress,
  accountSession,
  isOnline = true,
  quickShortcut,
  onConsumeQuickShortcut,
  onSendToPlay,
  onTransferToStudy,
  onSaveToArchive,
  onSaveToRepertoire,
  onToggleStarSavedGame,
  onRenameSavedGame,
  onDeleteSavedGame,
  onCreateFolder,
  onDeleteFolder,
  onAssignGameFolder,
  onTriggerSync,
  onOpenLogin,
  onOpenDesktopHandoff,
  onSyncHandoffProvider,
}) => {
  const [subTab, setSubTab] = useState<StudioSubTab>('setup');

  useEffect(() => {
    if (!quickShortcut) return;
    if (quickShortcut.target === 'archive') {
      setSubTab('archive');
    }
    onConsumeQuickShortcut?.();
  }, [quickShortcut, onConsumeQuickShortcut]);

  // 自由摆盘状态
  const [setupBoard, setSetupBoard] = useState<BoardMatrix>(() => parseFen(STANDARD_FEN).board);
  const [setupTurn, setSetupTurn] = useState<Camp>('red');
  const [flipped, setFlipped] = useState(false);
  const [selectedTool, setSelectedTool] = useState<{ camp: Camp; type: PieceType } | 'eraser'>({
    camp: 'red',
    type: 'rook',
  });
  const [setupHint, setSetupHint] = useState<string | null>(null);
  const [setupRejectNotice, setSetupRejectNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // 导入导出、含分支谱阅览与约战弹窗状态
  const [importInput, setImportInput] = useState('');
  const [importTitle, setImportTitle] = useState('');
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashSavedNotice = useCallback((msg: string, durationMs = 2200) => {
    setSavedNotice(msg);
    if (savedNoticeTimerRef.current) clearTimeout(savedNoticeTimerRef.current);
    savedNoticeTimerRef.current = setTimeout(() => {
      setSavedNotice(null);
      savedNoticeTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      if (savedNoticeTimerRef.current) clearTimeout(savedNoticeTimerRef.current);
    };
  }, []);

  const handlePasteFromClipboard = useCallback(async () => {
    setPasteNotice(null);
    try {
      const text = await readClipboardTextCrossPlatform();
      if (!text || !text.trim()) {
        setPasteNotice('剪贴板暂无文本内容');
        return;
      }
      setImportInput(text.trim());
    } catch {
      setPasteNotice('未能自动读取剪贴板，请直接长按下方输入框粘贴');
    }
  }, []);
  const [branchViewerOpen, setBranchViewerOpen] = useState(false);
  const [activeLineIds, setActiveLineIds] = useState<string[]>([]);
  const [studyCursor, setStudyCursor] = useState(0);
  const [studyFlipped, setStudyFlipped] = useState(false);
  const [trialState, setTrialState] = useState<{
    board: BoardMatrix;
    turn: Camp;
    lastMove: { fromRow: number; fromCol: number; toRow: number; toCol: number } | null;
    notations: string[];
  } | null>(null);
  const [trialSelected, setTrialSelected] = useState<{ row: number; col: number } | null>(null);
  const [shareTarget, setShareTarget] = useState<{
    title: string;
    subtitle: string;
    fen: string;
    movesIccs: string[];
    redName?: string;
    blackName?: string;
    board: BoardMatrix;
    allowMystery?: boolean;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const visionInputRef = useRef<HTMLInputElement | null>(null);
  const [isRecognizingImage, setIsRecognizingImage] = useState(false);
  const [visionStatus, setVisionStatus] = useState<{
    tone: 'ok' | 'err';
    title: string;
    detail: string;
    fen?: string;
  } | null>(null);
  const [visionImageUrl, setVisionImageUrl] = useState<string | null>(null);
  const [visionCompareOpen, setVisionCompareOpen] = useState(false);
  const [setupMoreOpen, setSetupMoreOpen] = useState(false);
  const currentRankName = useMemo(() => getRankForElo(progress.rankProfile.elo).current.name, [progress.rankProfile.elo]);

  const pieceCounts = useMemo(() => {
    const counts: Record<Camp, Record<PieceType, number>> = {
      red: { general: 0, advisor: 0, elephant: 0, horse: 0, rook: 0, cannon: 0, pawn: 0 },
      black: { general: 0, advisor: 0, elephant: 0, horse: 0, rook: 0, cannon: 0, pawn: 0 },
    };
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 9; c++) {
        const p = setupBoard[r][c];
        if (p) counts[p.camp][p.type] += 1;
      }
    }
    return counts;
  }, [setupBoard]);

  const setupValidation = useMemo(() => validateSetupPosition(setupBoard, setupTurn), [setupBoard, setupTurn]);
  const setupFen = useMemo(() => serializeFen(setupBoard, setupTurn, 0, 1), [setupBoard, setupTurn]);
  const matchedSetupSaved = useMemo(
    () => findSavedGameMatch(progress.savedGames, { baseFen: setupFen, movesIccs: [] }),
    [progress.savedGames, setupFen]
  );
  const isSetupStarred = Boolean(matchedSetupSaved?.starred);

  useEffect(() => {
    if (!setupRejectNotice) return;
    const t = setTimeout(() => setSetupRejectNotice(null), 2600);
    return () => clearTimeout(t);
  }, [setupRejectNotice]);

  useEffect(() => {
    setSetupRejectNotice(null);
  }, [setupFen]);

  const guardValidSetup = useCallback(
    (actionLabel: string): boolean => {
      if (setupValidation.valid) return true;
      const reason = setupValidation.errors[0] || '当前局面不合法，请先修正';
      const msg = `无法${actionLabel}：${reason}`;
      playInvalidTapSound(prefs.soundEnabled);
      triggerHapticFeedback('invalid', prefs.hapticsEnabled);
      setSetupRejectNotice(msg);
      showWeappToast(msg, 2400);
      return false;
    },
    [setupValidation, prefs.soundEnabled, prefs.hapticsEnabled]
  );

  const setupAllowedTargets = useMemo(() => {
    const set = new Set<string>();
    if (selectedTool === 'eraser') return set;
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 9; c++) {
        if (isSetupPiecePlacementAllowed(selectedTool.camp, selectedTool.type, r, c).allowed) {
          set.add(`${r},${c}`);
        }
      }
    }
    return set;
  }, [selectedTool]);

  const buildStudioHandoffPayload = useCallback((): DesktopHandoffPayload => {
    const title = importTitle.trim() || `自摆局面 · ${setupTurn === 'red' ? '红先' : '黑先'}`;
    const pgnText = exportPgnText({
      title,
      redName: '红方',
      blackName: '黑方',
      baseFen: setupFen,
      moves: [],
    });
    return {
      title,
      baseFen: setupFen,
      currentFen: setupFen,
      movesIccs: [],
      currentPly: 0,
      flipped,
      redName: '红方',
      blackName: '黑方',
      branchCount: 1,
      annotationCount: 0,
      pgnText,
    };
  }, [importTitle, setupTurn, setupFen, flipped]);

  useEffect(() => {
    onSyncHandoffProvider?.(buildStudioHandoffPayload);
  }, [onSyncHandoffProvider, buildStudioHandoffPayload]);

  const handleSetupSquareClick = useCallback(
    (row: number, col: number) => {
      const existing = setupBoard[row][col];

      // 点击已有棋子一律移除（如选中橡皮擦或直接点击棋子），简洁直觉
      if (existing) {
        const next = cloneBoard(setupBoard);
        next[row][col] = null;
        setSetupBoard(next);
        setSetupHint(`已移除 ${PIECE_LABELS[existing.camp][existing.type]}`);
        playWoodClackSound(row, col, { isCapture: false, isCheck: false, enabled: prefs.soundEnabled });
        return;
      }

      if (selectedTool === 'eraser') {
        setSetupHint('请点击棋盘上需要移除的棋子');
        return;
      }

      const check = isSetupPiecePlacementAllowed(selectedTool.camp, selectedTool.type, row, col);
      if (!check.allowed) {
        playInvalidTapSound(prefs.soundEnabled);
        triggerHapticFeedback('invalid', prefs.hapticsEnabled);
        setSetupHint(check.reason || '该位置不允许放置此棋子');
        return;
      }

      const next = cloneBoard(setupBoard);
      if (selectedTool.type === 'general') {
        // 如场上已有同方将/帅，自动迁移至新位置
        for (let r = 0; r < 10; r++) {
          for (let c = 0; c < 9; c++) {
            const p = next[r][c];
            if (p && p.camp === selectedTool.camp && p.type === 'general') {
              next[r][c] = null;
            }
          }
        }
      } else {
        const currentCount = pieceCounts[selectedTool.camp][selectedTool.type];
        if (currentCount >= PIECE_LIMITS[selectedTool.type]) {
          playInvalidTapSound(prefs.soundEnabled);
          triggerHapticFeedback('invalid', prefs.hapticsEnabled);
          setSetupHint(
            `${selectedTool.camp === 'red' ? '红方' : '黑方'}${PIECE_LABELS[selectedTool.camp][selectedTool.type]}已达上限 (${PIECE_LIMITS[selectedTool.type]})`
          );
          return;
        }
      }

      const newPiece: Piece = {
        id: `setup-${selectedTool.camp}-${selectedTool.type}-${Date.now()}-${row}-${col}`,
        camp: selectedTool.camp,
        type: selectedTool.type,
        row,
        col,
      };
      next[row][col] = newPiece;
      setSetupBoard(next);
      setSetupHint(null);
      playWoodClackSound(row, col, { isCapture: false, isCheck: false, enabled: prefs.soundEnabled });
      triggerHapticFeedback('move', prefs.hapticsEnabled);
    },
    [setupBoard, selectedTool, pieceCounts, prefs.soundEnabled, prefs.hapticsEnabled]
  );

  const copyText = useCallback(async (key: string, text: string) => {
    try {
      const ok = await copyTextCrossPlatform(text);
      if (!ok) throw new Error('copy failed');
      setCopiedKey(key);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => {
        setCopiedKey(null);
        copiedTimerRef.current = null;
      }, 1600);
    } catch {
      // ignore clipboard error
    }
  }, []);

  // 导入解析预览（支持含分支与批注 PGN + 【象棋X·约战令】口令/链接 + FEN）
  const importPreview = useMemo(() => {
    if (!importInput.trim()) return null;
    const duel = extractDuelFromTextOrUrl(importInput);
    let branchStudy: ParsedBranchPgnResult | null = null;
    let parsed: {
      baseFen: string;
      movesIccs: string[];
      title?: string;
      redName?: string;
      blackName?: string;
      error?: string;
    };

    if (duel) {
      parsed = {
        baseFen: duel.fen,
        movesIccs: duel.movesIccs,
        title: duel.title,
        redName: duel.redName,
        blackName: duel.blackName,
      };
    } else {
      const branched = parseBranchedPgn(importInput);
      if (!branched.error) {
        branchStudy = branched;
        parsed = {
          baseFen: branched.baseFen,
          movesIccs: branched.mainLineIds.map((id) => branched.nodes[id]?.iccs).filter(Boolean),
          title: branched.title,
          redName: branched.redName,
          blackName: branched.blackName,
        };
      } else {
        parsed = parseImportText(importInput);
      }
    }

    if ('error' in parsed && parsed.error) return { ok: false as const, error: parsed.error };

    // 生成中文着法序列用于 PGN 导出/预览
    let curBoard = parseFen(parsed.baseFen).board;
    const chineseMoves: { notation: string; iccs: string }[] = [];
    for (const iccs of parsed.movesIccs) {
      const coords = iccsToCoords(iccs);
      if (!coords) break;
      const notation = formatChineseMove(curBoard, coords.fromRow, coords.fromCol, coords.toRow, coords.toCol);
      chineseMoves.push({ notation, iccs });
      curBoard = applyMoveOnBoard(curBoard, coords.fromRow, coords.fromCol, coords.toRow, coords.toCol).nextBoard;
    }

    const pgnOut = exportPgnText({
      title: importTitle.trim() || parsed.title || '导入棋谱',
      redName: parsed.redName || '红方',
      blackName: parsed.blackName || '黑方',
      baseFen: parsed.baseFen,
      moves: chineseMoves,
    });

    return {
      ok: true as const,
      parsed,
      branchStudy,
      chineseMoves,
      pgnOut,
    };
  }, [importInput, importTitle]);

  // 同步当前含分支浏览路径与游标
  useEffect(() => {
    if (importPreview?.ok && importPreview.branchStudy) {
      setActiveLineIds(importPreview.branchStudy.mainLineIds);
      setStudyCursor(0);
      setTrialState(null);
      setTrialSelected(null);
      if (importPreview.branchStudy.totalBranches > 0) {
        setBranchViewerOpen(true);
      }
    } else {
      setActiveLineIds([]);
      setStudyCursor(0);
      setTrialState(null);
      setTrialSelected(null);
    }
  }, [importPreview]);

  const currentStudyView = useMemo(() => {
    if (!importPreview?.ok || !importPreview.branchStudy) return null;
    const study = importPreview.branchStudy;
    const currentNodeId = studyCursor === 0 ? study.rootId : activeLineIds[studyCursor - 1] || study.rootId;
    const currentNode = study.nodes[currentNodeId] || study.nodes[study.rootId];
    if (!currentNode) return null;

    const parsedPos = parseFen(currentNode.fenAfter);
    const parentNode = currentNode.parentId ? study.nodes[currentNode.parentId] : null;
    const lastCoords = currentNode.iccs ? iccsToCoords(currentNode.iccs) : null;

    // 单行变着切换候选：优先展示当前节点之后的可选分支（超过1条时）；否则展示当前步的同级兄弟变着
    let forkParent = currentNode;
    let forkMode: 'next' | 'sibling' = 'next';
    if (currentNode.childrenIds.length <= 1 && parentNode && parentNode.childrenIds.length > 1) {
      forkParent = parentNode;
      forkMode = 'sibling';
    }
    const variationOptions =
      forkParent.childrenIds.length > 1
        ? forkParent.childrenIds
            .map((cid, idx) => {
              const node = study.nodes[cid];
              if (!node) return null;
              const isSelected =
                forkMode === 'sibling' ? cid === currentNode.id : activeLineIds[studyCursor] === cid;
              return {
                id: cid,
                label: idx === 0 ? `主变 · ${node.notation}` : `变${idx} · ${node.notation}`,
                isSelected,
                forkMode,
              };
            })
            .filter((x): x is NonNullable<typeof x> => Boolean(x))
        : [];

    return {
      study,
      currentNode,
      board: parsedPos.board,
      turn: parsedPos.turn,
      lastMove: lastCoords,
      variationOptions,
    };
  }, [importPreview, activeLineIds, studyCursor]);

  const handleSelectStudyVariation = useCallback(
    (nodeId: string, forkMode: 'next' | 'sibling') => {
      if (!importPreview?.ok || !importPreview.branchStudy) return;
      const study = importPreview.branchStudy;
      const prefixCount = forkMode === 'sibling' ? Math.max(0, studyCursor - 1) : studyCursor;
      const nextLine = activeLineIds.slice(0, prefixCount);
      let cursorId: string | undefined = nodeId;
      while (cursorId && study.nodes[cursorId]) {
        nextLine.push(cursorId);
        cursorId = study.nodes[cursorId].childrenIds[0];
      }
      setActiveLineIds(nextLine);
      setStudyCursor(prefixCount + 1);
      setTrialState(null);
      setTrialSelected(null);
    },
    [importPreview, activeLineIds, studyCursor]
  );

  const studyDisplayBoard = trialState ? trialState.board : currentStudyView?.board || setupBoard;
  const studyDisplayTurn = trialState ? trialState.turn : currentStudyView?.turn || 'red';
  const studyDisplayLastMove = trialState ? trialState.lastMove : currentStudyView?.lastMove || null;

  const studyTrialLegalTargets = useMemo(() => {
    if (!branchViewerOpen || !trialSelected) return [];
    const p = studyDisplayBoard[trialSelected.row][trialSelected.col];
    if (!p || p.camp !== studyDisplayTurn) return [];
    return getLegalMovesForSquare(studyDisplayBoard, trialSelected.row, trialSelected.col);
  }, [branchViewerOpen, trialSelected, studyDisplayBoard, studyDisplayTurn]);

  const handleStudySquareClick = useCallback(
    (row: number, col: number) => {
      if (!currentStudyView) return;
      const curBoard = studyDisplayBoard;
      const curTurn = studyDisplayTurn;
      const clicked = curBoard[row][col];

      if (trialSelected) {
        if (trialSelected.row === row && trialSelected.col === col) {
          setTrialSelected(null);
          return;
        }
        if (studyTrialLegalTargets.some((t) => t.toRow === row && t.toCol === col)) {
          const notation = formatChineseMove(curBoard, trialSelected.row, trialSelected.col, row, col);
          const { nextBoard, captured } = applyMoveOnBoard(curBoard, trialSelected.row, trialSelected.col, row, col);
          const nextTurn: Camp = curTurn === 'red' ? 'black' : 'red';
          const inChk = isCampInCheck(nextBoard, nextTurn);
          setTrialState((prev) => ({
            board: nextBoard,
            turn: nextTurn,
            lastMove: { fromRow: trialSelected.row, fromCol: trialSelected.col, toRow: row, toCol: col },
            notations: [...(prev?.notations || []), notation],
          }));
          setTrialSelected(null);
          playWoodClackSound(row, col, { isCapture: !!captured, isCheck: inChk, enabled: prefs.soundEnabled });
          speakXiangqiMove(notation, {
            isCapture: !!captured,
            isCheck: inChk,
            enabled: prefs.voiceEnabled,
          });
          triggerHapticFeedback(inChk ? 'check' : captured ? 'capture' : 'move', prefs.hapticsEnabled);
          return;
        }
      }

      if (clicked && clicked.camp === curTurn) {
        setTrialSelected({ row, col });
      } else {
        setTrialSelected(null);
      }
    },
    [
      currentStudyView,
      studyDisplayBoard,
      studyDisplayTurn,
      trialSelected,
      studyTrialLegalTargets,
      prefs.soundEnabled,
      prefs.voiceEnabled,
      prefs.hapticsEnabled,
    ]
  );

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportInput(reader.result);
        if (!importTitle) {
          setImportTitle(file.name.replace(/\.(fen|pgn|txt)$/i, ''));
        }
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const runVisionRecognitionFromDataUrl = useCallback(
    async (compressedDataUrl: string) => {
      if (isRecognizingImage) return;
      setIsRecognizingImage(true);
      setVisionStatus(null);
      setVisionCompareOpen(false);
      try {
        const res = await recognizeBoardImageToFen(compressedDataUrl);
        if (!res.ok || !res.fen) {
          playInvalidTapSound(prefs.soundEnabled);
          const isAuthErr = res.code === 'auth_required';
          const isQuotaErr = res.code === 'quota_exceeded';
          setVisionStatus({
            tone: 'err',
            title: isAuthErr ? '请先登录后使用拍照识谱' : isQuotaErr ? '今日识谱次数已用完' : '识谱未能完成',
            detail: res.message || '请上传清晰完整的十横九纵象棋截图',
          });
          if (isAuthErr) {
            onOpenLogin?.();
          }
          return;
        }

        const parsed = parseFen(res.fen);
        if (parsed.error) {
          playInvalidTapSound(prefs.soundEnabled);
          setVisionStatus({
            tone: 'err',
            title: '识谱结果格式异常',
            detail: parsed.error,
          });
          return;
        }
        setSetupBoard(parsed.board);
        setSetupTurn(res.activeTurn || parsed.turn);
        setFlipped(Boolean(res.wasFlipped));
        setImportInput(res.fen);
        if (res.title) {
          setImportTitle(res.title);
        }
        setSetupHint(`已自动摆入「${res.title || '识谱残局'}」· 可直接在棋盘微调棋子`);
        setVisionImageUrl(compressedDataUrl);
        setVisionStatus({
          tone: 'ok',
          title: `识谱成功 · ${res.title || '棋盘自动摆局'}`,
          detail: `${res.summary || '已完成 10×9 盘面校验'} · ${
            (res.activeTurn || parsed.turn) === 'red' ? '红先' : '黑先'
          }`,
          fen: res.fen,
        });
        playWoodClackSound(4, 4, { isCapture: false, isCheck: false, enabled: prefs.soundEnabled });
        triggerHapticFeedback('move', prefs.hapticsEnabled);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '识谱请求异常';
        setVisionStatus({
          tone: 'err',
          title: '识谱请求失败',
          detail: msg,
        });
      } finally {
        setIsRecognizingImage(false);
      }
    },
    [isRecognizingImage, prefs.soundEnabled, prefs.hapticsEnabled]
  );

  const runVisionRecognition = useCallback(
    async (file: File) => {
      if (isRecognizingImage) return;
      try {
        const compressedDataUrl = await compressBoardImageFile(file);
        await runVisionRecognitionFromDataUrl(compressedDataUrl);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '读取图片异常';
        setVisionStatus({
          tone: 'err',
          title: '读取截图失败',
          detail: msg,
        });
      }
    },
    [isRecognizingImage, runVisionRecognitionFromDataUrl]
  );

  useEffect(() => {
    if (!accountSession?.isLoggedIn) return;
    setVisionStatus((cur) =>
      cur && cur.tone === 'err' && (cur.title.includes('登录') || cur.detail.includes('登录'))
        ? null
        : cur
    );
  }, [accountSession?.isLoggedIn]);

  const handlePickVisionImage = useCallback(() => {
    if (!accountSession?.isLoggedIn) {
      setVisionStatus({
        tone: 'err',
        title: '登录后可用拍照识谱',
        detail: '登录后每日可免费使用云端拍照/截图识谱，本地手动摆盘与棋谱导入均免登录。',
      });
      showWeappToast('请先登录后使用拍照识谱');
      onOpenLogin?.();
      return;
    }
    if (process.env.TARO_ENV === 'weapp') {
      void pickAndEncodeBoardImageCrossPlatform().then((dataUrl) => {
        if (dataUrl) {
          void runVisionRecognitionFromDataUrl(dataUrl);
        }
      });
      return;
    }
    visionInputRef.current?.click();
  }, [accountSession?.isLoggedIn, onOpenLogin, runVisionRecognitionFromDataUrl]);

  const handlePickStudyFile = useCallback(() => {
    if (process.env.TARO_ENV === 'weapp') {
      void pickTextFileCrossPlatform(['pgn', 'fen', 'txt']).then((picked) => {
        if (!picked) return;
        setImportInput(picked.content);
        if (!importTitle && picked.name) {
          setImportTitle(picked.name.replace(/\.(fen|pgn|txt)$/i, ''));
        }
      });
      return;
    }
    fileInputRef.current?.click();
  }, [importTitle]);

  const handleVisionFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void runVisionRecognition(file);
    }
    e.target.value = '';
  };

  // 支持直接 Ctrl+V / Cmd+V 粘贴剪贴板中的棋盘截图自动摆局
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            if (!accountSession?.isLoggedIn) {
              setVisionStatus({
                tone: 'err',
                title: '登录后可用拍照识谱',
                detail: '登录后每日可免费使用云端拍照/截图识谱，本地手动摆盘与棋谱导入均免登录。',
              });
              onOpenLogin?.();
              return;
            }
            void runVisionRecognition(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [accountSession?.isLoggedIn, onOpenLogin, runVisionRecognition]);

  const renderPaletteRow = (camp: Camp) => (
    <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
      {PIECE_ORDER.map((type) => {
        const count = pieceCounts[camp][type];
        const limit = PIECE_LIMITS[type];
        const remaining = Math.max(0, limit - count);
        const active = selectedTool !== 'eraser' && selectedTool.camp === camp && selectedTool.type === type;
        const isRed = camp === 'red';
        const exhausted = remaining === 0 && type !== 'general';
        return (
          <button
            key={`${camp}-${type}`}
            type="button"
            onClick={() => setSelectedTool({ camp, type })}
            className={`min-h-[46px] px-1.5 py-1.5 rounded-xl border flex flex-col items-center justify-center cursor-pointer transition-colors ${
              active ? 'xq-option-selected' : 'xq-elevated hover:border-[var(--xq-border-strong)]'
            } ${exhausted && !active ? 'opacity-45' : ''}`}
            style={!active ? { borderColor: 'var(--xq-border-subtle)' } : undefined}
          >
            <span
              className="font-serif-sc font-bold text-base leading-none"
              style={{
                color: isRed ? 'var(--xq-eval-red)' : 'var(--xq-text-primary)',
              }}
            >
              {PIECE_LABELS[camp][type]}
            </span>
            <span className={`text-xs font-mono-tabular mt-0.5 ${active ? 'font-semibold' : 'xq-text-muted'}`}>
              余 {remaining}
            </span>
          </button>
        );
      })}
    </div>
  );

  const renderCompactMobileTray = (camp: Camp, extraAction: 'eraser' | 'turn') => (
    <div className="lg:hidden xq-board-stage px-1 sm:px-0 grid grid-cols-8 gap-1">
      {PIECE_ORDER.map((type) => {
        const count = pieceCounts[camp][type];
        const limit = PIECE_LIMITS[type];
        const remaining = Math.max(0, limit - count);
        const active = selectedTool !== 'eraser' && selectedTool.camp === camp && selectedTool.type === type;
        const isRed = camp === 'red';
        const exhausted = remaining === 0 && type !== 'general';
        return (
          <button
            key={`m-${camp}-${type}`}
            type="button"
            onClick={() => setSelectedTool({ camp, type })}
            className={`min-h-[44px] px-0.5 rounded-lg border flex flex-col items-center justify-center cursor-pointer transition-colors ${
              active ? 'xq-option-selected' : 'xq-elevated'
            } ${exhausted && !active ? 'opacity-40' : ''}`}
            style={!active ? { borderColor: 'var(--xq-border-subtle)' } : undefined}
          >
            <span
              className="font-serif-sc font-bold text-[15px] leading-none"
              style={{
                color: isRed ? 'var(--xq-eval-red)' : 'var(--xq-text-primary)',
              }}
            >
              {PIECE_LABELS[camp][type]}
            </span>
            <span className={`text-xs font-mono-tabular mt-0.5 leading-none ${active ? 'font-semibold' : 'xq-text-muted'}`}>
              {remaining}
            </span>
          </button>
        );
      })}
      {extraAction === 'eraser' ? (
        <button
          type="button"
          onClick={() => setSelectedTool('eraser')}
          aria-label="移除棋子"
          title="移除棋子"
          className={`min-h-[44px] rounded-lg border flex flex-col items-center justify-center cursor-pointer ${
            selectedTool === 'eraser' ? 'xq-option-selected font-semibold' : 'xq-btn-secondary'
          }`}
          style={selectedTool !== 'eraser' ? { borderColor: 'var(--xq-border-subtle)' } : undefined}
        >
          <Eraser className="w-3.5 h-3.5" />
          <span className="text-xs mt-0.5 leading-none">删</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            setSetupTurn((t) => (t === 'red' ? 'black' : 'red'));
            setSetupHint(null);
          }}
          aria-label="切换先走方"
          title="切换红先/黑先"
          className="min-h-[44px] rounded-lg border xq-btn-secondary flex flex-col items-center justify-center cursor-pointer"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <span
            className="text-xs font-bold leading-none"
            style={{ color: setupTurn === 'red' ? 'var(--xq-eval-red)' : 'var(--xq-text-primary)' }}
          >
            {setupTurn === 'red' ? '红先' : '黑先'}
          </span>
          <span className="text-xs xq-text-muted mt-0.5 leading-none">⇄</span>
        </button>
      )}
    </div>
  );

  return (
    <div className="xq-stage-compact xq-chrome-studio w-full flex-1 min-w-0 flex flex-col gap-2 sm:gap-3.5 max-w-6xl mx-auto">
      <input
        ref={visionInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handleVisionFileChange}
        className="hidden"
      />

      {/* 顶部单行子导航 + 外显「拍照识谱」入口 */}
      <div className="px-2.5 sm:px-0 flex items-center justify-between gap-2 min-w-0">
        <div className="min-w-0 flex-1 overflow-x-auto no-scrollbar">
          <SegmentedTabs
            ariaLabel="局面编辑标签切换"
            size="sm"
            value={subTab}
            onChange={setSubTab}
            items={[
              { id: 'setup', label: '摆局' },
              { id: 'import', label: '导入' },
              { id: 'archive', label: '棋谱库' },
            ]}
          />
        </div>

        <button
          type="button"
          disabled={isRecognizingImage}
          onClick={() => {
            setSubTab('setup');
            handlePickVisionImage();
          }}
          className="min-h-[38px] px-2.5 rounded-xl xq-btn-secondary text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-55"
        >
          {isRecognizingImage ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <Camera className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
          )}
          <span>{isRecognizingImage ? '识谱中…' : '拍照识谱'}</span>
        </button>
      </div>

      {/* 子标签 1：自由摆盘（移动端零滚动上下贴盘棋子托盘，桌面端双栏专业工作台） */}
      {subTab === 'setup' && (
        <div className="w-full min-w-0 flex flex-col lg:grid lg:grid-cols-[minmax(0,600px)_minmax(0,1fr)] gap-2 lg:gap-5 items-start">
          <div className="w-full min-w-0 flex flex-col gap-1.5">
            {/* 拍照识谱结果提示条 */}
            {visionStatus && (
              <div className="px-2.5 sm:px-0">
              <div
                className="xq-board-stage px-3 py-1.5 rounded-xl border xq-elevated text-xs flex items-center justify-between gap-2"
                style={{
                  borderColor: visionStatus.tone === 'ok' ? 'var(--xq-accent-jade)' : 'var(--xq-eval-red)',
                  color: visionStatus.tone === 'ok' ? 'var(--xq-accent-jade)' : 'var(--xq-eval-red)',
                }}
              >
                <span className="truncate font-medium min-w-0 flex-1">
                  {visionStatus.title} · {visionStatus.detail}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {visionStatus.tone === 'ok' && visionImageUrl && (
                    <button
                      type="button"
                      onClick={() => setVisionCompareOpen(true)}
                      className="px-2 py-0.5 rounded-lg xq-btn-secondary text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      对照原图
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setVisionStatus(null);
                      setVisionImageUrl(null);
                      setVisionCompareOpen(false);
                    }}
                    className="text-xs xq-text-muted shrink-0 cursor-pointer"
                  >
                    收起
                  </button>
                </div>
              </div>
              </div>
            )}

            {/* 移动端上盘托盘（黑方 7 子 + 橡皮擦） */}
            {renderCompactMobileTray(flipped ? 'red' : 'black', 'eraser')}

            <div className="xq-board-stage">
            <XiangqiBoard
              board={setupBoard}
              flipped={flipped}
              themeId={prefs.boardThemeId}
              fontScheme={prefs.fontScheme}
              effectsLevel="light"
              soundEnabled={prefs.soundEnabled}
              craftStyle={prefs.pieceCraft}
              boardMaterial={prefs.boardMaterial}
              showCoordinates={prefs.showCoordinates}
              selectedSquare={null}
              legalTargets={[]}
              lastMove={null}
              setupMode
              setupAllowedTargets={setupAllowedTargets}
              onSquareClick={handleSetupSquareClick}
            />
            </div>

            {/* 移动端下盘托盘（红方 7 子 + 红/黑先走切换） */}
            {renderCompactMobileTray(flipped ? 'black' : 'red', 'turn')}

            {/* 移动端独立状态行（报错完整展示不截断 + 右侧轻量收藏/更多） */}
            <div className="lg:hidden xq-board-stage px-2.5 sm:px-0 flex items-center justify-between gap-2 text-xs min-h-[36px]">
              <span
                className={`min-w-0 flex-1 leading-snug ${!setupValidation.valid ? 'font-semibold' : 'font-medium truncate'}`}
                style={{
                  color: setupValidation.valid ? 'var(--xq-accent-jade)' : 'var(--xq-eval-red)',
                }}
              >
                {!setupValidation.valid
                  ? setupRejectNotice || setupValidation.errors[0]
                  : setupHint || `局面合法 · ${setupTurn === 'red' ? '红先' : '黑先'}`}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-disabled={!setupValidation.valid}
                  onClick={() => {
                    if (!guardValidSetup('收藏局面')) return;
                    if (matchedSetupSaved?.starred && onToggleStarSavedGame) {
                      onToggleStarSavedGame(matchedSetupSaved.id);
                      setSetupHint('已取消收藏');
                      return;
                    }
                    onSaveToArchive({
                      title: `自摆局面 · ${setupTurn === 'red' ? '红先' : '黑先'}`,
                      source: 'studio',
                      baseFen: setupFen,
                      movesIccs: [],
                      redName: '自摆·红',
                      blackName: '自摆·黑',
                      starred: true,
                    });
                    setSetupHint('已加入「我的收藏」');
                  }}
                  className={`min-h-[36px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                    !setupValidation.valid ? 'opacity-50' : ''
                  }`}
                >
                  <Star
                    className="w-3.5 h-3.5 shrink-0"
                    fill={isSetupStarred ? 'currentColor' : 'none'}
                    style={isSetupStarred ? { color: 'var(--xq-accent-gold)' } : undefined}
                  />
                  <span>{isSetupStarred ? '已收藏' : '收藏'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSetupMoreOpen(true)}
                  className="min-h-[36px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <MoreHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span>更多</span>
                </button>
              </div>
            </div>

            {/* 移动端底部黄金 3 键主操作栏（仅留将帅 · 人机对弈 · 去分析） */}
            <div className="lg:hidden xq-board-stage px-2.5 sm:px-0 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setSetupBoard(createKingsOnlyBoard());
                  setSetupHint('已仅留将帅');
                }}
                className="min-h-[46px] px-2 rounded-xl text-xs font-semibold xq-btn-secondary whitespace-nowrap cursor-pointer"
              >
                仅留将帅
              </button>
              <button
                type="button"
                aria-disabled={!setupValidation.valid}
                onClick={() => {
                  if (!guardValidSetup('人机对弈')) return;
                  onSendToPlay({
                    baseFen: setupFen,
                    movesIccs: [],
                    redName: '我方',
                    blackName: '象棋X 引擎',
                    enableAnalysis: false,
                    opponentMode: 'ai',
                  });
                }}
                className={`min-h-[46px] px-2 rounded-xl text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  setupValidation.valid
                    ? 'xq-btn-secondary font-semibold'
                    : 'xq-surface xq-text-muted border border-[var(--xq-border-subtle)] font-medium opacity-55'
                }`}
              >
                <Swords className="w-3.5 h-3.5 shrink-0" />
                <span>人机对弈</span>
              </button>
              <button
                type="button"
                aria-disabled={!setupValidation.valid}
                onClick={() => {
                  if (!guardValidSetup('去分析')) return;
                  if (onTransferToStudy) {
                    onTransferToStudy({
                      baseFen: setupFen,
                      movesIccs: [],
                      flipped,
                      title: '自摆局面分析',
                      redName: '自摆局面·红',
                      blackName: '自摆局面·黑',
                      autoRunReview: false,
                    });
                  } else {
                    onSendToPlay({
                      baseFen: setupFen,
                      movesIccs: [],
                      redName: '自摆局面·红',
                      blackName: '自摆局面·黑',
                      enableAnalysis: true,
                      opponentMode: 'local-pvp',
                    });
                  }
                }}
                className={`min-h-[46px] px-2 rounded-xl text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  setupValidation.valid
                    ? 'xq-btn-primary font-bold'
                    : 'xq-surface xq-text-muted border border-[var(--xq-border-subtle)] font-medium opacity-55'
                }`}
              >
                <Activity className="w-3.5 h-3.5 shrink-0" />
                <span>去分析</span>
              </button>
            </div>

            <div className="hidden lg:block text-xs xq-text-muted text-center">
              提示：选择右侧棋子后点击棋盘高亮位置放置；点击棋盘上已有棋子可直接移除；按 Ctrl+V 可直接粘贴截图识谱。
            </div>
          </div>

          {/* 桌面端右侧完整子力盘与导出面板 */}
          <aside className="hidden lg:flex w-full min-w-0 flex-col gap-3">
            <div className="rounded-2xl p-4 xq-card flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold xq-text-secondary">子力拾取盘</span>
                <button
                  type="button"
                  onClick={() => setSelectedTool('eraser')}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                    selectedTool === 'eraser' ? 'xq-option-selected font-semibold' : 'xq-btn-secondary'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5 shrink-0" />
                  <span>移除棋子</span>
                </button>
              </div>

              <div>
                <div className="text-xs font-medium mb-1" style={{ color: 'var(--xq-eval-red)' }}>
                  红方棋子
                </div>
                {renderPaletteRow('red')}
              </div>

              <div>
                <div className="text-xs font-medium xq-text-secondary mb-1">黑方棋子</div>
                {renderPaletteRow('black')}
              </div>

              {setupHint && (
                <div className="text-xs px-3 py-1.5 rounded-xl xq-elevated xq-text-secondary">
                  {setupHint}
                </div>
              )}

              <div className="grid grid-cols-5 gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--xq-border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => {
                    setSetupBoard(createKingsOnlyBoard());
                    setSetupHint('已清空为仅留将帅');
                  }}
                  className="min-h-[42px] px-2 rounded-xl text-xs font-medium xq-btn-secondary whitespace-nowrap cursor-pointer"
                >
                  仅留将帅
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSetupBoard(parseFen(STANDARD_FEN).board);
                    setSetupTurn('red');
                    setSetupHint('已恢复标准开局');
                  }}
                  className="min-h-[42px] px-2 rounded-xl text-xs font-medium xq-btn-secondary flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>还原</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSetupBoard((prev) =>
                      prev.map((row, rIdx) =>
                        [...row].reverse().map((cell, cIdx) =>
                          cell ? { ...cell, row: rIdx, col: cIdx } : null
                        )
                      )
                    );
                    setSetupHint('已执行「左右镜像」对称转换');
                  }}
                  className="min-h-[42px] px-2 rounded-xl text-xs font-medium xq-btn-secondary whitespace-nowrap cursor-pointer"
                >
                  镜像
                </button>
                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  className="min-h-[42px] px-2 rounded-xl text-xs font-medium xq-btn-secondary flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
                  <span>翻转</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSetupTurn((t) => (t === 'red' ? 'black' : 'red'));
                    setSetupHint(null);
                  }}
                  className="min-h-[42px] px-2 rounded-xl text-xs font-semibold xq-btn-secondary whitespace-nowrap cursor-pointer"
                >
                  {setupTurn === 'red' ? '红先走' : '黑先走'}
                </button>
              </div>
            </div>

            <div className="rounded-2xl border p-4 xq-surface flex flex-col gap-3" style={{ borderColor: 'var(--xq-border-subtle)' }}>
              {setupValidation.valid ? (
                <div className="text-xs font-medium" style={{ color: 'var(--xq-accent-jade)' }}>
                  局面合法 · 可直接推演、续战或电脑续拆
                </div>
              ) : (
                <div className="text-xs flex flex-col gap-1" style={{ color: 'var(--xq-eval-red)' }}>
                  {setupRejectNotice && (
                    <div className="font-semibold">{setupRejectNotice}</div>
                  )}
                  {setupValidation.errors.map((err, i) => (
                    <div key={i}>• {err}</div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2 p-2.5 rounded-xl xq-elevated">
                <code className="flex-1 text-xs font-mono-tech xq-text-secondary break-all select-all">{setupFen}</code>
                <button
                  type="button"
                  aria-disabled={!setupValidation.valid}
                  onClick={() => {
                    if (!guardValidSetup('复制 FEN')) return;
                    void copyText('setup-fen', setupFen);
                  }}
                  aria-label="复制 FEN"
                  className={`min-w-[40px] min-h-[40px] rounded-xl xq-btn-secondary flex items-center justify-center shrink-0 cursor-pointer ${
                    !setupValidation.valid ? 'opacity-45' : ''
                  }`}
                >
                  {copiedKey === 'setup-fen' ? <Check className="w-3.5 h-3.5" style={{ color: 'var(--xq-accent-jade)' }} /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-disabled={!setupValidation.valid}
                  onClick={() => {
                    if (!guardValidSetup('去复盘分析')) return;
                    if (onTransferToStudy) {
                      onTransferToStudy({
                        baseFen: setupFen,
                        movesIccs: [],
                        flipped,
                        title: '自摆局面拆解',
                        redName: '自摆局面·红',
                        blackName: '自摆局面·黑',
                        autoRunReview: false,
                      });
                    } else {
                      onSendToPlay({
                        baseFen: setupFen,
                        movesIccs: [],
                        redName: '自摆局面·红',
                        blackName: '自摆局面·黑',
                        enableAnalysis: true,
                        opponentMode: 'local-pvp',
                      });
                    }
                  }}
                  className={`min-h-[44px] px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    setupValidation.valid
                      ? 'xq-btn-primary font-semibold'
                      : 'xq-surface xq-text-muted border border-[var(--xq-border-subtle)] font-medium opacity-55'
                  }`}
                >
                  <Activity className="w-4 h-4 shrink-0" />
                  <span>去复盘分析</span>
                </button>
                <button
                  type="button"
                  aria-disabled={!setupValidation.valid}
                  onClick={() => {
                    if (!guardValidSetup('人机对弈')) return;
                    onSendToPlay({
                      baseFen: setupFen,
                      movesIccs: [],
                      redName: '我方',
                      blackName: '象棋X 引擎',
                      enableAnalysis: false,
                      opponentMode: 'ai',
                    });
                  }}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold xq-btn-secondary flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    !setupValidation.valid ? 'opacity-45' : ''
                  }`}
                >
                  <Swords className="w-4 h-4 shrink-0" />
                  <span>人机对弈</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-disabled={!setupValidation.valid}
                  onClick={() => {
                    if (!guardValidSetup('电脑续拆')) return;
                    if (onOpenDesktopHandoff) {
                      onOpenDesktopHandoff(buildStudioHandoffPayload());
                    } else {
                      setShareTarget({
                        title: visionImageUrl ? '识盘局面' : '自摆局面',
                        subtitle: `${setupTurn === 'red' ? '红方先走' : '黑方先走'} · 扫码直达拆招`,
                        fen: setupFen,
                        movesIccs: [],
                        redName: '红方',
                        blackName: '黑方',
                        board: setupBoard,
                        allowMystery: Boolean(visionImageUrl),
                      });
                    }
                  }}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold xq-btn-secondary flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    !setupValidation.valid ? 'opacity-45' : ''
                  }`}
                >
                  <Monitor className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                  <span>电脑续拆</span>
                </button>
                <button
                  type="button"
                  aria-disabled={!setupValidation.valid}
                  onClick={() => {
                    if (!guardValidSetup('收藏局面')) return;
                    if (matchedSetupSaved?.starred && onToggleStarSavedGame) {
                      onToggleStarSavedGame(matchedSetupSaved.id);
                      setSetupHint('已取消收藏');
                      return;
                    }
                    onSaveToArchive({
                      title: `自摆局面 · ${setupTurn === 'red' ? '红先' : '黑先'}`,
                      source: 'studio',
                      baseFen: setupFen,
                      movesIccs: [],
                      redName: '自摆·红',
                      blackName: '自摆·黑',
                      starred: true,
                    });
                    setSetupHint('已加入「我的收藏」');
                  }}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold xq-btn-secondary flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    !setupValidation.valid ? 'opacity-45' : ''
                  }`}
                >
                  <Star
                    className="w-4 h-4 shrink-0"
                    fill={isSetupStarred ? 'currentColor' : 'none'}
                    style={{ color: isSetupStarred ? 'var(--xq-accent-gold)' : 'var(--xq-accent-jade)' }}
                  />
                  <span>{isSetupStarred ? '已收藏' : '收藏局面'}</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* 子标签 2：FEN / PGN 导入导出与含分支棋谱浏览 */}
      {subTab === 'import' && (
        <div className="flex flex-col gap-4">
          {/* 含分支棋谱轻量移动端阅览区（单行变着切换 + 棋盘局部试走，无画笔） */}
          {importPreview?.ok && currentStudyView && branchViewerOpen && (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,600px)_minmax(0,1fr)] gap-4 items-start">
              <div className="flex flex-col gap-2.5">
                <BoardStageHeader
                  backLabel="收起棋盘"
                  onBack={() => setBranchViewerOpen(false)}
                  leftExtra={
                    <button
                      type="button"
                      onClick={() => setStudyFlipped((f) => !f)}
                      title="上下翻转棋盘（红黑视角互换）"
                      className="min-h-[44px] px-2.5 rounded-xl xq-btn-secondary text-xs font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
                      <span>翻转</span>
                    </button>
                  }
                  title={currentStudyView.study.title || '含分支棋谱阅览'}
                  subtitle={trialState ? '临时试走中' : `第 ${studyCursor} / ${activeLineIds.length} 手`}
                />

                <div className="xq-board-stage">
                <XiangqiBoard
                  board={studyDisplayBoard}
                  flipped={studyFlipped}
                  themeId={prefs.boardThemeId}
                  fontScheme={prefs.fontScheme}
                  effectsLevel="light"
                  soundEnabled={prefs.soundEnabled}
                  craftStyle={prefs.pieceCraft}
                  boardMaterial={prefs.boardMaterial}
                  showCoordinates={prefs.showCoordinates}
                  selectedSquare={trialSelected}
                  legalTargets={studyTrialLegalTargets}
                  lastMove={studyDisplayLastMove}
                  inCheckCamp={isCampInCheck(studyDisplayBoard, studyDisplayTurn) ? studyDisplayTurn : null}
                  onSquareClick={handleStudySquareClick}
                />
                </div>

                {/* 统一位序拇指步进坞 */}
                <BoardActionDock
                  columns={4}
                  items={[
                    {
                      key: 'start',
                      label: '开局',
                      ariaLabel: '回到开局',
                      icon: <ChevronsLeft className="w-4 h-4 shrink-0" />,
                      disabled: studyCursor === 0 && !trialState,
                      onClick: () => {
                        setTrialState(null);
                        setTrialSelected(null);
                        setStudyCursor(0);
                      },
                    },
                    {
                      key: 'prev',
                      label: '上步',
                      ariaLabel: '上一步',
                      icon: <ChevronLeft className="w-4 h-4 shrink-0" />,
                      disabled: studyCursor === 0 && !trialState,
                      onClick: () => {
                        setTrialState(null);
                        setTrialSelected(null);
                        setStudyCursor((c) => Math.max(0, c - 1));
                      },
                    },
                    {
                      key: 'next',
                      label: '下步',
                      ariaLabel: '下一步',
                      icon: <ChevronRight className="w-4 h-4 shrink-0" />,
                      disabled: studyCursor >= activeLineIds.length,
                      onClick: () => {
                        setTrialState(null);
                        setTrialSelected(null);
                        setStudyCursor((c) => Math.min(activeLineIds.length, c + 1));
                      },
                    },
                    {
                      key: 'end',
                      label: '末尾',
                      ariaLabel: '跳到末尾',
                      icon: <ChevronsRight className="w-4 h-4 shrink-0" />,
                      disabled: studyCursor >= activeLineIds.length,
                      onClick: () => {
                        setTrialState(null);
                        setTrialSelected(null);
                        setStudyCursor(activeLineIds.length);
                      },
                    },
                  ]}
                />

                {/* 单行变着分支切换栏（仅在存在多分支节点出现） */}
                {currentStudyView.variationOptions.length > 1 && (
                  <div className="xq-board-stage flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                    <span className="text-xs font-semibold xq-text-muted shrink-0 whitespace-nowrap">
                      变着切换：
                    </span>
                    {currentStudyView.variationOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectStudyVariation(opt.id, opt.forkMode)}
                        className={`min-h-[42px] px-3 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                          opt.isSelected ? 'xq-btn-primary font-semibold' : 'xq-btn-secondary'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div
                className="rounded-2xl border p-4 xq-surface flex flex-col gap-3"
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold xq-text-secondary">
                    当前路线 · 第 {studyCursor} / {activeLineIds.length} 手
                  </span>
                  {trialState && (
                    <button
                      type="button"
                      onClick={() => {
                        setTrialState(null);
                        setTrialSelected(null);
                      }}
                      className="min-h-[40px] px-2.5 rounded-lg xq-btn-primary text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>回到原谱</span>
                    </button>
                  )}
                </div>

                {trialState ? (
                  <div className="p-3 rounded-xl xq-elevated text-xs xq-text-primary leading-relaxed">
                    <span className="font-semibold mr-1.5" style={{ color: 'var(--xq-accent-gold)' }}>
                      本地临时试走：
                    </span>
                    <span>{trialState.notations.join(' → ')}（不会改动原 PGN 文本）</span>
                  </div>
                ) : currentStudyView.currentNode.comment ? (
                  <div className="p-3 rounded-xl xq-elevated text-xs xq-text-primary leading-relaxed">
                    <span className="font-semibold mr-1.5" style={{ color: 'var(--xq-accent-gold)' }}>
                      着法讲评：
                    </span>
                    <span>{currentStudyView.currentNode.comment}</span>
                  </div>
                ) : (
                  <div className="text-xs xq-text-muted">
                    轻点棋盘棋子可临时局部试走；下方点击任意一步着法即可快速跳转。
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto pt-1">
                  {activeLineIds.map((nid, idx) => {
                    const nd = currentStudyView.study.nodes[nid];
                    if (!nd) return null;
                    const active = studyCursor === idx + 1 && !trialState;
                    const hasAlt = (nd.parentId && (currentStudyView.study.nodes[nd.parentId]?.childrenIds.length || 0) > 1);
                    return (
                      <button
                        key={nid}
                        type="button"
                        onClick={() => {
                          setTrialState(null);
                          setTrialSelected(null);
                          setStudyCursor(idx + 1);
                        }}
                        className={`min-h-[40px] px-2.5 rounded-lg text-xs font-serif-sc cursor-pointer whitespace-nowrap ${
                          active ? 'xq-btn-primary font-semibold' : 'xq-elevated xq-text-primary hover:opacity-85'
                        }`}
                      >
                        {idx + 1}. {nd.notation}
                        {hasAlt ? ' ⎇' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-7 rounded-2xl border p-4 sm:p-5 xq-surface flex flex-col gap-3" style={{ borderColor: 'var(--xq-border-subtle)' }}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-sm font-bold font-serif-sc xq-text-primary whitespace-nowrap">
                  导入棋谱或局面
                </h2>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handlePasteFromClipboard()}
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      importInput.trim() ? 'xq-btn-secondary' : 'xq-btn-primary'
                    }`}
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
                    <span>一键粘贴</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePickStudyFile}
                    className="min-h-[44px] px-3 rounded-xl text-xs font-medium xq-btn-secondary flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <FileUp className="w-3.5 h-3.5 shrink-0" />
                    <span>上传文件</span>
                  </button>
                  {importInput.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setImportInput('');
                        setImportTitle('');
                        setPasteNotice(null);
                        setBranchViewerOpen(false);
                      }}
                      aria-label="清空输入内容"
                      className="min-h-[38px] px-2.5 rounded-xl text-xs font-medium xq-btn-secondary flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5 shrink-0" />
                      <span>清空</span>
                    </button>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".fen,.pgn,.txt"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </div>
              </div>

              <textarea
                value={importInput}
                onChange={(e) => {
                  setImportInput(e.target.value);
                  if (pasteNotice) setPasteNotice(null);
                }}
                rows={7}
                placeholder="粘贴 FEN 局面串、中文纵线 PGN（支持变着与讲评）、桌面端 #share= 链接或 XQX1 口令…"
                className="w-full p-3 rounded-xl border text-xs font-mono-tech xq-elevated xq-text-primary placeholder:text-[var(--xq-text-muted)] leading-relaxed focus:outline-none focus:border-[var(--xq-accent-gold)]"
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              />

              {pasteNotice && (
                <div className="text-xs xq-text-secondary">{pasteNotice}</div>
              )}

              {!importInput.trim() && (
                <div className="text-xs xq-text-muted leading-relaxed">
                  支持 .pgn / .fen / .txt 文件、跨端分享链接及含分支讲评棋谱；拍照识别棋盘请点右上角「拍照识谱」。
                </div>
              )}

              {importPreview && !importPreview.ok && (
                <div className="p-3 rounded-xl text-xs font-medium" style={{ backgroundColor: 'var(--xq-radar-warn-bg)', color: 'var(--xq-eval-red)' }}>
                  {importPreview.error}
                </div>
              )}

              {importPreview?.ok && (
                <>
                  <div className="p-3 rounded-xl xq-elevated flex flex-col gap-2">
                    <div className="text-xs font-medium flex items-center justify-between gap-2 flex-wrap" style={{ color: 'var(--xq-accent-jade)' }}>
                      <span>
                        解析成功 · 主变 {importPreview.parsed.movesIccs.length} 手
                        {importPreview.branchStudy && importPreview.branchStudy.totalBranches > 0
                          ? ` · 含 ${importPreview.branchStudy.totalBranches} 条变着`
                          : ''}
                        {importPreview.parsed.redName || importPreview.parsed.blackName
                          ? ` · ${importPreview.parsed.redName || '红方'} vs ${importPreview.parsed.blackName || '黑方'}`
                          : ''}
                      </span>
                      {importPreview.branchStudy && importPreview.branchStudy.mainLineIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setBranchViewerOpen((v) => !v)}
                          className="min-h-[38px] px-2.5 rounded-lg xq-btn-secondary text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <GitBranch className="w-3.5 h-3.5" />
                          <span>{branchViewerOpen ? '隐藏阅览棋盘' : '展开分支棋盘'}</span>
                        </button>
                      )}
                    </div>
                    {importPreview.chineseMoves.length > 0 && (
                      <div className="text-xs xq-text-secondary leading-relaxed max-h-24 overflow-y-auto">
                        {importPreview.chineseMoves.map((m, i) => `${i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : ''}${m.notation}`).join(' ')}
                      </div>
                    )}
                  </div>

                  <input
                    type="text"
                    value={importTitle}
                    onChange={(e) => setImportTitle(e.target.value)}
                    placeholder="棋谱标题（可选，默认自动提取对局名）"
                    className="w-full min-h-[42px] px-3 py-2.5 rounded-xl border text-xs xq-elevated xq-text-primary placeholder:text-[var(--xq-text-muted)] focus:outline-none focus:border-[var(--xq-accent-gold)]"
                    style={{ borderColor: 'var(--xq-border-subtle)' }}
                  />
                </>
              )}

              {savedNotice && (
                <div className="text-xs font-medium" style={{ color: 'var(--xq-accent-jade)' }}>
                  {savedNotice}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="button"
                  disabled={!importPreview?.ok}
                  onClick={() => {
                    if (!importPreview?.ok) return;
                    if (onTransferToStudy) {
                      onTransferToStudy({
                        baseFen: importPreview.parsed.baseFen,
                        movesIccs: importPreview.parsed.movesIccs,
                        pgnText: importInput.includes('[') || importInput.includes('(') || importInput.includes('{') ? importInput.trim() : undefined,
                        title: importTitle.trim() || importPreview.parsed.title || '导入棋谱拆解',
                        redName: importPreview.parsed.redName || '红方',
                        blackName: importPreview.parsed.blackName || '黑方',
                        autoRunReview: importPreview.parsed.movesIccs.length >= 2,
                      });
                    } else {
                      onSendToPlay({
                        baseFen: importPreview.parsed.baseFen,
                        movesIccs: importPreview.parsed.movesIccs,
                        redName: importPreview.parsed.redName || '红方',
                        blackName: importPreview.parsed.blackName || '黑方',
                        enableAnalysis: false,
                        opponentMode: 'local-pvp',
                      });
                    }
                  }}
                  className="flex-1 min-h-[44px] px-4 rounded-xl text-xs font-semibold xq-btn-primary flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                >
                  <Play className="w-4 h-4 shrink-0" />
                  <span>载入拆棋复盘</span>
                </button>
                <button
                  type="button"
                  disabled={!importPreview?.ok}
                  onClick={() => {
                    if (!importPreview?.ok) return;
                    const hasRichPgn =
                      (importPreview.branchStudy?.totalBranches || 0) > 0 || importInput.includes('{');
                    onSaveToArchive({
                      title: importTitle.trim() || importPreview.parsed.title || '导入棋谱',
                      source: 'import',
                      baseFen: importPreview.parsed.baseFen,
                      movesIccs: importPreview.parsed.movesIccs,
                      redName: importPreview.parsed.redName || '红方',
                      blackName: importPreview.parsed.blackName || '黑方',
                      pgnText: hasRichPgn ? importInput.trim() : importPreview.pgnOut,
                      category: 'saved',
                    });
                    flashSavedNotice('已存入「棋谱档案库」', 2200);
                  }}
                  className="min-h-[44px] px-4 rounded-xl text-xs font-semibold xq-btn-secondary flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                >
                  <BookmarkPlus className="w-4 h-4 shrink-0" />
                  <span>存入棋谱档案库</span>
                </button>
                {onSaveToRepertoire && importPreview?.ok && importPreview.branchStudy && importPreview.branchStudy.mainLineIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const title = importTitle.trim() || importPreview.parsed.title || '自建多分支背谱';
                      const branchCount = importPreview.branchStudy?.totalBranches || 0;
                      onSaveToRepertoire({
                        id: `custom-rep-${Date.now()}`,
                        title,
                        subtitle: `${importPreview.parsed.redName || '红方'} vs ${importPreview.parsed.blackName || '黑方'} · 主变 ${importPreview.parsed.movesIccs.length} 手${branchCount > 0 ? ` · ${branchCount + 1} 条路线` : ''}`,
                        category: '自建谱库',
                        recommendedCamp: 'red',
                        difficulty: '进阶',
                        pgnText: importInput.trim(),
                        tags: ['研社导入', branchCount > 0 ? `${branchCount + 1}条分支` : '单线定式'],
                        isCustom: true,
                        createdAt: Date.now(),
                      });
                      flashSavedNotice('已存入「开局 · 专业背谱树」，可随时多分支盲练', 2600);
                    }}
                    className="min-h-[44px] px-4 rounded-xl text-xs font-semibold xq-btn-secondary flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <GitBranch className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                    <span>存为背谱树</span>
                  </button>
                )}
              </div>
            </div>

            {/* 导出预览：移动端空白时收拢为紧凑单行复制条，解析成功或桌面端展示完整文本 */}
            <aside className="lg:col-span-5 rounded-2xl border p-3.5 sm:p-5 xq-surface flex flex-col gap-2.5" style={{ borderColor: 'var(--xq-border-subtle)' }}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs sm:text-sm font-bold font-serif-sc xq-text-primary">
                  {importPreview?.ok ? '标准 PGN 导出预览' : '当前摆盘 FEN 导出'}
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    copyText('export-preview', importPreview?.ok ? importPreview.pgnOut : setupFen)
                  }
                  className="min-h-[40px] sm:min-h-[36px] px-3 rounded-xl text-xs xq-btn-secondary flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  {copiedKey === 'export-preview' ? <Check className="w-3.5 h-3.5" style={{ color: 'var(--xq-accent-jade)' }} /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'export-preview' ? '已复制' : '复制'}</span>
                </button>
              </div>
              <pre
                className={`p-3 rounded-xl xq-elevated text-xs font-mono-tech xq-text-primary whitespace-pre-wrap break-all max-h-56 overflow-y-auto ${
                  importPreview?.ok ? 'block' : 'hidden lg:block'
                }`}
              >
                {importPreview?.ok ? importPreview.pgnOut : setupFen}
              </pre>
            </aside>
          </div>
        </div>
      )}

      {/* 子标签 3：统一棋谱档案库（对齐桌面端分类与同账号自动同步） */}
      {subTab === 'archive' && (
        <ChessLibraryPanel
          variant="embedded"
          initialTab="all"
          progress={progress}
          accountSession={accountSession}
          isOnline={isOnline}
          onLoadToStudy={(payload) => {
            if (onTransferToStudy) {
              onTransferToStudy(payload);
            } else {
              onSendToPlay({
                baseFen: payload.baseFen,
                movesIccs: payload.movesIccs,
                redName: payload.redName,
                blackName: payload.blackName,
                enableAnalysis: false,
                opponentMode: 'local-pvp',
              });
            }
          }}
          onSaveGame={(item) => onSaveToArchive(item)}
          onToggleStarSavedGame={onToggleStarSavedGame}
          onRenameSavedGame={onRenameSavedGame}
          onDeleteSavedGame={onDeleteSavedGame}
          onCreateFolder={onCreateFolder}
          onDeleteFolder={onDeleteFolder}
          onAssignGameFolder={onAssignGameFolder}
          onTriggerSync={onTriggerSync}
          onOpenLogin={onOpenLogin}
          onShareGame={(target) =>
            setShareTarget({
              ...target,
              allowMystery: target.movesIccs.length > 0,
            })
          }
        />
      )}

      {visionImageUrl && (
        <BottomSheetModal
          open={visionCompareOpen}
          onClose={() => setVisionCompareOpen(false)}
          title="识谱原图对照"
          subtitle="核对有无漏子、错子，关闭后可直接在棋盘微调"
          titleIcon={<Camera className="w-4 h-4" style={{ color: 'var(--xq-accent-gold)' }} />}
          closeLabel="关闭原图对照"
          alignMobileCenter
        >
          <div className="flex flex-col gap-3">
            <div
              className="rounded-xl border p-2 flex items-center justify-center overflow-hidden"
              style={{
                borderColor: 'var(--xq-border-subtle)',
                backgroundColor: 'var(--xq-bg-canvas)',
              }}
            >
              {process.env.TARO_ENV === 'weapp' ? (
                <TaroImage
                  src={visionImageUrl}
                  mode="widthFix"
                  className="w-full max-w-[340px] rounded-lg block"
                />
              ) : (
                <img
                  src={visionImageUrl}
                  alt="拍照识谱原图"
                  className="w-full max-h-[60vh] object-contain rounded-lg block"
                />
              )}
            </div>
            <button
              type="button"
              onClick={() => setVisionCompareOpen(false)}
              className="w-full py-2.5 rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer"
            >
              返回棋盘继续微调
            </button>
          </div>
        </BottomSheetModal>
      )}

      {/* 移动端摆局更多工具抽屉（上下翻转 · 左右镜像 · 还原标准开局 · 复制 FEN 码 · 电脑续拆） */}
      <BottomSheetModal
        open={setupMoreOpen}
        onClose={() => setSetupMoreOpen(false)}
        mobileOnly
        title="摆局工具"
        subtitle="棋盘调整、FEN 复制与跨端续拆"
        closeLabel="关闭摆局工具"
        maxWidthClass="sm:max-w-md"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <div className="text-xs font-semibold xq-text-muted">棋盘调整</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setFlipped((f) => !f);
                  setSetupMoreOpen(false);
                }}
                className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ArrowUpDown className="w-4 h-4 shrink-0" />
                <span>上下翻转棋盘</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSetupBoard((prev) =>
                    prev.map((row, rIdx) =>
                      [...row].reverse().map((cell, cIdx) =>
                        cell ? { ...cell, row: rIdx, col: cIdx } : null
                      )
                    )
                  );
                  setSetupHint('已左右镜像');
                  setSetupMoreOpen(false);
                }}
                className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <FlipHorizontal className="w-4 h-4 shrink-0" />
                <span>左右镜像</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSetupBoard(parseFen(STANDARD_FEN).board);
                  setSetupTurn('red');
                  setSetupHint('已还原标准开局');
                  setSetupMoreOpen(false);
                }}
                className="col-span-2 min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>还原标准开局</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="text-xs font-semibold xq-text-muted">导出与同步</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-disabled={!setupValidation.valid}
                onClick={() => {
                  if (!guardValidSetup('复制 FEN 码')) return;
                  void copyText('setup-fen', setupFen);
                  setSetupHint('已复制 FEN 码');
                  setSetupMoreOpen(false);
                }}
                className={`min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  !setupValidation.valid ? 'opacity-50' : ''
                }`}
              >
                {copiedKey === 'setup-fen' ? (
                  <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
                ) : (
                  <Copy className="w-4 h-4 shrink-0" />
                )}
                <span>{copiedKey === 'setup-fen' ? '已复制 FEN' : '复制 FEN 码'}</span>
              </button>
              <button
                type="button"
                aria-disabled={!setupValidation.valid}
                onClick={() => {
                  if (!guardValidSetup('电脑续拆')) return;
                  setSetupMoreOpen(false);
                  if (onOpenDesktopHandoff) {
                    onOpenDesktopHandoff(buildStudioHandoffPayload());
                  } else {
                    setShareTarget({
                      title: visionImageUrl ? '识盘局面' : '自摆局面',
                      subtitle: `${setupTurn === 'red' ? '红方先走' : '黑方先走'} · 扫码直达拆招`,
                      fen: setupFen,
                      movesIccs: [],
                      redName: '红方',
                      blackName: '黑方',
                      board: setupBoard,
                      allowMystery: Boolean(visionImageUrl),
                    });
                  }
                }}
                className={`min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  !setupValidation.valid ? 'opacity-50' : ''
                }`}
              >
                <Monitor className="w-4 h-4 shrink-0" />
                <span>电脑续拆</span>
              </button>
            </div>
          </div>
        </div>
      </BottomSheetModal>

      {shareTarget && (
        <Suspense fallback={null}>
          <ShareChallengeModal
            open
            title={shareTarget.title}
            subtitle={shareTarget.subtitle}
            fen={shareTarget.fen}
            movesIccs={shareTarget.movesIccs}
            redName={shareTarget.redName}
            blackName={shareTarget.blackName}
            board={shareTarget.board}
            boardMaterial={prefs.boardMaterial}
            rankLabel={currentRankName}
            allowMysteryToggle={Boolean(shareTarget.allowMystery)}
            onClose={() => setShareTarget(null)}
          />
        </Suspense>
      )}
    </div>
  );
};
