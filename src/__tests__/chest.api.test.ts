import request from 'supertest';

jest.mock('../lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    activity: { findFirst: jest.fn() },
    chest: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    chestProgressEvent: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    userInventoryItem: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn((arg: unknown) =>
      Array.isArray(arg) ? Promise.all(arg) : (arg as () => Promise<unknown>)()
    ),
  },
}));

import app from '../app';
import { prisma } from '../lib/prisma';
import { signToken } from '../lib/jwt';

const mocked = prisma as unknown as {
  user: { findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
  chest: { findFirst: jest.Mock; findMany: jest.Mock; create: jest.Mock; update: jest.Mock };
  chestProgressEvent: { findUnique: jest.Mock; create: jest.Mock };
  userInventoryItem: { findMany: jest.Mock; findFirst: jest.Mock; count: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
  $transaction: jest.Mock;
};

const userId = 'user-chest-1';
const token = signToken({ userId, email: 'chest@test.com' });

describe('Chest API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.chest.findFirst.mockResolvedValue(null);
    mocked.userInventoryItem.count.mockResolvedValue(3);
    mocked.userInventoryItem.findMany.mockResolvedValue([]);
  });

  it('GET /chests/me returns chest status', async () => {
    mocked.user.findUnique.mockResolvedValue({
      chestProgress: 75,
      chestTotalOpened: 12,
      chestCommonOpened: 7,
      chestRareOpened: 3,
      chestEpicOpened: 2,
      chestLegendaryOpened: 0,
      equippedCosmetics: { shoes: 'golden_shoes' },
    });
    mocked.userInventoryItem.findMany.mockResolvedValue([
      { rewardId: 'golden_shoes', title: 'Golden Shoes' },
    ]);

    const res = await request(app).get('/chests/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.progressPercent).toBe(75);
    expect(res.body.progressRequired).toBe(100);
    expect(res.body.stats.totalOpened).toBe(12);
  });

  it('GET /chests/types returns catalog', async () => {
    const res = await request(app).get('/chests/types');
    expect(res.status).toBe(200);
    expect(res.body.types.length).toBeGreaterThan(0);
  });

  it('GET /chests/rules returns earning rules', async () => {
    const res = await request(app).get('/chests/rules');
    expect(res.status).toBe(200);
    expect(res.body.progressRequired).toBe(100);
    expect(res.body.rules.length).toBeGreaterThan(0);
  });

  it('GET /chests/history returns paginated items', async () => {
    mocked.chest.findMany.mockResolvedValue([]);
    const res = await request(app)
      .get('/chests/history?page=1&limit=20')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.page).toBe(1);
    expect(res.body.hasMore).toBe(false);
  });

  it('POST /chests/rewards/:rewardId/equip equips accessories', async () => {
    mocked.userInventoryItem.findFirst.mockResolvedValue({
      id: 'inv-wristband',
      rewardId: 'wristband',
      category: 'accessories',
      title: 'Sport Wristband',
      equipable: true,
    });
    mocked.user.findUnique.mockResolvedValue({ equippedCosmetics: {} });
    mocked.userInventoryItem.updateMany.mockResolvedValue({ count: 0 });
    mocked.userInventoryItem.update.mockResolvedValue({});
    mocked.user.update.mockResolvedValue({});

    const res = await request(app)
      .post('/chests/rewards/wristband/equip')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.equipped).toEqual({
      category: 'accessories',
      rewardId: 'wristband',
      title: 'Sport Wristband',
    });
    expect(mocked.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { equippedCosmetics: { accessory: 'wristband' } },
      })
    );
  });
});
