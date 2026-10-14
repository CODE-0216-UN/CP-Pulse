import { adminDb } from './firebaseAdmin';
import { UserProfile, UserSummary } from '../types';
import { formatDateInTimezone, getCurrentMonthInTimezone } from '../lib/timezoneDates';
import { sanitizeFirestorePayload } from '../lib/firestoreUtils';
import { acquireDistributedLock, releaseDistributedLock } from './distributedLockService';

export const SHARED_TIMEZONE = 'Asia/Dhaka';

export interface UserRankings {
  overall: number | 'Unranked';
  friends: number | 'Unranked';
  solving: number | 'Unranked';
  solvingMonthly: number | 'Unranked';
  contest: number | 'Unranked';
  solvingRankStatus?: 'eligible' | 'partial_history' | 'importing';
  coverageWarning?: string | null;
}

export interface RankedCandidate {
  userId: string;
  username: string;
  competitiveXp: number; // Verified solves XP + Verified contest XP ONLY (habit XP excluded)
  totalXp: number;       // For Personal Level Lv. 0–999
  totalSolves: number;   // Verified unique solves
  monthlySolves: number; // Verified unique solves this month
  contestCount: number;  // Verified contest participation count
  isPartialHistory: boolean;
  completenessState?: 'complete' | 'partial_truncated' | 'empty' | 'importing';
  isMonthlyEligible: boolean;
}

let lastRanksRecalculatedAt = 0;
const RANKS_RECALCULATE_COOLDOWN_MS = 10000; // 10s cooldown to throttle excessive recalculation

/**
 * Computes standard competition ranking for an array of items with a score accessor.
 * Equal scores receive equal rank numbers (e.g. 1, 1, 3).
 * Secondary ordering controls deterministic display order but never alters rank numbers.
 * Scores <= 0 receive 'Unranked'.
 */
export function assignCompetitionRanks<T>(
  items: T[],
  getScore: (item: T) => number,
  getSecondaryKey: (item: T) => string
): { item: T; rank: number | 'Unranked' }[] {
  const sorted = [...items].sort((a, b) => {
    const diff = getScore(b) - getScore(a);
    if (diff !== 0) return diff;
    return getSecondaryKey(a).localeCompare(getSecondaryKey(b));
  });

  const results: { item: T; rank: number | 'Unranked' }[] = [];
  let currentRank = 1;

  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    const score = getScore(cur);
    if (score <= 0) {
      results.push({ item: cur, rank: 'Unranked' });
      continue;
    }

    if (i > 0) {
      const prev = sorted[i - 1];
      if (getScore(prev) === score) {
        // Equal score receives equal rank (e.g. 1, 1, 3...)
        results.push({ item: cur, rank: results[i - 1].rank });
        continue;
      } else {
        currentRank = i + 1;
      }
    }

    results.push({ item: cur, rank: currentRank });
  }

  return results;
}

/**
 * Recalculates all four server-authoritative ranks across the platform:
 * 1. Global Rank: based on competitive XP (verified solves + verified contests; EXCLUDES habit XP)
 * 2. Friends Rank: based on competitive XP among accepted unblocked friends + self (EXCLUDES habit XP)
 * 3. Solving Rank: based only on eligible verified canonical solves (All Time & Monthly).
 *    If history is partial/truncated, exact lifetime solving rank is 'Unranked'.
 * 4. Contest Rank: based only on authentic verified contest rounds ('Unranked' if 0 contests).
 */
