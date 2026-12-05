import test from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES } from '../src/shared/shapes.ts';
import {
  area,
  calculate,
  clip,
  createRound,
  dailyShapes,
  limits,
  movingOffset,
  utcDay,
  CENTER,
} from '../src/shared/engine.ts';
import {
  comparisonFor,
  getDaily,
  submitCut,
  startRound,
  ROUND_TIME_MS,
  NETWORK_GRACE_MS,
  totalScore,
} from '../src/shared/daily.ts';

test('daily challenge is deterministic, each day has five unique shapes and at most one star', () => {
  assert.equal(utcDay(new Date('2026-11-29T23:59:59Z')), '2026-11-29');
  assert.deepEqual(dailyShapes('2026-11-29'), dailyShapes('2026-11-29'));
  let previous = '';
  const seen = new Set();
  const starAngles = new Set();
  for (let day = 0; day < 730; day++) {
    const date = utcDay(new Date(Date.UTC(2026, 0, 1 + day)));
    const rounds = Array.from({ length: 5 }, (_, i) => createRound(date, i));
    const names = rounds.map((r) => r.name);
    assert.equal(new Set(names).size, 5);
    assert.ok(names.filter((n) => n === 'Star').length <= 1);
    const set = [...names].sort().join('|');
    assert.notEqual(set, previous);
    previous = set;
    rounds.forEach((r) => {
      seen.add(r.name);
      if (r.name === 'Star') starAngles.add(r.angle);
    });
  }
  assert.equal(seen.size, SHAPES.length);
  assert.ok(starAngles.size > 10);
});
test('all outlines are simple and non-degenerate', () => {
  const cross = (a, b, c) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const intersects = (a, b, c, d) =>
    cross(a, b, c) * cross(a, b, d) < -1e-8 &&
    cross(c, d, a) * cross(c, d, b) < -1e-8;
  for (const shape of SHAPES) {
    const p = shape.points;
    assert.ok(area(p) > 500, shape.name);
    for (let i = 0; i < p.length; i++)
      for (let j = i + 2; j < p.length; j++) {
        if (i === 0 && j === p.length - 1) continue;
        assert.ok(
          !intersects(p[i], p[(i + 1) % p.length], p[j], p[(j + 1) % p.length]),
          shape.name + ' has intersecting edges'
        );
      }
  }
});
test('symmetric outline splits exactly in half', () => {
  const shape = SHAPES.find((s) => s.name === 'Circle');
  const round = {
    name: 'Circle',
    points: shape.points.map((p) => ({ x: p.x + CENTER.x, y: p.y + CENTER.y })),
    angle: 0,
    period: 2000,
    phase: 0,
    color: '#fff',
  };
  const cut = calculate(round, 0);
  assert.ok(Math.abs(cut.left - 50) < 1e-8);
  assert.equal(cut.score, 1000);
});
test('all generated shapes conserve area on angled and off-centre cuts', () => {
  for (let seed = 0; seed < 150; seed++)
    for (let i = 0; i < 5; i++) {
      const round = createRound(String(seed), i);
      const { min, max } = limits(round);
      for (const fraction of [0, 0.12, 0.35, 0.5, 0.83, 1]) {
        const offset = min + (max - min) * fraction;
        const total = area(round.points);
        const left = area(clip(round.points, round.angle, offset, 1));
        const right = area(clip(round.points, round.angle, offset, -1));
        assert.ok(Math.abs(left + right - total) < 1e-6, round.name);
        const cut = calculate(round, offset);
        assert.ok(cut.score >= 0 && cut.score <= 1000);
        assert.ok(Math.abs(cut.left + cut.right - 100) < 1e-10);
      }
      assert.equal(calculate(round, min).score, 0);
      assert.equal(calculate(round, max).score, 0);
    }
});
test('sweep oscillates inside bounds and accelerates across rounds', () => {
  const round = createRound('demo', 0);
  const { min, max } = limits(round);
  for (let t = 0; t < 30000; t += 13) {
    let x = movingOffset(round, t);
    assert.ok(x >= min - 1e-9 && x <= max + 1e-9);
  }
  assert.ok(
    Math.abs(
      movingOffset(round, 123) - movingOffset(round, 123 + 2 * round.period)
    ) < 1e-8
  );
  assert.ok(createRound('demo', 4).period < round.period);
});
const memory = () => {
  const cuts = new Map(),
    scores = new Map(),
    starts = new Map();
  return {
    async readStart(day, user, index) {
      return starts.get(day + ':' + user + ':' + index) ?? null;
    },
    async putStartOnce(day, user, index, startedAt) {
      const key = day + ':' + user + ':' + index;
      if (!starts.has(key)) starts.set(key, startedAt);
    },
    async readOffsets(day, user) {
      return (cuts.get(day + ':' + user) ?? []).slice();
    },
    async putOffsetOnce(day, user, index, offset) {
      const key = day + ':' + user;
      const arr = cuts.get(key) ?? [];
      if (arr[index] === undefined) {
        arr[index] = offset;
        cuts.set(key, arr);
      }
    },
    async recordCompleted(day, user, score) {
      scores.set(day + ':' + user, { day, user, score });
    },
    async best(user) {
      const a = [...scores.values()]
        .filter((s) => s.user === user)
        .map((s) => s.score);
      return a.length ? Math.max(...a) : null;
    },
    async comparison(day, user, score) {
      const a = [...scores.values()].filter((s) => s.day === day);
      return comparisonFor(
        a.length,
        a.filter((s) => s.score < score).length,
        a.filter((s) => s.score > score).length
      );
    },
  };
};
test('one attempt per day, immutable cut, resumes, concurrency and next day', async () => {
  const store = memory(),
    day = '2026-11-29',
    user = 'u1';
  assert.equal((await getDaily(store, day, user)).cuts.length, 0);
  await assert.rejects(
    submitCut(store, day, user, { day, index: 2, offset: 0 })
  );
  await assert.rejects(
    submitCut(store, day, user, { day, index: 0, offset: 1e5 })
  );
  await assert.rejects(
    submitCut(store, day, user, { day: '2026-11-28', index: 0, offset: 0 })
  );
  await assert.rejects(
    submitCut(store, day, user, { day, index: 0, offset: 0 })
  );
  await startRound(store, day, user, { day, index: 0 });
  await Promise.all([
    submitCut(store, day, user, { day, index: 0, offset: 0 }),
    submitCut(store, day, user, { day, index: 0, offset: 10 }),
  ]);
  const first = await getDaily(store, day, user);
  assert.equal(first.cuts.length, 1);
  const duplicate = await submitCut(store, day, user, {
    day,
    index: 0,
    offset: -20,
  });
  assert.equal(duplicate.cuts[0].offset, first.cuts[0].offset);
  for (let index = 1; index < 5; index++) {
    await startRound(store, day, user, { day, index });
    await submitCut(store, day, user, { day, index, offset: 0 });
  }
  const complete = await getDaily(store, day, user);
  assert.equal(complete.cuts.length, 5);
  assert.equal(complete.personalBest, totalScore(complete.cuts));
  assert.equal(complete.comparison.betterThan, null);
  const postComplete = await submitCut(store, day, user, {
    day,
    index: 0,
    offset: -10,
  });
  assert.deepEqual(postComplete.cuts, complete.cuts);
  const next = await getDaily(store, '2026-11-30', user);
  assert.equal(next.cuts.length, 0);
  assert.equal(next.personalBest, complete.personalBest);
  const other = 'u2';
  for (let index = 0; index < 5; index++) {
    await startRound(store, day, other, { day, index });
    await submitCut(store, day, other, {
      day,
      index,
      offset: limits(createRound(day, index)).min,
    });
  }
  const ranking = await getDaily(store, day, user);
  assert.equal(ranking.comparison.total, 2);
  assert.equal(ranking.comparison.betterThan, 100);
  assert.equal(ranking.comparison.rank, 1);
});
test('percentiles exclude self and do not count ties as wins', () => {
  assert.deepEqual(comparisonFor(1, 0, 0), {
    total: 1,
    rank: 1,
    betterThan: null,
  });
  assert.deepEqual(comparisonFor(11, 7, 2), {
    total: 11,
    rank: 3,
    betterThan: 70,
  });
  assert.deepEqual(comparisonFor(3, 0, 0), {
    total: 3,
    rank: 1,
    betterThan: 0,
  });
});

