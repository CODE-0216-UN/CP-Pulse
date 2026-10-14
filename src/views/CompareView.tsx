import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useFriends } from '../context/FriendsContext';
import { UserComparisonData } from '../types';
import { CodeforcesRatingChart } from '../components/CodeforcesRatingChart';
import {
  Users, BarChart3, Trophy, Flame, Calendar, School, ExternalLink,
  CheckCircle2, ArrowRight, RefreshCw, AlertCircle, ShieldAlert,
  Search, Check, HelpCircle
, Activity } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';

interface CompareViewProps {
  initialTargetUserId?: string | null;
  onNavigateBack?: () => void;
}

export const CompareView: React.FC<CompareViewProps> = ({
  initialTargetUserId,
  onNavigateBack
}) => {
  const { user, userProfile } = useAuth();
  const { friends } = useFriends();

  const [selectedUser2Id, setSelectedUser2Id] = useState<string>(
    initialTargetUserId || (friends.length > 0 ? friends[0].userId : '')
  );
  const [dateRangePreset, setDateRangePreset] = useState<'all' | '30d' | '90d' | '365d' | 'custom'>('all');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [comparison, setComparison] = useState<UserComparisonData | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [problemTab, setProblemTab] = useState<'common' | 'user1' | 'user2'>('common');

  const getDateBoundaries = (preset: 'all' | '30d' | '90d' | '365d' | 'custom'): { startDate?: string; endDate?: string } => {
    if (preset === 'all') return {};
    if (preset === 'custom') {
      return {
        startDate: customStartDate || undefined,
        endDate: customEndDate || undefined
      };
    }
    const days = preset === '30d' ? 30 : preset === '90d' ? 90 : 365;
    const tz = userProfile?.timezone || 'Asia/Dhaka';
    const end = new Date();
    const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
    const toDateStr = (d: Date) =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(d);
    return {
      startDate: toDateStr(start),
      endDate: toDateStr(end)
    };
  };

  const loadComparison = async (targetId: string, preset = dateRangePreset) => {
    if (!user || !targetId) return;

    setLoading(true);
    setErrorMsg(null);

    try {
      const { startDate, endDate } = getDateBoundaries(preset);
      const idToken = await user.getIdToken();
      const params = new URLSearchParams({
        user1: user.uid,
        user2: targetId,
        timezone: userProfile?.timezone || 'Asia/Dhaka'
      });
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);

      const res = await apiFetch(`/api/users/compare?${params.toString()}`, {
        headers: { Authorization: `Bearer ${idToken}` }
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to generate comparison.');
      }

      setComparison(data.comparison);
    } catch (err: any) {
      setErrorMsg(err.message || 'Comparison failed.');
      setComparison(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedUser2Id) {
      loadComparison(selectedUser2Id, dateRangePreset);
    }
  }, [selectedUser2Id, dateRangePreset]);

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16">
      {/* Top Header & Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-3xl border border-slate-800 bg-slate-900/60 p-5">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-emerald-400" />
            <h1 className="text-xl font-extrabold text-white tracking-tight">Competitive Programmer Comparison</h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Side-by-side Codeforces performance, difficulty distribution, and streak analytics.
          </p>
        </div>

        {/* User 2 Selector */}
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-400 font-semibold whitespace-nowrap">Compare with:</label>
          <select
            value={selectedUser2Id}
            onChange={(e) => setSelectedUser2Id(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-850 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
          >
            <option value="" disabled>Select a friend</option>
            {friends.map((f) => (
              <option key={f.userId} value={f.userId}>
                {f.displayName} (@{f.username})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Date Range Selector for Both Users */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-xs font-bold text-white">Comparison Timeframe</span>
            <span className="text-[11px] text-slate-400">(Identical boundaries applied to both users)</span>
          </div>

          {/* Quick presets */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'all', label: 'All Time' },
              { id: '30d', label: 'Past 30d' },
              { id: '90d', label: 'Past 90d' },
              { id: '365d', label: 'Past 1y' },
              { id: 'custom', label: 'Custom' }
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setDateRangePreset(p.id as any)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  dateRangePreset === p.id
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-750'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Start / End Date inputs */}
        {dateRangePreset === 'custom' && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2 border-t border-slate-800/80">
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-400">Start Date:</label>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-850 px-2.5 py-1 text-xs text-white"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-400">End Date:</label>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-850 px-2.5 py-1 text-xs text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => selectedUser2Id && loadComparison(selectedUser2Id, 'custom')}
              className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1 text-xs font-bold text-white transition active:scale-95"
            >
              Apply Filter
            </button>
          </div>
        )}

        {comparison?.startDate && comparison?.endDate && (
          <p className="text-[11px] text-emerald-400/90 font-mono">
            Showing solves from {comparison.startDate} to {comparison.endDate}
          </p>
        )}
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center p-16 space-y-3 text-slate-400 text-xs">
          <RefreshCw className="w-6 h-6 animate-spin text-emerald-400" />
          <span>Analyzing contest histories and problem databases...</span>
        </div>
      ) : errorMsg ? (
        <div className="rounded-2xl border border-rose-500/20 bg-rose-500/10 p-6 text-center space-y-2">
          <AlertCircle className="w-6 h-6 text-rose-400 mx-auto" />
          <h3 className="text-sm font-bold text-white">Comparison Unavailable</h3>
          <p className="text-xs text-rose-300 max-w-md mx-auto">{errorMsg}</p>
        </div>
      ) : comparison ? (
        <div className="space-y-6">
          {/* Side-by-Side Identity Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* User 1 (You) */}
            <div className="rounded-3xl border-2 border-emerald-500/30 bg-slate-900/80 p-5 space-y-4 shadow-lg">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <img
                    src={comparison.user1.profile.avatarUrl}
                    alt={comparison.user1.profile.displayName}
                    className="h-12 w-12 rounded-xl object-cover border border-emerald-500/40 bg-slate-800"
                  />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-base font-bold text-white">{comparison.user1.profile.displayName}</h3>
                      <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.2 text-[10px] font-bold text-emerald-300">You</span>
                    </div>
                    <span className="text-xs text-emerald-400 font-mono">@{comparison.user1.profile.username}</span>
                  </div>
                </div>

                {comparison.user1.profile.codeforcesHandle && (
                  <a
                    href={`https://codeforces.com/profile/${comparison.user1.profile.codeforcesHandle}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-mono font-bold text-slate-300 hover:text-emerald-400 flex items-center gap-1"
                  >
                    <span>{comparison.user1.profile.codeforcesHandle}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {comparison.user1.profile.university && (
                <div className="flex items-center gap-1.5 text-xs text-slate-300">
                  <School className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  <span>{comparison.user1.profile.university} {comparison.user1.profile.department ? `(${comparison.user1.profile.department})` : ''}</span>
                  <span className="text-[10px] text-slate-500">(Self-reported)</span>
                </div>
              )}

              {/* Codeforces Quick Stats */}
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800 text-center">
                <div className="rounded-xl bg-slate-850 p-2">
                  <span className="text-[10px] text-slate-400 block font-semibold">Current Rating</span>
                  <span className="text-base font-black text-emerald-400">
                    {comparison.user1.codeforcesStats?.userInfo?.rating || 'Unrated'}
                  </span>
                </div>
                <div className="rounded-xl bg-slate-850 p-2">
                  <span className="text-[10px] text-slate-400 block font-semibold">Max Rating</span>
                  <span className="text-base font-black text-amber-400">
                    {comparison.user1.codeforcesStats?.userInfo?.maxRating || '—'}
                  </span>
                </div>
                <div className="rounded-xl bg-slate-850 p-2">
                  <span className="text-[10px] text-slate-400 block font-semibold">Unique Solves</span>
                  <span className="text-base font-black text-white">
                    {comparison.user1.codeforcesStats?.uniqueAcceptedProblemsCount || 0}
                  </span>
                </div>
              </div>

              {/* CP Pulse Habit Stats */}
              {comparison.user1.profile.canViewActivity && (
                <div className="rounded-xl bg-slate-850/60 p-3 space-y-1.5 text-xs text-slate-300">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>CP Pulse Practice Streak</span>
                    <span className="text-amber-400 font-bold">{comparison.user1.profile.currentDailyStreak || 0}d daily &bull; {comparison.user1.profile.currentWeeklyStreak || 0}w weekly</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Solves This Month</span>
                    <span className="text-emerald-400 font-bold">{comparison.user1.profile.thisMonthSolves || 0} solved</span>
                  </div>
                </div>
              )}
            </div>

            {/* User 2 */}
            <div className="rounded-3xl border-2 border-indigo-500/30 bg-slate-900/80 p-5 space-y-4 shadow-lg">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <img
                    src={comparison.user2.profile.avatarUrl}
                    alt={comparison.user2.profile.displayName}
                    className="h-12 w-12 rounded-xl object-cover border border-indigo-500/40 bg-slate-800"
                  />
                  <div>
                    <h3 className="text-base font-bold text-white">{comparison.user2.profile.displayName}</h3>
                    <span className="text-xs text-indigo-400 font-mono">@{comparison.user2.profile.username}</span>
                  </div>
                </div>

                {comparison.user2.profile.codeforcesHandle && (
                  <a
                    href={`https://codeforces.com/profile/${comparison.user2.profile.codeforcesHandle}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-mono font-bold text-slate-300 hover:text-indigo-400 flex items-center gap-1"
                  >
                    <span>{comparison.user2.profile.codeforcesHandle}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {comparison.user2.profile.canViewUniversity && comparison.user2.profile.university ? (
                <div className="flex items-center gap-1.5 text-xs text-slate-300">
                  <School className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  <span>{comparison.user2.profile.university} {comparison.user2.profile.department ? `(${comparison.user2.profile.department})` : ''}</span>
                  <span className="text-[10px] text-slate-500">(Self-reported)</span>
                </div>
              ) : (
                <div className="text-xs text-slate-500 italic">University not visible or unlinked</div>
              )}

              {/* Codeforces Quick Stats */}
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800 text-center">
                <div className="rounded-xl bg-slate-850 p-2">
                  <span className="text-[10px] text-slate-400 block font-semibold">Current Rating</span>
                  <span className="text-base font-black text-indigo-400">
                    {comparison.user2.codeforcesStats?.userInfo?.rating || 'Unrated'}
                  </span>
                </div>
                <div className="rounded-xl bg-slate-850 p-2">
                  <span className="text-[10px] text-slate-400 block font-semibold">Max Rating</span>
                  <span className="text-base font-black text-amber-400">
                    {comparison.user2.codeforcesStats?.userInfo?.maxRating || '—'}
                  </span>
                </div>
                <div className="rounded-xl bg-slate-850 p-2">
                  <span className="text-[10px] text-slate-400 block font-semibold">Unique Solves</span>
                  <span className="text-base font-black text-white">
                    {comparison.user2.codeforcesStats?.uniqueAcceptedProblemsCount || 0}
                  </span>
                </div>
              </div>

              {/* CP Pulse Habit Stats */}
              {comparison.user2.profile.canViewActivity ? (
                <div className="rounded-xl bg-slate-850/60 p-3 space-y-1.5 text-xs text-slate-300">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>CP Pulse Practice Streak</span>
                    <span className="text-amber-400 font-bold">{comparison.user2.profile.currentDailyStreak || 0}d daily &bull; {comparison.user2.profile.currentWeeklyStreak || 0}w weekly</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Solves This Month</span>
                    <span className="text-indigo-400 font-bold">{comparison.user2.profile.thisMonthSolves || 0} solved</span>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-slate-500 italic">Practice activity private</div>
              )}
            </div>
          </div>

          {/* Overlaid Rating History Chart */}
          {comparison.user1.codeforcesStats?.ratingHistory && (
            <div className="space-y-3 rounded-3xl border border-slate-800 bg-slate-900/60 p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-bold text-white tracking-tight">Overlaid Rating History Chart</h3>
                </div>
                <span className="text-[11px] text-slate-500">Official Codeforces rated rounds</span>
              </div>

              <CodeforcesRatingChart
                primaryRatingHistory={comparison.user1.codeforcesStats.ratingHistory}
                primaryHandle={comparison.user1.profile.displayName}
                secondaryRatingHistory={comparison.user2.codeforcesStats?.ratingHistory || []}
                secondaryHandle={comparison.user2.profile.displayName}
                height={300}
              />
            </div>
          )}

          {/* Difficulty Distribution Histogram */}
          <div className="space-y-4 rounded-3xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white tracking-tight">Problem Difficulty Distribution</h3>
              </div>
              <span className="text-[11px] text-slate-500">Based on Codeforces difficulty tags</span>
            </div>

            <div className="space-y-3">
              {comparison.difficultyDistribution.map((d) => {
                const maxCount = Math.max(d.user1Count, d.user2Count, 1);
                return (
                  <div key={d.bracket} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-300 font-mono">{d.bracket}</span>
                      <div className="flex items-center gap-3 text-[11px] font-mono">
                        <span className="text-emerald-400 font-bold">{d.user1Count}</span>
                        <span className="text-slate-600">vs</span>
                        <span className="text-indigo-400 font-bold">{d.user2Count}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 h-2.5">
                      {/* User 1 bar (aligned right) */}
                      <div className="flex justify-end bg-slate-800 rounded-l-full overflow-hidden">
                        <div
                          className="bg-emerald-500 rounded-l-full transition-all duration-500"
                          style={{ width: `${Math.min(100, (d.user1Count / Math.max(1, maxCount)) * 100)}%` }}
                        />
                      </div>
                      {/* User 2 bar (aligned left) */}
                      <div className="bg-slate-800 rounded-r-full overflow-hidden">
                        <div
                          className="bg-indigo-500 rounded-r-full transition-all duration-500"
                          style={{ width: `${Math.min(100, (d.user2Count / Math.max(1, maxCount)) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Problem Overlap & Differential Lists */}
          <div className="space-y-4 rounded-3xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Activity className="w-3.5 h-3.5 text-emerald-400" />
                <h3 className="text-sm font-bold text-white tracking-tight">Solved Problems Breakdown</h3>
              </div>

              {/* Sub-tabs */}
              <div className="flex items-center gap-1 rounded-xl bg-slate-850 p-1 border border-slate-800 self-start sm:self-auto flex-wrap">
                <button
                  onClick={() => setProblemTab('common')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    problemTab === 'common'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Both Solved ({comparison.commonSolvedProblems.length})
                </button>
                <button
                  onClick={() => setProblemTab('user1')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    problemTab === 'user1'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Only You ({comparison.user1OnlyProblems.length})
                </button>
                <button
                  onClick={() => setProblemTab('user2')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    problemTab === 'user2'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Only {comparison.user2.profile.displayName} ({comparison.user2OnlyProblems.length})
                </button>
              </div>
            </div>

            {/* Problems Grid / List */}
            {problemTab === 'common' && (
              <div className="space-y-2">
                <p className="text-xs text-slate-400">
                  Problems with accepted verdicts recorded for <strong>both</strong> users:
                </p>
                {comparison.commonSolvedProblems.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 italic">No overlapping solved problems found yet.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1">
                    {comparison.commonSolvedProblems.map((p) => (
                      <a
                        key={p.canonicalId}
                        href={p.contestId ? `https://codeforces.com/contest/${p.contestId}/problem/${p.index}` : '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between p-2.5 rounded-xl border border-slate-800 bg-slate-850 hover:border-emerald-500/40 transition group"
                      >
                        <div className="truncate mr-2">
                          <span className="text-[10px] text-emerald-400 font-mono font-bold mr-1">
                            {p.contestId}{p.index}
                          </span>
                          <span className="text-xs text-white group-hover:text-emerald-300 transition truncate">
                            {p.title}
                          </span>
                        </div>
                        {p.rating && (
                          <span className="shrink-0 rounded-md bg-slate-800 px-1.5 py-0.2 text-[10px] font-bold text-amber-400 border border-slate-700">
                            {p.rating}
                          </span>
                        )}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            {problemTab === 'user1' && (
              <div className="space-y-2">
                <p className="text-xs text-slate-400">
                  Problems solved by <strong>You</strong> that {comparison.user2.profile.displayName} hasn't solved yet:
                </p>
                {comparison.user1OnlyProblems.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 italic">No exclusive solved problems found.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1">
                    {comparison.user1OnlyProblems.map((p) => (
                      <a
                        key={p.canonicalId}
                        href={p.contestId ? `https://codeforces.com/contest/${p.contestId}/problem/${p.index}` : '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between p-2.5 rounded-xl border border-slate-800 bg-slate-850 hover:border-emerald-500/40 transition group"
                      >
                        <div className="truncate mr-2">
                          <span className="text-[10px] text-emerald-400 font-mono font-bold mr-1">
                            {p.contestId}{p.index}
                          </span>
                          <span className="text-xs text-white group-hover:text-emerald-300 transition truncate">
                            {p.title}
                          </span>
                        </div>
                        {p.rating && (
                          <span className="shrink-0 rounded-md bg-slate-800 px-1.5 py-0.2 text-[10px] font-bold text-amber-400 border border-slate-700">
                            {p.rating}
                          </span>
                        )}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            {problemTab === 'user2' && (
              <div className="space-y-2">
                <p className="text-xs text-slate-400">
                  Problems solved by <strong>{comparison.user2.profile.displayName}</strong> that you can try next:
                </p>
                {comparison.user2OnlyProblems.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 italic">No exclusive solved problems found.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1">
                    {comparison.user2OnlyProblems.map((p) => (
                      <a
                        key={p.canonicalId}
                        href={p.contestId ? `https://codeforces.com/contest/${p.contestId}/problem/${p.index}` : '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between p-2.5 rounded-xl border border-slate-800 bg-slate-850 hover:border-indigo-500/40 transition group"
                      >
                        <div className="truncate mr-2">
                          <span className="text-[10px] text-indigo-400 font-mono font-bold mr-1">
                            {p.contestId}{p.index}
                          </span>
                          <span className="text-xs text-white group-hover:text-indigo-300 transition truncate">
                            {p.title}
                          </span>
                        </div>
                        {p.rating && (
                          <span className="shrink-0 rounded-md bg-slate-800 px-1.5 py-0.2 text-[10px] font-bold text-amber-400 border border-slate-700">
                            {p.rating}
                          </span>
                        )}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};
