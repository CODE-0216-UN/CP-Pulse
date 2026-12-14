import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { BlockedUser, FriendRequest, Friendship, LeaderboardUser, UserSummary } from '../types';
import { DEMO_FRIENDS_SUMMARIES } from '../lib/demoData';
import { apiFetch } from '../lib/apiClient';
import { watchSavedData, refreshSavedData } from '../lib/clientStorage';

interface FriendsContextType {
  friends: UserSummary[];
  blockedUsers: BlockedUser[];
  pendingIncomingRequests: FriendRequest[];
  pendingOutgoingRequests: FriendRequest[];
  loading: boolean;
  searchResult: { userId: string; username: string; displayName: string; avatarUrl?: string } | null;
  searchLoading: boolean;
  searchError: string | null;
  searchExactUsername: (queryUsername: string) => Promise<void>;
  sendFriendRequest: (targetUserId: string, targetUsername: string) => Promise<void>;
  acceptFriendRequest: (requestId: string, fromUserId?: string, fromUsername?: string) => Promise<void>;
  rejectFriendRequest: (requestId: string) => Promise<void>;
  cancelFriendRequest: (requestId: string) => Promise<void>;
  removeFriend: (friendUserId: string) => Promise<void>;
  blockUser: (targetUserId: string, targetUsername: string) => Promise<void>;
  unblockUser: (targetUserId: string) => Promise<void>;
  fetchServerLeaderboard: (period: 'weekly' | 'monthly', rankBy: 'consistency' | 'solving') => Promise<LeaderboardUser[]>;
  selectedFriendSummary: UserSummary | null;
  setSelectedFriendSummary: (summary: UserSummary | null) => void;
  inviteLink: string;
}

const FriendsContext = createContext<FriendsContextType | undefined>(undefined);

