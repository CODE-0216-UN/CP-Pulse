import { adminDb } from './firebaseAdmin';
import {
  CodeforcesProblem,
  CodeforcesSubmission,
  UserComparisonData,
  UserPublicProfile,
  SolvedProblemRecord
} from '../types';
import { fetchCodeforcesUserData, getCanonicalCfProblemId } from './codeforcesService';
import { formatDateInTimezone } from '../lib/timezoneDates';

/**
 * Checks if two users are accepted mutual friends
 */
export async function areUsersFriends(u1: string, u2: string): Promise<boolean> {
  if (!u1 || !u2 || u1 === u2) return false;
  const fId = 'friend_' + [u1, u2].sort().join('_');
  const snap = await adminDb.collection('friendships').doc(fId).get();
  return snap.exists;
}

/**
 * Checks if either user has blocked the other
 */
export async function isBlockedEitherWay(u1: string, u2: string): Promise<boolean> {
  if (!u1 || !u2) return false;
  const b1 = await adminDb.collection('blockedUsers').doc(`${u1}_${u2}`).get();
  if (b1.exists) return true;
  const b2 = await adminDb.collection('blockedUsers').doc(`${u2}_${u1}`).get();
  return b2.exists;
}

/**
 * Retrieves a privacy-filtered user profile
 */
