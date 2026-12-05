import { redis } from '@devvit/web/server';
import {
  BONUS_ROUNDS,
  type BonusStore,
  type BonusCut,
} from '../../shared/bonus';
import { rankingStore } from './ranking-store';
const prefix = 'split50:split2:v1';
const key = (kind: string, day: string, user: string, index: number) =>
  `${prefix}:${kind}:${day}:${user}:${index}`;
const retention = 30 * 24 * 60 * 60 * 1000;
async function once(key: string, value: string) {
  try {
    await redis.set(key, value, {
      nx: true,
      expiration: new Date(Date.now() + retention),
    });
  } catch (error) {
    if ((await redis.get(key)) == null) throw error;
  }
}
async function numberAt(key: string) {
  const v = await redis.get(key);
  if (v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error('Invalid stored number');
  return n;
}
export const bonusStore: BonusStore = {
  async readResults(day, user) {
    const values = await redis.mGet(
      Array.from({ length: BONUS_ROUNDS }, (_, index) =>
        key('result', day, user, index)
      )
    );
    const result: (BonusCut | null)[] = [];
    for (const v of values) {
      if (v == null) break;
      if (v === 'timeout') {
        result.push(null);
        continue;
      }
      const parts = v.split(',').map(Number);
      if (parts.length !== 2 || !parts.every(Number.isFinite))
        throw new Error('Invalid stored bonus cut');
      result.push({ first: parts[0]!, second: parts[1]! });
    }
    return result;
  },
  async putResultOnce(day, user, index, cut) {
    await once(
      key('result', day, user, index),
      cut === null ? 'timeout' : `${cut.first},${cut.second}`
    );
  },
  readStart: (day, user, index) => numberAt(key('start', day, user, index)),
  putStartOnce: (day, user, index, time) =>
    once(key('start', day, user, index), String(time)),
  readFirst: (day, user, index) => numberAt(key('first', day, user, index)),
  putFirstOnce: (day, user, index, offset) =>
    once(key('first', day, user, index), String(offset)),
  ...rankingStore(prefix),
};
