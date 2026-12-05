import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BONUS_ROUNDS,
  bonusTotal,
  createBonusRound,
  scoreBonus,
  type BonusLine,
  type BonusState,
} from '../shared/bonus';
import { ROUND_TIME_MS } from '../shared/daily';
import { scoreLabel } from '../shared/engine';
import { loadBonus, beginBonus, saveBonusLine } from './bonus-client';
import { localPreview } from './daily-client';
import { Countdown } from './Countdown';
import { BonusBoard } from './BonusBoard';
import { PIECE_COLORS } from './bonus-colors';

type View = {
  state: BonusState;
  reveal: number | null;
  deadline: number | null;
};
const viewFor = (
  state: BonusState,
  reveal: number | null,
  previous?: View | null
): View => {
  let deadline = state.active
    ? performance.now() + Math.max(0, state.active.deadline - state.serverNow)
    : null;
  if (
    deadline !== null &&
    previous?.deadline != null &&
    previous.state.active?.index === state.active?.index &&
    previous.state.active?.startedAt === state.active?.startedAt
  )
    deadline = Math.min(deadline, previous.deadline);
  return { state, reveal, deadline };
};
const startNext = (state: BonusState) =>
  state.results.length < BONUS_ROUNDS && !state.active
    ? beginBonus({ day: state.day, index: state.results.length })
    : Promise.resolve(state);
const open = async () => startNext(await loadBonus());
const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Something went wrong. Try again.';

