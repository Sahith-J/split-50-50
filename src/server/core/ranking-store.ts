import { redis } from '@devvit/web/server';
import { comparisonFor, type DailyStore } from '../../shared/daily';
type Rankings = Pick<DailyStore, 'recordCompleted' | 'best' | 'comparison'>;
export function rankingStore(prefix: string): Rankings {
  const boardKey = (day: string) => `${prefix}:board:${day}`;
  const bestKey = (user: string) => `${prefix}:best:${user}`;
  const retention = 30 * 24 * 60 * 60;
  return {
    async recordCompleted(day, user, score) {
      const board = boardKey(day);
      await Promise.all([
        redis.zAdd(board, { member: user, score }),
        redis.zAdd(bestKey(user), { member: day, score }),
      ]);
      await Promise.all([
        redis.expire(board, retention),
        redis.zRemRangeByRank(bestKey(user), 0, -2),
      ]);
    },
    async best(user) {
      const first = await redis.zRange(bestKey(user), 0, 0, {
        by: 'rank',
        reverse: true,
      });
      return first[0]?.score ?? null;
    },
    async comparison(day, user, score) {
      const key = boardKey(day);
      const [total, firstTie, lastTie, ownRank] = await Promise.all([
        redis.zCard(key),
        redis.zRange(key, score, score, {
          by: 'score',
          limit: { offset: 0, count: 1 },
        }),
        redis.zRange(key, score, score, {
          by: 'score',
          reverse: true,
          limit: { offset: 0, count: 1 },
        }),
        redis.zRank(key, user),
      ]);
      const [lower, last] = await Promise.all([
        firstTie[0]
          ? redis.zRank(key, firstTie[0].member)
          : Promise.resolve(ownRank),
        lastTie[0]
          ? redis.zRank(key, lastTie[0].member)
          : Promise.resolve(ownRank),
      ]);
      if (lower === undefined || last === undefined || total < 1)
        throw new Error('Score ranking is unavailable.');
      return comparisonFor(total, lower, Math.max(0, total - 1 - last));
    },
  };
}
