/**
 * CP Pulse Level 0–999 & Honest Ranking Engine
 *
 * Implements:
 * - Permanent cumulative XP and progressive Lv. 0–999 nonlinear curve.
 * - Distinct unique solves earn XP exactly once (resync, duplicate submissions,
 *   VJudge mirrors, or manual logs for the same problem never double-grant XP).
 * - Modest difficulty bonuses based on authentic platform metadata (neutral base XP for unknown).
 * - Verified Codeforces contest participation grants contest XP (registration alone gives 0 XP).
 * - Consistency habit XP (daily qualifying practice habit rewards consistency over sheer volume).
 * - Distinction between verified contest records, public-handle imports, and self-reported manual logs.
 */

export interface LevelInfo {
  level: number;
  title: string;
  totalXp: number;
  xpInCurrentLevel: number;
  xpRequiredForNextLevel: number;
  levelProgressPercent: number;
}

export interface UserXpSummary {
  totalXp: number;
  solvesXp: number;
  practiceHabitXp: number;
  contestXp: number;
  levelInfo: LevelInfo;
  monthlyXp: number;
}

export const TITLES_BY_LEVEL = [
  { minLevel: 999, maxLevel: 999, title: 'Legendary Grandmaster' },
  { minLevel: 850, maxLevel: 998, title: 'International Grandmaster' },
  { minLevel: 700, maxLevel: 849, title: 'Grandmaster' },
  { minLevel: 500, maxLevel: 699, title: 'Master' },
  { minLevel: 350, maxLevel: 499, title: 'Candidate Master' },
  { minLevel: 200, maxLevel: 349, title: 'Expert' },
  { minLevel: 100, maxLevel: 199, title: 'Specialist' },
  { minLevel: 50, maxLevel: 99, title: 'Skilled Solver' },
  { minLevel: 25, maxLevel: 49, title: 'Solver' },
  { minLevel: 10, maxLevel: 24, title: 'Apprentice' },
  { minLevel: 1, maxLevel: 9, title: 'Pupil Solver' },
  { minLevel: 0, maxLevel: 0, title: 'Newcomer' }
];

export function getTitleForLevel(level: number): string {
  const clamped = Math.max(0, Math.min(999, Math.floor(level)));
  const found = TITLES_BY_LEVEL.find((t) => clamped >= t.minLevel && clamped <= t.maxLevel);
  return found ? found.title : 'Solver';
}

/**
 * Cumulative XP required to reach Level L.
 * Level 0 = 0 XP
 * Level 1 = 100 XP
 * Level 999 = ~1,158,000 XP
 */
export function getCumulativeXpForLevel(level: number): number {
  if (level <= 0) return 0;
  if (level >= 999) return 1158500;
  return Math.floor(100 * Math.pow(level, 1.35) + 35 * level);
}

/**
 * Calculates Level 0–999 and next-level progress from cumulative XP.
 */
export function calculateLevelFromXp(totalXp: number): LevelInfo {
  const safeXp = Math.max(0, Math.floor(totalXp || 0));

  if (safeXp < 100) {
    return {
      level: 0,
      title: 'Newcomer',
      totalXp: safeXp,
      xpInCurrentLevel: safeXp,
      xpRequiredForNextLevel: 100,
      levelProgressPercent: Math.min(100, Math.max(0, Math.round((safeXp / 100) * 100)))
    };
  }

  // Binary search level 1 to 999
  let low = 1;
  let high = 999;
  let currentLevel = 1;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const req = getCumulativeXpForLevel(mid);
    if (safeXp >= req) {
      currentLevel = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  currentLevel = Math.min(999, Math.max(0, currentLevel));
  const title = getTitleForLevel(currentLevel);

  if (currentLevel >= 999) {
    return {
      level: 999,
      title,
      totalXp: safeXp,
      xpInCurrentLevel: safeXp - getCumulativeXpForLevel(999),
      xpRequiredForNextLevel: 0,
      levelProgressPercent: 100
    };
  }

  const currentLevelStartXp = getCumulativeXpForLevel(currentLevel);
  const nextLevelStartXp = getCumulativeXpForLevel(currentLevel + 1);
  const xpNeeded = Math.max(1, nextLevelStartXp - currentLevelStartXp);
  const progressInLevel = Math.max(0, safeXp - currentLevelStartXp);
  const levelProgressPercent = Math.min(100, Math.max(0, Math.round((progressInLevel / xpNeeded) * 100)));

  return {
    level: currentLevel,
    title,
    totalXp: safeXp,
    xpInCurrentLevel: progressInLevel,
    xpRequiredForNextLevel: xpNeeded,
    levelProgressPercent
  };
}

/**
 * Calculates XP earned for a single unique problem solve.
 * Neutral base: 50 XP.
 * Modest platform difficulty bonuses where authentic ratings exist.
 */
export function calculateSolveXp(
  platformId: string,
  rating?: number,
  difficulty?: string
): number {
  const base = 50;

  if (platformId === 'codeforces' && typeof rating === 'number' && rating > 0) {
    if (rating < 1000) return base + 10; // 60
    if (rating < 1400) return base + 25; // 75
    if (rating < 1800) return base + 50; // 100
    if (rating < 2200) return base + 80; // 130
    return base + 120; // 170 (2200+)
  }

  if (platformId === 'leetcode' && difficulty) {
    const d = difficulty.toLowerCase();
    if (d === 'easy') return base + 15; // 65
    if (d === 'medium') return base + 35; // 85
    if (d === 'hard') return base + 70; // 120
  }

  if (platformId === 'atcoder' && typeof rating === 'number' && rating > 0) {
    if (rating <= 200) return base + 15;
    if (rating <= 400) return base + 35;
    if (rating <= 600) return base + 60;
    return base + 100;
  }

  return base;
}

/**
 * Habit XP: 20 XP per qualifying practice day (>= 5 active minutes and >= 1 log).
 */
export const PRACTICE_HABIT_DAY_XP = 20;

/**
 * Verified Contest Participation XP: 100 XP per authentic rated contest participated in.
 * Note: Self-reported contest registration alone awards 0 XP.
 */
export const VERIFIED_CONTEST_PARTICIPATION_XP = 100;