export const BonusGame = ({ onBack }: { onBack: () => void }) => {
  const [view, setView] = useState<View | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<BonusLine | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const locked = useRef(false);
  const offset = useRef<number | null>(null);
  const track = useCallback((value: number) => {
    offset.current = value;
  }, []);
  useEffect(() => {
    let active = true;
    void open()
      .then((state) => {
        if (active) {
          setView(viewFor(state, null));
          setLoading(false);
        }
      })
      .catch((e) => {
        if (active) {
          setError(message(e));
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);
  const state = view?.state;
  const day = state?.day;
  const index = view?.reveal ?? pending?.index ?? state?.results.length ?? 0;
  const round = useMemo(
    () => (day && index < BONUS_ROUNDS ? createBonusRound(day, index) : null),
    [day, index]
  );
  const first =
    state?.active?.index === index ? (state.active.first ?? null) : null;
  const line: 1 | 2 = first === null ? 1 : 2;
  const result =
    view?.reveal != null
      ? (state?.results[view.reveal] ?? null)
      : pending && pending.offset === null && round
        ? scoreBonus(round, null)
        : null;
  const deadline = view?.deadline ?? null;
  const active =
    !!state?.active &&
    state.active.index === index &&
    deadline !== null &&
    !result;
  const completed = state?.results.length === BONUS_ROUNDS;
  const summary = completed && view?.reveal === null && !pending;
  const score = state ? bonusTotal(state.results) : 0;
  const persist = useCallback(async (request: BonusLine) => {
    if (locked.current) return;
    locked.current = true;
    setSaving(true);
    setError('');
    try {
      const next = await saveBonusLine(request);
      offset.current = null;
      setView((previous) =>
        viewFor(
          next,
          next.results.length === request.index + 1 ? request.index : null,
          previous
        )
      );
      setPending(null);
    } catch (e) {
      setError(message(e));
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }, []);
  const cut = useCallback(
    (timeout = false) => {
      if (
        !state ||
        !active ||
        !round ||
        deadline === null ||
        completed ||
        result ||
        pending ||
        locked.current ||
        (!timeout && offset.current === null)
      )
        return;
      const request: BonusLine = {
        day: state.day,
        index,
        line,
        offset:
          timeout || performance.now() >= deadline ? null : offset.current,
      };
      setPending(request);
      void persist(request);
    },
    [
      state,
      active,
      round,
      deadline,
      completed,
      result,
      pending,
      index,
      line,
      persist,
    ]
  );
  const expire = useCallback(() => cut(true), [cut]);
  const advance = async () => {
    if (!state || locked.current) return;
    offset.current = null;
    setError('');
    if (completed) {
      setView(viewFor(state, null));
      return;
    }
    setLoading(true);
    try {
      setView(viewFor(await startNext(state), null));
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  };
  const reload = async () => {
    setLoading(true);
    setError('');
    setNotice('');
    offset.current = null;
    try {
      setView(viewFor(await open(), null));
      setPending(null);
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  };
  const copy = async () => {
    if (!state) return;
    try {
      await navigator.clipboard.writeText(
        `SPLIT² · ${state.day}\n${state.results.map((r) => (r.timedOut ? '⬛' : r.accuracy >= 95 ? '🟩' : r.accuracy >= 80 ? '🟨' : '🟥')).join('')}\n${score.toLocaleString()}/3,000 points${state.comparison?.betterThan != null ? `\nBetter than ${state.comparison.betterThan}% of Split² players` : ''}\nTwo cuts. Four pieces.`
      );
      setNotice('Scorecard copied!');
    } catch {
      setNotice('Clipboard unavailable on this device.');
    }
  };
  return (
    <main className="shell game split2">
      <header className="game-header">
        <div>
          <div className="eyebrow bonus-eyebrow">DAILY BONUS · UNLOCKED</div>
          <h1 className="wordmark small split2-logo">
            SPLIT<sup>2</sup>
            <i>.</i>
          </h1>
        </div>
        <div className="score">
          <span>BONUS SCORE</span>
          <strong>{score.toLocaleString()}</strong>
        </div>
      </header>
      {loading ? (
        <div className="daily-message">
          <span className="live-dot" /> Loading Split²…
        </div>
      ) : !state ? (
        <div className="daily-message">
          <p role="alert">{error || 'Unable to load the bonus.'}</p>
          <button
            className="primary"
            onClick={() => {
              void reload();
            }}
          >
            TRY AGAIN
          </button>
        </div>
      ) : (
        <>
          <div className="daily-banner bonus-banner">
            <span>2 CUTS · 4 PIECES</span>
            <span>ONE ATTEMPT</span>
          </div>
          {summary ? (
            <section className="summary">
              <div className="summary-mark bonus-mark">²</div>
              <div className="eyebrow">SPLIT² COMPLETE</div>
              <h2>
                {score.toLocaleString()}
                <small> / 3,000</small>
              </h2>
              <div className="result-cards bonus-result-cards">
                {state.results.map((r, i) => (
                  <div className="result-mini" key={i}>
                    <span>{createBonusRound(state.day, i).name}</span>
                    <b>
                      {r.timedOut ? 'TIMEOUT' : r.accuracy.toFixed(1) + '%'}
                    </b>
                    <small>+{r.score}</small>
                  </div>
                ))}
              </div>
              <div className="comparison-card">
                {localPreview ? (
                  <>
                    <strong>Local preview</strong>
                    <p>Live Split² rankings appear on Reddit.</p>
                  </>
                ) : state.comparison?.betterThan === null ? (
                  <>
                    <strong>First Split² finisher!</strong>
                    <p>Check back as other players complete the bonus.</p>
                  </>
                ) : state.comparison ? (
                  <>
                    <span>YOU DID BETTER THAN</span>
                    <strong className="percentile">
                      {state.comparison.betterThan}%
                    </strong>
                    <p>of other Split² finishers today</p>
                    <div className="rank-line">
                      <span>RANK #{state.comparison.rank}</span>
                      <span>{state.comparison.total} PLAYERS</span>
                    </div>
                  </>
                ) : (
                  <p>Ranking not available yet.</p>
                )}
              </div>
              <div className="personal-best">
                <span>SPLIT² BEST</span>
                <strong>{state.personalBest?.toLocaleString() ?? '—'}</strong>
              </div>
              <button
                className="primary"
                onClick={() => {
                  void copy();
                }}
              >
                COPY BONUS SCORECARD →
              </button>
              <button
                className="secondary"
                onClick={() => {
                  void reload();
                }}
              >
                Refresh bonus ranking
              </button>
              <p className="micro">New bonus tomorrow · Resets at 00:00 UTC</p>
            </section>
          ) : round ? (
            <>
              <div className="round-info">
                <span>
                  BONUS {index + 1} / {BONUS_ROUNDS}
                </span>
                <span className="shape-name">{round.name}</span>
              </div>
              {active && deadline !== null && (
                <Countdown
                  key={state.day + ':' + index + ':' + line}
                  deadline={deadline}
                  onExpire={expire}
                />
              )}
              <div className="split2-steps">
                <span
                  className={
                    result?.cut || first !== null
                      ? 'done'
                      : result
                        ? ''
                        : 'current'
                  }
                >
                  1 ·{' '}
                  {result?.cut || first !== null ? 'LOCKED ✓' : 'FIRST LINE'}
                </span>
                <span
                  className={
                    result?.cut
                      ? 'done'
                      : first !== null && !result
                        ? 'current'
                        : ''
                  }
                >
                  2 · {result?.cut ? 'LOCKED ✓' : 'SECOND LINE'}
                </span>
              </div>
              <BonusBoard
                key={state.day + ':' + index}
                round={round}
                first={first ?? (pending?.line === 1 ? pending.offset : null)}
                result={result}
                running={active && !pending}
                startAt={
                  deadline === null ? undefined : deadline - ROUND_TIME_MS
                }
                onOffset={track}
              />
              {result ? (
                <div className="reveal" aria-live="polite">
                  <div className="result-title">
                    <strong>
                      {result.timedOut
                        ? 'TIME’S UP!'
                        : scoreLabel(result.accuracy)}
                    </strong>
                    <span>+{result.score} pts</span>
                  </div>
                  {result.timedOut ? (
                    <p className="timeout-note">
                      Two cuts must be made before the countdown ends.
                    </p>
                  ) : (
                    <div className="piece-percent">
                      {result.pieces.map((p, i) => (
                        <div key={i} style={{ borderColor: PIECE_COLORS[i] }}>
                          <span style={{ background: PIECE_COLORS[i] }} />
                          <strong>{p.toFixed(1)}%</strong>
                        </div>
                      ))}
                    </div>
                  )}
                  {pending ? (
                    <button
                      className="primary"
                      disabled={saving}
                      onClick={() => {
                        void persist(pending);
                      }}
                    >
                      {saving ? 'SAVING…' : 'RETRY SAVE'}
                    </button>
                  ) : (
                    <button
                      className="primary"
                      onClick={() => {
                        void advance();
                      }}
                    >
                      {completed ? 'SEE BONUS RESULTS' : 'NEXT BONUS SHAPE'} →
                    </button>
                  )}
                </div>
              ) : (
                <div className="action">
                  <p>
                    {first === null
                      ? 'Aim to divide the shape in half.'
                      : 'Now aim to make four equal pieces.'}
                  </p>
                  {pending ? (
                    <button
                      className="primary"
                      disabled={saving}
                      onClick={() => {
                        void persist(pending);
                      }}
                    >
                      {saving ? 'LOCKING LINE…' : 'RETRY SAVE'}
                    </button>
                  ) : active ? (
                    <button className="primary cut" onClick={() => cut()}>
                      {line === 1 ? '✂ LOCK LINE 1' : '✂ LOCK LINE 2'}
                    </button>
                  ) : (
                    <button
                      className="primary"
                      onClick={() => {
                        void advance();
                      }}
                    >
                      START BONUS SHAPE
                    </button>
                  )}
                </div>
              )}
              <footer className="game-footer">
                <span>
                  BONUS BEST{' '}
                  <b>{state.personalBest?.toLocaleString() ?? '—'}</b>
                </span>
                <span>25% target per piece</span>
              </footer>
            </>
          ) : null}
        </>
      )}
      {error && state && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="micro" role="status">
          {notice}
        </p>
      )}
      <button className="secondary" onClick={onBack}>
        ← Back to daily results
      </button>
    </main>
  );
};
