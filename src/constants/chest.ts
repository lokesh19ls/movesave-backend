export type ChestRarityId = 'common' | 'rare' | 'epic' | 'legendary';

export type RewardCategoryId =
  | 'avatar'
  | 'shoes'
  | 'outfits'
  | 'badges'
  | 'frames'
  | 'themes'
  | 'boosters'
  | 'pets'
  | 'accessories'
  | 'coins'
  | 'xp';

export type RewardDef = {
  id: string;
  title: string;
  description: string;
  category: RewardCategoryId;
  rarity: ChestRarityId;
  iconKey: string;
  equipable: boolean;
  xpAmount?: number;
  coinAmount?: number;
};

export const CHEST_PROGRESS_REQUIRED = 100;
export const CHEST_PROGRESS_PER_WORKOUT = 25;

export const CHEST_TYPES = [
  {
    id: 'common',
    title: 'Common Chest',
    description: 'Earned through consistent workouts.',
    rewardCategories: ['coins', 'xp', 'accessories'],
    iconKey: 'wooden_chest',
  },
  {
    id: 'rare',
    title: 'Rare Chest',
    description: 'Earned through longer streaks.',
    rewardCategories: ['shoes', 'badges', 'coins', 'xp'],
    iconKey: 'crystal_chest',
  },
  {
    id: 'epic',
    title: 'Epic Chest',
    description: 'Earned from weekly challenges and missions.',
    rewardCategories: ['outfits', 'frames', 'pets', 'boosters'],
    iconKey: 'epic_chest',
  },
  {
    id: 'legendary',
    title: 'Legendary Chest',
    description: 'Rare reward for top performers.',
    rewardCategories: ['themes', 'shoes', 'badges', 'avatar'],
    iconKey: 'legendary_chest',
  },
] as const;

export const CHEST_RULES = [
  {
    id: 'completed_workout',
    title: 'Every Completed Workout',
    description: '+25% Chest Progress',
    progressAmount: CHEST_PROGRESS_PER_WORKOUT,
    iconKey: 'workout',
  },
  {
    id: 'daily_missions',
    title: 'Complete Daily Missions',
    description: '+10% Bonus Progress',
    progressAmount: 10,
    iconKey: 'missions',
  },
  {
    id: 'seven_day_streak',
    title: '7 Day Streak',
    description: 'Rare Chest',
    guaranteedRarity: 'rare' as ChestRarityId,
    iconKey: 'streak',
  },
] as const;

