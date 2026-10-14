import React from 'react';
import { useAuth } from '../context/AuthContext';
import { usePractice } from '../context/PracticeContext';
import { useContests } from '../context/ContestContext';
import { Flame, Calendar, Clock, Trophy, ArrowRight, CheckCircle2, RotateCcw, ExternalLink, Zap , Activity } from 'lucide-react';

export const HomeView: React.FC<{ onNavigate: (tab: string) => void }> = ({ onNavigate }) => {
  const { userProfile } = useAuth();
  const { streaks, startTimer } = usePractice();
  const { nextUpcomingContest } = useContests();

  const isTodayComplete = streaks.isTodayQualifying === 1;
  const isInactive = streaks.daysSinceLastPractice > 1 && streaks.daysSinceLastPractice < 900;

  // Format countdown for next contest
  const formatTimeUntil = (isoDate: string) => {
    const diffMs = new Date(isoDate).getTime() - Date.now();
    if (diffMs <= 0) return 'Ongoing now';
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const days = Math.floor(hours / 24);
    if (days > 0) return `in ${days}d ${hours % 24}h`;
    const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    return `in ${hours}h ${mins}m`;
  };

  const startRestartTask = () => {
    startTimer(5);
    onNavigate('practice');
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Friendly return message after missed days (No guilt, 5-minute restart task) */}
      {isInactive && (
        <div className="rounded-2xl border border-indigo-500/20 bg-gradient-to-r from-indigo-950/40 via-slate-900 to-indigo-950/20 p-5 text-slate-100 shadow-sm animate-in fade-in slide-in-from-top-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="flex h-2 w-2 rounded-full bg-indigo-400"></span>
                <span className="text-xs font-semibold uppercase tracking-wider text-indigo-400">Welcome back</span>
              </div>
              <h3 className="text-base font-bold text-white">Every coder takes breaks. Ready for a quick restart?</h3>
              <p className="text-xs text-slate-400 max-w-xl">
                Streaks reset, but your problem-solving memory remains. Ease back into rhythm with a zero-pressure 5-minute warm-up today.
              </p>
            </div>
            <button
              onClick={startRestartTask}
              className="shrink-0 flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white shadow-md transition active:scale-95"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>5-min Restart Task</span>
            </button>
          </div>
        </div>
      )}

      {/* Hero: Today's Status & Quick Practice Action */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-800 bg-gradient-to-b from-slate-850 via-slate-900 to-slate-900 p-6 sm:p-8 shadow-xl">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                isTodayComplete
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
              }`}>
                {isTodayComplete ? (
                  <>
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    Today's practice qualified!
                  </>
                ) : (
                  <>
                    <Clock className="w-3 h-3 text-amber-400" />
                    {streaks.todayMinutes >= 5 ? 'Save 1 log to qualify' : `${Math.max(0, 5 - streaks.todayMinutes)}m active practice needed`}
                  </>
                )}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {isTodayComplete ? "Great momentum today!" : "Build your streak today."}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 max-w-lg">
              {isTodayComplete
                ? `You've recorded ${streaks.todayMinutes} active minutes and ${streaks.todayLogsCount} log${streaks.todayLogsCount === 1 ? '' : 's'} today. You can keep going or rest.`
                : "Qualifying rule: minimum 5 total active minutes and 1 saved log. Problems do not need to be solved to count."}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 shrink-0">
            <button
              onClick={() => onNavigate('practice')}
              className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-emerald-950/50 transition active:scale-95"
            >
              <Zap className="w-4 h-4 fill-current" />
              <span>Start Practice</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Ambient subtle backdrop lighting */}
        <div className="pointer-events-none absolute -right-20 -bottom-20 h-64 w-64 rounded-full bg-emerald-500/5 blur-3xl" />
        <div className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-indigo-500/5 blur-3xl" />
      </div>

      {/* Grid: Streaks & Weekly Target */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Daily Streak Card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Daily Streak</span>
            <Flame className="w-4 h-4 text-amber-400 fill-amber-400/20" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white tracking-tight">{streaks.currentDailyStreak}</span>
            <span className="text-xs text-slate-400">days</span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-800/60">
            <span>Historical Best</span>
            <span className="font-semibold text-slate-400">{streaks.bestDailyStreak} days</span>
          </div>
        </div>

        {/* Weekly Streak Card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Weekly Streak</span>
            <Calendar className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white tracking-tight">{streaks.currentWeeklyStreak}</span>
            <span className="text-xs text-slate-400">weeks</span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-800/60">
            <span>Historical Best</span>
            <span className="font-semibold text-slate-400">{streaks.bestWeeklyStreak} weeks</span>
          </div>
        </div>

        {/* Weekly Target Progress */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Weekly Target</span>
            <span className="text-emerald-400 font-semibold">{streaks.qualifyingDaysThisWeek}/{streaks.weeklyTarget}</span>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-white tracking-tight">
                {streaks.qualifyingDaysThisWeek} of {streaks.weeklyTarget}
              </span>
              <span className="text-xs text-slate-400">days</span>
            </div>
            {/* Progress bar */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-emerald-500 transition-all duration-500 rounded-full"
                style={{ width: `${Math.min(100, (streaks.qualifyingDaysThisWeek / Math.max(1, streaks.weeklyTarget)) * 100)}%` }}
              />
            </div>
          </div>
          <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-800/60 flex justify-between">
            <span>Monday–Sunday week</span>
            <span>{Math.max(0, streaks.weeklyTarget - streaks.qualifyingDaysThisWeek)} days left</span>
          </div>
        </div>

        {/* Weekly Metrics */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>This Week Activity</span>
            <Clock className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="space-y-1">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-slate-400">Active Time</span>
              <span className="text-lg font-bold text-white">{streaks.thisWeekMinutes} mins</span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-slate-400">Solves Logged</span>
              <span className="text-lg font-bold text-emerald-400">{streaks.thisWeekSolves} solved</span>
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-800/60">
            <span>Unique problems solved</span>
            <button
              onClick={() => onNavigate('solves')}
              className="text-cyan-400 hover:text-cyan-300 font-semibold"
            >
              Solves &rarr;
            </button>
          </div>
        </div>
      </div>

      {/* Upcoming Contest Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-white">Next Tracked Contest</h2>
          </div>
          <button
            onClick={() => onNavigate('contests')}
            className="text-xs text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-1"
          >
            <span>View all contests</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {nextUpcomingContest ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-850 p-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-300 border border-slate-700">
                  {nextUpcomingContest.platform}
                </span>
                {nextUpcomingContest.division && (
                  <span className="rounded-md bg-indigo-500/10 px-2 py-0.5 text-[11px] font-semibold text-indigo-300 border border-indigo-500/20">
                    {nextUpcomingContest.division}
                  </span>
                )}
                <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold border ${
                  nextUpcomingContest.registrationStatus === 'registered'
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}>
                  {nextUpcomingContest.registrationStatus === 'registered' ? 'Marked Registered' : 'Not Registered'}
                </span>
              </div>
              <h3 className="text-base font-bold text-white pt-1">{nextUpcomingContest.name}</h3>
              <p className="text-xs text-slate-400">
                {new Date(nextUpcomingContest.startTime).toLocaleString(undefined, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                  timeZoneName: 'short'
                })}
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right">
                <span className="block text-xs font-semibold text-amber-400">
                  {formatTimeUntil(nextUpcomingContest.startTime)}
                </span>
                <span className="text-[11px] text-slate-500">Duration: {nextUpcomingContest.durationMinutes}m</span>
              </div>
              {nextUpcomingContest.url && (
                <a
                  href={nextUpcomingContest.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-300 hover:text-white hover:bg-slate-700 transition"
                  title="Open contest page"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-800/80 bg-slate-850/50 p-6 text-center text-xs text-slate-400">
            <p>No upcoming contests currently saved.</p>
            <button
              onClick={() => onNavigate('contests')}
              className="mt-2 text-emerald-400 hover:underline font-medium"
            >
              Browse public rounds or add your custom contest &rarr;
            </button>
          </div>
        )}
      </div>

      {/* Suggested 5-minute task */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400 uppercase tracking-wider">
          <Activity className="w-3.5 h-3.5 text-emerald-400" />
          <span>Suggested micro-task for today</span>
        </div>
        <p className="text-sm text-slate-200">
          Pick 1 problem you previously failed or found difficult. Read only the first 2 sentences of the editorial or hint, then write 5 minutes of code.
        </p>
        <p className="text-[11px] text-slate-500">
          Tip: You don't need a green verdict for the session to qualify. Active thinking is what cements algorithmic intuition.
        </p>
      </div>
    </div>
  );
};
