import { TITLE_THRESHOLDS } from '../constants/xp';

const FIXED_CUMULATIVE: Record<number, number> = {
  1: 0,
  2: 500,
  3: 1200,
  4: 2100,
  5: 3500,
};

/** XP required to advance from `fromLevel` to `fromLevel + 1`. */
export function xpRequiredForLevelUp(fromLevel: number): number {
  if (fromLevel === 1) return 500;
  if (fromLevel === 2) return 700;
  if (fromLevel === 3) return 900;
  if (fromLevel === 4) return 1400;
  return 400 + (fromLevel + 1) * 100;
}

/** Total lifetime XP needed to reach `level` (start of that level). */
export function cumulativeXpForLevel(level: number): number {
  if (level <= 1) return 0;
  if (level <= 5) return FIXED_CUMULATIVE[level] ?? 0;

  let cumulative = 3500;
  for (let l = 6; l <= level; l++) {
    cumulative += xpRequiredForLevelUp(l - 1);
  }
  return cumulative;
}

export function levelFromLifetimeXp(lifetimeXp: number): number {
  let level = 1;
  while (lifetimeXp >= cumulativeXpForLevel(level + 1)) {
    level += 1;
  }
  return level;
}

export function titleForLevel(level: number): string {
  for (const entry of TITLE_THRESHOLDS) {
    if (level >= entry.level) return entry.title;
  }
  return 'Beginner';
}

export function levelProgress(lifetimeXp: number) {
  const level = levelFromLifetimeXp(lifetimeXp);
  const xpIntoLevel = lifetimeXp - cumulativeXpForLevel(level);
  const xpForLevel = xpRequiredForLevelUp(level);
  const xpRemaining = Math.max(0, xpForLevel - xpIntoLevel);
  return {
    level,
    title: titleForLevel(level),
    xpIntoLevel,
    xpForLevel,
    xpRemaining,
  };
}
