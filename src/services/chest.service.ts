import type { ChestRarity, ChestSource, Prisma, RewardCategory } from '@prisma/client';
import {
  CHEST_PROGRESS_PER_WORKOUT,
  CHEST_PROGRESS_REQUIRED,
  CHEST_RULES,
  CHEST_TYPES,
  COLLECTION_TOTAL,
  EQUIP_CATEGORY_MAP,
  REWARD_BY_ID,
  chestRarityTitle,
  pickRewardForChest,
  rollChestRarity,
  type ChestRarityId,
  type EquippedCosmetics,
  type RewardDef,
} from '../constants/chest';
import { prisma } from '../lib/prisma';

type PendingChest = {
  id: string;
  rarity: ChestRarityId;
  earnedAt: string;
  source: string;
};

type ChestProgressResult = {
  previousProgress: number;
  progressAdded: number;
  newProgress: number;
  chestUnlocked: boolean;
  pendingChest: PendingChest | null;
};

function parseEquipped(raw: Prisma.JsonValue | null): EquippedCosmetics {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as EquippedCosmetics;
}

function workoutsRemaining(progress: number, hasPending: boolean): number {
  if (hasPending) return 0;
  const remaining = CHEST_PROGRESS_REQUIRED - progress;
  if (remaining <= 0) return 0;
  return Math.ceil(remaining / CHEST_PROGRESS_PER_WORKOUT);
}

async function getPendingChest(userId: string): Promise<PendingChest | null> {
  const chest = await prisma.chest.findFirst({
    where: { userId, openedAt: null },
    orderBy: { earnedAt: 'asc' },
  });
  if (!chest) return null;
  return {
    id: chest.id,
    rarity: chest.rarity as ChestRarityId,
    earnedAt: chest.earnedAt.toISOString(),
    source: chest.source,
  };
}

async function getEquippedSummary(userId: string, equipped: EquippedCosmetics) {
  const rewardIds = Object.values(equipped).filter(Boolean) as string[];
  const items =
    rewardIds.length > 0
      ? await prisma.userInventoryItem.findMany({
          where: { userId, rewardId: { in: rewardIds } },
        })
      : [];
  const titleByRewardId = new Map(items.map((i) => [i.rewardId, i.title]));

  return {
    theme: equipped.theme ? titleByRewardId.get(equipped.theme) ?? equipped.theme : null,
    outfit: equipped.outfit ? titleByRewardId.get(equipped.outfit) ?? equipped.outfit : null,
    badge: equipped.badge ? titleByRewardId.get(equipped.badge) ?? equipped.badge : null,
    frame: equipped.frame ? titleByRewardId.get(equipped.frame) ?? equipped.frame : null,
    shoes: equipped.shoes ? titleByRewardId.get(equipped.shoes) ?? equipped.shoes : null,
    avatar: equipped.avatar ? titleByRewardId.get(equipped.avatar) ?? equipped.avatar : null,
    accessory: equipped.accessory
      ? titleByRewardId.get(equipped.accessory) ?? equipped.accessory
      : null,
    pet: equipped.pet ? titleByRewardId.get(equipped.pet) ?? equipped.pet : null,
  };
}

export async function getChestStatus(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      chestProgress: true,
      chestTotalOpened: true,
      chestCommonOpened: true,
      chestRareOpened: true,
      chestEpicOpened: true,
      chestLegendaryOpened: true,
      equippedCosmetics: true,
    },
  });
  if (!user) throw new Error('User not found');

  const pendingChest = await getPendingChest(userId);
  const collectionUnlocked = await prisma.userInventoryItem.count({
    where: {
      userId,
      category: { notIn: ['coins', 'xp'] },
    },
  });

  const equipped = parseEquipped(user.equippedCosmetics);

  return {
    progressPercent: user.chestProgress,
    progressRequired: CHEST_PROGRESS_REQUIRED,
    progressPerWorkout: CHEST_PROGRESS_PER_WORKOUT,
    workoutsRemaining: workoutsRemaining(user.chestProgress, Boolean(pendingChest)),
    pendingChest,
    stats: {
      totalOpened: user.chestTotalOpened,
      commonOpened: user.chestCommonOpened,
      rareOpened: user.chestRareOpened,
      epicOpened: user.chestEpicOpened,
      legendaryOpened: user.chestLegendaryOpened,
      collectionUnlocked,
      collectionTotal: COLLECTION_TOTAL,
      collectionPercent: Math.round((collectionUnlocked / COLLECTION_TOTAL) * 100),
    },
    equipped: await getEquippedSummary(userId, equipped),
  };
}

function buildProgressResult(
  previousProgress: number,
  progressAdded: number,
  newProgress: number,
  chestUnlocked: boolean,
  pendingChest: PendingChest | null
): ChestProgressResult {
  return {
    previousProgress,
    progressAdded,
    newProgress,
    chestUnlocked,
    pendingChest,
  };
}

