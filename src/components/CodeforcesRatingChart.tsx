import React, { useState, useMemo } from 'react';
import { CodeforcesRatingChange } from '../types';
import { Trophy, TrendingUp, TrendingDown, Calendar, ZoomIn } from 'lucide-react';

interface CodeforcesRatingChartProps {
  primaryRatingHistory: CodeforcesRatingChange[];
  primaryHandle: string;
  secondaryRatingHistory?: CodeforcesRatingChange[];
  secondaryHandle?: string;
  height?: number;
}

interface RankBand {
  min: number;
  max: number;
  name: string;
  color: string;
  bgDark: string;
}

const RANK_BANDS: RankBand[] = [
  { min: 0, max: 1199, name: 'Newbie', color: '#94a3b8', bgDark: 'rgba(148, 163, 184, 0.07)' },
  { min: 1200, max: 1399, name: 'Pupil', color: '#22c55e', bgDark: 'rgba(34, 197, 94, 0.08)' },
  { min: 1400, max: 1599, name: 'Specialist', color: '#06b6d4', bgDark: 'rgba(6, 182, 212, 0.08)' },
  { min: 1600, max: 1899, name: 'Expert', color: '#3b82f6', bgDark: 'rgba(59, 130, 246, 0.08)' },
  { min: 1900, max: 2199, name: 'Candidate Master', color: '#a855f7', bgDark: 'rgba(168, 85, 247, 0.08)' },
  { min: 2200, max: 2299, name: 'Master', color: '#f59e0b', bgDark: 'rgba(245, 158, 11, 0.08)' },
  { min: 2300, max: 2399, name: 'International Master', color: '#f97316', bgDark: 'rgba(249, 115, 22, 0.08)' },
  { min: 2400, max: 2599, name: 'Grandmaster', color: '#ef4444', bgDark: 'rgba(239, 68, 68, 0.08)' },
  { min: 2600, max: 2999, name: 'International Grandmaster', color: '#dc2626', bgDark: 'rgba(220, 38, 38, 0.08)' },
  { min: 3000, max: 4000, name: 'Legendary Grandmaster', color: '#b91c1c', bgDark: 'rgba(185, 28, 28, 0.08)' }
];

