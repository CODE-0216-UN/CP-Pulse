import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { usePractice } from '../context/PracticeContext';
import { PLATFORMS, PLATFORMS_MAP, normalizePlatform } from '../lib/platformRegistry';
import { PracticeLog, SolvedProblemRecord, SolvesDashboardStats } from '../types';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { DashboardSkeleton } from '../components/Skeletons';
import { apiFetch } from '../lib/apiClient';
import { getCanonicalProblemKey } from '../lib/canonicalProblem';
import { getPresetDateBounds, getRelativeDateInTimezone } from '../lib/timezoneDates';
import {
  Code2,
  CheckCircle2,
  Flame,
  Calendar,
  Filter,
  Search,
  ExternalLink,
  RefreshCw,
  Layers,
  Clock,
  BookOpen,
  AlertCircle
, Activity } from 'lucide-react';

function getDemoSolveStats(logs: PracticeLog[], filters: {
  selectedPlatform: string; selectedSource: string; startDate?: string; endDate?: string;
  searchQuery: string; page: number; pageSize: number; timezone: string;
}): SolvesDashboardStats {
  const unique = new Map<string, { log: PracticeLog; record: SolvedProblemRecord }>();
  for (const log of [...logs].sort((a, b) => a.sessionDate.localeCompare(b.sessionDate) || a.timestamp - b.timestamp)) {
    if (log.status !== 'solved') continue;
    const { canonicalProblemId, platformId } = getCanonicalProblemKey(log.platform, log.problemIdentifier || log.problemTitle, log.problemUrl);
    if (unique.has(canonicalProblemId)) continue;
    const date = new Date(`${log.sessionDate}T12:00:00Z`);
    unique.set(canonicalProblemId, { log, record: {
      id: log.id, userId: log.userId, canonicalProblemId, platformId, problemTitle: log.problemTitle,
      problemUrl: log.problemUrl, tags: log.topic ? [log.topic] : [], firstSolvedAt: date.toISOString(),
      firstSolvedTimestamp: date.getTime(), source: 'manual', manualNotes: log.notes,
      manualActiveMinutes: log.activeMinutes, manualSessionDate: log.sessionDate, importedSubmissionIds: [],
      createdAt: log.createdAt, updatedAt: log.updatedAt,
    } });
  }
  const platformBreakdown: Record<string, number> = {};
  const solveCountsByDate: Record<string, number> = {};
  const all = [...unique.values()].filter(({ record }) => filters.selectedPlatform === 'all' || record.platformId === filters.selectedPlatform);
  for (const { log, record } of all) {
    platformBreakdown[record.platformId] = (platformBreakdown[record.platformId] || 0) + 1;
    solveCountsByDate[log.sessionDate] = (solveCountsByDate[log.sessionDate] || 0) + 1;
  }
  const dates = Object.keys(solveCountsByDate).sort();
  let bestSolveStreak = 0;
  let streak = 0;
  let previous = -Infinity;
  for (const value of dates) {
    const day = Date.parse(value);
    streak = day - previous === 86_400_000 ? streak + 1 : 1;
    bestSolveStreak = Math.max(streak, bestSolveStreak);
    previous = day;
  }
  const last = dates[dates.length - 1];
  const currentSolveStreak = last && last >= getRelativeDateInTimezone(-1, filters.timezone) ? streak : 0;
  const q = filters.searchQuery.trim().toLowerCase();
  const matches = all.filter(({ log, record }) => {
    if (filters.selectedSource !== 'all' && filters.selectedSource !== record.source) return false;
    if (filters.startDate && log.sessionDate < filters.startDate) return false;
    if (filters.endDate && log.sessionDate > filters.endDate) return false;
    return !q || [log.problemTitle, record.canonicalProblemId, log.topic || ''].some(value => value.toLowerCase().includes(q));
  }).reverse();
  const offset = (filters.page - 1) * filters.pageSize;
  return {
    totalUniqueSolves: all.length, platformBreakdown, sourceBreakdown: { imported: 0, manual: all.length, merged: 0 },
    solvesInSelectedRange: matches.length, currentSolveStreak, bestSolveStreak, solveCountsByDate,
    allSolvesCount: all.length, totalMatchingSolves: matches.length, page: filters.page, pageSize: filters.pageSize,
    totalPages: Math.max(1, Math.ceil(matches.length / filters.pageSize)),
    recentSolves: matches.slice(offset, offset + filters.pageSize).map(({ record }) => record),
  };
}

