import { Hono } from 'hono';
import { bonusApi } from './bonus';
import { context } from '@devvit/web/server';
import { utcDay } from '../../shared/engine';
import { getDaily, submitCut, startRound } from '../../shared/daily';
import { dailyStore } from '../core/daily-store';

export const api = new Hono();
api.route('/bonus', bonusApi);
api.get('/daily', async (c) => {
  const user = context.userId;
  if (!user)
    return c.json(
      { message: 'Sign in to Reddit to play the daily challenge.' },
      401
    );
  try {
    const state = await getDaily(dailyStore, utcDay(), user);
    return c.json({ ...state, serverNow: Date.now() });
  } catch (error) {
    console.error('Daily load failed', error);
    return c.json(
      { message: 'Could not load today’s game. Please try again.' },
      503
    );
  }
});
api.post('/daily/start', async (c) => {
  const user = context.userId;
  if (!user)
    return c.json(
      { message: 'Sign in to Reddit to play the daily challenge.' },
      401
    );
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ message: 'Invalid request.' }, 400);
  }
  if (
    !body ||
    typeof body !== 'object' ||
    !('day' in body) ||
    !('index' in body) ||
    typeof body.day !== 'string' ||
    typeof body.index !== 'number'
  )
    return c.json({ message: 'Invalid request.' }, 400);
  const day = utcDay();
  if (body.day !== day)
    return c.json(
      { message: 'A new daily challenge has started. Reopen the game.' },
      409
    );
  try {
    const state = await startRound(dailyStore, day, user, {
      day: body.day,
      index: body.index,
    });
    return c.json({ ...state, serverNow: Date.now() });
  } catch (error) {
    console.error('Round start failed', error);
    return c.json({ message: 'Could not start this shape. Try again.' }, 503);
  }
});
api.post('/daily/cut', async (c) => {
  const user = context.userId;
  if (!user)
    return c.json(
      { message: 'Sign in to Reddit to play the daily challenge.' },
      401
    );
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ message: 'Invalid request.' }, 400);
  }
  if (
    !body ||
    typeof body !== 'object' ||
    !('day' in body) ||
    !('index' in body) ||
    !('offset' in body) ||
    typeof body.day !== 'string' ||
    typeof body.index !== 'number' ||
    (body.offset !== null && typeof body.offset !== 'number')
  ) {
    return c.json({ message: 'Invalid request.' }, 400);
  }
  const day = utcDay();
  if (body.day !== day)
    return c.json(
      { message: 'A new daily challenge has started. Reopen the game.' },
      409
    );
  try {
    const state = await submitCut(dailyStore, day, user, {
      day: body.day,
      index: body.index,
      offset: body.offset,
    });
    return c.json({ ...state, serverNow: Date.now() });
  } catch (error) {
    console.error('Daily cut failed', error);
    return c.json(
      {
        message: 'Could not save the cut. Try saving again or reopen the game.',
      },
      400
    );
  }
});
