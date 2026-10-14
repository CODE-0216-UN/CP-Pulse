import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { UserPublicProfile, CodeforcesSubmission } from '../types';
import { CodeforcesRatingChart } from './CodeforcesRatingChart';
import { ActivityHeatmap } from './ActivityHeatmap';
import { CodeforcesSubmissionsTable } from './CodeforcesSubmissionsTable';
import {
  X, Trophy, Flame, Calendar, School, RefreshCw, ExternalLink,
  ShieldCheck, AlertTriangle, UserCheck, Users, BarChart3,
  Clock, CheckCircle2, ChevronRight, Lock
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';

interface UserProfileModalProps {
  userId: string;
  onClose: () => void;
  onCompareWithMe?: (targetUserId: string) => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  userId,
  onClose,
  onCompareWithMe
}) => {
  const { user } = useAuth();
  const [profile, setProfile] = useState<UserPublicProfile | null>(null);
  const [submissions, setSubmissions] = useState<CodeforcesSubmission[]>([]);
  const [heatmapData, setHeatmapData] = useState<{
    submissionCountsByDate: Record<string, number>;
    uniqueSolvesCountsByDate: Record<string, number>;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshingCf, setRefreshingCf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'submissions'>('overview');

  const loadProfile = async (forceRefreshCf = false) => {
    try {
      setLoading(true);
      setErrorMsg(null);

      const idToken = user ? await user.getIdToken() : '';
      const res = await apiFetch(`/api/users/profile/${userId}`, {
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : {}
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to load profile.');
      }

      setProfile(data.profile);

      // If user has CF handle and activity is visible, load full CF submissions and heatmap
      if (data.profile.codeforcesHandle && data.profile.canViewActivity) {
        try {
          const cfRes = await apiFetch(
            `/api/codeforces/user-data?handle=${encodeURIComponent(data.profile.codeforcesHandle)}${forceRefreshCf ? '&refresh=true' : ''}`
          );
          const cfJson = await cfRes.json();
          if (cfJson.success) {
            setSubmissions(cfJson.submissions || []);
            setHeatmapData(cfJson.heatmap || null);
          }
        } catch (e) {
          console.warn("Could not load CF details:", e);
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not load profile.');
    } finally {
      setLoading(false);
      setRefreshingCf(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [userId]);

  const handleRefreshCf = async () => {
    setRefreshingCf(true);
    await loadProfile(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
      <div className="relative w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        {/* Sticky Close Button */}
        <button
          onClick={onClose}
          className="absolute right-4 top-4 z-20 rounded-full bg-slate-800/80 p-2 text-slate-400 hover:text-white hover:bg-slate-700 transition"
          title="Close profile"
        >
          <X className="w-5 h-5" />
        </button>

        {loading ? (
          <div className="flex flex-col items-center justify-center p-16 space-y-3 text-slate-400 text-xs">
            <RefreshCw className="w-6 h-6 animate-spin text-emerald-400" />
            <span>Loading user profile & statistics...</span>
          </div>
        ) : errorMsg ? (
          <div className="p-10 text-center space-y-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-400 mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-white">Profile Restricted</h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">{errorMsg}</p>
            <button
              onClick={onClose}
              className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700 transition"
            >
              Back
            </button>
          </div>
        ) : profile ? (
          <div className="p-5 sm:p-7 space-y-6">
            {/* Profile Header Card */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 rounded-2xl border border-slate-800 bg-gradient-to-r from-slate-850 via-slate-900 to-slate-850 p-5">
              <div className="flex items-center gap-4">
                <img
                  src={profile.avatarUrl}
                  alt={profile.displayName}
                  className="h-16 w-16 rounded-2xl border-2 border-emerald-500/30 bg-slate-800 object-cover shadow-md"
                />
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-xl font-extrabold text-white tracking-tight">{profile.displayName}</h2>
                    <span className="text-xs text-emerald-400 font-mono">@{profile.username}</span>
                    {profile.isSelf && (
                      <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        You
                      </span>
                    )}
                    {profile.isFriend && (
                      <span className="rounded-md bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-300 flex items-center gap-1">
                        <UserCheck className="w-3 h-3" />
                        Friend
                      </span>
                    )}
                  </div>

                  {profile.bio && (
                    <p className="text-xs text-slate-300 max-w-md">{profile.bio}</p>
                  )}

                  {/* University & Department */}
                  {profile.canViewUniversity && (profile.university || profile.department) ? (
                    <div className="flex items-center gap-2 pt-1 text-xs text-slate-400 flex-wrap">
                      <School className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span>{profile.university} {profile.department ? `(${profile.department})` : ''}</span>
                      <span className="rounded-md bg-slate-800 px-1.5 py-0.2 text-[9px] text-slate-500 border border-slate-700/60">
                        Self-reported
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2.5 self-start sm:self-auto flex-wrap">
                {!profile.isSelf && onCompareWithMe && profile.allowComparison && (
                  <button
                    onClick={() => {
                      onClose();
                      onCompareWithMe(profile.userId);
                    }}
                    className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-3.5 py-2.5 text-xs font-bold text-white shadow-md transition active:scale-95"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>Compare with me</span>
                  </button>
                )}
              </div>
            </div>

            {/* Codeforces Public Link & Ownership Banner */}
            {profile.codeforcesHandle ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-850/50 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="text-xs font-bold text-slate-300">Codeforces Profile:</span>
                    <a
                      href={`https://codeforces.com/profile/${profile.codeforcesHandle}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 font-mono text-sm"
                    >
                      <span>{profile.codeforcesHandle}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    {profile.linkedAccounts?.codeforces?.verificationStatus === 'ownership_verified' ? (
                      <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-emerald-400" />
                        <span>Ownership Verified</span>
                      </span>
                    ) : (
                      <span className="rounded-md bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-400 border border-amber-500/20">
                        Ownership not verified
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    {profile.codeforcesStats?.lastSyncedAt && (
                      <span className="text-[11px] text-slate-500">
                        Synced: {new Date(profile.codeforcesStats.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}

                    <button
                      onClick={handleRefreshCf}
                      disabled={refreshingCf}
                      className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white transition disabled:opacity-50"
                      title="Fetch fresh data from Codeforces API"
                    >
                      <RefreshCw className={`w-3 h-3 ${refreshingCf ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                {/* Codeforces Stat Badges */}
                {profile.codeforcesStats && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Current Rating</span>
                      <div className="flex items-baseline gap-1.5 mt-0.5">
                        <span className="text-xl font-black text-emerald-400">
                          {profile.codeforcesStats.userInfo?.rating || 'Unrated'}
                        </span>
                        <span className="text-[11px] text-slate-400 capitalize">
                          {profile.codeforcesStats.userInfo?.rank || ''}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Max Rating</span>
                      <div className="flex items-baseline gap-1.5 mt-0.5">
                        <span className="text-xl font-black text-amber-400">
                          {profile.codeforcesStats.userInfo?.maxRating || '—'}
                        </span>
                        <span className="text-[11px] text-slate-400 capitalize">
                          {profile.codeforcesStats.userInfo?.maxRank || ''}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Unique Solves (All)</span>
                      <span className="text-xl font-black text-white mt-0.5 block">
                        {profile.codeforcesStats.uniqueAcceptedProblemsCount}
                      </span>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Solves (30d / 365d)</span>
                      <div className="flex items-baseline gap-2 mt-0.5">
                        <span className="text-lg font-black text-emerald-400">
                          {profile.codeforcesStats.uniqueAcceptedLast30Days}
                        </span>
                        <span className="text-slate-600">/</span>
                        <span className="text-lg font-black text-slate-300">
                          {profile.codeforcesStats.uniqueAcceptedLast365Days}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-800 bg-slate-850/40 p-4 text-xs text-slate-400">
                No Codeforces handle linked to this account.
              </div>
            )}

            {/* CP Pulse Platform Competition Ranks & Level */}
            {profile.canViewActivity && (
              <div className="space-y-4">
                {/* Level & XP Overview Banner */}
                <div className="rounded-2xl border border-slate-800 bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-emerald-400" />
                      <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">CP Pulse Platform Status</span>
                    </div>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="text-lg font-black text-white">Level {profile.level ?? 0}</span>
                      <span className="text-xs font-bold text-emerald-400 capitalize">{profile.title || 'Newcomer'}</span>
                      <span className="text-xs text-slate-400">({(profile.totalXp ?? 0).toLocaleString()} Total XP)</span>
                    </div>
                    {profile.xpBreakdown && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 mt-1">
                        <span>Solves: <strong className="text-slate-200">{(profile.xpBreakdown.solvesXp ?? 0).toLocaleString()}</strong> XP</span>
                        <span>•</span>
                        <span>Habit: <strong className="text-slate-200">{(profile.xpBreakdown.practiceHabitXp ?? 0).toLocaleString()}</strong> XP</span>
                        <span>•</span>
                        <span>Contests: <strong className="text-slate-200">{(profile.xpBreakdown.contestXp ?? 0).toLocaleString()}</strong> XP</span>
                      </div>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-500 bg-slate-800/80 px-2.5 py-1 rounded-lg border border-slate-700/60 self-start sm:self-auto">
                    Distinguished from official CF rating
                  </span>
                </div>

                {/* 5 Competition Ranks Grid */}
                <div className="rounded-2xl border border-slate-800 bg-slate-850/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">Competition Leaderboard Ranks</span>
                    <span className="text-[10px] text-slate-500">Competitive XP (Excludes habit XP)</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                      <span className="text-[10px] text-slate-400 font-bold uppercase block">Global Rank</span>
                      <span className="text-lg font-black text-emerald-400 mt-0.5 block">
                        {profile.ranks?.overall !== undefined && profile.ranks.overall !== 'Unranked' ? `#${profile.ranks.overall}` : 'Unranked'}
                      </span>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                      <span className="text-[10px] text-slate-400 font-bold uppercase block">Friends Rank</span>
                      <span className="text-lg font-black text-indigo-400 mt-0.5 block">
                        {profile.ranks?.friends !== undefined && profile.ranks.friends !== 'Unranked' ? `#${profile.ranks.friends}` : 'Unranked'}
                      </span>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                      <span className="text-[10px] text-slate-400 font-bold uppercase block">Solving Rank</span>
                      <span className="text-lg font-black text-amber-400 mt-0.5 block">
                        {profile.ranks?.solving !== undefined && profile.ranks.solving !== 'Unranked' ? `#${profile.ranks.solving}` : 'Unranked'}
                      </span>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                      <span className="text-[10px] text-slate-400 font-bold uppercase block">Monthly Solving</span>
                      <span className="text-lg font-black text-cyan-400 mt-0.5 block">
                        {profile.ranks?.solvingMonthly !== undefined && profile.ranks.solvingMonthly !== 'Unranked' ? `#${profile.ranks.solvingMonthly}` : 'Unranked'}
                      </span>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                      <span className="text-[10px] text-slate-400 font-bold uppercase block">Contest Rank</span>
                      <span className="text-lg font-black text-purple-400 mt-0.5 block">
                        {profile.ranks?.contest !== undefined && profile.ranks.contest !== 'Unranked' ? `#${profile.ranks.contest}` : 'Unranked'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {!profile.canViewActivity && (
              <div className="rounded-2xl border border-slate-800 bg-slate-850/40 p-5 text-center space-y-2">
                <Lock className="w-5 h-5 text-slate-500 mx-auto" />
                <h4 className="text-sm font-semibold text-slate-300">Activity & Ranks Private</h4>
                <p className="text-xs text-slate-500">
                  This user has set their practice activity and competition ranks to private.
                </p>
              </div>
            )}

            {/* CP Pulse Streaks Summary (if activity visible) */}
            {profile.canViewActivity && (
              <div className="rounded-2xl border border-slate-800 bg-slate-850/50 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-300 uppercase tracking-wider">
                  <Flame className="w-4 h-4 text-amber-400" />
                  <span>CP Pulse Habit Consistency</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                    <span className="text-[10px] text-slate-400 block">Daily Streak</span>
                    <span className="text-xl font-extrabold text-amber-400">{profile.currentDailyStreak || 0} days</span>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                    <span className="text-[10px] text-slate-400 block">Weekly Streak</span>
                    <span className="text-xl font-extrabold text-indigo-400">{profile.currentWeeklyStreak || 0} weeks</span>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                    <span className="text-[10px] text-slate-400 block">This Week Practice</span>
                    <span className="text-xl font-extrabold text-white">{profile.thisWeekMinutes || 0}m</span>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                    <span className="text-[10px] text-slate-400 block">This Month Solves</span>
                    <span className="text-xl font-extrabold text-emerald-400">{profile.thisMonthSolves || 0} solved</span>
                  </div>
                </div>
              </div>
            )}

            {/* Sub-tabs: Rating Chart & Heatmap vs Submissions */}
            {profile.codeforcesHandle && profile.canViewActivity && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
                  <button
                    onClick={() => setActiveTab('overview')}
                    className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                      activeTab === 'overview'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Rating Graph & Activity Heatmap
                  </button>
                  <button
                    onClick={() => setActiveTab('submissions')}
                    className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                      activeTab === 'submissions'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Submissions ({submissions.length})
                  </button>
                </div>

                {activeTab === 'overview' ? (
                  <div className="space-y-5">
                    {/* Rating Chart */}
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                        Official Codeforces Rating History
                      </h4>
                      <CodeforcesRatingChart
                        primaryRatingHistory={profile.codeforcesStats?.ratingHistory || []}
                        primaryHandle={profile.codeforcesHandle}
                        height={280}
                      />
                    </div>

                    {/* 12-Month Heatmap */}
                    <ActivityHeatmap
                      cfSubmissionCounts={heatmapData?.submissionCountsByDate || {}}
                      cfUniqueSolveCounts={heatmapData?.uniqueSolvesCountsByDate || {}}
                      timezone="Asia/Dhaka"
                    />
                  </div>
                ) : (
                  <CodeforcesSubmissionsTable
                    submissions={submissions}
                    handle={profile.codeforcesHandle}
                  />
                )}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};