export const FriendsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, userProfile, isDemoMode } = useAuth();
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [friendSummaries, setFriendSummaries] = useState<UserSummary[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
  const [loading, setLoading] = useState(true);

  // Search state
  const [searchResult, setSearchResult] = useState<{ userId: string; username: string; displayName: string; avatarUrl?: string } | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Selected friend for modal
  const [selectedFriendSummary, setSelectedFriendSummary] = useState<UserSummary | null>(null);

  // Load Friend Requests, Friendships & Blocked Users
  useEffect(() => {
    if (isDemoMode) {
      setFriendSummaries(DEMO_FRIENDS_SUMMARIES);
      setIncomingRequests([]);
      setOutgoingRequests([]);
      setBlockedUsers([]);
      setLoading(false);
      return;
    }

    if (!user) {
      setFriendships([]);
      setFriendSummaries([]);
      setBlockedUsers([]);
      setIncomingRequests([]);
      setOutgoingRequests([]);
      setLoading(false);
      return;
    }

    setFriendships([]);
    setFriendSummaries([]);
    setBlockedUsers([]);
    setIncomingRequests([]);
    setOutgoingRequests([]);
    setLoading(true);
    return watchSavedData<{
      friendships: Friendship[];
      friendSummaries: UserSummary[];
      incomingRequests: FriendRequest[];
      outgoingRequests: FriendRequest[];
      blockedUsers: BlockedUser[];
    }>(user, 'friends', data => {
      setFriendships(data.friendships);
      setFriendSummaries(data.friendSummaries);
      setIncomingRequests(data.incomingRequests);
      setOutgoingRequests(data.outgoingRequests);
      setBlockedUsers(data.blockedUsers);
      setLoading(false);
    }, error => {
      console.warn('Could not load friendships:', error);
      setLoading(false);
    });
  }, [user, isDemoMode]);

  // Exact username search
  const searchExactUsername = async (queryUsername: string) => {
    const clean = queryUsername.toLowerCase().trim().replace(/[^a-z0-9_]/g, '');
    if (!clean || clean.length < 3) {
      setSearchError("Please enter an exact username (3+ characters).");
      setSearchResult(null);
      return;
    }

    if (userProfile && clean === userProfile.username.toLowerCase()) {
      setSearchError("That's your own username!");
      setSearchResult(null);
      return;
    }

    setSearchLoading(true);
    setSearchError(null);
    setSearchResult(null);

    try {
      const idToken = user ? await user.getIdToken() : '';
      const res = await apiFetch(`/api/friends/search?username=${encodeURIComponent(clean)}`, {
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : {}
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setSearchError(data.error || `No user found with exact handle "${clean}".`);
        setSearchResult(null);
      } else {
        setSearchResult(data.user);
      }
    } catch (err: any) {
      setSearchError(err.message || "Error searching username. Please try again.");
    } finally {
      setSearchLoading(false);
    }
  };

  const sendFriendRequest = async (targetUserId: string, targetUsername: string) => {
    if (!user || !userProfile) throw new Error("Must be logged in.");

    // Check if user already blocked target
    if (blockedUsers.some(b => b.blockedUserId === targetUserId)) {
      throw new Error("You cannot send friend requests to a blocked user.");
    }

    const idToken = await user.getIdToken();
    const res = await apiFetch('/api/friends/request', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${idToken}`
      },
      body: JSON.stringify({ targetUserId, targetUsername })
    });
      if (res.ok) refreshSavedData('friends');

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      throw new Error(data.error || "Failed to send friend request.");
    }

    setSearchResult(null);
  };

  const acceptFriendRequest = async (requestId: string, _fromUserId?: string, _fromUsername?: string) => {
    if (!user || !userProfile) return;
    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/friends/respond', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ action: 'accept', requestId })
      });
      if (res.ok) refreshSavedData('friends');
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to accept friend request.");
      }
    } catch (err: any) {
      console.error("Accept friend request error:", err);
      throw err;
    }
  };

  const rejectFriendRequest = async (requestId: string) => {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/friends/respond', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ action: 'reject', requestId })
      });
      if (res.ok) refreshSavedData('friends');
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to reject friend request.");
      }
    } catch (err: any) {
      console.error("Reject friend request error:", err);
      throw err;
    }
  };

  const cancelFriendRequest = async (requestId: string) => {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/friends/respond', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ action: 'cancel', requestId })
      });
      if (res.ok) refreshSavedData('friends');
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to cancel friend request.");
      }
    } catch (err: any) {
      console.error("Cancel friend request error:", err);
      throw err;
    }
  };

  const removeFriend = async (friendUserId: string) => {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/friends/respond', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ action: 'remove', friendUserId })
      });
      if (res.ok) refreshSavedData('friends');
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to remove friend.");
      }
      setFriendSummaries((prev) => prev.filter((f) => f.userId !== friendUserId));
    } catch (err: any) {
      console.error("Remove friend error:", err);
      throw err;
    }
  };

  const blockUser = async (targetUserId: string, targetUsername: string) => {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/friends/block', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ targetUserId, targetUsername })
      });
      if (res.ok) refreshSavedData('friends');
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to block user.");
      }
      setFriendSummaries((prev) => prev.filter((f) => f.userId !== targetUserId));
    } catch (err: any) {
      console.error("Block user error:", err);
      throw err;
    }
  };

  const unblockUser = async (targetUserId: string) => {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/friends/unblock', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ targetUserId })
      });
      if (res.ok) refreshSavedData('friends');
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to unblock user.");
      }
    } catch (err: any) {
      console.error("Unblock user error:", err);
      throw err;
    }
  };

  // Fetch Server-Authoritative Leaderboard (Calculated on backend in Asia/Dhaka)
  const fetchServerLeaderboard = async (
    period: 'weekly' | 'monthly',
    rankBy: 'consistency' | 'solving'
  ): Promise<LeaderboardUser[]> => {
    if (isDemoMode) {
      // In demo mode, calculate from DEMO_FRIENDS_SUMMARIES
      const mapped: LeaderboardUser[] = DEMO_FRIENDS_SUMMARIES.map((item) => {
        const isCur = item.userId === 'demo_user_101';
        const qDays = period === 'weekly' ? item.thisWeekQualifyingDays : item.thisMonthQualifyingDays;
        const sCount = period === 'weekly' ? item.thisWeekSolves : item.thisMonthSolves;
        return {
          userId: item.userId,
          username: item.username,
          displayName: item.displayName,
          avatarUrl: item.avatarUrl,
          score: rankBy === 'consistency' ? qDays : sCount,
          rank: 1,
          qualifyingDays: qDays,
          solvedCount: sCount,
          weeklyTarget: item.weeklyTarget,
          currentDailyStreak: item.currentDailyStreak,
          currentWeeklyStreak: item.currentWeeklyStreak,
          isCurrentUser: isCur
        };
      });

      mapped.sort((a, b) => b.score - a.score || b.currentDailyStreak - a.currentDailyStreak);
      let curRank = 1;
      for (let i = 0; i < mapped.length; i++) {
        if (i > 0 && mapped[i].score < mapped[i - 1].score) curRank = i + 1;
        mapped[i].rank = curRank;
      }
      return mapped;
    }

    if (!user) return [];

    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch(`/api/leaderboard-calc?period=${period}&rankBy=${rankBy}`, {
        headers: { 'Authorization': `Bearer ${idToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.leaderboard?.users) {
          return data.leaderboard.users;
        }
      }
    } catch (err) {
      console.warn("Could not fetch server-calculated leaderboard:", err);
    }

    return [];
  };

  const inviteLink = React.useMemo(() => {
    if (typeof window === 'undefined') return '';
    const uname = userProfile?.username || 'user';
    return `${window.location.origin}/?invite=${encodeURIComponent(uname)}`;
  }, [userProfile]);

  return (
    <FriendsContext.Provider
      value={{
        friends: friendSummaries,
        blockedUsers,
        pendingIncomingRequests: incomingRequests,
        pendingOutgoingRequests: outgoingRequests,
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
      }}
    >
      {children}
    </FriendsContext.Provider>
  );
};

export function useFriends() {
  const context = useContext(FriendsContext);
  if (!context) throw new Error('useFriends must be used within FriendsProvider');
  return context;
}
