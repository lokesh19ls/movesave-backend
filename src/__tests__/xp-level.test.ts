import {
  calculateWorkoutCoins,
  calculateWorkoutXp,
} from '../services/xp.service';
import {
  cumulativeXpForLevel,
  levelFromLifetimeXp,
  levelProgress,
  titleForLevel,
  xpRequiredForLevelUp,
} from '../lib/xp-level';

describe('xp-level', () => {
  it('matches fixed cumulative thresholds', () => {
    expect(cumulativeXpForLevel(1)).toBe(0);
    expect(cumulativeXpForLevel(2)).toBe(500);
    expect(cumulativeXpForLevel(5)).toBe(3500);
    expect(cumulativeXpForLevel(6)).toBe(4500);
  });

  it('computes level from lifetime XP', () => {
    expect(levelFromLifetimeXp(0)).toBe(1);
    expect(levelFromLifetimeXp(499)).toBe(1);
    expect(levelFromLifetimeXp(500)).toBe(2);
    expect(levelFromLifetimeXp(38250)).toBeGreaterThan(15);
  });

  it('returns titles by level', () => {
    expect(titleForLevel(1)).toBe('Beginner');
    expect(titleForLevel(15)).toBe('Fitness Rookie');
    expect(titleForLevel(50)).toBe('MoveSave Elite');
  });

  it('returns bar progress fields', () => {
    const p = levelProgress(1850);
    expect(p.level).toBe(3);
    expect(p.xpIntoLevel).toBe(650);
    expect(p.xpForLevel).toBe(xpRequiredForLevelUp(3));
  });
});

describe('workout XP formula', () => {
  it('awards walk steps and base', () => {
    const xp = calculateWorkoutXp('walking', 6200, 5.2, 420);
    expect(xp).toBeGreaterThanOrEqual(50);
    expect(xp).toBeLessThanOrEqual(2500);
    expect(xp).toBe(712);
  });

  it('awards cycling by distance', () => {
    const xp = calculateWorkoutXp('cycling', 0, 5, 200);
    expect(xp).toBe(50 + 400 + 20);
  });

  it('awards gym from duration and calories with zero distance', () => {
    // base 50 + 45*3 + 42 = 227
    expect(calculateWorkoutXp('gym', 0, 0, 420, 45)).toBe(227);
  });

  it('clamps to min and max', () => {
    expect(calculateWorkoutXp('walking', 0, 0, 0)).toBe(50);
    expect(calculateWorkoutXp('cycling', 0, 100, 50000)).toBe(2500);
    expect(calculateWorkoutXp('gym', 0, 0, 0, 0)).toBe(50);
  });

  it('derives coins from savings and calories', () => {
    expect(calculateWorkoutCoins(92, 420)).toBe(88);
  });

  it('derives gym coins from calories and duration when moneySaved is 0', () => {
    expect(calculateWorkoutCoins(0, 420, 45, 'gym')).toBe(65);
  });
});
