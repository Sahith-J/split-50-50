import { redis } from '@devvit/web/server';
import { DAILY_ROUNDS } from '../../shared/engine';
import { type DailyStore } from '../../shared/daily';
import { rankingStore } from './ranking-store';

const cutKey = (day: string, user: string, index: number) =>
  `split50:v2:cut:${day}:${user}:${index}`;
const startKey = (day: string, user: string, index: number) =>
  `split50:v3:start:${day}:${user}:${index}`;
const retention = 30 * 24 * 60 * 60;
export const dailyStore: DailyStore = {
  async readOffsets(day, user) {
    const values = await redis.mGet(
      Array.from({ length: DAILY_ROUNDS }, (_, index) =>
        cutKey(day, user, index)
      )
    );
    const offsets: (number | null)[] = [];
    for (const value of values) {
      if (value === null || value === undefined) break;
      if (value === 'timeout') {
        offsets.push(null);
        continue;
      }
      const offset = Number(value);
      if (!Number.isFinite(offset)) throw new Error('Stored cut is invalid.');
      offsets.push(offset);
    }
    return offsets;
  },
  async readStart(day, user, index) {
    const value = await redis.get(startKey(day, user, index));
    return value === undefined || value === null ? null : Number(value);
  },
  async putStartOnce(day, user, index, startedAt) {
    const key = startKey(day, user, index);
    try {
      await redis.set(key, String(startedAt), {
        nx: true,
        expiration: new Date(Date.now() + retention * 1000),
      });
    } catch (error) {
      if ((await redis.get(key)) === undefined) throw error;
    }
  },
  async putOffsetOnce(day, user, index, offset) {
    // Redis SET NX atomically reserves the cut, including across posts/devices.
    const key = cutKey(day, user, index);
    try {
      await redis.set(key, offset === null ? 'timeout' : String(offset), {
        nx: true,
        expiration: new Date(Date.now() + retention * 1000),
      });
    } catch (error) {
      // Some Redis implementations report NX conflicts with a rejected promise.
      if ((await redis.get(key)) === undefined) throw error;
    }
  },
  ...rankingStore('split50:v2'),
};