export async function getUserPublicProfile(
  targetUserId: string,
  requesterUserId?: string
): Promise<UserPublicProfile> {
  const userDoc = await adminDb.collection('users').doc(targetUserId).get();
  if (!userDoc.exists) {
    throw new Error('User not found.');
  }

  const u = userDoc.data()!;
  const isSelf = requesterUserId === targetUserId;

  // Check blocks
  if (requesterUserId && !isSelf) {
    const blocked = await isBlockedEitherWay(requesterUserId, targetUserId);
    if (blocked) {
      throw new Error('This profile is unavailable.');
    }
  }

  const isFriend = requesterUserId && !isSelf ? await areUsersFriends(requesterUserId, targetUserId) : false;

  const profileVisibility: 'public' | 'friends' | 'private' = u.profileVisibility || 'friends';
  const universityVisibility: 'public' | 'friends' | 'private' = u.universityVisibility || 'friends';
  const activityVisibility: 'public' | 'friends' | 'private' = u.activityVisibility || 'friends';
  const linkedAccountsVisibility: 'public' | 'friends' | 'private' = u.linkedAccountsVisibility || 'friends';
  const allowComparison = u.allowComparison !== false;

  // Enforce overall profile visibility
  if (!isSelf) {
    if (profileVisibility === 'private') {
      throw new Error('This user profile is private.');
    }
    if (profileVisibility === 'friends' && !isFriend) {
      throw new Error('This user profile is visible only to accepted friends.');
    }
  }

  const canViewUniversity = isSelf || (universityVisibility === 'public') || (universityVisibility === 'friends' && isFriend);
  const canViewActivity = isSelf || (activityVisibility === 'public') || (activityVisibility === 'friends' && isFriend);
  const canViewLinkedAccounts = isSelf || (linkedAccountsVisibility === 'public') || (linkedAccountsVisibility === 'friends' && isFriend);

  // Read summary if activity is visible
  let summaryData: any = {};
  if (canViewActivity) {
    const summaryDoc = await adminDb.collection('userSummaries').doc(targetUserId).get();
    if (summaryDoc.exists) {
      summaryData = summaryDoc.data() || {};
    }
  }

  // Load Codeforces stats if handle present, linked accounts are visible, and activity is visible
  let codeforcesStats = null;
  if (u.codeforcesHandle && canViewLinkedAccounts && canViewActivity) {
    try {
      const cfData = await fetchCodeforcesUserData(u.codeforcesHandle, false, u.timezone || 'Asia/Dhaka');
      codeforcesStats = cfData.stats;
    } catch (e) {
      console.warn(`Could not load CF stats for handle ${u.codeforcesHandle}:`, e);
    }
  }

  // Build clean, sanitized public profile (ZERO email, credentials, device tokens, or raw logs)
  const profile: UserPublicProfile = {
    userId: targetUserId,
    username: u.username,
    displayName: u.displayName || u.username,
    avatarUrl: u.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${u.username}`,
    bio: u.bio || '',
    university: canViewUniversity ? u.university || '' : undefined,
    department: canViewUniversity ? u.department || '' : undefined,
    codeforcesHandle: canViewLinkedAccounts ? (u.codeforcesHandle || '') : undefined,
    linkedAccounts: canViewLinkedAccounts ? u.linkedAccounts || {} : undefined,
    linkedAccountsVisibility,
    canViewLinkedAccounts,
    totalUniqueSolves: canViewActivity ? u.totalUniqueSolves || summaryData.thisWeekSolves || 0 : undefined,
    profileVisibility,
    universityVisibility,
    activityVisibility,
    allowComparison,
    isFriend: !!isFriend,
    isSelf: !!isSelf,
    canViewUniversity,
    canViewActivity,
    // CP Pulse Streaks (if visible)
    currentDailyStreak: canViewActivity ? summaryData.currentDailyStreak || 0 : undefined,
    bestDailyStreak: canViewActivity ? summaryData.bestDailyStreak || 0 : undefined,
    currentWeeklyStreak: canViewActivity ? summaryData.currentWeeklyStreak || 0 : undefined,
    bestWeeklyStreak: canViewActivity ? summaryData.bestWeeklyStreak || 0 : undefined,
    weeklyTarget: canViewActivity ? summaryData.weeklyTarget || u.weeklyTarget || 4 : undefined,
    thisWeekMinutes: canViewActivity ? summaryData.thisWeekMinutes || 0 : undefined,
    thisWeekSolves: canViewActivity ? summaryData.thisWeekSolves || 0 : undefined,
    thisMonthMinutes: canViewActivity ? summaryData.thisMonthMinutes || 0 : undefined,
    thisMonthSolves: canViewActivity ? summaryData.thisMonthSolves || 0 : undefined,
    thisMonthQualifyingDays: canViewActivity ? summaryData.thisMonthQualifyingDays || 0 : undefined,
    level: canViewActivity ? (u.level ?? summaryData.level ?? 0) : undefined,
    title: canViewActivity ? (u.title ?? summaryData.title ?? 'Newcomer') : undefined,
    totalXp: canViewActivity ? (u.totalXp ?? summaryData.totalXp ?? 0) : undefined,
    xpBreakdown: canViewActivity ? (u.xpBreakdown ?? summaryData.xpBreakdown) : undefined,
    ranks: canViewActivity ? (u.ranks ?? summaryData.ranks) : undefined,
    codeforcesStats
  };

  return profile;
}

const RATING_BRACKETS = [
  { bracket: '< 1000', minRating: 1, maxRating: 999 },
  { bracket: '1000–1199', minRating: 1000, maxRating: 1199 },
  { bracket: '1200–1399', minRating: 1200, maxRating: 1399 },
  { bracket: '1400–1599', minRating: 1400, maxRating: 1599 },
  { bracket: '1600–1899', minRating: 1600, maxRating: 1899 },
  { bracket: '1900–2199', minRating: 1900, maxRating: 2199 },
  { bracket: '2200–2399', minRating: 2200, maxRating: 2399 },
  { bracket: '2400+', minRating: 2400, maxRating: 9999 },
  { bracket: 'Unrated / Other Judges', minRating: -1, maxRating: -1 }
];

/**
 * Compares two users with privacy enforcement and multi-platform solve deduplication
 */
export async function compareUsers(
  user1Id: string,
  user2Id: string,
  requesterUserId: string,
  options: {
    startDate?: string;
    endDate?: string;
    timezone?: string;
  } = {}
): Promise<UserComparisonData> {
  if (user1Id === user2Id) {
    throw new Error('Please select two different users to compare.');
  }

  // Fetch both public profiles with requester authorization
  const profile1 = await getUserPublicProfile(user1Id, requesterUserId);
  const profile2 = await getUserPublicProfile(user2Id, requesterUserId);

  // Verify comparison opt-in
  if (!profile1.isSelf && !profile1.allowComparison) {
    throw new Error(`${profile1.displayName} has disabled user comparison.`);
  }
  if (!profile2.isSelf && !profile2.allowComparison) {
    throw new Error(`${profile2.displayName} has disabled user comparison.`);
  }

  // Load CF submissions for both users
  let subs1: CodeforcesSubmission[] = [];
  let cfStats1 = profile1.codeforcesStats || null;
  if (profile1.codeforcesHandle && profile1.canViewActivity) {
    try {
      const data1 = await fetchCodeforcesUserData(profile1.codeforcesHandle);
      subs1 = data1.submissions;
      cfStats1 = data1.stats;
    } catch (e) {
      console.warn("Could not load submissions for user 1:", e);
    }
  }

  let subs2: CodeforcesSubmission[] = [];
  let cfStats2 = profile2.codeforcesStats || null;
  if (profile2.codeforcesHandle && profile2.canViewActivity) {
    try {
      const data2 = await fetchCodeforcesUserData(profile2.codeforcesHandle);
      subs2 = data2.submissions;
      cfStats2 = data2.stats;
    } catch (e) {
      console.warn("Could not load submissions for user 2:", e);
    }
  }

  const canViewAct1 = profile1.canViewActivity;
  const canViewAct2 = profile2.canViewActivity;

  const sharedTz = options?.timezone || 'Asia/Dhaka';
  const startDateStr = options?.startDate;
  const endDateStr = options?.endDate;

  function isWithinDateRange(timestampMs: number): boolean {
    if (!timestampMs || timestampMs <= 0) return false;
    const dateStr = formatDateInTimezone(timestampMs, sharedTz);
    if (startDateStr && dateStr < startDateStr) return false;
    if (endDateStr && dateStr > endDateStr) return false;
    return true;
  }

  // Only query solvedProblems collections if authorized by privacy settings
  const [solvesSnap1, solvesSnap2] = await Promise.all([
    canViewAct1 ? adminDb.collection('solvedProblems').where('userId', '==', user1Id).get() : Promise.resolve(null),
    canViewAct2 ? adminDb.collection('solvedProblems').where('userId', '==', user2Id).get() : Promise.resolve(null)
  ]);

  // Map solved problems for User 1 (only if authorized)
  const solvedMap1: Record<string, { title: string; rating?: number; contestId?: number; index?: string }> = {};

  if (canViewAct1) {
    // First seed from Codeforces submissions (filtered by date range if specified)
    for (const s of subs1) {
      if (s.verdict === 'OK') {
        const subTimeMs = s.creationTimeSeconds * 1000;
        if ((startDateStr || endDateStr) && !isWithinDateRange(subTimeMs)) {
          continue;
        }
        const cId = getCanonicalCfProblemId(s.problem);
        if (!solvedMap1[cId]) {
          solvedMap1[cId] = {
            title: s.problem.name,
            rating: s.problem.rating,
            contestId: s.problem.contestId,
            index: s.problem.index
          };
        }
      }
    }

    // Then merge from solvedProblems (filtered by date range if specified)
    if (solvesSnap1) {
      solvesSnap1.forEach((doc) => {
        const data = doc.data() as SolvedProblemRecord;
        const ts = data.firstSolvedTimestamp || (data.firstSolvedAt ? new Date(data.firstSolvedAt).getTime() : 0);
        if ((startDateStr || endDateStr) && !isWithinDateRange(ts)) {
          return;
        }
        if (!solvedMap1[data.canonicalProblemId]) {
          solvedMap1[data.canonicalProblemId] = {
            title: data.problemTitle,
            rating: data.rating
          };
        }
      });
    }
  }

  // Map solved problems for User 2 (only if authorized)
  const solvedMap2: Record<string, { title: string; rating?: number; contestId?: number; index?: string }> = {};

  if (canViewAct2) {
    for (const s of subs2) {
      if (s.verdict === 'OK') {
        const subTimeMs = s.creationTimeSeconds * 1000;
        if ((startDateStr || endDateStr) && !isWithinDateRange(subTimeMs)) {
          continue;
        }
        const cId = getCanonicalCfProblemId(s.problem);
        if (!solvedMap2[cId]) {
          solvedMap2[cId] = {
            title: s.problem.name,
            rating: s.problem.rating,
            contestId: s.problem.contestId,
            index: s.problem.index
          };
        }
      }
    }

    if (solvesSnap2) {
      solvesSnap2.forEach((doc) => {
        const data = doc.data() as SolvedProblemRecord;
        const ts = data.firstSolvedTimestamp || (data.firstSolvedAt ? new Date(data.firstSolvedAt).getTime() : 0);
        if ((startDateStr || endDateStr) && !isWithinDateRange(ts)) {
          return;
        }
        if (!solvedMap2[data.canonicalProblemId]) {
          solvedMap2[data.canonicalProblemId] = {
            title: data.problemTitle,
            rating: data.rating
          };
        }
      });
    }
  }

  // Find common and unique problems only when both users allow activity viewing
  const commonSolvedProblems: any[] = [];
  const user1OnlyProblems: any[] = [];
  const user2OnlyProblems: any[] = [];

  if (canViewAct1 && canViewAct2) {
    for (const [cId, prob] of Object.entries(solvedMap1)) {
      if (solvedMap2[cId]) {
        commonSolvedProblems.push({ canonicalId: cId, ...prob });
      } else {
        user1OnlyProblems.push({ canonicalId: cId, ...prob });
      }
    }

    for (const [cId, prob] of Object.entries(solvedMap2)) {
      if (!solvedMap1[cId]) {
        user2OnlyProblems.push({ canonicalId: cId, ...prob });
      }
    }
  }

  // Compute difficulty distribution respecting activity authorization
  const difficultyDistribution = RATING_BRACKETS.map(b => {
    let u1Count = 0;
    if (canViewAct1) {
      for (const [cId, prob] of Object.entries(solvedMap1)) {
        const isCf = cId.startsWith('codeforces:');
        const r = typeof prob.rating === 'number' && prob.rating > 0 && isCf ? prob.rating : -1;
        if (b.minRating === -1) {
          if (r === -1) u1Count++;
        } else {
          if (r >= b.minRating && r <= b.maxRating) u1Count++;
        }
      }
    }

    let u2Count = 0;
    if (canViewAct2) {
      for (const [cId, prob] of Object.entries(solvedMap2)) {
        const isCf = cId.startsWith('codeforces:');
        const r = typeof prob.rating === 'number' && prob.rating > 0 && isCf ? prob.rating : -1;
        if (b.minRating === -1) {
          if (r === -1) u2Count++;
        } else {
          if (r >= b.minRating && r <= b.maxRating) u2Count++;
        }
      }
    }

    return {
      bracket: b.bracket,
      minRating: b.minRating,
      maxRating: b.maxRating,
      user1Count: u1Count,
      user2Count: u2Count
    };
  });

  return {
    user1: {
      profile: profile1,
      codeforcesStats: cfStats1,
      submissions: subs1.slice(0, 100),
      solvedProblemsMap: solvedMap1
    },
    user2: {
      profile: profile2,
      codeforcesStats: cfStats2,
      submissions: subs2.slice(0, 100),
      solvedProblemsMap: solvedMap2
    },
    commonSolvedProblems: commonSolvedProblems.slice(0, 100),
    user1OnlyProblems: user1OnlyProblems.slice(0, 100),
    user2OnlyProblems: user2OnlyProblems.slice(0, 100),
    difficultyDistribution,
    startDate: startDateStr,
    endDate: endDateStr
  };
}
