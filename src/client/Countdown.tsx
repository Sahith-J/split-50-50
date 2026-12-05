import { useEffect, useRef, useState } from 'react';
import { ROUND_TIME_MS } from '../shared/daily';

type Props = { deadline: number; onExpire: () => void };
export const Countdown = ({ deadline, onExpire }: Props) => {
  const [remaining, setRemaining] = useState(() =>
    Math.max(0, deadline - performance.now())
  );
  const expired = useRef(false);
  useEffect(() => {
    const tick = () => {
      const left = Math.max(0, deadline - performance.now());
      setRemaining(left);
      if (left === 0 && !expired.current) {
        expired.current = true;
        onExpire();
      }
    };
    const id = window.setInterval(tick, 40);
    return () => window.clearInterval(id);
  }, [deadline, onExpire]);
  const urgent = remaining <= 2000;
  return (
    <div className={`countdown ${urgent ? 'urgent' : ''}`}>
      <div className="timer-caption">
        <span>TIME LEFT</span>
        <strong aria-label={`${Math.ceil(remaining / 1000)} seconds remaining`}>
          {(remaining / 1000).toFixed(1)}s
        </strong>
      </div>
      <div
        className="timer-track"
        role="progressbar"
        aria-label="Time remaining"
        aria-valuemin={0}
        aria-valuemax={6}
        aria-valuenow={Math.ceil(remaining / 1000)}
      >
        <div
          style={{
            width: `${Math.min(100, (remaining / ROUND_TIME_MS) * 100)}%`,
          }}
        />
      </div>
    </div>
  );
};
