import { adminDb } from './firebaseAdmin';
import { LeaderboardUser } from '../types';
import { getLocalDateString, getMondayOfWeek } from '../lib/streakEngine';
import { getCanonicalProblemKey } from '../lib/canonicalProblem';
import { formatDateInTimezone } from '../lib/timezoneDates';

export interface LeaderboardResult {
  sharedTimezone: string;
  period: 'weekly' | 'monthly';
  periodLabel: string;
  rankBy: 'consistency' | 'solving';
  users: LeaderboardUser[];
  consistencyLabel: string;
  solvingLabel: string;
}

export async function calculateServerLeaderboard(
  userId: string,
  period: 'weekly' | 'monthly' = 'weekly',
  rankBy: 'consistency' | 'solving' = 'consistency'
): Promise<LeaderboardResult> {
  const sharedTz = 'Asia/Dhaka';
  const now = new Date();
  const todayDhaka = getLocalDateString(now, sharedTz);

  // Determine period boundaries
  let startDateStr = '';
  let endDateStr = '';
  let periodLabel = '';

  if (period === 'weekly') {
    startDateStr = getMondayOfWeek(todayDhaka);
    const d = new Date(startDateStr);
    d.setUTCDate(d.getUTCDate() + 6);
    endDateStr = d.toISOString().split('T')[0];
    periodLabel = `Week of ${startDateStr} to ${endDateStr} (Asia/Dhaka)`;
  } else {
    // Monthly: YYYY-MM-01 to end of month
    const [year, month] = todayDhaka.split('-');
    startDateStr = `${year}-${month}-01`;
    const lastDay = new Date(Number(year), Number(month), 0).getDate();
    endDateStr = `${year}-${month}-${String(lastDay).padStart(2, '0')}`;
    periodLabel = `Month of ${year}-${month} (Asia/Dhaka)`;
  }

  // 1. Get blocked users to exclude both ways
  const [blockedByMeSnap, blockedMeSnap] = await Promise.all([
    adminDb.collection('blockedUsers').where('blockerId', '==', userId).get(),
    adminDb.collection('blockedUsers').where('blockedUserId', '==', userId).get()
  ]);

  const blockedUserIds = new Set<string>();
  blockedByMeSnap.forEach((d) => blockedUserIds.add(d.data().blockedUserId));
  blockedMeSnap.forEach((d) => blockedUserIds.add(d.data().blockerId));

  // 2. Get accepted friends
  const friendshipsSnap = await adminDb
    .collection('friendships')
    .where('users', 'array-contains', userId)
    .get();

  const userIdsSet = new Set<string>([userId]);
  friendshipsSnap.forEach((docSnap) => {
    const data = docSnap.data();
    if (Array.isArray(data.users)) {
      data.users.forEach((uid: string) => {
        if (!blockedUserIds.has(uid)) {
          userIdsSet.add(uid);
        }
      });
    }
  });

  const participantIds = Array.from(userIdsSet);

  // 3. Fetch profiles & check privacy
  const leaderboardUsers: LeaderboardUser[] = [];

  for (const uid of participantIds) {
    if (blockedUserIds.has(uid)) continue;

    const userDoc = await adminDb.collection('users').doc(uid).get();
    if (!userDoc.exists) continue;
    const userData = userDoc.data()!;

    // Check privacy: if not current user, must have sharing enabled and activity not private
    const isCur = uid === userId;
    if (!isCur && (
      userData.privacySettings?.shareProgressWithFriends === false ||
      userData.activityVisibility === 'private' ||
      userData.profileVisibility === 'private'
    )) {
      continue; // Skip friend who disabled activity sharing or is private
    }

    // Query logs in period for this user
    const logsSnap = await adminDb
      .collection('practiceLogs')
      .where('userId', '==', uid)
      .where('sessionDate', '>=', startDateStr)
      .where('sessionDate', '<=', endDateStr)
      .get();

    // Group logs by date
    const dayMinutesMap = new Map<string, number>();
    const dayLogsCountMap = new Map<string, number>();
    const solvedSet = new Set<string>();

    logsSnap.forEach((lSnap) => {
      const log = lSnap.data();
      const sDate = log.sessionDate;
      dayMinutesMap.set(sDate, (dayMinutesMap.get(sDate) || 0) + (Number(log.activeMinutes) || 0));
      dayLogsCountMap.set(sDate, (dayLogsCountMap.get(sDate) || 0) + 1);

      if (log.status === 'solved') {
        const { canonicalProblemId } = getCanonicalProblemKey(
          log.platform || 'other',
          log.problemIdentifier || log.id,
          log.problemUrl
        );
        solvedSet.add(canonicalProblemId);
      }
    });

    // Also include solved problems from solvedProblems collection if firstSolvedAt in range (converted to Asia/Dhaka)
    const solvesSnap = await adminDb
      .collection('solvedProblems')
      .where('userId', '==', uid)
      .get();

    solvesSnap.forEach((sDoc) => {
      const sData = sDoc.data();
      const ts = sData.firstSolvedTimestamp || (sData.firstSolvedAt ? new Date(sData.firstSolvedAt).getTime() : 0);
      if (ts > 0) {
        // Convert to Asia/Dhaka local calendar date
        const sDateDhaka = formatDateInTimezone(ts, sharedTz);
        if (sDateDhaka >= startDateStr && sDateDhaka <= endDateStr) {
          solvedSet.add(sData.canonicalProblemId);
        }
      }
    });

    // Qualifying days: totalMinutes >= 5 and logCount >= 1
    let qualifyingDays = 0;
    for (const [sDate, mins] of dayMinutesMap.entries()) {
      if (mins >= 5 && (dayLogsCountMap.get(sDate) || 0) >= 1) {
        qualifyingDays++;
      }
    }

    // Read summary for currentDailyStreak
    let currentDailyStreak = 0;
    let currentWeeklyStreak = 0;
    const summaryDoc = await adminDb.collection('userSummaries').doc(uid).get();
    if (summaryDoc.exists) {
      const sData = summaryDoc.data()!;
      currentDailyStreak = sData.currentDailyStreak || 0;
      currentWeeklyStreak = sData.currentWeeklyStreak || 0;
    }

    const score = rankBy === 'consistency' ? qualifyingDays : solvedSet.size;

    leaderboardUsers.push({
      userId: uid,
      username: userData.username || 'coder',
      displayName: userData.displayName || 'Coder',
      avatarUrl: userData.avatarUrl || '',
      score,
      rank: 1,
      qualifyingDays,
      solvedCount: solvedSet.size,
      weeklyTarget: userData.weeklyTarget || 4,
      currentDailyStreak,
      currentWeeklyStreak,
      isCurrentUser: isCur
    });
  }

  // Sort descending by score; for determinism, secondary sort by username
  leaderboardUsers.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.username.localeCompare(b.username);
  });

  // Calculate ranks with equal rank for ties
  let currentRank = 1;
  for (let i = 0; i < leaderboardUsers.length; i++) {
    if (i > 0 && leaderboardUsers[i].score < leaderboardUsers[i - 1].score) {
      currentRank = i + 1;
    }
    leaderboardUsers[i].rank = currentRank;
  }

  return {
    sharedTimezone: sharedTz,
    period,
    periodLabel,
    rankBy,
    users: leaderboardUsers,
    consistencyLabel: "Recorded practice (self-reported) — at most 1 qualifying day per calendar date",
    solvingLabel: "Manually logged solves (unverified) — deduplicated by normalized problem ID"
  };
}
