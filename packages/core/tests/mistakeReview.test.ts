import { describe, expect, it } from 'vitest';
import { getMistakeReviewRank, isDueMistake, isMasteredMistake } from '../src/state/mistakeReview';

type Item = { solved: boolean; reviewBox?: 0 | 1 | 2 | 3; nextReviewAt?: number };

const NOW = 1_700_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

describe('错题复习口径（isMasteredMistake / isDueMistake）', () => {
  it('未做对任意复习箱都不算已掌握', () => {
    expect(isMasteredMistake({ solved: false, reviewBox: 3 } as Item)).toBe(false);
    expect(isMasteredMistake({ solved: false } as Item)).toBe(false);
  });

  it('满 3 轮巩固且已做对才算已掌握', () => {
    expect(isMasteredMistake({ solved: true, reviewBox: 2 } as Item)).toBe(false);
    expect(isMasteredMistake({ solved: true, reviewBox: 3 } as Item)).toBe(true);
    // 历史数据无 reviewBox 时按 0 处理，不能误判为已掌握
    expect(isMasteredMistake({ solved: true } as Item)).toBe(false);
  });

  it('未解决的错题始终待巩固', () => {
    expect(isDueMistake({ solved: false, reviewBox: 0, nextReviewAt: NOW + DAY } as Item, NOW)).toBe(
      true
    );
  });

  it('冷却中的错题在到期前不待巩固，到期后回到待巩固', () => {
    const cooling: Item = { solved: true, reviewBox: 1, nextReviewAt: NOW + DAY };
    expect(isDueMistake(cooling, NOW)).toBe(false);
    expect(isDueMistake(cooling, NOW + 2 * DAY)).toBe(true);
  });

  it('已掌握的错题恒不在待巩固队列', () => {
    const mastered: Item = { solved: true, reviewBox: 3, nextReviewAt: NOW - DAY };
    expect(isDueMistake(mastered, NOW)).toBe(false);
  });

  it('历史数据缺 nextReviewAt 且已做对时视为到期待复测', () => {
    expect(isDueMistake({ solved: true } as Item, NOW)).toBe(true);
  });

  it('排序档位：0 待巩固 / 1 冷却中 / 2 已掌握', () => {
    expect(getMistakeReviewRank({ solved: false } as Item, NOW)).toBe(0);
    expect(getMistakeReviewRank({ solved: true, reviewBox: 2, nextReviewAt: NOW + DAY } as Item, NOW)).toBe(1);
    expect(getMistakeReviewRank({ solved: true, reviewBox: 3 } as Item, NOW)).toBe(2);
  });
});
