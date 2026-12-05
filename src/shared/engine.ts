import { SHAPES, type Point } from './shapes.ts';
export type { Point } from './shapes.ts';
export type Round = {
  name: string;
  points: Point[];
  angle: number;
  period: number;
  phase: number;
  color: string;
};
export type Cut = {
  left: number;
  right: number;
  accuracy: number;
  score: number;
  offset: number;
  timedOut?: true;
};
export const CENTER = { x: 180, y: 125 };
const pt = (x: number, y: number): Point => ({ x, y });
const colors = ['#ffc44e', '#a1f0cb', '#ff8b9a', '#bba8ff', '#74d2ff'];
export function hash(s: string) {
  let h = 2166136261;
  for (const c of s) {
    h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  }
  return h >>> 0;
}
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);
export const DAILY_ROUNDS = 5;
export function dailyShapes(seed: string) {
  const random = rng(hash('split50-v2:' + seed));
  const pool = [...SHAPES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return pool.slice(0, DAILY_ROUNDS);
}
export function createRound(seed: string, index: number): Round {
  const s = dailyShapes(seed)[index];
  if (!s) throw new Error('Invalid daily round');
  const random = rng(hash('angle-v2:' + seed + ':' + index));
  // Any orientation is possible. Different days use different angles for the same outline.
  const angle = random() * Math.PI - Math.PI / 2;
  const period = [2800, 2450, 1650, 1200, 800][index]!;
  return {
    name: s.name,
    points: s.points.map(({ x, y }) => pt(x + CENTER.x, y + CENTER.y)),
    angle,
    period,
    phase: random() * 2,
    color: colors[index % colors.length]!,
  };
}
export function dot(p: Point, a: number) {
  return (p.x - CENTER.x) * Math.cos(a) + (p.y - CENTER.y) * Math.sin(a);
}
export function limits(r: Round) {
  const dots = r.points.map((p) => dot(p, r.angle));
  return { min: Math.min(...dots) - 10, max: Math.max(...dots) + 10 };
}
export function movingOffset(r: Round, ms: number) {
  const { min, max } = limits(r);
  const cycle = (((ms / r.period + r.phase) % 2) + 2) % 2;
  const t = cycle <= 1 ? cycle : 2 - cycle;
  return min + (max - min) * t;
}
export function area(p: Point[]) {
  if (p.length < 3) return 0;
  return (
    Math.abs(
      p.reduce((s, a, i) => {
        const b = p[(i + 1) % p.length]!;
        return s + a.x * b.y - b.x * a.y;
      }, 0)
    ) / 2
  );
}
export function clip(
  points: Point[],
  angle: number,
  offset: number,
  side: 1 | -1
) {
  const out: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!,
      b = points[(i + 1) % points.length]!;
    const da = (dot(a, angle) - offset) * side,
      db = (dot(b, angle) - offset) * side;
    const ain = da <= 0,
      bin = db <= 0;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = da / (da - db);
      out.push(pt(a.x + t * (b.x - a.x), a.y + t * (b.y - a.y)));
    }
  }
  return out;
}
export function calculate(r: Round, offset: number): Cut {
  const total = area(r.points);
  const left = Math.min(
    100,
    Math.max(0, (100 * area(clip(r.points, r.angle, offset, 1))) / total)
  );
  const accuracy = 100 - 2 * Math.abs(50 - left);
  return {
    left,
    right: 100 - left,
    accuracy,
    score: Math.round(accuracy * 10),
    offset,
  };
}
export const polygon = (p: Point[]) =>
  p.map((v) => v.x.toFixed(3) + ',' + v.y.toFixed(3)).join(' ');
export function scoreLabel(accuracy: number) {
  return accuracy >= 99.95
    ? 'PERFECT!'
    : accuracy >= 98
      ? 'SO CLOSE!'
      : accuracy >= 90
        ? 'GREAT CUT!'
        : accuracy >= 80
          ? 'NICE TRY!'
          : 'OUCH!';
}
