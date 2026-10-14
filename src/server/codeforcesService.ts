import { adminDb } from './firebaseAdmin';
import {
  CodeforcesProblem,
  CodeforcesRatingChange,
  CodeforcesStats,
  CodeforcesSubmission,
  CodeforcesUserInfo
} from '../types';
import { getLocalDateString } from '../lib/streakEngine';

// In-memory cache for Codeforces data
interface CachedCfData {
  handle: string;
  stats: CodeforcesStats;
  submissions: CodeforcesSubmission[];
  isCompleteHistory: boolean;
  historyCoverage: string;
  cachedAt: number;
}

const memoryCache = new Map<string, CachedCfData>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes cache
let lastApiCallTimestamp = 0;

/**
 * Throttle requests to Codeforces to respect their 1-request-per-2-second rate limit
 */
async function throttleCodeforcesCall(): Promise<void> {
  const now = Date.now();
  const timeSinceLast = now - lastApiCallTimestamp;
  if (timeSinceLast < 1500) {
    const delay = 1500 - timeSinceLast;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  lastApiCallTimestamp = Date.now();
}

/**
 * Lightweight public-profile lookup. This must be used for onboarding and
 * handle changes so those requests never download a user's submission history.
 */
export async function validateCodeforcesHandle(handle: string): Promise<CodeforcesUserInfo> {
  const cleanHandle = String(handle || '').trim();
  if (!cleanHandle) {
    const err: any = new Error('Codeforces handle cannot be empty.');
    err.code = 'HANDLE_NOT_FOUND';
    throw err;
  }

  await throttleCodeforcesCall();
  try {
    const response = await fetch(
      `https://codeforces.com/api/user.info?handles=${encodeURIComponent(cleanHandle)}`,
      { headers: { 'User-Agent': 'CPPulseApp/1.0' } }
    );
    const body = await response.json().catch(() => null);
    if (!response.ok || body?.status !== 'OK' || !Array.isArray(body.result) || body.result.length === 0) {
      const notFound = response.status === 400 || /not found/i.test(String(body?.comment || ''));
      const err: any = new Error(
        notFound
          ? `Codeforces handle "${cleanHandle}" was not found.`
          : `Codeforces is temporarily unavailable (${response.status}).`
      );
      err.code = notFound ? 'HANDLE_NOT_FOUND' : 'TRANSIENT_ERROR';
      throw err;
    }

    const user = body.result[0];
    return {
      handle: user.handle,
      rating: user.rating,
      maxRating: user.maxRating,
      rank: user.rank,
      maxRank: user.maxRank,
      avatar: user.avatar || user.titlePhoto,
      titlePhoto: user.titlePhoto,
      firstName: user.firstName,
      lastName: user.lastName,
      organization: user.organization,
      city: user.city,
      country: user.country,
      contribution: user.contribution
    };
  } catch (error: any) {
    if (error?.code) throw error;
    const err: any = new Error(error?.message || 'Could not reach Codeforces.');
    err.code = 'TRANSIENT_ERROR';
    throw err;
  }
}

export async function fetchCodeforcesRatingHistory(handle: string): Promise<CodeforcesRatingChange[]> {
  const cleanHandle = String(handle || '').trim();
  await throttleCodeforcesCall();
  const response = await fetch(
    `https://codeforces.com/api/user.rating?handle=${encodeURIComponent(cleanHandle)}`,
    { headers: { 'User-Agent': 'CPPulseApp/1.0' } }
  );
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.status !== 'OK' || !Array.isArray(body.result)) return [];
  return body.result.map((rating: any) => ({
    contestId: rating.contestId,
    contestName: rating.contestName,
    handle: rating.handle,
    rank: rating.rank,
    ratingUpdateTimeSeconds: rating.ratingUpdateTimeSeconds,
    oldRating: rating.oldRating,
    newRating: rating.newRating
  }));
}