test('every timed round has six seconds and starts are immutable across refresh', async () => {
  const store = memory(),
    day = '2026-11-29',
    user = 'timer';
  const initial = await startRound(store, day, user, { day, index: 0 }, 1000);
  assert.equal(initial.activeRound.deadline, 1000 + ROUND_TIME_MS);
  const refreshed = await startRound(store, day, user, { day, index: 0 }, 4000);
  assert.equal(refreshed.activeRound.startedAt, 1000);
  assert.equal(refreshed.activeRound.deadline, 7000);
  const timedOut = await getDaily(store, day, user, 7000 + NETWORK_GRACE_MS);
  assert.equal(timedOut.cuts.length, 1);
  assert.equal(timedOut.cuts[0].timedOut, true);
  assert.equal(timedOut.cuts[0].score, 0);
  assert.equal(timedOut.activeRound, null);
  const duplicate = await submitCut(
    store,
    day,
    user,
    { day, index: 0, offset: 0 },
    9000
  );
  assert.equal(duplicate.cuts[0].timedOut, true);
  const next = await startRound(store, day, user, { day, index: 1 }, 10000);
  assert.equal(next.activeRound.deadline, 16000);
  const valid = await submitCut(
    store,
    day,
    user,
    { day, index: 1, offset: 0 },
    15900
  );
  assert.equal(valid.cuts[1].timedOut, undefined);
  await startRound(store, day, user, { day, index: 2 }, 20000);
  const late = await submitCut(
    store,
    day,
    user,
    { day, index: 2, offset: 0 },
    27000
  );
  assert.equal(late.cuts[2].timedOut, true);
  await startRound(store, day, user, { day, index: 3 }, 30000);
  const clientTimeout = await submitCut(
    store,
    day,
    user,
    { day, index: 3, offset: null },
    36000
  );
  assert.equal(clientTimeout.cuts[3].timedOut, true);
});
test('rounds three through five speed up substantially', () => {
  const periods = Array.from(
    { length: 5 },
    (_, i) => createRound('demo', i).period
  );
  assert.deepEqual(periods, [2800, 2450, 1650, 1200, 800]);
  assert.ok(
    periods[4] < periods[3] &&
      periods[3] < periods[2] &&
      periods[2] < periods[1]
  );
});
