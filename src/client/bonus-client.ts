import {
  getBonus,
  startBonus,
  submitBonus,
  BONUS_ROUNDS,
  type BonusStore,
  type BonusCut,
  type BonusLine,
  type BonusStart,
  type BonusState,
} from '../shared/bonus';
import { comparisonFor } from '../shared/daily';
import { utcDay } from '../shared/engine';
import { localPreview, localDailyComplete } from './daily-client';
const user = 'local-preview';
const key = (kind: string, day: string, index: number) =>
  `split50:split2:preview:${kind}:${day}:${index}`;
const once = (k: string, value: string) => {
  if (localStorage.getItem(k) === null) localStorage.setItem(k, value);
};
const numberAt = (k: string) => {
  const s = localStorage.getItem(k);
  return s === null ? null : Number(s);
};
const mock: BonusStore = {
  async readResults(day) {
    const results: (BonusCut | null)[] = [];
    for (let i = 0; i < BONUS_ROUNDS; i++) {
      const v = localStorage.getItem(key('result', day, i));
      if (v === null) break;
      if (v === 'timeout') {
        results.push(null);
        continue;
      }
      const [first, second] = v.split(',').map(Number);
      if (first === undefined || second === undefined)
        throw new Error('Invalid local result');
      results.push({ first, second });
    }
    return results;
  },
  async putResultOnce(day, _user, index, cut) {
    once(
      key('result', day, index),
      cut === null ? 'timeout' : `${cut.first},${cut.second}`
    );
  },
  async readStart(day, _user, index) {
    return numberAt(key('start', day, index));
  },
  async putStartOnce(day, _user, index, time) {
    once(key('start', day, index), String(time));
  },
  async readFirst(day, _user, index) {
    return numberAt(key('first', day, index));
  },
  async putFirstOnce(day, _user, index, offset) {
    once(key('first', day, index), String(offset));
  },
  async recordCompleted(_day, _user, score) {
    const k = 'split50:split2:preview:best';
    localStorage.setItem(k, String(Math.max(numberAt(k) ?? 0, score)));
  },
  async best() {
    return numberAt('split50:split2:preview:best');
  },
  async comparison() {
    return comparisonFor(1, 0, 0);
  },
};
async function local<T>(run: () => Promise<T>): Promise<T> {
  if (!(await localDailyComplete()))
    throw new Error('Complete the five daily shapes first.');
  return run();
}
async function request(
  path: string,
  body?: BonusStart | BonusLine
): Promise<BonusState> {
  const response = await fetch(
    path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : undefined
  );
  if (!response.ok) {
    const data: unknown = await response.json().catch(() => null);
    throw new Error(
      data &&
        typeof data === 'object' &&
        'message' in data &&
        typeof data.message === 'string'
        ? data.message
        : 'Unable to connect. Try again.'
    );
  }
  return response.json();
}
export const loadBonus = () =>
  localPreview
    ? local(() => getBonus(mock, utcDay(), user))
    : request('/api/bonus');
export const beginBonus = (body: BonusStart) =>
  localPreview
    ? local(() => startBonus(mock, utcDay(), user, body))
    : request('/api/bonus/start', body);
export const saveBonusLine = (body: BonusLine) =>
  localPreview
    ? local(() => submitBonus(mock, utcDay(), user, body))
    : request('/api/bonus/line', body);
