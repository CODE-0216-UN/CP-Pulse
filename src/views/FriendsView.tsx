import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useFriends } from '../context/FriendsContext';
import { LeaderboardUser, UserSummary } from '../types';
import { UserProfileModal } from '../components/UserProfileModal';
import { CompareView } from './CompareView';
import { Users, Search, UserPlus, Check, X, Trophy, Flame, Calendar, Link2, Copy, AlertCircle, Info, ShieldCheck, Ban, ShieldAlert, RefreshCw, BarChart3, User } from 'lucide-react';

export const FriendsView: React.FC = () => {
  const { userProfile } = useAuth();
  const {
    friends,
    blockedUsers,
    pendingIncomingRequests,
    pendingOutgoingRequests,
    loading,
    searchResult,
    searchLoading,
    searchError,
    searchExactUsername,
    sendFriendRequest,
    acceptFriendRequest,
    rejectFriendRequest,
    cancelFriendRequest,
    removeFriend,
    blockUser,
    unblockUser,
    fetchServerLeaderboard,
    selectedFriendSummary,
    setSelectedFriendSummary,
    inviteLink
  } = useFriends();

  const inviteUsername = new URLSearchParams(window.location.search).get('invite')?.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 32) || '';
  const [activeTab, setActiveTab] = useState<'leaderboard' | 'friends' | 'compare' | 'requests' | 'blocked'>(inviteUsername ? 'friends' : 'leaderboard');
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('weekly');
  const [rankBy, setRankBy] = useState<'consistency' | 'solving'>('consistency');
  const [searchUsernameInput, setSearchUsernameInput] = useState(inviteUsername);
  const [copyFailed, setCopyFailed] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [leaderboardUsers, setLeaderboardUsers] = useState<LeaderboardUser[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);

  // User Profile Modal state
  const [viewingUserId, setViewingUserId] = useState<string | null>(null);
  const [compareTargetUserId, setCompareTargetUserId] = useState<string | null>(null);

  // Load server-calculated leaderboard
  const reloadLeaderboard = async () => {
    setLeaderboardLoading(true);
    const users = await fetchServerLeaderboard(period, rankBy);
    setLeaderboardUsers(users);
    setLeaderboardLoading(false);
  };

  useEffect(() => {
    reloadLeaderboard();
  }, [period, rankBy, friends.length]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    searchExactUsername(searchUsernameInput);
  };

  const handleCopyInvite = async () => {
    if (!inviteLink) return;
    setCopyFailed(false);
    try {
      const friendLink = new URL(inviteLink);
      friendLink.hash = 'friends';
      await navigator.clipboard.writeText(friendLink.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopyFailed(true);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-16">
      {/* Top Nav Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 rounded-2xl border border-slate-800 bg-slate-900/80 p-1 self-start flex-wrap">
          <button
            onClick={() => setActiveTab('leaderboard')}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'leaderboard'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Leaderboard</span>
          </button>
          <button
            onClick={() => setActiveTab('friends')}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'friends'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Friends ({friends.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('compare')}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'compare'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Compare</span>
          </button>
          <button
            onClick={() => setActiveTab('requests')}
            className={`relative flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'requests'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Requests</span>
            {pendingIncomingRequests.length > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-white">
                {pendingIncomingRequests.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('blocked')}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
              activeTab === 'blocked'
                ? 'bg-slate-800 text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <Ban className="w-3.5 h-3.5" />
            <span>Blocked ({blockedUsers.length})</span>
          </button>
        </div>

        {/* Copy Invite Link */}
        <button
          onClick={handleCopyInvite}
          className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white transition active:scale-95 self-start sm:self-auto"
        >
          {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-emerald-400" />}
          <span>{copiedLink ? 'Link Copied!' : 'Copy Invite Link'}</span>
        </button>
      </div>

      {copyFailed && <p role="alert" className="text-sm text-rose-400">Clipboard access is unavailable. Allow it and try again.</p>}

      {/* TAB 1: LEADERBOARD */}
      {activeTab === 'leaderboard' && (
        <div className="space-y-4">
          {/* Controls: Period (Weekly/Monthly) & Ranking criteria (Consistency/Solving) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            {/* Period */}
            <div className="flex items-center gap-1 rounded-xl bg-slate-800 p-1 border border-slate-700 self-start">
              <button
                onClick={() => setPeriod('weekly')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  period === 'weekly' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                This Week (Mon–Sun)
              </button>
              <button
                onClick={() => setPeriod('monthly')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  period === 'monthly' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                This Month (1st–End)
              </button>
            </div>

            {/* Ranking Metric */}
            <div className="flex items-center gap-1 rounded-xl bg-slate-800 p-1 border border-slate-700 self-start">
              <button
                onClick={() => setRankBy('consistency')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  rankBy === 'consistency' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Consistency (Qualifying Days)
              </button>
              <button
                onClick={() => setRankBy('solving')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  rankBy === 'solving' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Unique Solves
              </button>
            </div>
          </div>

          {/* Timezone & Fair Play Boundary Notice */}
          <div className="flex items-start justify-between gap-2.5 rounded-xl border border-slate-800/80 bg-slate-850/50 p-3.5 text-xs text-slate-400">
            <div className="flex items-start gap-2.5">
              <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <p>
                  <strong className="text-white">Shared Leaderboard Timezone: Asia/Dhaka.</strong> Server-calculated scores guarantee all friends compete within identical calendar boundaries. Equal scores share equal ranks.
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {rankBy === 'consistency'
                    ? 'Label: Recorded practice (self-reported). Max 1 qualifying day per calendar date.'
                    : 'Label: Manually logged solves (unverified). Deduplicated by normalized problem ID.'}
                </p>
              </div>
            </div>

            <button
              onClick={reloadLeaderboard}
              disabled={leaderboardLoading}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white transition shrink-0"
              title="Refresh server leaderboard"
            >
              <RefreshCw className={`w-4 h-4 ${leaderboardLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Leaderboard Table / Cards */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden">
            {leaderboardLoading ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Calculating server leaderboard...
              </div>
            ) : leaderboardUsers.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No friend activity found in this period. Invite friends to populate your leaderboard.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {leaderboardUsers.map((u) => (
                  <div
                    key={u.userId}
                    onClick={() => setViewingUserId(u.userId)}
                    className={`flex items-center justify-between p-4 sm:p-5 hover:bg-slate-850/60 transition cursor-pointer ${
                      u.isCurrentUser ? 'bg-emerald-500/5' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 sm:gap-4">
                      {/* Rank badge */}
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${
                          u.rank === 1
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : u.rank === 2
                            ? 'bg-slate-300/20 text-slate-200 border border-slate-300/40'
                            : u.rank === 3
                            ? 'bg-amber-700/20 text-amber-500 border border-amber-700/40'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        #{u.rank}
                      </div>

                      <img
                        src={u.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${u.userId}`}
                        alt={u.displayName}
                        className="h-10 w-10 rounded-xl object-cover ring-1 ring-slate-700"
                      />

                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white text-sm sm:text-base">
                            {u.displayName}
                          </span>
                          {u.isCurrentUser && (
                            <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-400">
                              YOU
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-400">
                          <span>@{u.username}</span>
                          <span>&bull;</span>
                          <span className="flex items-center gap-1 text-amber-400">
                            <Flame className="w-3 h-3 fill-current" />
                            {u.currentDailyStreak}d streak
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Score / Metric */}
                    <div className="text-right">
                      <div className="flex items-baseline justify-end gap-1.5">
                        <span className="text-xl sm:text-2xl font-black text-white tracking-tight">
                          {u.score}
                        </span>
                        <span className="text-xs text-slate-400 font-medium">
                          {rankBy === 'consistency' ? 'days' : 'solves'}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {rankBy === 'consistency'
                          ? `Target: ${u.weeklyTarget}d/wk`
                          : `${u.qualifyingDays} practice days`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: FRIENDS LIST & EXACT SEARCH */}
      {activeTab === 'friends' && (
        <div className="space-y-6">
          {/* Exact Username Search Box */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Find a Friend by Exact Username</h3>
            <p className="text-xs text-slate-400">
              No emails are exposed. Search their exact handle to send a mutual practice invitation.
            </p>

            <form onSubmit={handleSearchSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-500" />
                <input
                  type="text"
                  value={searchUsernameInput}
                  onChange={(e) => setSearchUsernameInput(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                  placeholder="e.g. tour_fan"
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={searchLoading}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-xs font-bold text-white shadow-md transition disabled:opacity-50"
              >
                {searchLoading ? 'Searching...' : 'Search'}
              </button>
            </form>

            {searchError && (
              <div className="flex items-center gap-2 rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{searchError}</span>
              </div>
            )}

            {searchResult && (
              <div className="flex items-center justify-between p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 flex-wrap gap-2">
                <div
                  className="cursor-pointer"
                  onClick={() => setViewingUserId(searchResult.userId)}
                >
                  <span className="font-bold text-white text-sm hover:underline">{searchResult.displayName}</span>
                  <span className="block text-xs text-slate-400">@{searchResult.username}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setViewingUserId(searchResult.userId)}
                    className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-850 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white transition"
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>Profile</span>
                  </button>
                  <button
                    onClick={() => sendFriendRequest(searchResult.userId, searchResult.username)}
                    className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Send Request</span>
                  </button>
                  <button
                    onClick={() => blockUser(searchResult.userId, searchResult.username)}
                    className="p-1.5 rounded-xl border border-slate-700 bg-slate-800 text-slate-400 hover:text-rose-400 transition"
                    title="Block User"
                  >
                    <Ban className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Friends List */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-white">Accepted Friends ({friends.length})</h3>
            {friends.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-8 text-center text-xs text-slate-400">
                No friends added yet. Share your invite link or search an exact username to start practicing together.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {friends.map((friend) => (
                  <div
                    key={friend.userId}
                    className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900/60 p-4 hover:border-slate-700 transition"
                  >
                    <div
                      className="flex items-center gap-3 cursor-pointer"
                      onClick={() => setViewingUserId(friend.userId)}
                    >
                      <img
                        src={friend.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${friend.userId}`}
                        alt={friend.displayName}
                        className="h-10 w-10 rounded-xl object-cover ring-1 ring-slate-700"
                      />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-bold text-white text-sm">{friend.displayName}</h4>
                          <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400 border border-emerald-500/20">
                            Lv. {friend.level ?? 0} {friend.title || 'Newcomer'}
                          </span>
                          {friend.ranks?.friends !== undefined && friend.ranks.friends !== 'Unranked' ? (
                            <span className="rounded-md bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold text-indigo-300 border border-indigo-500/20">
                              #{friend.ranks.friends} Friends Rank
                            </span>
                          ) : friend.ranks?.overall !== undefined && friend.ranks.overall !== 'Unranked' ? (
                            <span className="rounded-md bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300 border border-cyan-500/20">
                              #{friend.ranks.overall} Global Rank
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                          <span>@{friend.username}</span>
                          <span className="flex items-center gap-1 text-amber-400 font-semibold">
                            <Flame className="w-3 h-3 fill-current" />
                            {friend.currentDailyStreak}d streak
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => blockUser(friend.userId, friend.username)}
                        className="p-1.5 text-slate-500 hover:text-amber-400 transition"
                        title="Block user"
                      >
                        <Ban className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => removeFriend(friend.userId)}
                        className="p-1.5 text-slate-500 hover:text-rose-400 transition"
                        title="Remove friend"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: COMPARE */}
      {activeTab === 'compare' && (
        <CompareView
          initialTargetUserId={compareTargetUserId}
          onNavigateBack={() => setActiveTab('leaderboard')}
        />
      )}

      {/* TAB 3: REQUESTS */}
      {activeTab === 'requests' && (
        <div className="space-y-6">
          {/* Incoming Requests */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-white">
              Incoming Friend Requests ({pendingIncomingRequests.length})
            </h3>
            {pendingIncomingRequests.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6 text-center text-xs text-slate-400">
                No pending incoming requests.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingIncomingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900/60 p-4"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={req.fromAvatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${req.fromUserId}`}
                        alt={req.fromDisplayName}
                        className="h-9 w-9 rounded-xl object-cover"
                      />
                      <div>
                        <h4 className="font-bold text-white text-sm">{req.fromDisplayName}</h4>
                        <span className="text-xs text-slate-400">@{req.fromUsername}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => acceptFriendRequest(req.id, req.fromUserId, req.fromUsername)}
                        className="flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white transition"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Accept</span>
                      </button>
                      <button
                        onClick={() => rejectFriendRequest(req.id)}
                        className="rounded-xl border border-slate-700 bg-slate-800 p-1.5 text-slate-400 hover:text-rose-400 transition"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Outgoing Requests */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-white">
              Sent Requests ({pendingOutgoingRequests.length})
            </h3>
            {pendingOutgoingRequests.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6 text-center text-xs text-slate-400">
                No sent requests pending.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingOutgoingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900/60 p-4"
                  >
                    <div>
                      <span className="font-bold text-white text-sm">@{req.toUsername}</span>
                      <span className="block text-xs text-slate-500">Sent {new Date(req.createdAt).toLocaleDateString()}</span>
                    </div>
                    <button
                      onClick={() => cancelFriendRequest(req.id)}
                      className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-400 hover:text-white transition"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: BLOCKED USERS */}
      {activeTab === 'blocked' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Blocked Users ({blockedUsers.length})</h3>
            <p className="text-xs text-slate-400">
              Blocked users cannot send you friend requests or see your progress in search.
            </p>

            {blockedUsers.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                You have not blocked any users.
              </div>
            ) : (
              <div className="divide-y divide-slate-800">
                {blockedUsers.map(b => (
                  <div key={b.id} className="flex items-center justify-between py-3">
                    <span className="text-sm font-semibold text-white">@{b.blockedUsername}</span>
                    <button
                      onClick={() => unblockUser(b.blockedUserId)}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-300 hover:text-white"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Friend Profile Modal */}
      {selectedFriendSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl text-slate-100 animate-in fade-in zoom-in-95 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Friend Profile</span>
              <button
                onClick={() => setSelectedFriendSummary(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              <img
                src={selectedFriendSummary.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${selectedFriendSummary.userId}`}
                alt={selectedFriendSummary.displayName}
                className="h-12 w-12 rounded-2xl object-cover ring-2 ring-emerald-500/30"
              />
              <div>
                <h4 className="text-base font-bold text-white">{selectedFriendSummary.displayName}</h4>
                <span className="text-xs text-slate-400">@{selectedFriendSummary.username}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="rounded-xl border border-slate-800 bg-slate-850 p-3">
                <span className="text-[11px] text-slate-400 block">Daily Streak</span>
                <span className="text-xl font-bold text-amber-400">{selectedFriendSummary.currentDailyStreak} days</span>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-850 p-3">
                <span className="text-[11px] text-slate-400 block">Weekly Streak</span>
                <span className="text-xl font-bold text-indigo-400">{selectedFriendSummary.currentWeeklyStreak} weeks</span>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-850 p-3">
                <span className="text-[11px] text-slate-400 block">This Week Practice</span>
                <span className="text-lg font-bold text-white">{selectedFriendSummary.thisWeekQualifyingDays}/{selectedFriendSummary.weeklyTarget} days</span>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-850 p-3">
                <span className="text-[11px] text-slate-400 block">This Month Solves</span>
                <span className="text-lg font-bold text-emerald-400">{selectedFriendSummary.thisMonthSolves} solved</span>
              </div>
            </div>

            <div className="pt-2 text-[11px] text-slate-500 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Private individual problem titles and raw practice notes are hidden.</span>
            </div>
          </div>
        </div>
      )}
      {viewingUserId && (
        <UserProfileModal
          userId={viewingUserId}
          onClose={() => setViewingUserId(null)}
          onCompareWithMe={(targetId) => {
            setViewingUserId(null);
            setCompareTargetUserId(targetId);
            setActiveTab('compare');
          }}
        />
      )}
    </div>
  );
};
