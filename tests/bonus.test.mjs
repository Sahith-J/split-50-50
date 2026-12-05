import test from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES } from '../src/shared/shapes.ts';
import { CENTER, dailyShapes, limits, utcDay } from '../src/shared/engine.ts';
import {
  comparisonFor,
  ROUND_TIME_MS,
  NETWORK_GRACE_MS,
} from '../src/shared/daily.ts';
import {
  BONUS_ROUNDS,
  bonusTotal,
  createBonusRound,
  getBonus,
  scoreBonus,
  startBonus,
  submitBonus,
} from '../src/shared/bonus.ts';

const day = '2026-11-29',
  user = 'player',
  now = 100_000;
const start = (index) => ({ day, index });
const cut = (index, line, offset) => ({ day, index, line, offset });
const middle = (index, line) => {
  const { min, max } = limits(createBonusRound(day, index).lines[line - 1]);
  return (min + max) / 2;
};
function memoryStore() {
  const starts = new Map(),
    first = new Map(),
    results = new Map(),
    best = new Map(),
    scores = new Map();
  const k = (d, u, i) => JSON.stringify([d, u, i]);
  const once = (map, key, val) => {
    if (!map.has(key)) map.set(key, val);
  };
  return {
    async readResults(d, u) {
      const saved = [];
      for (let i = 0; i < BONUS_ROUNDS; i++) {
        if (!results.has(k(d, u, i))) break;
        saved.push(results.get(k(d, u, i)));
      }
      return saved;
    },
    async putResultOnce(d, u, i, v) {
      once(results, k(d, u, i), v);
    },
    async readStart(d, u, i) {
      return starts.get(k(d, u, i)) ?? null;
    },
    async putStartOnce(d, u, i, t) {
      once(starts, k(d, u, i), t);
    },
    async readFirst(d, u, i) {
      return first.get(k(d, u, i)) ?? null;
    },
    async putFirstOnce(d, u, i, v) {
      once(first, k(d, u, i), v);
    },
    async recordCompleted(d, u, s) {
      best.set(u, Math.max(s, best.get(u) ?? 0));
      if (!scores.has(d)) scores.set(d, new Map());
      scores.get(d).set(u, s);
    },
    async best(u) {
      return best.get(u) ?? null;
    },
    async comparison(d, u, s) {
      const all = [...scores.get(d).values()];
      return comparisonFor(
        all.length,
        all.filter((x) => x < s).length,
        all.filter((x) => x > s).length
      );
    },
  };
}
test('bonus selection is deterministic, distinct from daily shapes, with fast oblique cuts', () => {
  const angles = new Set();
  for (let i = 0; i < 365; i++) {
    const d = utcDay(new Date(Date.UTC(2026, 0, i + 1)));
    const bonus = Array.from({ length: BONUS_ROUNDS }, (_, j) =>
      createBonusRound(d, j)
    );
    assert.deepEqual(
      bonus,
      Array.from({ length: BONUS_ROUNDS }, (_, j) => createBonusRound(d, j))
    );
    assert.equal(
      new Set([...dailyShapes(d), ...bonus].map((r) => r.name)).size,
      8
    );
    for (const r of bonus) {
      const [a, b] = r.lines;
      assert.ok(b.angle - a.angle >= (35 * Math.PI) / 180 - 1e-8);
      assert.ok(b.angle - a.angle <= (145 * Math.PI) / 180 + 1e-8);
      assert.ok(a.period <= 900 && b.period < a.period);
      angles.add(a.angle);
      for (const f of [0, 0.1, 0.4, 0.8, 1])
        for (const g of [0, 0.25, 0.5, 0.75, 1]) {
          const x = limits(a),
            y = limits(b);
          const result = scoreBonus(r, {
            first: x.min + f * (x.max - x.min),
            second: y.min + g * (y.max - y.min),
          });
          assert.equal(result.pieces.length, 4);
          assert.ok(
            Math.abs(result.pieces.reduce((sum, p) => sum + p, 0) - 100) < 1e-6,
            r.name
          );
          assert.ok(result.score >= 0 && result.score <= 1000);
        }
    }
  }
  assert.ok(angles.size > 100);
});
test('exact quarters earn 1000; unequal quarters still earn partial credit', () => {
  const shape = SHAPES.find((s) => s.name === 'Circle');
  const points = shape.points.map((p) => ({
    x: p.x + CENTER.x,
    y: p.y + CENTER.y,
  }));
  const line = (angle) => ({
    name: 'Circle',
    points,
    angle,
    period: 600,
    phase: 0,
    color: '#fff',
  });
  const round = { name: 'Circle', points, lines: [line(0), line(Math.PI / 2)] };
  const exact = scoreBonus(round, { first: 0, second: 0 });
  assert.equal(exact.score, 1000);
  assert.ok(exact.pieces.every((p) => Math.abs(p - 25) < 1e-6));
  const unequal = scoreBonus(round, { first: 15, second: -20 });
  assert.ok(unequal.score > 0 && unequal.score < 1000);
  assert.equal(scoreBonus(round, null).score, 0);
});
test('sequential locks are immutable and a reload does not reset the timer', async () => {
  const store = memoryStore();
  await assert.rejects(
    submitBonus(store, day, user, cut(0, 1, 0), now),
    /Start/
  );
  const initial = await startBonus(store, day, user, start(0), now);
  assert.equal(initial.active.deadline, now + ROUND_TIME_MS);
  await assert.rejects(
    submitBonus(store, day, user, cut(0, 2, middle(0, 2)), now + 10),
    /first line/
  );
  const first = middle(0, 1),
    second = middle(0, 2);
  let state = await submitBonus(store, day, user, cut(0, 1, first), now + 1500);
  assert.equal(state.active.first, first);
  await submitBonus(store, day, user, cut(0, 1, first + 1), now + 2000);
  state = await startBonus(store, day, user, start(0), now + 3000);
  assert.equal(state.active.first, first);
  assert.equal(state.active.deadline, initial.active.deadline);
  state = await getBonus(store, day, user, now + 3500);
  assert.equal(state.active.first, first);
  await assert.rejects(
    submitBonus(store, day, user, cut(0, 2, 1e9), now + 4000),
    /Invalid line position/
  );
  state = await submitBonus(store, day, user, cut(0, 2, second), now + 4500);
  assert.deepEqual(state.results[0].cut, { first, second });
  const replay = await submitBonus(
    store,
    day,
    user,
    cut(0, 2, second + 1),
    now + 4600
  );
  assert.deepEqual(replay.results, state.results);
});
test('timeout locks score at zero, completion persists best, next UTC date resets attempt', async () => {
  const store = memoryStore();
  await startBonus(store, day, user, start(0), now);
  await submitBonus(store, day, user, cut(0, 1, middle(0, 1)), now + 100);
  let state = await getBonus(
    store,
    day,
    user,
    now + ROUND_TIME_MS + NETWORK_GRACE_MS
  );
  assert.equal(state.results[0].timedOut, true);
  state = await submitBonus(
    store,
    day,
    user,
    cut(0, 2, middle(0, 2)),
    now + 7000
  );
  assert.equal(state.results[0].score, 0);
  for (let i = 1; i < BONUS_ROUNDS; i++) {
    const t = now + i * 10000;
    await startBonus(store, day, user, start(i), t);
    await submitBonus(store, day, user, cut(i, 1, middle(i, 1)), t + 100);
    state = await submitBonus(
      store,
      day,
      user,
      cut(i, 2, middle(i, 2)),
      t + 200
    );
  }
  assert.equal(state.results.length, BONUS_ROUNDS);
  assert.equal(state.personalBest, bonusTotal(state.results));
  assert.equal(state.comparison.total, 1);
  assert.equal(state.comparison.betterThan, null);
  const replay = await startBonus(store, day, user, start(0), now + 60000);
  assert.deepEqual(replay.results, state.results);
  const tomorrow = await getBonus(store, '2026-11-30', user, now + 86400000);
  assert.equal(tomorrow.results.length, 0);
  assert.equal(tomorrow.personalBest, state.personalBest);
});
