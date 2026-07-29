/** XP / level constants — keep in sync with Flutter client. */

export const XP_SOURCES = [
  { id: 'walk_steps', label: 'Walk 100 steps', xp: 10 },
  { id: 'run_steps', label: 'Run 100 steps', xp: 15 },
  { id: 'cycle_km', label: 'Cycle 1 km', xp: 80 },
  { id: 'workout_base', label: 'Complete workout (base)', xp: 50 },
  { id: 'daily_login', label: 'Daily login', xp: 20 },
  { id: 'daily_mission', label: 'Daily mission', xp: 200 },
  { id: 'weekly_challenge', label: 'Weekly challenge', xp: 500 },
  { id: 'monthly_goal', label: 'Monthly goal', xp: 1200 },
  { id: 'friend_referral', label: 'Friend referral', xp: 300 },
] as const;

export const XP_WORKOUT_BASE = 50;
export const XP_MIN_WORKOUT = 50;
export const XP_MAX_WORKOUT = 2500;
export const XP_DAILY_LOGIN = 20;

export const TITLE_THRESHOLDS = [
  { level: 50, title: 'MoveSave Elite' },
  { level: 40, title: 'Mountain Legend' },
  { level: 30, title: 'Trail Master' },
  { level: 20, title: 'Eco Warrior' },
  { level: 15, title: 'Fitness Rookie' },
  { level: 10, title: 'Explorer' },
  { level: 5, title: 'Walker' },
  { level: 1, title: 'Beginner' },
] as const;

export type RoadmapMilestone = {
  level: number;
  title: string;
  reward: string;
  rewardId: string;
};

export const ROADMAP_MILESTONES: RoadmapMilestone[] = [
  { level: 1, title: 'Beginner', reward: 'Profile Border', rewardId: 'profile_border' },
  { level: 5, title: 'Walker', reward: 'Running Shoes', rewardId: 'running_shoes' },
  { level: 10, title: 'Explorer', reward: 'Pet Companion', rewardId: 'pet_companion' },
  { level: 15, title: 'Fitness Rookie', reward: 'Energy Boost', rewardId: 'energy_boost' },
  { level: 20, title: 'Eco Warrior', reward: 'Eco Badge', rewardId: 'eco_badge' },
  { level: 25, title: 'Fitness Rookie', reward: 'Silver Running Shoes', rewardId: 'silver_running_shoes' },
  { level: 30, title: 'Trail Master', reward: 'Trail Cape', rewardId: 'trail_cape' },
  { level: 40, title: 'Mountain Legend', reward: 'Legend Frame', rewardId: 'legend_frame' },
  { level: 50, title: 'MoveSave Elite', reward: 'Golden Running Shoes', rewardId: 'golden_running_shoes' },
];

export type MissionTemplate = {
  id: string;
  title: string;
  xpReward: number;
  coinReward: number;
  target: number;
  metric: 'steps' | 'distanceKm' | 'workouts' | 'calories';
  rareChest: boolean;
};

export const DAILY_MISSION_TEMPLATES: MissionTemplate[] = [
  {
    id: 'steps',
    title: 'Walk 5000 Steps',
    xpReward: 150,
    coinReward: 40,
    target: 5000,
    metric: 'steps',
    rareChest: false,
  },
  {
    id: 'distance',
    title: 'Cover 3 km',
    xpReward: 120,
    coinReward: 35,
    target: 3,
    metric: 'distanceKm',
    rareChest: false,
  },
  {
    id: 'workout',
    title: 'Complete 1 Workout',
    xpReward: 100,
    coinReward: 25,
    target: 1,
    metric: 'workouts',
    rareChest: false,
  },
  {
    id: 'calories',
    title: 'Burn 300 Calories',
    xpReward: 130,
    coinReward: 30,
    target: 300,
    metric: 'calories',
    rareChest: true,
  },
];

export const COMPLETE_ALL_MISSIONS_REWARD = { xp: 500, chest: 'epic' as const };

export const STREAK_TIMELINE = [
  { days: 7, label: 'Badge', reward: 'Streak Badge' },
  { days: 14, label: 'Coins', reward: '2x Coin Boost' },
  { days: 30, label: 'Avatar', reward: 'Streak Avatar Frame' },
  { days: 100, label: 'Legend Frame', reward: 'Legend Frame' },
] as const;

export const WALK_TYPES = new Set(['walking', 'fastWalking', 'hiking', 'trekking']);
export const RUN_TYPES = new Set(['running', 'jogging']);
