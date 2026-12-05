import './index.css';
import {
  StrictMode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import { createRound, scoreLabel, DAILY_ROUNDS } from '../shared/engine';
import {
  totalScore,
  computeCut,
  ROUND_TIME_MS,
  type DailyState,
  type CutRequest,
} from '../shared/daily';
import { loadDaily, saveCut, localPreview, beginRound } from './daily-client';
import { Countdown } from './Countdown';
import { BonusGame } from './BonusGame';
import { Sweep } from './Sweep';

type Display = {
  daily: DailyState;
  reveal: number | null;
  deadline: number | null;
};
const makeDisplay = (daily: DailyState, reveal: number | null): Display => ({
  daily,
  reveal,
  deadline: daily.activeRound
    ? performance.now() +
      Math.max(0, daily.activeRound.deadline - daily.serverNow)
    : null,
});
const startNext = (daily: DailyState) =>
  daily.cuts.length < DAILY_ROUNDS && !daily.activeRound
    ? beginRound({ day: daily.day, index: daily.cuts.length })
    : Promise.resolve(daily);
const loadAndStart = async () => startNext(await loadDaily());
const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Something went wrong. Please try again.';
const dateText = (day: string) =>
  new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
const marks = (daily: DailyState) =>
  daily.cuts
    .map((c) => (c.accuracy >= 98 ? '🟩' : c.accuracy >= 90 ? '🟨' : '🟥'))
    .join('');

export const App = () => {
  const [showBonus, setShowBonus] = useState(false);
  const [display, setDisplay] = useState<Display | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<CutRequest | null>(null);
  const [saving, setSaving] = useState(false);
  const currentOffset = useRef<number | null>(null);
  const locked = useRef(false);
  const trackOffset = useCallback((offset: number) => {
    currentOffset.current = offset;
  }, []);
  useEffect(() => {
    let active = true;
    void loadAndStart()
      .then((daily) => {
        if (active) {
          setDisplay(makeDisplay(daily, null));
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
  const reload = async () => {
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const daily = await loadAndStart();
      currentOffset.current = null;
      locked.current = false;
      setPending(null);
      setDisplay(makeDisplay(daily, null));
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  };
  const daily = display?.daily;
  const index = display?.reveal ?? pending?.index ?? daily?.cuts.length ?? 0;
  const day = daily?.day;
  const round = useMemo(
    () => (day && index < DAILY_ROUNDS ? createRound(day, index) : null),
    [day, index]
  );
  const result =
    display?.reveal !== null && display?.reveal !== undefined
      ? (daily?.cuts[display.reveal] ?? null)
      : pending && round
        ? computeCut(pending.day, pending.index, pending.offset)
        : null;
  const completed = !!daily && daily.cuts.length === DAILY_ROUNDS;
  const summary = completed && display?.reveal === null && !pending;
  const score = daily ? totalScore(daily.cuts) : 0;
  const persist = useCallback(async (request: CutRequest) => {
    if (locked.current) return;
    locked.current = true;
    setSaving(true);
    setError('');
    try {
      const saved = await saveCut(request);
      currentOffset.current = null;
      setDisplay(
        makeDisplay(
          saved,
          saved.cuts.length === request.index + 1 ? request.index : null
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
  const deadline = display?.deadline ?? null;
  const active =
    !!daily?.activeRound &&
    daily.activeRound.index === index &&
    deadline !== null &&
    !result;
  const cut = useCallback(
    (timeout = false) => {
      if (
        !daily ||
        !round ||
        pending ||
        result ||
        completed ||
        !active ||
        deadline === null ||
        (!timeout && currentOffset.current === null) ||
        locked.current
      )
        return;
      const request = {
        day: daily.day,
        index,
        offset:
          timeout || performance.now() >= deadline
            ? null
            : currentOffset.current,
      };
      setPending(request);
      void persist(request);
    },
    [daily, round, pending, result, completed, active, deadline, index, persist]
  );
  const expire = useCallback(() => cut(true), [cut]);
  const advance = async () => {
    if (!daily) return;
    currentOffset.current = null;
    if (completed) {
      setDisplay(makeDisplay(daily, null));
      return;
    }
    setLoading(true);
    setError('');
    try {
      const next = await startNext(daily);
      setDisplay(makeDisplay(next, null));
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  };
  const copyScore = async () => {
    if (!daily) return;
    try {
      const comparison = daily.comparison?.betterThan;
      await navigator.clipboard.writeText(
        `SPLIT50 · ${daily.day}\n${marks(daily)}\n${score.toLocaleString()}/5,000 points${comparison !== null && comparison !== undefined ? `\nBetter than ${comparison}% of today's players` : ''}\nOne tap. Two equal halves.`
      );
      setNotice('Score copied!');
    } catch {
      setNotice('Clipboard unavailable on this device.');
    }
  };
  if (showBonus) return <BonusGame onBack={() => setShowBonus(false)} />;
  return (
    <main className="shell game">
      <header className="game-header">
        <div>
          <div className="eyebrow">THE DAILY PRECISION GAME</div>
          <h1 className="wordmark small">
            SPLIT<span>50</span>
            <i>.</i>
          </h1>
        </div>
        <div className="score">
          <span>SCORE</span>
          <strong>{score.toLocaleString()}</strong>
        </div>
      </header>
      {loading ? (
        <div className="daily-message">
          <span className="live-dot" /> Loading today's challenge…
        </div>
      ) : !daily ? (
        <div className="daily-message">
          <p role="alert">{error || 'Unable to load today’s challenge.'}</p>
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
          <div className="daily-banner">
            <span>
              <span className="live-dot" /> DAILY ·{' '}
              {dateText(daily.day).toUpperCase()}
            </span>
            <span>ONE ATTEMPT</span>
          </div>
          {summary ? (
            <section className="summary" aria-live="polite">
              <div className="summary-mark">✓</div>
              <div className="eyebrow">DAILY COMPLETE</div>
              <h2>
                {score.toLocaleString()}
                <small> / 5,000</small>
              </h2>
              <div className="result-cards">
                {daily.cuts.map((cut, i) => (
                  <div className="result-mini" key={i}>
                    <span>{createRound(daily.day, i).name}</span>
                    <b>
                      {cut.timedOut ? 'TIMEOUT' : `${cut.accuracy.toFixed(1)}%`}
                    </b>
                    <small>+{cut.score}</small>
                  </div>
                ))}
              </div>
              <div className="comparison-card">
                {localPreview ? (
                  <>
                    <strong>Local preview</strong>
                    <p>Reddit player rankings appear in the live playtest.</p>
                  </>
                ) : daily.comparison?.betterThan === null ? (
                  <>
                    <strong>You're the first finisher!</strong>
                    <p>Check back as more players complete the challenge.</p>
                  </>
                ) : daily.comparison ? (
                  <>
                    <span>YOU DID BETTER THAN</span>
                    <strong className="percentile">
                      {daily.comparison.betterThan}%
                    </strong>
                    <p>of other players who finished today</p>
                    <div className="rank-line">
                      <span>RANK #{daily.comparison.rank}</span>
                      <span>
                        {daily.comparison.total.toLocaleString()} PLAYERS
                      </span>
                    </div>
                  </>
                ) : (
                  <p>Ranking is not available yet.</p>
                )}
              </div>
              <div className="personal-best">
                <span>PERSONAL BEST</span>
                <strong>{daily.personalBest?.toLocaleString() ?? '—'}</strong>
              </div>
              <section className="bonus-unlock">
                <span className="eyebrow bonus-eyebrow">BONUS UNLOCKED</span>
                <div>
                  <strong>
                    SPLIT<sup>2</sup>
                  </strong>
                  <span>2 cuts · 4 pieces · 3 shapes</span>
                </div>
                <button
                  className="primary bonus-cta"
                  onClick={() => setShowBonus(true)}
                >
                  PLAY SPLIT² →
                </button>
                <p>One bonus attempt today · Separate leaderboard</p>
              </section>
              <button
                className="primary"
                onClick={() => {
                  void copyScore();
                }}
              >
                COPY SCORECARD <span aria-hidden="true">→</span>
              </button>
              <button
                className="secondary"
                onClick={() => {
                  void reload();
                }}
              >
                Refresh ranking
              </button>
              <p className="micro">
                Come back tomorrow for five new shapes! · Resets at 00:00 UTC
              </p>
            </section>
          ) : round ? (
            <>
              <div className="round-info">
                <span>
                  ROUND {index + 1} / {DAILY_ROUNDS}
                </span>
                <div
                  className="progress"
                  aria-label={`${daily.cuts.length} of five rounds complete`}
                >
                  {Array.from({ length: DAILY_ROUNDS }, (_, i) => (
                    <span
                      key={i}
                      className={
                        i < daily.cuts.length
                          ? 'done'
                          : i === index
                            ? 'current'
                            : ''
                      }
                    />
                  ))}
                </div>
                <span className="shape-name">{round.name}</span>
              </div>
              {active && deadline !== null && (
                <Countdown
                  key={daily.day + ':' + index}
                  deadline={deadline}
                  onExpire={expire}
                />
              )}
              <div className="game-board">
                <Sweep
                  key={`${daily.day}:${index}`}
                  round={round}
                  result={result}
                  onOffset={trackOffset}
                  startAt={
                    deadline === null ? undefined : deadline - ROUND_TIME_MS
                  }
                  running={active}
                />
                {active && (
                  <div className="moving-status">
                    <span className="live-dot" /> LINE MOVING
                  </div>
                )}
              </div>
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
                      No cut before the deadline. 0 points for this shape.
                    </p>
                  ) : (
                    <>
                      <div className="split-percent">
                        <strong>{result.left.toFixed(1)}%</strong>
                        <span>AREA</span>
                        <strong>{result.right.toFixed(1)}%</strong>
                      </div>
                      <div className="split-bar">
                        <span style={{ width: `${result.left}%` }} />
                        <span
                          style={{
                            width: `${result.right}%`,
                            background: round.color,
                          }}
                        />
                      </div>
                    </>
                  )}
                  {pending ? (
                    <button
                      className="primary"
                      disabled={saving}
                      onClick={() => {
                        void persist(pending);
                      }}
                    >
                      {saving ? 'SAVING CUT…' : 'RETRY SAVE'}
                    </button>
                  ) : (
                    <button
                      className="primary"
                      onClick={() => {
                        void advance();
                      }}
                    >
                      {completed ? 'SEE MY RESULTS' : 'NEXT SHAPE'}{' '}
                      <span aria-hidden="true">→</span>
                    </button>
                  )}
                  {pending && error && (
                    <button
                      className="secondary"
                      onClick={() => {
                        void reload();
                      }}
                    >
                      Reload saved progress
                    </button>
                  )}
                </div>
              ) : (
                <div className="action">
                  <p>
                    {active
                      ? 'Tap when the line splits the shape in half.'
                      : 'Ready for the next shape?'}
                  </p>
                  {active ? (
                    <button className="primary cut" onClick={() => cut()}>
                      <span aria-hidden="true">✂</span> CUT NOW
                    </button>
                  ) : (
                    <button
                      className="primary"
                      onClick={() => {
                        void advance();
                      }}
                    >
                      START SHAPE
                    </button>
                  )}
                </div>
              )}
              <footer className="game-footer">
                <span>
                  BEST <b>{daily.personalBest?.toLocaleString() ?? '—'}</b>
                </span>
                <span>5 unique shapes · No retries</span>
              </footer>
            </>
          ) : null}
        </>
      )}
      {error && daily && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="micro" role="status">
          {notice}
        </p>
      )}
      {localPreview && (
        <p className="micro">
          DEV PREVIEW · Progress is stored in this browser only.
        </p>
      )}
    </main>
  );
};

const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
