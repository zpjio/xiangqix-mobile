import type { MistakePuzzleItem } from '../types/xiangqi';

type MasteredShape = Pick<MistakePuzzleItem, 'solved' | 'reviewBox'>;
type DueShape = Pick<MistakePuzzleItem, 'solved' | 'reviewBox' | 'nextReviewAt'>;

/**
 * 错题复习口径单一真源。
 * 满 3 轮巩固（reviewBox >= 3 且已做对）即视为「已掌握」并长期归档，
 * 不再进入待巩固队列，但默认保留在错题档案里用于开中残薄弱画像统计。
 */
export function isMasteredMistake(m: MasteredShape): boolean {
  return Boolean(m.solved && (m.reviewBox ?? 0) >= 3);
}

/** 是否进入「待巩固」队列：已掌握恒否；否则未做对或已到复测时间 */
export function isDueMistake(m: DueShape, nowTs: number): boolean {
  if (isMasteredMistake(m)) return false;
  return !m.solved || (m.nextReviewAt ?? 0) <= nowTs;
}

/** 排序用：0 待巩固 / 1 巩固冷却中 / 2 已掌握 */
export function getMistakeReviewRank(m: DueShape, nowTs: number): 0 | 1 | 2 {
  if (isDueMistake(m, nowTs)) return 0;
  return isMasteredMistake(m) ? 2 : 1;
}
