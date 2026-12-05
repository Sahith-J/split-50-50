import { SHAPES } from './shapes.ts';
import {
  area,
  clip,
  CENTER,
  hash,
  rng,
  dailyShapes,
  limits,
  type Round,
  type Point,
} from './engine.ts';
import { ROUND_TIME_MS, NETWORK_GRACE_MS, type Comparison } from './daily.ts';

export const BONUS_ROUNDS = 3;
export type BonusRound = {
  name: string;
  points: Point[];
  lines: [Round, Round];
};
export type BonusCut = { first: number; second: number };
export type BonusResult = {
  pieces: number[];
  accuracy: number;
  score: number;
  cut: BonusCut | null;
  timedOut: boolean;
};
export type BonusActive = {
  index: number;
  startedAt: number;
  deadline: number;
  first: number | null;
};
export type BonusState = {
  day: string;
  results: BonusResult[];
  active: BonusActive | null;
  personalBest: number | null;
  comparison: Comparison | null;
  serverNow: number;
};
export type BonusStart = { day: string; index: number };
export type BonusLine = {
  day: string;
  index: number;
  line: 1 | 2;
  offset: number | null;
};
export function createBonusRound(day: string, index: number): BonusRound {
  const used = new Set(dailyShapes(day).map((s) => s.name));
  const pool = SHAPES.filter((s) => !used.has(s.name));
  const random = rng(hash('split-squared-shapes:' + day));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  const s = pool[index];
  if (!s || index < 0 || index >= BONUS_ROUNDS)
    throw new Error('Invalid bonus round');
  const points = s.points.map((p) => ({
    x: p.x + CENTER.x,
    y: p.y + CENTER.y,
  }));
  const rand = rng(hash('split-squared-lines:' + day + ':' + index));
  const a = rand() * Math.PI - Math.PI / 2;
  // Vary orientation and crossing angle; no fixed horizontal/vertical axes.
  const b = a + ((35 + rand() * 110) * Math.PI) / 180;
  const line = (angle: number, period: number): Round => ({
    name: s.name,
    points,
    angle,
    period,
    phase: rand() * 2,
    color: '#e8adff',
  });
  return {
    name: s.name,
    points,
    lines: [line(a, [900, 750, 600][index]!), line(b, [760, 620, 490][index]!)],
  };
}
export function bonusPolygons(round: BonusRound, cut: BonusCut): Point[][] {
  const [a, b] = round.lines;
  const left = clip(round.points, a.angle, cut.first, 1),
    right = clip(round.points, a.angle, cut.first, -1);
  return [
    clip(left, b.angle, cut.second, 1),
    clip(left, b.angle, cut.second, -1),
    clip(right, b.angle, cut.second, 1),
    clip(right, b.angle, cut.second, -1),
  ];
}
export function scoreBonus(
  round: BonusRound,
  cut: BonusCut | null
): BonusResult {
  if (cut === null)
    return { pieces: [], accuracy: 0, score: 0, cut: null, timedOut: true };
  const total = area(round.points);
  const pieces = bonusPolygons(round, cut).map((p) =>
    Math.max(0, Math.min(100, (area(p) / total) * 100))
  );
  const error = pieces.reduce((sum, p) => sum + Math.abs(p - 25), 0);
  // Max total absolute error is 150 percentage points (one 100% piece).
  const accuracy = Math.max(0, Math.min(100, 100 * (1 - error / 150)));
  return {
    pieces,
    accuracy,
    score: Math.round(accuracy * 10),
    cut,
    timedOut: false,
  };
}
export const bonusTotal = (results: BonusResult[]) =>
  results.reduce((sum, r) => sum + r.score, 0);