/** Server-owned reward catalog — keep in sync with Flutter display keys. */
export const REWARD_CATALOG: RewardDef[] = [
  { id: 'starter_border', title: 'Starter Border', description: 'A simple profile border.', category: 'frames', rarity: 'common', iconKey: 'profile_border', equipable: true },
  { id: 'coin_pouch', title: 'Coin Pouch', description: 'Bonus coins from your chest.', category: 'coins', rarity: 'common', iconKey: 'coin_pouch', equipable: false, coinAmount: 50 },
  { id: 'energy_snack', title: 'Energy Snack', description: 'Small XP boost.', category: 'xp', rarity: 'common', iconKey: 'energy_boost', equipable: false, xpAmount: 25 },
  { id: 'wristband', title: 'Sport Wristband', description: 'A sporty accessory.', category: 'accessories', rarity: 'common', iconKey: 'wristband', equipable: true },
  { id: 'basic_shoes', title: 'Basic Running Shoes', description: 'Reliable everyday trainers.', category: 'shoes', rarity: 'common', iconKey: 'running_shoes', equipable: true },
  { id: 'walker_badge', title: 'Walker Badge', description: 'Awarded for steady progress.', category: 'badges', rarity: 'common', iconKey: 'walker_badge', equipable: true },
  { id: 'trail_outfit', title: 'Trail Outfit', description: 'Comfortable gear for long walks.', category: 'outfits', rarity: 'rare', iconKey: 'trail_outfit', equipable: true },
  { id: 'golden_shoes', title: 'Golden Shoes', description: 'Premium shoes earned through consistent activity.', category: 'shoes', rarity: 'rare', iconKey: 'running_shoes', equipable: true },
  { id: 'rare_runner_badge', title: 'Rare Runner', description: 'Marks a dedicated runner.', category: 'badges', rarity: 'rare', iconKey: 'rare_runner_badge', equipable: true },
  { id: 'crystal_frame', title: 'Crystal Frame', description: 'A shimmering profile frame.', category: 'frames', rarity: 'rare', iconKey: 'crystal_frame', equipable: true },
  { id: 'forest_theme', title: 'Forest Theme', description: 'Nature-inspired app theme.', category: 'themes', rarity: 'rare', iconKey: 'forest_theme', equipable: true },
  { id: 'coin_stash', title: 'Coin Stash', description: 'A generous coin reward.', category: 'coins', rarity: 'rare', iconKey: 'coin_stash', equipable: false, coinAmount: 120 },
  { id: 'xp_surge', title: 'XP Surge', description: 'A solid XP reward.', category: 'xp', rarity: 'rare', iconKey: 'xp_surge', equipable: false, xpAmount: 80 },
  { id: 'companion_fox', title: 'Fox Companion', description: 'A cheerful workout pet.', category: 'pets', rarity: 'epic', iconKey: 'pet_fox', equipable: true },
  { id: 'eco_warrior_outfit', title: 'Eco Warrior Outfit', description: 'Gear for eco champions.', category: 'outfits', rarity: 'epic', iconKey: 'eco_outfit', equipable: true },
  { id: 'legend_frame', title: 'Legend Frame', description: 'Elite profile frame.', category: 'frames', rarity: 'epic', iconKey: 'legend_frame', equipable: true },
  { id: 'streak_booster', title: 'Streak Booster', description: 'Boosts streak rewards temporarily.', category: 'boosters', rarity: 'epic', iconKey: 'streak_booster', equipable: false },
  { id: 'midnight_theme', title: 'Midnight Theme', description: 'Dark premium theme.', category: 'themes', rarity: 'epic', iconKey: 'midnight_theme', equipable: true },
  { id: 'hero_avatar', title: 'Hero Avatar', description: 'Exclusive avatar style.', category: 'avatar', rarity: 'legendary', iconKey: 'hero_avatar', equipable: true },
  { id: 'movesave_elite_badge', title: 'MoveSave Elite', description: 'Top-tier achievement badge.', category: 'badges', rarity: 'legendary', iconKey: 'elite_badge', equipable: true },
  { id: 'aurora_theme', title: 'Aurora Theme', description: 'Legendary animated theme.', category: 'themes', rarity: 'legendary', iconKey: 'aurora_theme', equipable: true },
  { id: 'phoenix_pet', title: 'Phoenix Companion', description: 'Legendary workout companion.', category: 'pets', rarity: 'legendary', iconKey: 'pet_phoenix', equipable: true },
  { id: 'legendary_shoes', title: 'Legendary Sprint Shoes', description: 'The fastest shoes in MoveSave.', category: 'shoes', rarity: 'legendary', iconKey: 'legendary_shoes', equipable: true },
  { id: 'coin_jackpot', title: 'Coin Jackpot', description: 'Massive coin payout.', category: 'coins', rarity: 'legendary', iconKey: 'coin_jackpot', equipable: false, coinAmount: 500 },
  { id: 'xp_mastery', title: 'XP Mastery', description: 'Huge XP reward.', category: 'xp', rarity: 'legendary', iconKey: 'xp_mastery', equipable: false, xpAmount: 300 },
];

export const REWARD_BY_ID = Object.fromEntries(REWARD_CATALOG.map((r) => [r.id, r]));

export const COLLECTION_TOTAL = REWARD_CATALOG.filter(
  (r) => r.category !== 'coins' && r.category !== 'xp'
).length;

const RARITY_WEIGHTS: Record<ChestRarityId, number> = {
  common: 55,
  rare: 28,
  epic: 13,
  legendary: 4,
};

export function rollChestRarity(guaranteed?: ChestRarityId): ChestRarityId {
  if (guaranteed) return guaranteed;
  const roll = Math.random() * 100;
  let acc = 0;
  for (const rarity of ['common', 'rare', 'epic', 'legendary'] as ChestRarityId[]) {
    acc += RARITY_WEIGHTS[rarity];
    if (roll < acc) return rarity;
  }
  return 'common';
}

export function pickRewardForChest(rarity: ChestRarityId): RewardDef {
  const pool = REWARD_CATALOG.filter((r) => r.rarity === rarity);
  if (pool.length === 0) return REWARD_CATALOG[0];
  return pool[Math.floor(Math.random() * pool.length)];
}

export const EQUIP_CATEGORY_MAP: Record<string, keyof EquippedCosmetics> = {
  themes: 'theme',
  outfits: 'outfit',
  badges: 'badge',
  frames: 'frame',
  shoes: 'shoes',
  avatar: 'avatar',
  accessories: 'accessory',
  pets: 'pet',
};

export type EquippedCosmetics = {
  theme?: string | null;
  outfit?: string | null;
  badge?: string | null;
  frame?: string | null;
  shoes?: string | null;
  avatar?: string | null;
  accessory?: string | null;
  pet?: string | null;
};

export function chestRarityTitle(rarity: ChestRarityId): string {
  return `${rarity.charAt(0).toUpperCase()}${rarity.slice(1)} Mystery Chest`;
}