import { normalizeCodeforcesProblemId } from '../lib/canonicalProblem';

/**
 * Normalizes Codeforces problem to canonical ID: codeforces:{contestId}{Index}
 */
export function getCanonicalCfProblemId(problem: CodeforcesProblem): string {
  const cId = problem.contestId || 'gym';
  const idx = String(problem.index || '').toUpperCase().trim();
  return normalizeCodeforcesProblemId(`${cId}${idx}`);
}

/**
 * Normalizes coverage metadata so live and cached responses have identical semantics.
 * Missing legacy coverage metadata MUST NOT default to complete.
 */
function normalizeCoverageSemantics(
  rawComplete: boolean | undefined | null,
  submissionsFetched: number,
  submissionsRetained: number,
  pageLimitReached: boolean
): { isComplete: boolean; completenessState: 'complete' | 'partial_truncated' | 'empty'; truncationReason?: string; historyCoverage: string } {
  if (submissionsFetched === 0) {
    return {
      isComplete: true,
      completenessState: 'empty',
      historyCoverage: 'No submissions found on Codeforces'
    };
  }

  // If page limit reached (>5,000) or fewer retained than fetched
  if (pageLimitReached || submissionsRetained < submissionsFetched) {
    const reason = pageLimitReached
      ? 'Interactive sync limit reached; full history import is still required'
      : `Recent ${submissionsRetained} submissions retained (${submissionsFetched} total)`;
    return {
      isComplete: false,
      completenessState: 'partial_truncated',
      truncationReason: reason,
      historyCoverage: `Partial history: ${reason}`
    };
  }

  // If rawComplete is missing/undefined, never default to true
  if (rawComplete === undefined || rawComplete === null) {
    return {
      isComplete: false,
      completenessState: 'partial_truncated',
      truncationReason: 'Legacy coverage metadata absent',
      historyCoverage: 'Partial history (legacy unverified coverage)'
    };
  }

  if (rawComplete === false) {
    return {
      isComplete: false,
      completenessState: 'partial_truncated',
      truncationReason: 'History truncated by system limits',
      historyCoverage: `Partial history (retained ${submissionsRetained})`
    };
  }

  return {
    isComplete: true,
    completenessState: 'complete',
    historyCoverage: 'Complete official history (Codeforces REST API)'
  };
}

/**
 * Fetches user info, rating history, and submissions from official Codeforces APIs
 */
