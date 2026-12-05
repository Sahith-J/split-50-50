import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import { DAILY_ROUNDS, utcDay } from '../../shared/engine';
import { getBonus, startBonus, submitBonus } from '../../shared/bonus';
import { dailyStore } from '../core/daily-store';
import { bonusStore } from '../core/bonus-store';
export const bonusApi = new Hono();
bonusApi.use('*', async (c, next) => {
  const user = context.userId;
  if (!user) return c.json({ message: 'Sign in to play Split².' }, 401);
  if ((await dailyStore.readOffsets(utcDay(), user)).length !== DAILY_ROUNDS)
    return c.json(
      { message: 'Complete all five daily shapes to unlock Split².' },
      403
    );
  await next();
});
bonusApi.get('/', async (c) => {
  const user = context.userId;
  if (!user) return c.json({ message: 'Sign in first.' }, 401);
  try {
    const state = await getBonus(bonusStore, utcDay(), user);
    return c.json({ ...state, serverNow: Date.now() });
  } catch (error) {
    console.error('Bonus load failed', error);
    return c.json({ message: 'Could not load Split². Try again.' }, 503);
  }
});
bonusApi.post('/start', async (c) => {
  const user = context.userId;
  if (!user) return c.json({ message: 'Sign in first.' }, 401);
  const body: unknown = await c.req.json().catch(() => null);
  if (
    !body ||
    typeof body !== 'object' ||
    !('day' in body) ||
    !('index' in body) ||
    typeof body.day !== 'string' ||
    typeof body.index !== 'number'
  )
    return c.json({ message: 'Invalid request.' }, 400);
  try {
    const state = await startBonus(bonusStore, utcDay(), user, {
      day: body.day,
      index: body.index,
    });
    return c.json({ ...state, serverNow: Date.now() });
  } catch (error) {
    console.error('Bonus start failed', error);
    return c.json(
      { message: 'Could not start this bonus shape. Try again.' },
      400
    );
  }
});
bonusApi.post('/line', async (c) => {
  const user = context.userId;
  if (!user) return c.json({ message: 'Sign in first.' }, 401);
  const body: unknown = await c.req.json().catch(() => null);
  if (
    !body ||
    typeof body !== 'object' ||
    !('day' in body) ||
    !('index' in body) ||
    !('line' in body) ||
    !('offset' in body) ||
    typeof body.day !== 'string' ||
    typeof body.index !== 'number' ||
    (body.line !== 1 && body.line !== 2) ||
    (body.offset !== null && typeof body.offset !== 'number')
  )
    return c.json({ message: 'Invalid request.' }, 400);
  try {
    const state = await submitBonus(bonusStore, utcDay(), user, {
      day: body.day,
      index: body.index,
      line: body.line,
      offset: body.offset,
    });
    return c.json({ ...state, serverNow: Date.now() });
  } catch (error) {
    console.error('Bonus cut failed', error);
    return c.json({ message: 'Could not save this line. Try again.' }, 400);
  }
});