export async function awardWorkoutChestProgress(
  userId: string,
  activityId: string
): Promise<ChestProgressResult> {
  const existing = await prisma.chestProgressEvent.findUnique({
    where: { activityId },
    include: { chest: true },
  });
  if (existing) {
    const pending = existing.chest
      ? {
          id: existing.chest.id,
          rarity: existing.chest.rarity as ChestRarityId,
          earnedAt: existing.chest.earnedAt.toISOString(),
          source: existing.chest.source,
        }
      : await getPendingChest(userId);
    return buildProgressResult(
      existing.previousProgress,
      existing.progressAdded,
      existing.newProgress,
      existing.chestUnlocked,
      pending
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { chestProgress: true },
  });
  if (!user) throw new Error('User not found');

  const pending = await prisma.chest.findFirst({
    where: { userId, openedAt: null },
    select: { id: true },
  });
  if (pending) {
    const result = buildProgressResult(user.chestProgress, 0, user.chestProgress, false, await getPendingChest(userId));
    await prisma.chestProgressEvent.create({
      data: {
        userId,
        activityId,
        ruleId: 'completed_workout',
        progressAdded: 0,
        previousProgress: user.chestProgress,
        newProgress: user.chestProgress,
        chestUnlocked: false,
      },
    });
    return result;
  }

  const previousProgress = user.chestProgress;
  const progressAdded = CHEST_PROGRESS_PER_WORKOUT;
  let newProgress = Math.min(CHEST_PROGRESS_REQUIRED, previousProgress + progressAdded);
  let chestUnlocked = false;
  let pendingChest: PendingChest | null = null;
  let chestId: string | undefined;

  if (newProgress >= CHEST_PROGRESS_REQUIRED) {
    const rarity = rollChestRarity();
    const chest = await prisma.chest.create({
      data: {
        userId,
        rarity,
        source: 'workout',
        activityId,
      },
    });
    chestUnlocked = true;
    newProgress = 0;
    pendingChest = {
      id: chest.id,
      rarity: chest.rarity as ChestRarityId,
      earnedAt: chest.earnedAt.toISOString(),
      source: chest.source,
    };
    chestId = chest.id;
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { chestProgress: newProgress },
    }),
    prisma.chestProgressEvent.create({
      data: {
        userId,
        activityId,
        ruleId: 'completed_workout',
        progressAdded,
        previousProgress,
        newProgress,
        chestUnlocked,
        chestId,
      },
    }),
  ]);

  return buildProgressResult(previousProgress, progressAdded, newProgress, chestUnlocked, pendingChest);
}

type OpenRewardPayload = {
  id: string;
  title: string;
  description: string;
  category: string;
  rarity: string;
  iconKey: string;
  xpAmount: number;
  coinAmount: number;
  equipable: boolean;
  duplicate: boolean;
};

function rewardToOpenPayload(reward: RewardDef, duplicate: boolean): OpenRewardPayload {
  return {
    id: reward.id,
    title: reward.title,
    description: reward.description,
    category: reward.category,
    rarity: reward.rarity,
    iconKey: reward.iconKey,
    xpAmount: duplicate ? 0 : reward.xpAmount ?? 0,
    coinAmount: duplicate ? Math.max(25, reward.coinAmount ?? 40) : reward.coinAmount ?? 0,
    equipable: reward.equipable,
    duplicate,
  };
}

export async function openChest(userId: string, chestId: string) {
  const chest = await prisma.chest.findFirst({
    where: { id: chestId, userId },
    include: { inventoryItem: true },
  });
  if (!chest) throw new Error('Chest not found');
  if (chest.openedAt && chest.rewardSnapshot) {
    const snapshot = chest.rewardSnapshot as {
      reward: OpenRewardPayload;
      balances: { lifetimeXp: number; coins: number };
    };
    return {
      chest: {
        id: chest.id,
        rarity: chest.rarity,
        openedAt: chest.openedAt.toISOString(),
      },
      reward: snapshot.reward,
      balances: snapshot.balances,
    };
  }
  if (chest.openedAt) throw new Error('Chest already opened');

  const rewardDef = pickRewardForChest(chest.rarity as ChestRarityId);
  const owned = await prisma.userInventoryItem.findFirst({
    where: { userId, rewardId: rewardDef.id },
  });
  const duplicate = Boolean(owned && rewardDef.equipable);

  const howEarned = chestRarityTitle(chest.rarity as ChestRarityId);
  let inventoryItemId: string | undefined;

  if (!duplicate && rewardDef.equipable) {
    const item = await prisma.userInventoryItem.create({
      data: {
        userId,
        rewardId: rewardDef.id,
        title: rewardDef.title,
        description: rewardDef.description,
        category: rewardDef.category as RewardCategory,
        rarity: rewardDef.rarity as ChestRarity,
        iconKey: rewardDef.iconKey,
        equipable: true,
        howEarned,
      },
    });
    inventoryItemId = item.id;
  }

  const xpGain = duplicate ? 0 : rewardDef.xpAmount ?? 0;
  const coinGain = duplicate
    ? Math.max(25, rewardDef.coinAmount ?? 40)
    : rewardDef.coinAmount ?? 0;

  const rarityCountField = {
    common: 'chestCommonOpened',
    rare: 'chestRareOpened',
    epic: 'chestEpicOpened',
    legendary: 'chestLegendaryOpened',
  }[chest.rarity as ChestRarityId] as
    | 'chestCommonOpened'
    | 'chestRareOpened'
    | 'chestEpicOpened'
    | 'chestLegendaryOpened';

  const openedAt = new Date();
  const reward = rewardToOpenPayload(rewardDef, duplicate);

  const updatedUser = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId },
      data: {
        lifetimeXp: { increment: xpGain },
        coins: { increment: coinGain },
        chestTotalOpened: { increment: 1 },
        [rarityCountField]: { increment: 1 },
      },
      select: { lifetimeXp: true, coins: true },
    });

    const balances = { lifetimeXp: user.lifetimeXp, coins: user.coins };
    await tx.chest.update({
      where: { id: chestId },
      data: {
        openedAt,
        rewardId: rewardDef.id,
        inventoryItemId,
        rewardSnapshot: { reward, balances },
      },
    });
    return balances;
  });

  return {
    chest: {
      id: chest.id,
      rarity: chest.rarity,
      openedAt: openedAt.toISOString(),
    },
    reward,
    balances: updatedUser,
  };
}

