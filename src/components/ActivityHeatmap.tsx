import React, { useMemo, useState } from 'react';
import { Calendar, Flame, Activity } from 'lucide-react';
import {
  formatDateInTimezone,
  getTodayInTimezone,
  getRelativeDateInTimezone,
  parseDatePartsInTimezone
} from '../lib/timezoneDates';

export type HeatmapMode = 'cf_submissions' | 'cf_unique_solves' | 'cp_pulse_practice';

interface ActivityHeatmapProps {
  submissionCountsByDate?: Record<string, number>;
  uniqueSolveCountsByDate?: Record<string, number>;
  practiceQualifyingDates?: Set<string>;
  cpPulseDayMinutes?: Record<string, number>;
  activeMode?: HeatmapMode;
  onModeChange?: (mode: HeatmapMode) => void;
  timezone?: string;
  showModeSelector?: boolean;
  // Aliases for compatibility
  cfSubmissionCounts?: Record<string, number>;
  cfUniqueSolveCounts?: Record<string, number>;
  uniqueSolvesCountsByDate?: Record<string, number>;
  cpPulseQualifyingDates?: Set<string>;
  qualifyingDatesSet?: Set<string>;
  mode?: any;
}

export const ActivityHeatmap: React.FC<ActivityHeatmapProps> = ({
  submissionCountsByDate,
  uniqueSolveCountsByDate,
  practiceQualifyingDates,
  cpPulseDayMinutes = {},
  activeMode: controlledMode,
  onModeChange,
  timezone = 'Asia/Dhaka',
  showModeSelector = true,
  cfSubmissionCounts,
  cfUniqueSolveCounts,
  uniqueSolvesCountsByDate,
  cpPulseQualifyingDates,
  qualifyingDatesSet
}) => {
  const effectiveSubmissionCounts = submissionCountsByDate || cfSubmissionCounts || {};
  const effectiveUniqueSolveCounts = uniqueSolveCountsByDate || uniqueSolvesCountsByDate || cfUniqueSolveCounts || {};
  const effectiveQualifyingDates = practiceQualifyingDates || cpPulseQualifyingDates || qualifyingDatesSet || new Set<string>();
  const [internalMode, setInternalMode] = useState<HeatmapMode>('cf_unique_solves');
  const [hoveredDay, setHoveredDay] = useState<{
    dateStr: string;
    count: number;
    minutes?: number;
    x: number;
    y: number;
  } | null>(null);

  const activeMode = controlledMode || internalMode;
  const handleModeSelect = (mode: HeatmapMode) => {
    if (onModeChange) onModeChange(mode);
    else setInternalMode(mode);
  };


  const { weeks, monthLabels, totalCount, longestStreak } = useMemo(() => {
    const todayStr = getTodayInTimezone(timezone);
    const startDateStr = getRelativeDateInTimezone(-364, timezone);

    const parts = parseDatePartsInTimezone(new Date(startDateStr).getTime(), timezone);
    const startObj = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
    const dayOfWeek = (startObj.getUTCDay() + 6) % 7; // 0 = Mon, 6 = Sun

    const gridStartDateObj = new Date(startObj);
    gridStartDateObj.setUTCDate(gridStartDateObj.getUTCDate() - dayOfWeek);

    const weeksList: { days: { dateStr: string; count: number; minutes?: number; inRange: boolean }[] }[] = [];
    let currentWeek: { dateStr: string; count: number; minutes?: number; inRange: boolean }[] = [];
    const monthHeaders: { label: string; weekIndex: number }[] = [];

    let total = 0;
    const activeDatesList: string[] = [];
    let lastMonth = -1;

    for (let dayOffset = 0; dayOffset < 378; dayOffset++) {
      const d = new Date(gridStartDateObj);
      d.setUTCDate(d.getUTCDate() + dayOffset);
      const isoStr = d.toISOString().slice(0, 10);

      const inRange = isoStr >= startDateStr && isoStr <= todayStr;
      let count = 0;
      let minutes: number | undefined = undefined;

      if (inRange) {
        if (activeMode === 'cf_submissions') {
          count = effectiveSubmissionCounts[isoStr] || 0;
        } else if (activeMode === 'cf_unique_solves') {
          count = effectiveUniqueSolveCounts[isoStr] || 0;
        } else if (activeMode === 'cp_pulse_practice') {
          count = effectiveQualifyingDates.has(isoStr) ? 1 : 0;
          minutes = cpPulseDayMinutes[isoStr] || 0;
        }
        total += count;
        if (count > 0) activeDatesList.push(isoStr);
      }

      const mIdx = d.getUTCMonth();
      if (currentWeek.length === 0 && mIdx !== lastMonth && inRange) {
        lastMonth = mIdx;
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        monthHeaders.push({ label: monthNames[mIdx], weekIndex: weeksList.length });
      }

      currentWeek.push({ dateStr: isoStr, count, minutes, inRange });
      if (currentWeek.length === 7) {
        weeksList.push({ days: currentWeek });
        currentWeek = [];
      }
    }

    let maxStreak = 0;
    if (activeDatesList.length > 0) {
      let curStreak = 1;
      maxStreak = 1;
      for (let i = 1; i < activeDatesList.length; i++) {
        const prev = new Date(activeDatesList[i - 1]).getTime();
        const curr = new Date(activeDatesList[i]).getTime();
        const diffDays = Math.round((curr - prev) / (1000 * 3600 * 24));
        if (diffDays === 1) {
          curStreak++;
        } else if (diffDays > 1) {
          curStreak = 1;
        }
      }
      if (curStreak > maxStreak) maxStreak = curStreak;
    }

    return {
      weeks: weeksList,
      monthLabels: monthHeaders,
      totalCount: total,
      longestStreak: maxStreak
    };
  }, [
    effectiveSubmissionCounts,
    effectiveUniqueSolveCounts,
    effectiveQualifyingDates,
    cpPulseDayMinutes,
    activeMode,
    timezone
  ]);

  const getColorClass = (count: number, inRange: boolean) => {
    if (!inRange || count === 0) return 'bg-slate-800/60 border border-slate-700/40';
    if (activeMode === 'cp_pulse_practice') {
      return 'bg-emerald-500 border border-emerald-400 shadow-xs shadow-emerald-500/20';
    }
    if (count === 1) return 'bg-emerald-950 border border-emerald-800 text-emerald-300';
    if (count <= 3) return 'bg-emerald-700 border border-emerald-600 text-emerald-100';
    if (count <= 6) return 'bg-emerald-500 border border-emerald-400 text-slate-900';
    return 'bg-emerald-400 border border-emerald-300 text-slate-900 shadow-xs shadow-emerald-400/30';
  };

  const getAriaLabel = (day: { dateStr: string; count: number; minutes?: number; inRange: boolean }) => {
    if (!day.inRange) return `${day.dateStr}: outside tracked 12-month window`;
    if (activeMode === 'cp_pulse_practice') {
      return `${day.dateStr}: ${day.count > 0 ? `Qualified habit day (${day.minutes || 0} minutes)` : 'No qualifying practice'}`;
    }
    if (activeMode === 'cf_unique_solves') {
      return `${day.dateStr}: ${day.count} unique solve${day.count === 1 ? '' : 's'}`;
    }
    return `${day.dateStr}: ${day.count} Codeforces submission${day.count === 1 ? '' : 's'}`;
  };

  return (
    <div className="space-y-4 rounded-3xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5">
      {/* Top Header / Mode Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-white tracking-tight">12-Month Activity Heatmap</h3>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Explicit Timezone: <span className="text-slate-300 font-semibold">{timezone}</span>
          </p>
        </div>
        {showModeSelector && (
          <div className="flex items-center gap-1 rounded-xl bg-slate-850 p-1 border border-slate-800 self-start sm:self-auto flex-wrap" role="tablist" aria-label="Heatmap data modes">
            <button
              role="tab"
              aria-selected={activeMode === 'cf_submissions'}
              onClick={() => handleModeSelect('cf_submissions')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition focus:outline-none focus:ring-1 focus:ring-emerald-400 ${
                activeMode === 'cf_submissions'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              CF Submissions
            </button>
            <button
              role="tab"
              aria-selected={activeMode === 'cf_unique_solves'}
              onClick={() => handleModeSelect('cf_unique_solves')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition focus:outline-none focus:ring-1 focus:ring-emerald-400 ${
                activeMode === 'cf_unique_solves'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Unique Solves (1st Date)
            </button>
            <button
              role="tab"
              aria-selected={activeMode === 'cp_pulse_practice'}
              onClick={() => handleModeSelect('cp_pulse_practice')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition focus:outline-none focus:ring-1 focus:ring-emerald-400 ${
                activeMode === 'cp_pulse_practice'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              CP Pulse Practice Days
            </button>
          </div>
        )}
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-800 bg-slate-850/60 p-3">
          <span className="text-[11px] text-slate-400 block">
            {activeMode === 'cf_submissions'
              ? 'Past 12M Submissions'
              : activeMode === 'cf_unique_solves'
              ? 'Past 12M Unique Solves'
              : 'Past 12M Qualifying Days'}
          </span>
          <span className="text-xl font-extrabold text-white tracking-tight">{totalCount}</span>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-850/60 p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-400 block">Longest Activity Streak</span>
            <Flame className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <span className="text-xl font-extrabold text-amber-400 tracking-tight">{longestStreak} days</span>
        </div>
        <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-800 bg-slate-850/60 p-3 text-[11px] text-slate-400 leading-snug">
          {activeMode === 'cf_unique_solves' ? (
            <span>Problems assigned strictly to their <strong>first accepted date</strong>. Repeated ACs do not inflate streaks.</span>
          ) : activeMode === 'cp_pulse_practice' ? (
            <span>Qualifying rule: <strong>&ge; 5 active minutes</strong> & 1 saved log in user timezone.</span>
          ) : (
            <span>Raw Codeforces submissions. Submissions alone do not satisfy CP Pulse practice streak rule.</span>
          )}
        </div>
      </div>

      {/* Heatmap Grid Container */}
      <div className="relative overflow-x-auto pb-2">
        <div className="min-w-[720px]">
          {/* Month labels */}
          <div className="flex text-[10px] text-slate-400 mb-1.5 h-4 pl-6 relative">
            {monthLabels.map((m, idx) => (
              <span
                key={idx}
                className="absolute font-semibold"
                style={{ left: `${m.weekIndex * 13.5 + 24}px` }}
              >
                {m.label}
              </span>
            ))}
          </div>

          <div className="flex gap-1">
            {/* Day of week labels */}
            <div className="flex flex-col justify-between text-[9px] text-slate-500 pr-1 select-none font-semibold h-[92px]">
              <span>Mon</span>
              <span>Wed</span>
              <span>Fri</span>
              <span>Sun</span>
            </div>

            {/* Weeks columns */}
            <div className="flex gap-1">
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="flex flex-col gap-1">
                  {week.days.map((day, dIdx) => (
                    <button
                      key={dIdx}
                      type="button"
                      aria-label={getAriaLabel(day)}
                      className={`h-2.5 w-2.5 rounded-xs transition-all duration-150 cursor-pointer ${getColorClass(day.count, day.inRange)} hover:scale-150 hover:z-10 focus:outline-none focus:scale-150 focus:z-10 focus:ring-1 focus:ring-emerald-400`}
                      onMouseEnter={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setHoveredDay({
                          dateStr: day.dateStr,
                          count: day.count,
                          minutes: day.minutes,
                          x: rect.left + rect.width / 2,
                          y: rect.top
                        });
                      }}
                      onMouseLeave={() => setHoveredDay(null)}
                      onFocus={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setHoveredDay({
                          dateStr: day.dateStr,
                          count: day.count,
                          minutes: day.minutes,
                          x: rect.left + rect.width / 2,
                          y: rect.top
                        });
                      }}
                      onBlur={() => setHoveredDay(null)}
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setHoveredDay({
                          dateStr: day.dateStr,
                          count: day.count,
                          minutes: day.minutes,
                          x: rect.left + rect.width / 2,
                          y: rect.top
                        });
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Legend */}
        <div className="flex items-center justify-end gap-1.5 text-[10px] text-slate-400 pt-3">
          <span>Less</span>
          <span className="h-2.5 w-2.5 rounded-xs bg-slate-800 border border-slate-700"></span>
          <span className="h-2.5 w-2.5 rounded-xs bg-emerald-950 border border-emerald-800"></span>
          <span className="h-2.5 w-2.5 rounded-xs bg-emerald-700 border border-emerald-600"></span>
          <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500 border border-emerald-400"></span>
          <span className="h-2.5 w-2.5 rounded-xs bg-emerald-400 border border-emerald-300"></span>
          <span>More</span>
        </div>
      </div>

      {/* Floating Tooltip */}
      {hoveredDay && (
        <div
          className="fixed z-50 pointer-events-none rounded-lg border border-slate-700 bg-slate-900/95 px-3 py-1.5 text-xs text-white shadow-xl backdrop-blur-md -translate-x-1/2 -translate-y-full mb-2"
          style={{ left: hoveredDay.x, top: hoveredDay.y - 8 }}
          role="tooltip"
        >
          <div className="font-bold text-slate-200">{hoveredDay.dateStr}</div>
          <div className="text-[11px] text-emerald-400">
            {activeMode === 'cp_pulse_practice' ? (
              hoveredDay.count > 0 ? `Qualified (${hoveredDay.minutes}m practice)` : 'No qualifying practice'
            ) : activeMode === 'cf_unique_solves' ? (
              `${hoveredDay.count} unique problem${hoveredDay.count === 1 ? '' : 's'} solved`
            ) : (
              `${hoveredDay.count} Codeforces submission${hoveredDay.count === 1 ? '' : 's'}`
            )}
          </div>
        </div>
      )}
    </div>
  );
};
