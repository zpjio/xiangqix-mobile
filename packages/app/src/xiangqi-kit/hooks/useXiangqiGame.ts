import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camp,
  CombatEffect,
  ImpactEffect,
  MoveRecord,
  Piece,
  Position,
  WoodAcousticReport,
} from '../types';
import {
  CLASSICAL_PRESETS,
  createInitialPieces,
  detectCombatEvent,
  formatChineseNotation,
  getLegalMovesForPiece,
  getPieceAt,
  isCampInCheck,
  reconstructBoardAtStep,
} from '../engine/rules';
import { playCombatSound, playPieceLiftSound, playWoodClackSound } from '../engine/acoustics';

export interface UseXiangqiGameOptions {
  /** 自定义初始棋子布局（默认为标准开局三十二子） */
  initialPieces?: Piece[];
  /** 是否强制严格红黑交替行棋（默认 false，支持自由摆棋测试） */
  strictTurns?: boolean;
  /** 是否开启纯 Web Audio 空间木音与战局音效（默认 true） */
  soundEnabled?: boolean;
  /** 每次合法落子后的回调（便于接入服务端同步或外部引擎） */
  onMove?: (record: MoveRecord, nextPieces: Piece[]) => void;
}

export interface UseXiangqiGameResult {
  pieces: Piece[];
  turn: Camp;
  selectedPieceId: string | null;
  legalMoves: Position[];
  moveHistory: MoveRecord[];
  lastMove: MoveRecord | null;
  capturedByRed: Piece[];
  capturedByBlack: Piece[];
  checkedCamp: Camp | null;
  impactEffect: ImpactEffect | null;
  combatEffect: CombatEffect | null;
  lastAcousticReport: WoodAcousticReport | null;
  selectIntersection: (row: number, col: number) => void;
  undo: () => void;
  reset: (nextPieces?: Piece[]) => void;
  loadPreset: (presetId: string) => void;
  /** 可直接透传给 <XiangqiBoard {...game.boardProps} /> 或 <XiangqiCanvasBoard {...game.boardProps} /> */
  boardProps: {
    pieces: Piece[];
    selectedPieceId: string | null;
    legalMoves: Position[];
    lastMove: MoveRecord | null;
    impactEffect: ImpactEffect | null;
    combatEffect: CombatEffect | null;
    checkedCamp: Camp | null;
    onSelectIntersection: (row: number, col: number) => void;
  };
}

/**
 * 零样板代码的中国象棋状态管理 Hook：
 * 内置选子、合法走法校验、四字纵线记谱、悔棋、古谱加载、吃子/将军/绝杀水墨特效及空间木音。
 */