export async function getInventory(userId: string, category?: string) {
  const items = await prisma.userInventoryItem.findMany({
    where: {
      userId,
      category: category
        ? (category as RewardCategory)
        : { notIn: ['coins', 'xp'] },
    },
    orderBy: { unlockedAt: 'desc' },
  });

  return {
    items: items.map((item) => ({
      id: item.id,
      reward: {
        id: item.rewardId,
        title: item.title,
        description: item.description,
        category: item.category,
        rarity: item.rarity,
        iconKey: item.iconKey,
        equipable: item.equipable,
      },
      unlockedAt: item.unlockedAt.toISOString(),
      howEarned: item.howEarned,
      equipped: item.equipped,
    })),
  };
}

export async function equipChestReward(userId: string, rewardId: string) {
  const item = await prisma.userInventoryItem.findFirst({
    where: { userId, rewardId, equipable: true },
  });
  if (!item) throw new Error('Reward not owned');

  const slot = EQUIP_CATEGORY_MAP[item.category];
  if (!slot) throw new Error('Reward is not equipable');

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { equippedCosmetics: true },
  });
  if (!user) throw new Error('User not found');

  const equipped = parseEquipped(user.equippedCosmetics);

  await prisma.$transaction([
    prisma.userInventoryItem.updateMany({
      where: { userId, category: item.category, equipped: true },
      data: { equipped: false },
    }),
    prisma.userInventoryItem.update({
      where: { id: item.id },
      data: { equipped: true },
    }),
    prisma.user.update({
      where: { id: userId },
      data: {
        equippedCosmetics: { ...equipped, [slot]: rewardId },
      },
    }),
  ]);

  return {
    equipped: {
      category: item.category,
      rewardId: item.rewardId,
      title: item.title,
    },
  };
}

export async function getChestHistory(userId: string, page: number, limit: number) {
  const skip = (page - 1) * limit;
  const chests = await prisma.chest.findMany({
    where: { userId, openedAt: { not: null } },
    orderBy: { openedAt: 'desc' },
    skip,
    take: limit + 1,
  });

  const hasMore = chests.length > limit;
  const pageItems = hasMore ? chests.slice(0, limit) : chests;

  return {
    items: pageItems.map((c) => {
      const snapshot = c.rewardSnapshot as { reward?: OpenRewardPayload } | null;
      const rewardDef = c.rewardId ? REWARD_BY_ID[c.rewardId] : undefined;
      const reward = snapshot?.reward ?? (rewardDef
        ? {
            id: rewardDef.id,
            title: rewardDef.title,
            category: rewardDef.category,
            rarity: rewardDef.rarity,
            iconKey: rewardDef.iconKey,
          }
        : null);
      return {
        id: c.id,
        rarity: c.rarity,
        source: c.source,
        earnedAt: c.earnedAt.toISOString(),
        openedAt: c.openedAt?.toISOString() ?? null,
        reward,
      };
    }),
    page,
    hasMore,
  };
}

export function getChestTypes() {
  return { types: CHEST_TYPES };
}

export function getChestRules() {
  return {
    progressRequired: CHEST_PROGRESS_REQUIRED,
    rules: CHEST_RULES,
  };
}

/** Grant a chest from streak/mission/etc. (for future hooks). */
export async function grantChest(
  userId: string,
  rarity: ChestRarityId,
  source: ChestSource
): Promise<PendingChest> {
  const chest = await prisma.chest.create({
    data: { userId, rarity, source },
  });
  return {
    id: chest.id,
    rarity: chest.rarity as ChestRarityId,
    earnedAt: chest.earnedAt.toISOString(),
    source: chest.source,
  };
}