export type BonusStore = {
  readResults(day: string, user: string): Promise<(BonusCut | null)[]>;
  putResultOnce(
    day: string,
    user: string,
    index: number,
    cut: BonusCut | null
  ): Promise<void>;
  readStart(day: string, user: string, index: number): Promise<number | null>;
  putStartOnce(
    day: string,
    user: string,
    index: number,
    startedAt: number
  ): Promise<void>;
  readFirst(day: string, user: string, index: number): Promise<number | null>;
  putFirstOnce(
    day: string,
    user: string,
    index: number,
    offset: number
  ): Promise<void>;
  recordCompleted(day: string, user: string, score: number): Promise<void>;
  best(user: string): Promise<number | null>;
  comparison(day: string, user: string, score: number): Promise<Comparison>;
};
export async function getBonus(
  store: BonusStore,
  day: string,
  user: string,
  now = Date.now()
): Promise<BonusState> {
  let saved = await store.readResults(day, user);
  let active: BonusActive | null = null;
  if (saved.length < BONUS_ROUNDS) {
    const index = saved.length;
    const startedAt = await store.readStart(day, user, index);
    if (startedAt !== null) {
      const deadline = startedAt + ROUND_TIME_MS;
      if (now >= deadline + NETWORK_GRACE_MS) {
        await store.putResultOnce(day, user, index, null);
        saved = await store.readResults(day, user);
      } else {
        const first = await store.readFirst(day, user, index);
        saved = await store.readResults(day, user);
        if (saved.length === index)
          active = { index, startedAt, deadline, first };
      }
    }
  }
  const results = saved.map((cut, i) =>
    scoreBonus(createBonusRound(day, i), cut)
  );
  let comparison: Comparison | null = null;
  if (results.length === BONUS_ROUNDS) {
    try {
      const score = bonusTotal(results);
      await store.recordCompleted(day, user, score);
      comparison = await store.comparison(day, user, score);
    } catch (error) {
      console.error('Split squared ranking unavailable', error);
    }
  }
  const previousBest = await store.best(user);
  return {
    day,
    results,
    active,
    comparison,
    personalBest:
      results.length === BONUS_ROUNDS
        ? Math.max(previousBest ?? 0, bonusTotal(results))
        : previousBest,
    serverNow: now,
  };
}
const validIndex = (index: number) =>
  Number.isInteger(index) && index >= 0 && index < BONUS_ROUNDS;
export async function startBonus(
  store: BonusStore,
  day: string,
  user: string,
  request: BonusStart,
  now?: number
): Promise<BonusState> {
  if (request.day !== day || !validIndex(request.index))
    throw new Error('Invalid bonus round');
  const state = await getBonus(store, day, user, now ?? Date.now());
  if (request.index === state.results.length)
    await store.putStartOnce(day, user, request.index, now ?? Date.now());
  return getBonus(store, day, user, now ?? Date.now());
}
export async function submitBonus(
  store: BonusStore,
  day: string,
  user: string,
  request: BonusLine,
  now = Date.now()
): Promise<BonusState> {
  if (
    request.day !== day ||
    !validIndex(request.index) ||
    (request.line !== 1 && request.line !== 2)
  )
    throw new Error('Invalid bonus cut');
  const existing = await store.readResults(day, user);
  if (request.index > existing.length)
    throw new Error('Complete bonus shapes in order');
  if (request.index < existing.length) return getBonus(store, day, user, now);
  const startedAt = await store.readStart(day, user, request.index);
  if (startedAt === null) throw new Error('Start this shape first');
  if (
    request.offset === null ||
    now >= startedAt + ROUND_TIME_MS + NETWORK_GRACE_MS
  ) {
    await store.putResultOnce(day, user, request.index, null);
    return getBonus(store, day, user, now);
  }
  const round = createBonusRound(day, request.index);
  const { min, max } = limits(round.lines[request.line - 1]!);
  if (
    !Number.isFinite(request.offset) ||
    request.offset < min - 1e-6 ||
    request.offset > max + 1e-6
  )
    throw new Error('Invalid line position');
  if (request.line === 1)
    await store.putFirstOnce(day, user, request.index, request.offset);
  else {
    const first = await store.readFirst(day, user, request.index);
    if (first === null) throw new Error('Lock the first line first');
    await store.putResultOnce(day, user, request.index, {
      first,
      second: request.offset,
    });
  }
  return getBonus(store, day, user, now);
}