export function useXiangqiGame(options: UseXiangqiGameOptions = {}): UseXiangqiGameResult {
  const { initialPieces, strictTurns = false, soundEnabled = true, onMove } = options;

  const [basePieces, setBasePieces] = useState<Piece[]>(() =>
    initialPieces ? initialPieces.map((p) => ({ ...p })) : createInitialPieces()
  );
  const [pieces, setPieces] = useState<Piece[]>(() => basePieces.map((p) => ({ ...p })));
  const [turn, setTurn] = useState<Camp>('red');
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [moveHistory, setMoveHistory] = useState<MoveRecord[]>([]);
  const [capturedByRed, setCapturedByRed] = useState<Piece[]>([]);
  const [capturedByBlack, setCapturedByBlack] = useState<Piece[]>([]);
  const [impactEffect, setImpactEffect] = useState<ImpactEffect | null>(null);
  const [combatEffect, setCombatEffect] = useState<CombatEffect | null>(null);
  const [lastAcousticReport, setLastAcousticReport] = useState<WoodAcousticReport | null>(null);

  const selectedPiece = useMemo(
    () => pieces.find((p) => p.id === selectedPieceId) || null,
    [pieces, selectedPieceId]
  );

  const legalMoves = useMemo(
    () => (selectedPiece ? getLegalMovesForPiece(selectedPiece, pieces) : []),
    [selectedPiece, pieces]
  );

  const lastMove = moveHistory.length > 0 ? moveHistory[moveHistory.length - 1] : null;

  const checkedCamp = useMemo<Camp | null>(() => {
    if (isCampInCheck(pieces, 'black')) return 'black';
    if (isCampInCheck(pieces, 'red')) return 'red';
    return null;
  }, [pieces]);

  useEffect(() => {
    if (!combatEffect || typeof window === 'undefined') return;
    const duration =
      combatEffect.type === 'checkmate' ? 2200 : combatEffect.type === 'check' ? 1450 : 980;
    const timer = window.setTimeout(() => {
      setCombatEffect((curr) => (curr && curr.id === combatEffect.id ? null : curr));
    }, duration);
    return () => window.clearTimeout(timer);
  }, [combatEffect]);

  const selectIntersection = useCallback(
    (row: number, col: number) => {
      const clicked = getPieceAt(pieces, row, col);

      if (selectedPiece) {
        const isLegal = legalMoves.some((m) => m.row === row && m.col === col);
        if (isLegal) {
          const notation = formatChineseNotation(
            selectedPiece,
            { row: selectedPiece.row, col: selectedPiece.col },
            { row, col }
          );
          const nextPieces = pieces
            .filter((p) => !(p.row === row && p.col === col))
            .map((p) => (p.id === selectedPiece.id ? { ...p, row, col } : p));

          const captured = clicked && clicked.camp !== selectedPiece.camp ? clicked : undefined;
          if (captured) {
            if (selectedPiece.camp === 'red') {
              setCapturedByRed((prev) => [...prev, captured]);
            } else {
              setCapturedByBlack((prev) => [...prev, captured]);
            }
          }

          const detected = detectCombatEvent(nextPieces, selectedPiece.camp, captured);
          const nowId = Date.now();
          setImpactEffect({
            id: nowId,
            row,
            col,
            camp: selectedPiece.camp,
            isCapture: Boolean(captured) || detected?.type === 'checkmate',
          });

          if (detected) {
            setCombatEffect({
              id: nowId,
              type: detected.type,
              camp: selectedPiece.camp,
              target: detected.target || { row, col },
            });
            if (soundEnabled) {
              const rep = playCombatSound(detected.type, { row, col });
              if (rep) setLastAcousticReport(rep);
            }
          } else if (soundEnabled) {
            const rep = playWoodClackSound({ isCapture: false, row, col });
            if (rep) setLastAcousticReport(rep);
          }

          const record: MoveRecord = {
            piece: selectedPiece,
            from: { row: selectedPiece.row, col: selectedPiece.col },
            to: { row, col },
            captured,
            notation,
          };

          setPieces(nextPieces);
          setMoveHistory((prev) => [...prev, record]);
          setSelectedPieceId(null);
          setTurn(selectedPiece.camp === 'red' ? 'black' : 'red');
          onMove?.(record, nextPieces);
          return;
        }
      }

      if (clicked) {
        if (strictTurns && clicked.camp !== turn) {
          setSelectedPieceId(null);
          return;
        }
        if (clicked.id === selectedPieceId) {
          setSelectedPieceId(null);
        } else {
          setSelectedPieceId(clicked.id);
          if (soundEnabled) playPieceLiftSound(clicked.row, clicked.col);
          if (!strictTurns && clicked.camp !== turn) setTurn(clicked.camp);
        }
      } else {
        setSelectedPieceId(null);
      }
    },
    [pieces, selectedPiece, legalMoves, selectedPieceId, strictTurns, turn, soundEnabled, onMove]
  );

  const undo = useCallback(() => {
    if (moveHistory.length === 0) return;
    const nextMoves = moveHistory.slice(0, -1);
    const restored = reconstructBoardAtStep(basePieces, nextMoves, nextMoves.length);
    setPieces(restored.pieces);
    setCapturedByRed(restored.capturedByRed);
    setCapturedByBlack(restored.capturedByBlack);
    setTurn(restored.turn);
    setMoveHistory(nextMoves);
    setSelectedPieceId(null);
    setCombatEffect(null);
  }, [basePieces, moveHistory]);

  const reset = useCallback(
    (nextPieces?: Piece[]) => {
      const fresh = nextPieces ? nextPieces.map((p) => ({ ...p })) : createInitialPieces();
      setBasePieces(fresh);
      setPieces(fresh.map((p) => ({ ...p })));
      setTurn('red');
      setSelectedPieceId(null);
      setMoveHistory([]);
      setCapturedByRed([]);
      setCapturedByBlack([]);
      setImpactEffect(null);
      setCombatEffect(null);
    },
    []
  );

  const loadPreset = useCallback(
    (presetId: string) => {
      const found = CLASSICAL_PRESETS.find((p) => p.id === presetId);
      if (found) reset(found.pieces());
    },
    [reset]
  );

  const boardProps = useMemo(
    () => ({
      pieces,
      selectedPieceId,
      legalMoves,
      lastMove,
      impactEffect,
      combatEffect,
      checkedCamp,
      onSelectIntersection: selectIntersection,
    }),
    [pieces, selectedPieceId, legalMoves, lastMove, impactEffect, combatEffect, checkedCamp, selectIntersection]
  );

  return {
    pieces,
    turn,
    selectedPieceId,
    legalMoves,
    moveHistory,
    lastMove,
    capturedByRed,
    capturedByBlack,
    checkedCamp,
    impactEffect,
    combatEffect,
    lastAcousticReport,
    selectIntersection,
    undo,
    reset,
    loadPreset,
    boardProps,
  };
}
