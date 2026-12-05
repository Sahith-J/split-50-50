import {
  calculate,
  createRound,
  DAILY_ROUNDS,
  limits,
  type Cut,
} from './engine.ts';

export type Comparison = {
  total: number;
  rank: number;
  betterThan: number | null;
};
export type DailyState = {
  day: string;
  cuts: Cut[];
  personalBest: number | null;
  comparison: Comparison | null;
  activeRound: { index: number; startedAt: number; deadline: number } | null;
  serverNow: number;
};
export type CutRequest = { day: string; index: number; offset: number | null };
export type StartRequest = { day: string; index: number };
export const ROUND_TIME_MS = 6000;
// A small grace period covers an in-flight click near the visible deadline.
export const NETWORK_GRACE_MS = 400;
export const totalScore = (cuts: Cut[]) =>
  cuts.reduce((sum, cut) => sum + cut.score, 0);
export const comparisonFor = (
  total: number,
  lower: number,
  higher: number
): Comparison => ({
  total,
  rank: Math.max(1, Math.min(total, higher + 1)),
  betterThan:
    total > 1
      ? Math.max(0, Math.min(100, Math.floor((100 * lower) / (total - 1))))
      : null,
});
export function validCut(day: string, index: number, offset: number): boolean {
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= DAILY_ROUNDS ||
    !Number.isFinite(offset)
  )
    return false;
  const { min, max } = limits(createRound(day, index));
  return offset >= min - 1e-6 && offset <= max + 1e-6;
}
export function computeCut(
  day: string,
  index: number,
  offset: number | null
): Cut {
  const round = createRound(day, index);
  if (offset === null)
    return {
      left: 0,
      right: 100,
      accuracy: 0,
      score: 0,
      offset: limits(round).min,
      timedOut: true,
    };
  return calculate(round, offset);
}

// A per-round write-once storage interface ensures retries or concurrent tabs can't overwrite a cut.
export type DailyStore = {
  readOffsets(day: string, user: string): Promise<(number | null)[]>;
  readStart(day: string, user: string, index: number): Promise<number | null>;
  putStartOnce(
    day: string,
    user: string,
    index: number,
    startedAt: number
  ): Promise<void>;
  putOffsetOnce(
    day: string,
    user: string,
    index: number,
    offset: number | null
  ): Promise<void>;
  recordCompleted(day: string, user: string, score: number): Promise<void>;
  best(user: string): Promise<number | null>;
  comparison(day: string, user: string, score: number): Promise<Comparison>;
};
export async function getDaily(
  store: DailyStore,
  day: string,
  user: string,
  now = Date.now()
): Promise<DailyState> {
  let offsets = await store.readOffsets(day, user);
  let activeRound: DailyState['activeRound'] = null;
  if (offsets.length < DAILY_ROUNDS) {
    const index = offsets.length;
    const startedAt = await store.readStart(day, user, index);
    if (startedAt !== null) {
      const deadline = startedAt + ROUND_TIME_MS;
      if (now >= deadline + NETWORK_GRACE_MS) {
        await store.putOffsetOnce(day, user, index, null);
        offsets = await store.readOffsets(day, user);
      } else {
        // Check again in case another tab submitted between these reads.
        offsets = await store.readOffsets(day, user);
        if (offsets.length === index)
          activeRound = { index, startedAt, deadline };
      }
    }
  }
  const cuts = offsets.map((offset, index) => computeCut(day, index, offset));
  let comparison: Comparison | null = null;
  if (cuts.length === DAILY_ROUNDS) {
    const score = totalScore(cuts);
    try {
      await store.recordCompleted(day, user, score);
      comparison = await store.comparison(day, user, score);
    } catch (error) {
      console.error('Completed run ranking unavailable', error);
    }
  }
  const previousBest = await store.best(user);
  const personalBest =
    cuts.length === DAILY_ROUNDS
      ? Math.max(previousBest ?? 0, totalScore(cuts))
      : previousBest;
  return { day, cuts, personalBest, comparison, activeRound, serverNow: now };
}

export async function startRound(
  store: DailyStore,
  day: string,
  user: string,
  request: StartRequest,
  now?: number
): Promise<DailyState> {
  if (request.day !== day) throw new Error('The daily challenge has changed.');
  if (
    !Number.isInteger(request.index) ||
    request.index < 0 ||
    request.index >= DAILY_ROUNDS
  )
    throw new Error('Invalid round.');
  const state = await getDaily(store, day, user, now ?? Date.now());
  if (request.index === state.cuts.length) {
    await store.putStartOnce(day, user, request.index, now ?? Date.now());
  }
  return getDaily(store, day, user, now ?? Date.now());
}

export async function submitCut(
  store: DailyStore,
  day: string,
  user: string,
  request: CutRequest,
  now = Date.now()
): Promise<DailyState> {
  if (request.day !== day)
    throw new Error('The daily challenge has changed. Open today’s game.');
  if (
    !Number.isInteger(request.index) ||
    request.index < 0 ||
    request.index >= DAILY_ROUNDS ||
    (request.offset !== null && !validCut(day, request.index, request.offset))
  )
    throw new Error('Invalid cutting position.');
  const existing = await store.readOffsets(day, user);
  if (request.index > existing.length)
    throw new Error('Complete the rounds in order.');
  if (request.index === existing.length && existing.length < DAILY_ROUNDS) {
    const startedAt = await store.readStart(day, user, request.index);
    if (startedAt === null) throw new Error('Start this shape first.');
    const late = now >= startedAt + ROUND_TIME_MS + NETWORK_GRACE_MS;
    await store.putOffsetOnce(
      day,
      user,
      request.index,
      late ? null : request.offset
    );
  }
  return getDaily(store, day, user, now);
}