export const CodeforcesRatingChart: React.FC<CodeforcesRatingChartProps> = ({
  primaryRatingHistory,
  primaryHandle,
  secondaryRatingHistory,
  secondaryHandle,
  height = 320
}) => {
  const [rangeFilter, setRangeFilter] = useState<'all' | '1y' | '6m' | '3m'>('all');
  const [hoveredPoint, setHoveredPoint] = useState<{
    point: CodeforcesRatingChange;
    isPrimary: boolean;
    x: number;
    y: number;
  } | null>(null);

  // Filter rating histories by range
  const filterByRange = (history: CodeforcesRatingChange[]) => {
    if (!history || history.length === 0) return [];
    if (rangeFilter === 'all') return history;

    const nowSec = Math.floor(Date.now() / 1000);
    const months = rangeFilter === '1y' ? 12 : rangeFilter === '6m' ? 6 : 3;
    const cutoffSec = nowSec - months * 30 * 24 * 3600;

    return history.filter(h => h.ratingUpdateTimeSeconds >= cutoffSec);
  };

  const filteredPrimary = useMemo(() => filterByRange(primaryRatingHistory), [primaryRatingHistory, rangeFilter]);
  const filteredSecondary = useMemo(() => secondaryRatingHistory ? filterByRange(secondaryRatingHistory) : [], [secondaryRatingHistory, rangeFilter]);

  const allPoints = useMemo(() => [...filteredPrimary, ...filteredSecondary], [filteredPrimary, filteredSecondary]);

  if (!primaryRatingHistory || primaryRatingHistory.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 rounded-2xl border border-slate-800 bg-slate-900/50 text-center space-y-2">
        <Trophy className="w-8 h-8 text-slate-600" />
        <h4 className="text-sm font-semibold text-slate-300">Unrated / No Rated Contests</h4>
        <p className="text-xs text-slate-500 max-w-sm">
          No official contest history found for Codeforces handle &ldquo;{primaryHandle}&rdquo;. Participate in a rated Div. 2/3/4 round to establish your rating curve.
        </p>
      </div>
    );
  }

  // Chart dimensions
  const svgWidth = 800;
  const svgHeight = height;
  const padding = { top: 25, right: 30, bottom: 40, left: 55 };
  const graphWidth = svgWidth - padding.left - padding.right;
  const graphHeight = svgHeight - padding.top - padding.bottom;

  // Rating bounds (min and max)
  const ratings = allPoints.map(p => p.newRating);
  const minRatingRaw = Math.min(...ratings, 1200);
  const maxRatingRaw = Math.max(...ratings, 1600);

  const minRating = Math.max(0, Math.floor((minRatingRaw - 80) / 100) * 100);
  const maxRating = Math.ceil((maxRatingRaw + 80) / 100) * 100;

  // Time bounds
  const timestamps = allPoints.map(p => p.ratingUpdateTimeSeconds);
  const minTime = Math.min(...timestamps);
  const maxTime = Math.max(...timestamps, minTime + 3600);

  const getX = (timeSec: number) => {
    if (maxTime === minTime) return padding.left + graphWidth / 2;
    return padding.left + ((timeSec - minTime) / (maxTime - minTime)) * graphWidth;
  };

  const getY = (ratingVal: number) => {
    return padding.top + graphHeight - ((ratingVal - minRating) / (maxRating - minRating)) * graphHeight;
  };

  // Build SVG path string for smooth curve or stepped lines
  const buildPath = (history: CodeforcesRatingChange[]) => {
    if (history.length === 0) return '';
    return history.map((item, idx) => {
      const x = getX(item.ratingUpdateTimeSeconds);
      const y = getY(item.newRating);
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    }).join(' ');
  };

  const primaryPath = buildPath(filteredPrimary);
  const secondaryPath = buildPath(filteredSecondary);

  // Time ticks
  const timeTicks = useMemo(() => {
    const ticks: { timeSec: number; label: string }[] = [];
    const count = 5;
    for (let i = 0; i <= count; i++) {
      const t = minTime + (i / count) * (maxTime - minTime);
      const d = new Date(t * 1000);
      const label = d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
      ticks.push({ timeSec: t, label });
    }
    return ticks;
  }, [minTime, maxTime]);

  return (
    <div className="space-y-3">
      {/* Header controls: Range selector & legend */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-300">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400"></span>
            <span className="font-semibold">{primaryHandle}</span>
          </div>

          {secondaryHandle && (
            <div className="flex items-center gap-1.5 text-xs text-indigo-400 ml-2">
              <span className="h-2.5 w-2.5 rounded-full bg-indigo-400"></span>
              <span className="font-semibold">{secondaryHandle}</span>
            </div>
          )}
        </div>

        {/* Range Filters */}
        <div className="flex items-center gap-1 rounded-xl bg-slate-800 p-1 border border-slate-700/80">
          {(['all', '1y', '6m', '3m'] as const).map(rf => (
            <button
              key={rf}
              onClick={() => setRangeFilter(rf)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold uppercase transition ${
                rangeFilter === rf
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {rf}
            </button>
          ))}
        </div>
      </div>

      {/* SVG Canvas Container */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 p-2 sm:p-4">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto overflow-visible select-none"
        >
          {/* Background Rank Color Bands */}
          {RANK_BANDS.map(band => {
            if (band.max < minRating || band.min > maxRating) return null;
            const topRating = Math.min(band.max, maxRating);
            const bottomRating = Math.max(band.min, minRating);
            const yTop = getY(topRating);
            const yBottom = getY(bottomRating);
            const h = yBottom - yTop;

            if (h <= 0) return null;

            return (
              <g key={band.name}>
                <rect
                  x={padding.left}
                  y={yTop}
                  width={graphWidth}
                  height={h}
                  fill={band.bgDark}
                />
                <text
                  x={padding.left + 8}
                  y={yTop + 14}
                  fill={band.color}
                  fontSize="10"
                  fontWeight="600"
                  opacity="0.6"
                >
                  {band.name} ({band.min})
                </text>
              </g>
            );
          })}

          {/* Horizontal Grid lines */}
          {RANK_BANDS.map(b => {
            if (b.min < minRating || b.min > maxRating) return null;
            const y = getY(b.min);
            return (
              <g key={`line-${b.min}`}>
                <line
                  x1={padding.left}
                  y1={y}
                  x2={padding.left + graphWidth}
                  y2={y}
                  stroke="#334155"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <text
                  x={padding.left - 8}
                  y={y + 3}
                  textAnchor="end"
                  fill="#94a3b8"
                  fontSize="10"
                  fontWeight="bold"
                >
                  {b.min}
                </text>
              </g>
            );
          })}

          {/* Time axis ticks */}
          {timeTicks.map((t, idx) => {
            const x = getX(t.timeSec);
            return (
              <g key={idx}>
                <line
                  x1={x}
                  y1={padding.top + graphHeight}
                  x2={x}
                  y2={padding.top + graphHeight + 5}
                  stroke="#475569"
                  strokeWidth="1"
                />
                <text
                  x={x}
                  y={padding.top + graphHeight + 18}
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="10"
                >
                  {t.label}
                </text>
              </g>
            );
          })}

          {/* Secondary User Line (if comparing) */}
          {secondaryPath && (
            <path
              d={secondaryPath}
              fill="none"
              stroke="#818cf8"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.85"
            />
          )}

          {/* Primary User Line */}
          {primaryPath && (
            <path
              d={primaryPath}
              fill="none"
              stroke="#10b981"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Secondary User Interactive Dots */}
          {filteredSecondary.map((p, idx) => {
            const cx = getX(p.ratingUpdateTimeSeconds);
            const cy = getY(p.newRating);
            return (
              <circle
                key={`sec-${idx}`}
                cx={cx}
                cy={cy}
                r="4.5"
                fill="#818cf8"
                stroke="#0f172a"
                strokeWidth="1.5"
                className="cursor-pointer hover:scale-150 transition"
                onMouseEnter={() => setHoveredPoint({ point: p, isPrimary: false, x: cx, y: cy })}
                onMouseLeave={() => setHoveredPoint(null)}
              />
            );
          })}

          {/* Primary User Interactive Dots */}
          {filteredPrimary.map((p, idx) => {
            const cx = getX(p.ratingUpdateTimeSeconds);
            const cy = getY(p.newRating);
            return (
              <circle
                key={`prim-${idx}`}
                cx={cx}
                cy={cy}
                r="5"
                fill="#10b981"
                stroke="#0f172a"
                strokeWidth="1.5"
                className="cursor-pointer hover:scale-150 transition"
                onMouseEnter={() => setHoveredPoint({ point: p, isPrimary: true, x: cx, y: cy })}
                onMouseLeave={() => setHoveredPoint(null)}
              />
            );
          })}
        </svg>

        {/* Hover Tooltip */}
        {hoveredPoint && (
          <div
            className="pointer-events-none absolute z-20 rounded-xl border border-slate-700 bg-slate-900/95 p-3 text-xs text-white shadow-xl backdrop-blur-md space-y-1"
            style={{
              left: `${Math.min(Math.max(10, (hoveredPoint.x / svgWidth) * 100), 75)}%`,
              top: `${Math.max(10, (hoveredPoint.y / svgHeight) * 100 - 30)}%`
            }}
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1">
              <span className="font-bold text-slate-200">
                {hoveredPoint.isPrimary ? primaryHandle : secondaryHandle}
              </span>
              <span className="text-[10px] text-slate-400">
                {new Date(hoveredPoint.point.ratingUpdateTimeSeconds * 1000).toLocaleDateString()}
              </span>
            </div>

            <p className="font-semibold text-white leading-tight max-w-[220px]">
              {hoveredPoint.point.contestName}
            </p>

            <div className="flex items-center justify-between gap-3 pt-1 text-[11px]">
              <span className="text-slate-400">Rank: #{hoveredPoint.point.rank}</span>
              <div className="flex items-center gap-1">
                <span className="text-slate-400">{hoveredPoint.point.oldRating} &rarr;</span>
                <span className="font-bold text-emerald-400">{hoveredPoint.point.newRating}</span>
                <span className={`font-semibold ${
                  hoveredPoint.point.newRating >= hoveredPoint.point.oldRating ? 'text-emerald-400' : 'text-rose-400'
                }`}>
                  ({hoveredPoint.point.newRating - hoveredPoint.point.oldRating >= 0 ? '+' : ''}
                  {hoveredPoint.point.newRating - hoveredPoint.point.oldRating})
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