export async function fetchCodeforcesUserData(
  handle: string,
  forceRefresh: boolean = false,
  userTimezone: string = 'Asia/Dhaka'
): Promise<{
  stats: CodeforcesStats;
  submissions: CodeforcesSubmission[];
  isCompleteHistory: boolean;
  historyCoverage: string;
}> {
  const cleanHandle = handle.trim();
  if (!cleanHandle) {
    throw new Error('Codeforces handle cannot be empty.');
  }

  const cacheKey = cleanHandle.toLowerCase();
  const docId = 'cf_' + cacheKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  const cached = memoryCache.get(cacheKey);

  // Check in-memory cache if not forcing refresh
  if (!forceRefresh && cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
    return {
      stats: cached.stats,
      submissions: cached.submissions,
      isCompleteHistory: cached.isCompleteHistory,
      historyCoverage: cached.historyCoverage
    };
  }

  // Check Firestore cache as fallback
  try {
    const cacheDoc = await adminDb.collection('cfCache').doc(docId).get();
    if (!forceRefresh && cacheDoc.exists) {
      const data = cacheDoc.data()!;
      if (Date.now() - (data.cachedAt || 0) < CACHE_TTL_MS) {
        const subs: CodeforcesSubmission[] = data.submissions || [];
        const fetchedCount = Number(data.stats?.submissionsFetched || data.stats?.totalSubmissionsCount || subs.length);
        const pageLimit = !!data.stats?.pageLimitReached;

        const cov = normalizeCoverageSemantics(data.isCompleteHistory, fetchedCount, subs.length, pageLimit);

        const updatedStats: CodeforcesStats = {
          ...(data.stats || {}),
          submissionsFetched: fetchedCount,
          submissionsRetained: subs.length,
          pageLimitReached: pageLimit,
          truncationReason: cov.truncationReason,
          completenessState: cov.completenessState
        };

        const entry: CachedCfData = {
          handle: cleanHandle,
          stats: updatedStats,
          submissions: subs,
          isCompleteHistory: cov.isComplete,
          historyCoverage: cov.historyCoverage,
          cachedAt: data.cachedAt
        };
        memoryCache.set(cacheKey, entry);
        return {
          stats: updatedStats,
          submissions: subs,
          isCompleteHistory: cov.isComplete,
          historyCoverage: cov.historyCoverage
        };
      }
    }
  } catch (err) {
    console.warn("Could not check Firestore cfCache:", err);
  }

  // 1. Fetch user.info without coupling validation to history download.
  let userInfo: CodeforcesUserInfo | null = null;
  try {
    userInfo = await validateCodeforcesHandle(cleanHandle);
  } catch (err: any) {
    if (err.code === 'HANDLE_NOT_FOUND') {
      throw err;
    }
    // If we have previous cache, preserve it honestly rather than breaking
    if (cached) {
      return {
        stats: cached.stats,
        submissions: cached.submissions,
        isCompleteHistory: cached.isCompleteHistory ?? false,
        historyCoverage: cached.historyCoverage ?? 'Cached data'
      };
    }
    const tErr: any = new Error(err.message || `Failed to fetch Codeforces profile for "${cleanHandle}".`);
    tErr.code = err.code || 'TRANSIENT_ERROR';
    throw tErr;
  }

  // 2. Fetch user.rating
  let ratingHistory: CodeforcesRatingChange[] = [];
  try {
    ratingHistory = await fetchCodeforcesRatingHistory(cleanHandle);
  } catch (err) {
    console.warn(`Could not fetch rating history for ${cleanHandle}:`, err);
  }

  // 3. Fetch user.status (submissions) with paginated backfill
  let submissions: CodeforcesSubmission[] = [];
  const seenSubIds = new Set<number>();
  let from = 1;
  const countPerPage = 1000;
  let isComplete = false;
  let pageLimitReached = false;
  const maxInteractivePages = 1;
  let pagesFetched = 0;

  try {
    while (true) {
      pagesFetched++;
      await throttleCodeforcesCall();
      const statusRes = await fetch(
        `https://codeforces.com/api/user.status?handle=${encodeURIComponent(cleanHandle)}&from=${from}&count=${countPerPage}`,
        { headers: { 'User-Agent': 'CPPulseApp/1.0' } }
      );
      if (!statusRes.ok) {
        throw new Error(`Codeforces user.status returned HTTP ${statusRes.status}`);
      }
      const statusJson = await statusRes.json();
      if (statusJson.status !== 'OK' || !Array.isArray(statusJson.result)) {
        throw new Error(statusJson.comment || 'Codeforces user.status API failed');
      }

      for (const sub of statusJson.result) {
        if (!seenSubIds.has(sub.id)) {
          seenSubIds.add(sub.id);
          submissions.push({
            id: sub.id,
            contestId: sub.contestId,
            creationTimeSeconds: sub.creationTimeSeconds,
            relativeTimeSeconds: sub.relativeTimeSeconds,
            problem: {
              contestId: sub.problem?.contestId,
              problemsetName: sub.problem?.problemsetName,
              index: sub.problem?.index || '?',
              name: sub.problem?.name || 'Unknown Problem',
              type: sub.problem?.type,
              points: sub.problem?.points,
              rating: sub.problem?.rating,
              tags: sub.problem?.tags || []
            },
            programmingLanguage: sub.programmingLanguage,
            verdict: sub.verdict || 'OTHER',
            testset: sub.testset,
            passedTestCount: sub.passedTestCount || 0,
            timeConsumedMillis: sub.timeConsumedMillis || 0,
            memoryConsumedBytes: sub.memoryConsumedBytes || 0
          });
        }
      }

      if (statusJson.result.length < countPerPage) {
        isComplete = true;
        break;
      }
      if (pagesFetched >= maxInteractivePages) {
        pageLimitReached = true;
        break;
      }
      from += countPerPage;
    }
  } catch (err: any) {
    console.warn(`Could not fetch submissions for ${cleanHandle}:`, err);
    throw new Error(`Failed to fetch Codeforces submissions: ${err.message}`);
  }

  // Sort submissions chronologically descending (newest first)
  submissions.sort((a, b) => b.creationTimeSeconds - a.creationTimeSeconds);

  // Compute metrics from deduplicated submissions
  const nowSec = Math.floor(Date.now() / 1000);
  const sec30DaysAgo = nowSec - 30 * 24 * 3600;
  const sec365DaysAgo = nowSec - 365 * 24 * 3600;

  // Track first accepted submission date per canonical problem ID
  // Process oldest first to get true first accepted date
  const chronologicalSubs = [...submissions].reverse();
  const firstAcceptedTimeMap = new Map<string, number>();
  const allSolvedSet = new Set<string>();
  const last30SolvedSet = new Set<string>();
  const last365SolvedSet = new Set<string>();
  const verdictBreakdown: Record<string, number> = {};

  for (const sub of chronologicalSubs) {
    const verdict = sub.verdict || 'OTHER';
    verdictBreakdown[verdict] = (verdictBreakdown[verdict] || 0) + 1;

    if (verdict === 'OK') {
      const canonicalId = getCanonicalCfProblemId(sub.problem);
      if (!firstAcceptedTimeMap.has(canonicalId)) {
        firstAcceptedTimeMap.set(canonicalId, sub.creationTimeSeconds);
        allSolvedSet.add(canonicalId);
      }
    }
  }

  for (const [canonicalId, firstSec] of firstAcceptedTimeMap.entries()) {
    if (firstSec >= sec30DaysAgo) {
      last30SolvedSet.add(canonicalId);
    }
    if (firstSec >= sec365DaysAgo) {
      last365SolvedSet.add(canonicalId);
    }
  }

  const fetchedCount = submissions.length;
  const oldestTimestamp = submissions.length > 0 ? submissions[submissions.length - 1].creationTimeSeconds * 1000 : undefined;
  const newestTimestamp = submissions.length > 0 ? submissions[0].creationTimeSeconds * 1000 : undefined;

  const coverage = normalizeCoverageSemantics(isComplete, fetchedCount, submissions.length, pageLimitReached);

  const stats: CodeforcesStats = {
    handle: userInfo?.handle || cleanHandle,
    userInfo,
    ratingHistory,
    uniqueAcceptedProblemsCount: allSolvedSet.size,
    uniqueAcceptedLast30Days: last30SolvedSet.size,
    uniqueAcceptedLast365Days: last365SolvedSet.size,
    totalSubmissionsCount: submissions.length,
    verdictBreakdown,
    lastSyncedAt: new Date().toISOString(),
    submissionsLoadedCount: submissions.length,
    isOwnershipVerified: false, // Always honestly marked unverified until verified through challenge
    submissionsFetched: fetchedCount,
    submissionsRetained: submissions.length,
    oldestSubmissionTimestamp: oldestTimestamp,
    newestSubmissionTimestamp: newestTimestamp,
    pageLimitReached,
    nextCursor: isComplete ? undefined : from + countPerPage,
    truncationReason: coverage.truncationReason,
    completenessState: coverage.completenessState
  };

  const historyCoverage = coverage.historyCoverage;

  const cachedData: CachedCfData = {
    handle: cleanHandle,
    stats,
    submissions,
    isCompleteHistory: coverage.isComplete,
    historyCoverage,
    cachedAt: Date.now()
  };

  memoryCache.set(cacheKey, cachedData);

  // Save to Firestore cache asynchronously with serialized objects
  const sanitizedSubmissions = JSON.parse(JSON.stringify(submissions.slice(0, 1000)));
  const cachedSubmissionsRetained = sanitizedSubmissions.length;
  const cacheCoverage = normalizeCoverageSemantics(
    coverage.isComplete,
    fetchedCount,
    cachedSubmissionsRetained,
    pageLimitReached
  );

  const sanitizedStats = JSON.parse(JSON.stringify({
    ...stats,
    submissionsRetained: cachedSubmissionsRetained,
    completenessState: cacheCoverage.completenessState,
    truncationReason: cacheCoverage.truncationReason
  }));

  adminDb.collection('cfCache').doc(docId).set({
    handle: cleanHandle,
    stats: sanitizedStats,
    submissions: sanitizedSubmissions,
    isCompleteHistory: cacheCoverage.isComplete,
    historyCoverage: cacheCoverage.historyCoverage,
    cachedAt: Date.now()
  }).catch((err) => console.warn("Failed to persist cfCache:", err));

  return { stats, submissions, isCompleteHistory: coverage.isComplete, historyCoverage };
}

