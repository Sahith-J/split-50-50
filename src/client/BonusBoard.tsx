import { useEffect, useRef } from 'react';
import {
  CENTER,
  movingOffset,
  polygon,
  clip,
  type Round,
} from '../shared/engine';
import {
  bonusPolygons,
  type BonusRound,
  type BonusResult,
} from '../shared/bonus';

import { PIECE_COLORS } from './bonus-colors';
const transform = (line: Round, offset: number) =>
  `translate(${CENTER.x + Math.cos(line.angle) * offset} ${CENTER.y + Math.sin(line.angle) * offset}) rotate(${(line.angle * 180) / Math.PI})`;
type Props = {
  round: BonusRound;
  first: number | null;
  result: BonusResult | null;
  running: boolean;
  startAt: number | undefined;
  onOffset: (offset: number) => void;
};
export const BonusBoard = ({
  round,
  first,
  result,
  running,
  startAt,
  onOffset,
}: Props) => {
  const lineRef = useRef<SVGGElement>(null);
  const active = round.lines[first === null ? 0 : 1];
  useEffect(() => {
    if (!running || result) return;
    let id = 0;
    let start: number | undefined;
    const frame = (time: number) => {
      start ??= startAt ?? time;
      const offset = movingOffset(active, Math.max(0, time - start));
      lineRef.current?.setAttribute('transform', transform(active, offset));
      onOffset(offset);
      id = requestAnimationFrame(frame);
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [active, running, result, startAt, onOffset]);
  const complete = result?.cut;
  return (
    <svg
      className="arena bonus-arena"
      viewBox="0 0 360 250"
      role="img"
      aria-label={`${round.name}, ${result ? 'completed bonus shape' : first === null ? 'first moving line' : 'second moving line'}`}
    >
      <defs>
        <pattern
          id="bonus-grid"
          width="20"
          height="20"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="1" cy="1" r=".9" fill="#bba8ff" opacity=".21" />
        </pattern>
      </defs>
      <rect width="360" height="250" rx="18" fill="#1d1933" />
      <rect width="360" height="250" rx="18" fill="url(#bonus-grid)" />
      {complete ? (
        bonusPolygons(round, complete).map((points, i) => {
          const a = i < 2 ? -1 : 1,
            b = i % 2 === 0 ? -1 : 1;
          const dx =
            5 *
            (a * Math.cos(round.lines[0].angle) +
              b * Math.cos(round.lines[1].angle));
          const dy =
            5 *
            (a * Math.sin(round.lines[0].angle) +
              b * Math.sin(round.lines[1].angle));
          return (
            <g
              key={i}
              className="split-half"
              style={{ transform: `translate(${dx}px,${dy}px)` }}
            >
              <polygon
                points={polygon(points)}
                fill={PIECE_COLORS[i]}
                stroke="#fff"
                strokeOpacity=".5"
                strokeWidth="1.2"
              />
            </g>
          );
        })
      ) : (
        <>
          {first !== null ? (
            <>
              <polygon
                points={polygon(
                  clip(round.points, round.lines[0].angle, first, 1)
                )}
                fill="#bba8ff"
              />
              <polygon
                points={polygon(
                  clip(round.points, round.lines[0].angle, first, -1)
                )}
                fill="#e8adff"
              />
            </>
          ) : (
            <polygon
              points={polygon(round.points)}
              fill="#e8adff"
              stroke="#fff"
              strokeOpacity=".6"
              strokeWidth="1.3"
            />
          )}
          {first !== null && !result && (
            <g transform={transform(round.lines[0], first)}>
              <line
                y1="-225"
                y2="225"
                stroke="#bba8ff"
                strokeWidth="5"
                opacity=".9"
              />
              <line
                y1="-225"
                y2="225"
                stroke="#35255a"
                strokeWidth="2.5"
                strokeDasharray="4 5"
              />
            </g>
          )}
          {running && !result && (
            <g
              ref={lineRef}
              transform={transform(active, movingOffset(active, 0))}
            >
              <line y1="-225" y2="225" stroke="#0d1024" strokeWidth="6" />
              <line
                y1="-225"
                y2="225"
                stroke={first === null ? '#fff' : '#a1f0cb'}
                strokeWidth="3"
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
              stroke="#1d1933"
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