export async function recalculateAllUserRanks(_force = false): Promise<void> {
  const lockKey = 'recalculate_all_user_ranks';
  const lock = await acquireDistributedLock(lockKey);
  if (!lock.acquired) {
    return; // Already running in another execution
  }

  try {
    const currentMonthDhaka = getCurrentMonthInTimezone(SHARED_TIMEZONE);
    // Start of current month in Asia/Dhaka
    const startOfCurrentMonthMs = new Date(`${currentMonthDhaka}-01T00:00:00+06:00`).getTime();

    // 1. Fetch all users
    const usersSnap = await adminDb.collection('users').get();
    const candidates: RankedCandidate[] = [];

    for (const docSnap of usersSnap.docs) {
      const u = docSnap.data() as UserProfile;
      const uid = docSnap.id;
      const isCfVerified = u.linkedAccounts?.codeforces?.verificationStatus === 'ownership_verified';

      // Partial history check using structured coverage metadata
      const coverage = u.linkedAccounts?.codeforces?.historyCoverage;
      const completenessState = u.linkedAccounts?.codeforces?.completenessState;
      const isCompleteHistory = u.linkedAccounts?.codeforces?.isCompleteHistory !== false && completenessState !== 'partial_truncated' && completenessState !== 'importing';
      const isPartialHistory = isCfVerified && (coverage === 'partial_truncated' || completenessState === 'partial_truncated' || completenessState === 'importing' || !isCompleteHistory);

      let verifiedSolvesCount = 0;
      let monthlySolvesCount = 0;
      let oldestSolvedTimestamp = Infinity;

      if (isCfVerified) {
        const solvesSnap = await adminDb
          .collection('solvedProblems')
          .where('userId', '==', uid)
          .where('verified', '==', true)
          .get();

        solvesSnap.forEach((sDoc) => {
          const s = sDoc.data();
          verifiedSolvesCount++;
          const ts = s.firstSolvedTimestamp || (s.firstSolvedAt ? new Date(s.firstSolvedAt).getTime() : 0);
          if (ts > 0) {
            if (ts < oldestSolvedTimestamp) oldestSolvedTimestamp = ts;
            const sMonth = formatDateInTimezone(ts, SHARED_TIMEZONE).slice(0, 7);
            if (sMonth === currentMonthDhaka) {
              monthlySolvesCount++;
            }
          }
        });
      }

      // Authentic contest count from active ledger entries
      let contestCount = 0;
      if (isCfVerified) {
        const contestSnap = await adminDb
          .collection('xpLedger')
          .where('userId', '==', uid)
          .where('eventType', '==', 'verified_contest_participation')
          .where('status', '==', 'active')
          .get();
        contestCount = contestSnap.size;
      }

      // Competitive XP: verified solve XP + verified contest XP ONLY (habit XP excluded!)
      const solvesXp = Number(u.xpBreakdown?.solvesXp || 0);
      const contestXp = Number(u.xpBreakdown?.contestXp || 0);
      const competitiveXp = isCfVerified ? (solvesXp + contestXp) : 0;
      const totalXp = Number(u.totalXp) || 0;

      // Monthly metrics eligibility
      const isMonthlyEligible = !isPartialHistory || oldestSolvedTimestamp <= startOfCurrentMonthMs;

      candidates.push({
        userId: uid,
        username: u.username || 'user',
        competitiveXp,
        totalXp,
        totalSolves: verifiedSolvesCount,
        monthlySolves: monthlySolvesCount,
        contestCount,
        isPartialHistory,
        completenessState,
        isMonthlyEligible
      });
    }

    // 2. Global Rank: Ranked by competitive XP (verified solves + verified contests)
    const globalRanked = assignCompetitionRanks(
      candidates,
      (c) => (c.isPartialHistory ? 0 : c.competitiveXp),
      (c) => c.username
    );
    const globalRankMap = new Map<string, number | 'Unranked'>();
    globalRanked.forEach(({ item, rank }) => globalRankMap.set(item.userId, rank));

    // 3. Solving Rank All Time:
    // Ranked by verified canonical solves. Partial history users receive 'Unranked'.
    const solvingRanked = assignCompetitionRanks(
      candidates,
      (c) => (c.isPartialHistory ? 0 : c.totalSolves),
      (c) => c.username
    );
    const solvingRankMap = new Map<string, number | 'Unranked'>();
    solvingRanked.forEach(({ item, rank }) => solvingRankMap.set(item.userId, rank));

    // 3b. Solving Rank Monthly:
    // Ranked by monthly solves. If user's history does not cover the month, 'Unranked'.
    const monthlySolvingRanked = assignCompetitionRanks(
      candidates,
      (c) => (c.isMonthlyEligible ? c.monthlySolves : 0),
      (c) => c.username
    );
    const monthlySolvingRankMap = new Map<string, number | 'Unranked'>();
    monthlySolvingRanked.forEach(({ item, rank }) => monthlySolvingRankMap.set(item.userId, rank));

    // 4. Contest Rank:
    // Ranked by authentic contest count. If 0 contests, 'Unranked'.
    const contestRanked = assignCompetitionRanks(
      candidates,
      (c) => c.contestCount,
      (c) => c.username
    );
    const contestRankMap = new Map<string, number | 'Unranked'>();
    contestRanked.forEach(({ item, rank }) => {
      contestRankMap.set(item.userId, item.contestCount > 0 ? rank : 'Unranked');
    });

    // 5. Friends Rank:
    // Per-user ranking among accepted, unblocked friends + self based on competitive XP (excluding habit XP).
    const [friendshipsSnap, blockedSnap] = await Promise.all([
      adminDb.collection('friendships').get(),
      adminDb.collection('blockedUsers').get()
    ]);

    const blockedPairs = new Set<string>();
    blockedSnap.forEach((d) => {
      const b = d.data();
      blockedPairs.add(`${b.blockerId}_${b.blockedUserId}`);
      blockedPairs.add(`${b.blockedUserId}_${b.blockerId}`);
    });

    const friendsMap = new Map<string, Set<string>>();
    friendshipsSnap.forEach((d) => {
      const f = d.data();
      if (Array.isArray(f.users) && f.users.length === 2) {
        const [u1, u2] = f.users;
        if (!blockedPairs.has(`${u1}_${u2}`)) {
          if (!friendsMap.has(u1)) friendsMap.set(u1, new Set());
          if (!friendsMap.has(u2)) friendsMap.set(u2, new Set());
          friendsMap.get(u1)!.add(u2);
          friendsMap.get(u2)!.add(u1);
        }
      }
    });

    const candidateMap = new Map<string, RankedCandidate>();
    candidates.forEach((c) => candidateMap.set(c.userId, c));

    const nowIso = new Date().toISOString();

    // 6. Save computed ranks to each user and summary document in batches
    let batch = adminDb.batch();
    let batchCount = 0;

    for (const c of candidates) {
      const uid = c.userId;
      const friendIds = friendsMap.get(uid) || new Set<string>();
      const cohort: RankedCandidate[] = [c];
      for (const fId of friendIds) {
        const fCandidate = candidateMap.get(fId);
        if (fCandidate) cohort.push(fCandidate);
      }

      // Rank cohort by competitive XP
      const cohortRanked = assignCompetitionRanks(
        cohort,
        (item) => item.competitiveXp,
        (item) => item.username
      );
      const selfFriendsRank = cohortRanked.find((cr) => cr.item.userId === uid)?.rank || 'Unranked';

      const isImporting = c.completenessState === 'importing';
      const isPartial = c.isPartialHistory;

      const userRanks: UserRankings = {
        overall: isPartial ? 'Unranked' : (globalRankMap.get(uid) || 'Unranked'),
        friends: isPartial ? 'Unranked' : selfFriendsRank,
        solving: isPartial ? 'Unranked' : (solvingRankMap.get(uid) || 'Unranked'),
        solvingMonthly: monthlySolvingRankMap.get(uid) || 'Unranked',
        contest: contestRankMap.get(uid) || 'Unranked',
        solvingRankStatus: isPartial ? (isImporting ? 'importing' : 'partial_history') : 'eligible',
        coverageWarning: isPartial
          ? (isImporting
              ? 'History import in progress. Exact lifetime ranks will unlock once backfill completes.'
              : 'Your Codeforces history is incomplete, so lifetime rank is temporarily unavailable.')
          : null
      };

      batch.set(
        adminDb.collection('users').doc(uid),
        sanitizeFirestorePayload({
          ranks: userRanks,
          updatedAt: nowIso
        }),
        { merge: true }
      );
      batchCount++;

      batch.set(
        adminDb.collection('userSummaries').doc(uid),
        sanitizeFirestorePayload({
          ranks: userRanks,
          updatedAt: nowIso
        }),
        { merge: true }
      );
      batchCount++;

      if (batchCount >= 400) {
        await batch.commit();
        batch = adminDb.batch();
        batchCount = 0;
      }
    }

    if (batchCount > 0) {
      await batch.commit();
    }

    lastRanksRecalculatedAt = Date.now();
  } finally {
    await releaseDistributedLock(lockKey, lock.claimId);
  }
}