export const SolvesDashboardView: React.FC<{ onNavigate?: (tab: string) => void }> = ({ onNavigate }) => {
  const { user, userProfile, isDemoMode } = useAuth();
  const { streaks, logs } = usePractice();
  const demoLogs = isDemoMode ? logs : null;

  const [dateRange, setDateRange] = useState<'all' | '365d' | '90d' | '30d' | 'month' | 'week' | 'custom'>('365d');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [dateValidationError, setDateValidationError] = useState<string | null>(null);
  const [selectedPlatform, setSelectedPlatform] = useState<string>('all');
  const [selectedSource, setSelectedSource] = useState<'all' | 'imported' | 'manual' | 'merged'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 50;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<SolvesDashboardStats | null>(null);
  const [heatmapMode, setHeatmapMode] = useState<'solves' | 'practice'>('solves');

  const timezone = userProfile?.timezone || 'Asia/Dhaka';

  const loadDashboardData = async () => {
    // Validate custom date range
    if (dateRange === 'custom') {
      if (customStartDate && customEndDate && customStartDate > customEndDate) {
        setDateValidationError('Start date must be on or before end date.');
        return;
      }
    }
    setDateValidationError(null);
    setLoading(true);
    setError(null);

    const { startDate, endDate } = dateRange === 'all' ? {} : dateRange === 'custom'
      ? { startDate: customStartDate || undefined, endDate: customEndDate || undefined }
      : getPresetDateBounds(dateRange, timezone);
    if (demoLogs) {
      setStats(getDemoSolveStats(demoLogs, { selectedPlatform, selectedSource, startDate, endDate, searchQuery, page: currentPage, pageSize, timezone }));
      setLoading(false);
      return;
    }
    const queryParams = new URLSearchParams();
    if (selectedPlatform !== 'all') queryParams.set('platform', selectedPlatform);
    if (selectedSource !== 'all') queryParams.set('source', selectedSource);
    if (startDate) queryParams.set('startDate', startDate);
    if (endDate) queryParams.set('endDate', endDate);
    queryParams.set('timezone', timezone);
    queryParams.set('page', String(currentPage));
    queryParams.set('pageSize', String(pageSize));
    if (searchQuery.trim()) {
      queryParams.set('search', searchQuery.trim());
    }

    try {
      let headers: Record<string, string> = {};
      if (user && !isDemoMode) {
        const idToken = await user.getIdToken();
        headers['Authorization'] = `Bearer ${idToken}`;
      }

      const res = await apiFetch(`/api/solves/dashboard?${queryParams.toString()}`, { headers });
      if (!res.ok) {
        throw new Error(`Failed to load solves dashboard (HTTP ${res.status})`);
      }

      const data = await res.json();
      setStats(data);
    } catch (err: any) {
      console.warn("Could not load solves dashboard:", err);
      setError(err.message || 'Failed to load solve statistics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, [dateRange, customStartDate, customEndDate, selectedPlatform, selectedSource, searchQuery, currentPage, user?.uid, demoLogs, timezone]);

  // Reset to page 1 on filter or search changes
  const handleFilterChange = (updater: () => void) => {
    setCurrentPage(1);
    updater();
  };

  const displayedSolves = stats?.recentSolves || [];

  // Use backend's complete solveCountsByDate aggregate for the 52-week heatmap (handles >100 solves)
  const solveCountsByDate: Record<string, number> = stats?.solveCountsByDate || {};
  if (Object.keys(solveCountsByDate).length === 0 && stats?.recentSolves) {
    stats.recentSolves.forEach((s) => {
      if (s.firstSolvedAt) {
        const dStr = new Intl.DateTimeFormat('en-CA', {
          timeZone: timezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit'
        }).format(new Date(s.firstSolvedTimestamp));
        solveCountsByDate[dStr] = (solveCountsByDate[dStr] || 0) + 1;
      }
    });
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12 animate-in fade-in duration-200">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-3xl border border-slate-800 bg-slate-900/80 p-6 backdrop-blur-md">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Solve progress
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-xl">
            Unique solved problems across your platforms.
          </p>
        </div>

        <button
          onClick={loadDashboardData}
          disabled={loading}
          className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-750 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:text-white transition disabled:opacity-50 shrink-0 self-start sm:self-center"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-cyan-400' : ''}`} />
          <span>Refresh Solves</span>
        </button>
      </div>

      {/* Loading Skeleton */}
      {loading && !stats && <DashboardSkeleton />}

      {/* Error state */}
      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-rose-300 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-sm">Could not load solve records</p>
            <p className="text-xs text-rose-400">{error}</p>
            <button
              onClick={loadDashboardData}
              className="mt-2 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-rose-500"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Dashboard Content */}
      {stats && (
        <>
          {/* 4 Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {/* Total Unique Solves */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-slate-400 text-xs">
                <span>{selectedPlatform === 'all' ? 'Total Unique Solves' : `${normalizePlatform(selectedPlatform).name} Solves`}</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight font-mono">
                {stats.totalUniqueSolves}
              </div>
              <p className="text-[11px] text-slate-500">
                {selectedPlatform === 'all' ? 'Deduplicated across all platforms' : `Unique solves on ${normalizePlatform(selectedPlatform).name}`}
              </p>
            </div>

            {/* In Selected Range */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-slate-400 text-xs">
                <span>Range Solves</span>
                <Calendar className="w-4 h-4 text-cyan-400" />
              </div>
              <div className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight font-mono">
                {stats.solvesInSelectedRange}
              </div>
              <p className="text-[11px] text-slate-500">First solved in selected period</p>
            </div>

            {/* Solve-Activity Streak */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-slate-400 text-xs">
                <span>Solve Activity Streak</span>
                <Flame className="w-4 h-4 text-amber-400" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-extrabold text-amber-400 tracking-tight font-mono">
                  {stats.currentSolveStreak}
                </span>
                <span className="text-xs text-slate-500">days (Best: {stats.bestSolveStreak})</span>
              </div>
              <p className="text-[11px] text-slate-500">Days with &ge;1 accepted solve</p>
            </div>

            {/* CP Practice Streak (Separate Invariant!) */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-slate-400 text-xs">
                <span>CP Practice Streak</span>
                <Clock className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-extrabold text-emerald-400 tracking-tight font-mono">
                  {streaks.currentDailyStreak}
                </span>
                <span className="text-xs text-slate-500">days (Best: {streaks.bestDailyStreak})</span>
              </div>
              <p className="text-[11px] text-slate-500">&ge;5 active practice mins required</p>
            </div>
          </div>

          {/* Platform Breakdown */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-sm font-semibold text-white">Platform Solves Breakdown</h3>
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <span>Imported: <strong className="text-cyan-400">{stats.sourceBreakdown.imported}</strong></span>
                <span>Manual: <strong className="text-indigo-400">{stats.sourceBreakdown.manual}</strong></span>
                <span>Merged: <strong className="text-emerald-400">{stats.sourceBreakdown.merged}</strong></span>
              </div>
            </div>

            {Object.keys(stats.platformBreakdown).length === 0 ? (
              <p className="text-xs text-slate-500 py-2">No platform solves recorded yet.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-1">
                {Object.entries(stats.platformBreakdown).map(([platId, count]) => {
                  const plat = normalizePlatform(platId);
                  const isSelected = selectedPlatform === platId;
                  return (
                    <button
                      key={platId}
                      onClick={() => setSelectedPlatform(isSelected ? 'all' : platId)}
                      className={`flex flex-col p-3 rounded-xl border text-left transition ${
                        isSelected
                          ? 'border-cyan-500/50 bg-cyan-500/10'
                          : 'border-slate-800 bg-slate-850 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs text-slate-400">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: plat.color }} />
                        <span className="truncate">{plat.name}</span>
                      </div>
                      <span className="text-lg font-bold font-mono text-white mt-1">{count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Filters Bar */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Filter className="w-3.5 h-3.5 text-cyan-400" />
                <span className="font-semibold text-white">Filters &amp; Date Range ({timezone}):</span>
              </div>

              {/* Date preset pills */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {(['all', '365d', '90d', '30d', 'month', 'week', 'custom'] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => setDateRange(r)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      dateRange === r
                        ? 'bg-cyan-600 text-white shadow-sm'
                        : 'bg-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {r === 'all'
                      ? 'All Time'
                      : r === '365d'
                      ? '1 Year'
                      : r === '90d'
                      ? '90 Days'
                      : r === '30d'
                      ? '30 Days'
                      : r === 'month'
                      ? 'This Month'
                      : r === 'week'
                      ? 'This Week'
                      : 'Custom'}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom date range inputs */}
            {dateRange === 'custom' && (
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="flex items-center gap-3 flex-wrap text-xs">
                  <div className="flex items-center gap-2">
                    <label className="text-slate-400">From:</label>
                    <input
                      type="date"
                      value={customStartDate}
                      onChange={(e) => handleFilterChange(() => setCustomStartDate(e.target.value))}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-white"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-slate-400">To:</label>
                    <input
                      type="date"
                      value={customEndDate}
                      onChange={(e) => handleFilterChange(() => setCustomEndDate(e.target.value))}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-white"
                    />
                  </div>
                </div>
                {dateValidationError && (
                  <p className="text-xs text-rose-400 font-semibold">{dateValidationError}</p>
                )}
              </div>
            )}

            {/* Secondary filters: Platform, Source, and Search */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-800">
              {/* Platform selector */}
              <div>
                <select
                  value={selectedPlatform}
                  onChange={(e) => handleFilterChange(() => setSelectedPlatform(e.target.value))}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:outline-none"
                >
                  <option value="all">All Platforms (30)</option>
                  {PLATFORMS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Source filter */}
              <div>
                <select
                  value={selectedSource}
                  onChange={(e) => handleFilterChange(() => setSelectedSource(e.target.value as any))}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white focus:outline-none"
                >
                  <option value="all">All Sources</option>
                  <option value="imported">Imported from Judges</option>
                  <option value="manual">Manual Logs</option>
                  <option value="merged">Merged (Judge + Notes)</option>
                </select>
              </div>

              {/* Search text */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleFilterChange(() => setSearchQuery(e.target.value))}
                  placeholder="Search problem title or tags across all solves..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 pl-9 pr-3 py-2 text-xs text-white focus:outline-none"
                >
                </input>
              </div>
            </div>
          </div>

          {/* Activity Calendar / Heatmap */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  52-Week Activity Heatmap {selectedPlatform !== 'all' ? `(${normalizePlatform(selectedPlatform).name})` : '(All Platforms)'}
                </h3>
                <p className="text-xs text-slate-400">Timezone: {timezone} &bull; Complete 52-week activity</p>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-800 p-1 rounded-xl">
                <button
                  onClick={() => setHeatmapMode('solves')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                    heatmapMode === 'solves'
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Unique Solves (First Solved / AC)
                </button>
                <button
                  onClick={() => setHeatmapMode('practice')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                    heatmapMode === 'practice'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  CP Practice Habit (&ge;5m)
                </button>
              </div>
            </div>

            <ActivityHeatmap
              submissionCountsByDate={solveCountsByDate}
              uniqueSolvesCountsByDate={solveCountsByDate}
              qualifyingDatesSet={streaks.qualifyingDatesSet}
              timezone={timezone}
              mode={heatmapMode}
            />
          </div>

          {/* Recent Deduplicated Solves Table */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">Solved Problems</h3>
                <p className="text-xs text-slate-400">
                  Showing {displayedSolves.length} unique solves matching filters
                </p>
              </div>
            </div>

            {displayedSolves.length === 0 ? (
              <div className="p-8 text-center rounded-xl border border-slate-800/80 text-xs text-slate-500">
                No solved problems match the selected platform and date filters.
              </div>
            ) : (
              <div className="space-y-2">
                {displayedSolves.map((solve) => {
                  const plat = normalizePlatform(solve.platformId);
                  const firstSolvedDate = solve.firstSolvedAt
                    ? new Intl.DateTimeFormat('en-US', {
                        timeZone: timezone,
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric'
                      }).format(new Date(solve.firstSolvedTimestamp))
                    : 'Date unavailable';

                  return (
                    <div
                      key={solve.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between p-3.5 rounded-xl border border-slate-800/80 bg-slate-850/60 hover:bg-slate-850 gap-3 transition"
                    >
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="rounded-md px-2 py-0.5 text-[10px] font-bold text-white shadow-xs"
                            style={{ backgroundColor: plat.color }}
                          >
                            {plat.shortName}
                          </span>

                          <span className="font-semibold text-white text-xs truncate max-w-sm">
                            {solve.problemTitle}
                          </span>

                          {solve.problemUrl && (
                            <a
                              href={solve.problemUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-slate-500 hover:text-cyan-400 transition"
                              title="Open problem page"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>

                        <div className="flex items-center gap-3 text-[11px] text-slate-400 flex-wrap">
                          <span className="font-mono text-slate-500" title="Normalized problem ID">{solve.canonicalProblemId}</span>
                          <span>First Solved: <strong className="text-slate-300">{firstSolvedDate}</strong></span>
                          {solve.rating && <span>Rating: <strong className="text-white">{solve.rating}</strong></span>}
                          {solve.manualActiveMinutes && (
                            <span className="text-emerald-400 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {solve.manualActiveMinutes} min practice
                            </span>
                          )}
                        </div>

                        {solve.manualNotes && (
                          <p className="text-[11px] text-slate-400 italic bg-slate-900/60 rounded-md p-1.5 mt-1 border border-slate-800">
                            Notes: &ldquo;{solve.manualNotes}&rdquo;
                          </p>
                        )}
                      </div>

                      {/* Provenance badge */}
                      <div className="flex sm:flex-col items-end gap-1.5 shrink-0">
                        {solve.source === 'merged' ? (
                          <span className="rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold flex items-center gap-1">
                            <Activity className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Merged</span>
                          </span>
                        ) : solve.source === 'manual' ? (
                          <span className="rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 px-2 py-0.5 text-[10px] font-semibold">
                            Manual Log
                          </span>
                        ) : (
                          <span className="rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-semibold">
                            Imported
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pagination Controls */}
            {stats && (stats.totalPages || 1) > 1 && (
              <div className="flex items-center justify-between pt-3 border-t border-slate-800 text-xs text-slate-400 flex-wrap gap-2">
                <div>
                  Showing {((currentPage - 1) * pageSize) + 1} &ndash; {Math.min(currentPage * pageSize, stats.totalMatchingSolves || 0)} of {stats.totalMatchingSolves || 0} unique solves
                </div>
                <div className="flex items-center gap-2">
                  <button
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
                  >
                    Previous
                  </button>
                  <span className="font-mono text-slate-300">
                    Page {currentPage} of {stats.totalPages || 1}
                  </span>
                  <button
                    disabled={currentPage >= (stats.totalPages || 1)}
                    onClick={() => setCurrentPage(prev => Math.min(stats.totalPages || 1, prev + 1))}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
