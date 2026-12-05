/* global __LOCAL_PREVIEW__:readonly */
import {
  getDaily,
  submitCut,
  startRound,
  type StartRequest,
  comparisonFor,
  type DailyState,
  type CutRequest,
  type DailyStore,
} from '../shared/daily';
import { DAILY_ROUNDS, utcDay } from '../shared/engine';

export const localPreview = __LOCAL_PREVIEW__;
const mockUser = 'local-preview';
const key = (day: string, index: number) =>
  `split50:v2:preview:${day}:${index}`;
const startKey = (day: string, index: number) =>
  `split50:v3:preview:start:${day}:${index}`;
const mockStore: DailyStore = {
  async readStart(day, _user, index) {
    const value = localStorage.getItem(startKey(day, index));
    return value === null ? null : Number(value);
  },
  async putStartOnce(day, _user, index, startedAt) {
    if (localStorage.getItem(startKey(day, index)) === null)
      localStorage.setItem(startKey(day, index), String(startedAt));
  },
  async readOffsets(day) {
    const offsets: (number | null)[] = [];
    for (let i = 0; i < DAILY_ROUNDS; i++) {
      const item = localStorage.getItem(key(day, i));
      if (item === null) break;
      offsets.push(item === 'timeout' ? null : Number(item));
    }
    return offsets;
  },
  async putOffsetOnce(day, _user, index, offset) {
    if (localStorage.getItem(key(day, index)) === null)
      localStorage.setItem(
        key(day, index),
        offset === null ? 'timeout' : String(offset)
      );
  },
  async recordCompleted(_day, _user, score) {
    const old = Number(localStorage.getItem('split50:v2:preview:best') ?? 0);
    localStorage.setItem(
      'split50:v2:preview:best',
      String(Math.max(score, old))
    );
  },
  async best() {
    const value = localStorage.getItem('split50:v2:preview:best');
    return value === null ? null : Number(value);
  },
  async comparison() {
    return comparisonFor(1, 0, 0);
  },
};
async function apiRequest(
  path: string,
  init?: RequestInit
): Promise<DailyState> {
  const response = await fetch(path, init);
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    throw new Error(
      payload &&
        typeof payload === 'object' &&
        'message' in payload &&
        typeof payload.message === 'string'
        ? payload.message
        : 'Unable to connect. Try again.'
    );
  }
  // The server and client share DailyState; server is the only production authority.
  return response.json();
}
export const loadDaily = () =>
  localPreview
    ? getDaily(mockStore, utcDay(), mockUser)
    : apiRequest('/api/daily');
export const saveCut = (request: CutRequest) =>
  localPreview
    ? submitCut(mockStore, utcDay(), mockUser, request)
    : apiRequest('/api/daily/cut', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });

export const beginRound = (request: StartRequest) =>
  localPreview
    ? startRound(mockStore, utcDay(), mockUser, request)
    : apiRequest('/api/daily/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });

// Only used by the stand-alone preview; production eligibility is enforced on the server.
export const localDailyComplete = async () =>
  (await mockStore.readOffsets(utcDay(), mockUser)).length === DAILY_ROUNDS;
