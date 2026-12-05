import { useEffect, useRef } from 'react';
import {
  CENTER,
  clip,
  movingOffset,
  polygon,
  type Cut,
  type Round,
} from '../shared/engine';

type Props = {
  round: Round;
  result: Cut | null;
  onOffset: (offset: number) => void;
  preview?: boolean;
  startAt?: number | undefined;
  running?: boolean;
};

export const Sweep = ({
  round,
  result,
  onOffset,
  preview = false,
  startAt,
  running = true,
}: Props) => {
  const line = useRef<SVGGElement>(null);
  const nx = Math.cos(round.angle);
  const ny = Math.sin(round.angle);
  useEffect(() => {
    if (result || !running) return;
    let id = 0;
    let start: number | undefined;
    const frame = (time: number) => {
      start ??= startAt ?? time;
      const offset = movingOffset(round, Math.max(0, time - start));
      line.current?.setAttribute(
        'transform',
        `translate(${CENTER.x + nx * offset} ${CENTER.y + ny * offset}) rotate(${(round.angle * 180) / Math.PI})`
      );
      onOffset(offset);
      id = requestAnimationFrame(frame);
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [round, result, onOffset, nx, ny, startAt, running]);
  const initial = movingOffset(round, 0);
  return (
    <svg
      className={`arena ${preview ? 'arena-preview' : ''}`}
      viewBox="0 0 360 250"
      role="img"
      aria-label={`${round.name} with ${result ? 'completed cut' : 'moving cutting line'}`}
    >
      <defs>
        <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.9" fill="#8f9ab5" opacity=".17" />
        </pattern>
        <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow
            dx="0"
            dy="7"
            stdDeviation="7"
            floodColor="#000"
            floodOpacity=".25"
          />
        </filter>
      </defs>
      <rect x="0" y="0" width="360" height="250" rx="18" fill="#151c30" />
      <rect x="0" y="0" width="360" height="250" rx="18" fill="url(#grid)" />
      <path
        d="M15 29 V15 H29 M331 15 H345 V29 M345 221 V235 H331 M29 235 H15 V221"
        fill="none"
        stroke="#67728c"
        strokeWidth="1.5"
        opacity=".55"
      />
      {result && !result.timedOut ? (
        <>
          <g
            className="split-half"
            style={{ transform: `translate(${-nx * 10}px, ${-ny * 10}px)` }}
          >
            <polygon
              points={polygon(
                clip(round.points, round.angle, result.offset, 1)
              )}
              fill="#a1f0cb"
              stroke="#ccffe4"
              strokeWidth="1.5"
            />
          </g>
          <g
            className="split-half"
            style={{ transform: `translate(${nx * 10}px, ${ny * 10}px)` }}
          >
            <polygon
              points={polygon(
                clip(round.points, round.angle, result.offset, -1)
              )}
              fill={round.color}
              stroke="#ffffff"
              strokeOpacity=".4"
              strokeWidth="1.5"
            />
          </g>
        </>
      ) : (
        <>
          <polygon
            points={polygon(round.points)}
            fill={round.color}
            stroke="#fff"
            strokeOpacity=".4"
            strokeWidth="1.3"
            filter="url(#shadow)"
          />
          {!result && running && (
            <g
              ref={line}
              transform={`translate(${CENTER.x + nx * initial} ${CENTER.y + ny * initial}) rotate(${(round.angle * 180) / Math.PI})`}
            >
              <line
                x1="0"
                y1="-205"
                x2="0"
                y2="205"
                stroke="#0d1724"
                opacity=".75"
                strokeWidth="5"
              />
              <line
                x1="0"
                y1="-205"
                x2="0"
                y2="205"
                stroke="#fff"
                strokeWidth="2.7"
                strokeDasharray="7 5"
              />
            </g>
          )}
          {result?.timedOut && (
            <text
              x="180"
              y="125"
              textAnchor="middle"
              fill="#fff"
              fontSize="24"
              fontWeight="900"
              stroke="#151c30"
              strokeWidth="5"
              paintOrder="stroke"
            >
              TIME’S UP!
            </text>
          )}
        </>
      )}
    </svg>
  );
};