/**
 * Computes Activity Heatmap data for Codeforces data
 */
export function computeCodeforcesHeatmap(
  submissions: CodeforcesSubmission[],
  timezone: string = 'Asia/Dhaka'
): {
  submissionCountsByDate: Record<string, number>;
  uniqueSolvesCountsByDate: Record<string, number>;
  longestSubmissionStreak: number;
  longestSolveStreak: number;
} {
  const submissionCountsByDate: Record<string, number> = {};
  const uniqueSolvesCountsByDate: Record<string, number> = {};

  // For unique solves: assign each problem to its FIRST accepted submission date ONLY
  const chronologicalSubs = [...submissions].reverse();
  const firstAcceptedDateMap = new Map<string, string>();

  for (const sub of chronologicalSubs) {
    const subDate = new Date(sub.creationTimeSeconds * 1000);
    const dateStr = getLocalDateString(subDate, timezone);

    // Total submissions count by date
    submissionCountsByDate[dateStr] = (submissionCountsByDate[dateStr] || 0) + 1;

    // Unique accepted problem by first accepted date
    if (sub.verdict === 'OK') {
      const canonicalId = getCanonicalCfProblemId(sub.problem);
      if (!firstAcceptedDateMap.has(canonicalId)) {
        firstAcceptedDateMap.set(canonicalId, dateStr);
        uniqueSolvesCountsByDate[dateStr] = (uniqueSolvesCountsByDate[dateStr] || 0) + 1;
      }
    }
  }

  // Calculate longest streaks for submissions and unique solves
  const subDates = Object.keys(submissionCountsByDate).sort();
  const solveDates = Object.keys(uniqueSolvesCountsByDate).sort();

  const longestSubmissionStreak = calculateDateStreak(subDates);
  const longestSolveStreak = calculateDateStreak(solveDates);

  return {
    submissionCountsByDate,
    uniqueSolvesCountsByDate,
    longestSubmissionStreak,
    longestSolveStreak
  };
}

function calculateDateStreak(sortedDates: string[]): number {
  if (sortedDates.length === 0) return 0;
  let maxStreak = 1;
  let currentStreak = 1;

  for (let i = 1; i < sortedDates.length; i++) {
    const prev = new Date(sortedDates[i - 1]).getTime();
    const curr = new Date(sortedDates[i]).getTime();
    const diffDays = Math.round((curr - prev) / (1000 * 3600 * 24));

    if (diffDays === 1) {
      currentStreak++;
      if (currentStreak > maxStreak) maxStreak = currentStreak;
    } else if (diffDays > 1) {
      currentStreak = 1;
    }
  }

  return maxStreak;
}
