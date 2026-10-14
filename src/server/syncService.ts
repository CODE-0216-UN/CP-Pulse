import { adminDb } from './firebaseAdmin';
import { syncPlatformUserData, StandardSubmission } from './platformAdapters';
import { SolvedProblemRecord, LinkedAccount, UserProfile, PracticeLog } from '../types';
import { normalizePlatform } from '../lib/platformRegistry';
import { getCanonicalProblemKey } from '../lib/canonicalProblem';
import { calculateStreaks } from '../lib/streakEngine';
import { formatDateInTimezone, getTodayInTimezone, getRelativeDateInTimezone } from '../lib/timezoneDates';
import { acquireDistributedLock, releaseDistributedLock } from './distributedLockService';
import {
  awardSolveXp,
  awardPracticeHabitDayXp,
  recalculateUserXpAndLevel,
  reverseVerifiedHandleXp,
  reconcileHabitDayXp
} from './xpLedgerService';
import { recalculateAllUserRanks } from './rankingService';

// In-memory fallback tracking
const activeSyncLocks = new Set<string>();

/**
 * Strips all undefined fields recursively to prevent Firestore serialization crashes
 */
export function sanitizeFirestorePayload<T extends Record<string, any>>(obj: T): T {
  const result: any = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined) {
      if (val !== null && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
        result[key] = sanitizeFirestorePayload(val);
      } else {
        result[key] = val;
      }
    }
  }
  return result;
}

export { getCanonicalProblemKey };

/**
 * Syncs user data for a specific linked account and merges/deduplicates solves.
 * Distributed locking, idempotent, chunked, rate-limited, and safe against data loss.
 */
export async function syncUserPlatformAccount(
  userId: string,
  platformId: string,
  handle: string
): Promise<{
  success: boolean;
  message: string;
  totalUniqueSolves: number;
  platformUniqueSolves: number;
  newSolvesImported: number;
  linkedAccount: LinkedAccount;
}> {
  const normPlatform = normalizePlatform(platformId);
  const cleanHandle = handle.trim();
  const lockKey = `${userId}_${normPlatform.id}`;

  const lock = await acquireDistributedLock(lockKey);
  if (!lock.acquired) {
    throw new Error(`Sync already in progress for ${normPlatform.name}. Please wait a moment.`);
  }

  try {
    const userDoc = await adminDb.collection('users').doc(userId).get();
    const existingUserData = userDoc.exists ? userDoc.data() || {} : {};
    const previousLinkedAccount: LinkedAccount | undefined = existingUserData.linkedAccounts?.[normPlatform.id];

    // Determine if this platform handle has verified ownership
    const isOwnershipVerified =
      previousLinkedAccount?.verificationStatus === 'ownership_verified' ||
      (normPlatform.id === 'codeforces' && existingUserData.linkedAccounts?.codeforces?.verificationStatus === 'ownership_verified');

    // 1. Fetch data from platform adapter
    const syncResult = await syncPlatformUserData(normPlatform.id, cleanHandle);
    const nowIso = new Date().toISOString();

    // Base linked account record
    const updatedLinkedAccount: LinkedAccount = {
      platformId: normPlatform.id,
      handle: cleanHandle,
      profileUrl: normPlatform.profileUrlTemplate?.replace('{handle}', encodeURIComponent(cleanHandle)),
      verificationStatus: isOwnershipVerified
        ? 'ownership_verified'
        : (syncResult.success ? 'profile_validated' : (previousLinkedAccount?.verificationStatus || 'self_reported')),
      lastValidatedAt: syncResult.success ? nowIso : previousLinkedAccount?.lastValidatedAt,
      lastSyncedAt: syncResult.success ? nowIso : previousLinkedAccount?.lastSyncedAt,
      lastSyncAttemptAt: nowIso,
      syncStatus: syncResult.success ? 'success' : (syncResult.historyCoverage === 'Manual tracking only' ? 'manual_only' : 'error'),
      syncError: syncResult.error,
      solvesCount: syncResult.success
        ? (syncResult.userInfo?.solvedCount !== undefined ? syncResult.userInfo.solvedCount : previousLinkedAccount?.solvesCount)
        : previousLinkedAccount?.solvesCount,
      rating: syncResult.userInfo?.rating !== undefined ? syncResult.userInfo.rating : previousLinkedAccount?.rating,
      rank: syncResult.userInfo?.rank || previousLinkedAccount?.rank,
      historyCoverage: syncResult.historyCoverage,
      isCompleteHistory: syncResult.isCompleteHistory !== false,
      completenessState: syncResult.completenessState || (syncResult.isCompleteHistory === false ? 'partial_truncated' : 'complete'),
      submissionsFetched: syncResult.submissionsFetched,
      oldestSubmissionTimestamp: syncResult.oldestSubmissionTimestamp,
      newestSubmissionTimestamp: syncResult.newestSubmissionTimestamp,
      nextCursor: syncResult.nextCursor,
      truncationReason: syncResult.truncationReason,
      historyCoverageLabel: syncResult.historyCoverageLabel || syncResult.historyCoverage
    };

    // If adapter failed, record attempt metadata without wiping past success or historical solves
    if (!syncResult.success) {
      await adminDb.collection('users').doc(userId).set(
        sanitizeFirestorePayload({
          linkedAccounts: {
            [normPlatform.id]: updatedLinkedAccount
          }
        }),
        { merge: true }
      );

      return {
        success: false,
        message: syncResult.error || 'Sync failed.',
        totalUniqueSolves: existingUserData.totalUniqueSolves || 0,
        platformUniqueSolves: previousLinkedAccount?.solvesCount || 0,
        newSolvesImported: 0,
        linkedAccount: updatedLinkedAccount
      };
    }

    // 2. Fetch user's existing manual practice logs to deduplicate (only relevant SOLVED logs)
    const manualLogsSnap = await adminDb
      .collection('practiceLogs')
      .where('userId', '==', userId)
      .where('status', '==', 'solved')
      .get();

    const manualLogsMap = new Map<string, any>();
    manualLogsSnap.forEach((docSnap) => {
      const log = docSnap.data();
      const { canonicalProblemId } = getCanonicalProblemKey(
        log.platform,
        log.problemIdentifier || log.id,
        log.problemUrl
      );
      if (!manualLogsMap.has(canonicalProblemId)) {
        manualLogsMap.set(canonicalProblemId, { ...log, id: docSnap.id });
      }
    });

    // 3. Fetch existing solved problem records for this user to ensure idempotency
    const existingSolvesSnap = await adminDb
      .collection('solvedProblems')
      .where('userId', '==', userId)
      .get();

    const existingSolvesMap = new Map<string, SolvedProblemRecord>();
    existingSolvesSnap.forEach((docSnap) => {
      const data = docSnap.data() as SolvedProblemRecord;
      existingSolvesMap.set(data.canonicalProblemId, data);
    });

    // 4. Process incoming Accepted submissions from sync
    const acSubmissions = (syncResult.submissions || []).filter((s) => s.verdict === 'OK');

    // Group multiple AC submissions for the same problem
    const incomingGrouped = new Map<string, StandardSubmission[]>();
    for (const sub of acSubmissions) {
      const key = sub.canonicalProblemId;
      if (!incomingGrouped.has(key)) {
        incomingGrouped.set(key, []);
      }
      incomingGrouped.get(key)!.push(sub);
    }

    let newSolvesCount = 0;
    let batch = adminDb.batch();
    let batchCount = 0;

    for (const [canonicalProblemId, subs] of incomingGrouped.entries()) {
      // Sort submissions by earliest timestamp (filter out invalid <= 0)
      const validSubs = subs.filter((s) => (s.solvedTimestamp || 0) > 0);
      validSubs.sort((a, b) => (a.solvedTimestamp || 0) - (b.solvedTimestamp || 0));
      const earliestSub = validSubs[0] || subs[0];
      const subIds = subs.map((s) => s.submissionId);

      const existingRecord = existingSolvesMap.get(canonicalProblemId);
      const manualMatch = manualLogsMap.get(canonicalProblemId);

      // Determine earliest reliable solve date across manual and imported
      let firstSolvedAt: string | undefined = undefined;
      let firstSolvedTimestamp: number | undefined = undefined;

      const candidateTimestamps: number[] = [];
      if (existingRecord?.firstSolvedTimestamp && existingRecord.firstSolvedTimestamp > 0) {
        candidateTimestamps.push(existingRecord.firstSolvedTimestamp);
      }
      if (earliestSub.solvedTimestamp && earliestSub.solvedTimestamp > 0) {
        candidateTimestamps.push(earliestSub.solvedTimestamp);
      }
      if (manualMatch?.timestamp && manualMatch.timestamp > 0) {
        candidateTimestamps.push(manualMatch.timestamp);
      } else if (manualMatch?.createdAt) {
        const mTime = new Date(manualMatch.createdAt).getTime();
        if (!isNaN(mTime) && mTime > 0) candidateTimestamps.push(mTime);
      }

      if (candidateTimestamps.length > 0) {
        const minMs = Math.min(...candidateTimestamps);
        firstSolvedTimestamp = minMs;
        firstSolvedAt = new Date(minMs).toISOString();
      }

      // Provenance
      let source: 'imported' | 'merged' = 'imported';
      if (manualMatch) {
        source = 'merged'; // Preserves manual notes and practice time
      }

      const docId = `${userId}_${canonicalProblemId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      const docRef = adminDb.collection('solvedProblems').doc(docId);

      const solveData: Partial<SolvedProblemRecord> = sanitizeFirestorePayload({
        id: docId,
        userId,
        canonicalProblemId,
        platformId: normPlatform.id,
        originPlatformId: earliestSub.originPlatformId,
        originProblemId: earliestSub.originProblemId,
        problemTitle: earliestSub.problemTitle || manualMatch?.problemTitle || canonicalProblemId,
        problemUrl: earliestSub.problemUrl || manualMatch?.problemUrl,
        rating: earliestSub.rating,
        tags: earliestSub.tags,
        firstSolvedAt,
        firstSolvedTimestamp,
        source,
        manualPracticeLogId: manualMatch?.id,
        manualNotes: manualMatch?.notes,
        manualActiveMinutes: manualMatch?.activeMinutes,
        manualSessionDate: manualMatch?.sessionDate,
        importedSubmissionIds: Array.from(new Set([...(existingRecord?.importedSubmissionIds || []), ...subIds])),
        createdAt: existingRecord?.createdAt || nowIso,
        updatedAt: nowIso
      });

      if (!existingRecord) {
        newSolvesCount++;
      }

      batch.set(docRef, solveData, { merge: true });
      batchCount++;

      // If handle is ownership verified, award solve XP into the ledger
      if (isOwnershipVerified) {
        await awardSolveXp(
          userId,
          canonicalProblemId,
          normPlatform.id,
          true,
          {
            rating: earliestSub.rating,
            activityTimestamp: firstSolvedTimestamp
          }
        );
      }

      if (batchCount >= 450) {
        await batch.commit();
        batch = adminDb.batch();
        batchCount = 0;
      }
    }

    if (batchCount > 0) {
      await batch.commit();
      batch = adminDb.batch();
      batchCount = 0;
    }

    // 5. Calculate platform-specific solves count and total user unique solves separately
    const allUserSolvesSnap = await adminDb
      .collection('solvedProblems')
      .where('userId', '==', userId)
      .get();

    const totalUniqueSolves = allUserSolvesSnap.size;
    let platformUniqueSolves = 0;

    allUserSolvesSnap.forEach((d) => {
      const rec = d.data() as SolvedProblemRecord;
      if (rec.platformId === normPlatform.id) {
        platformUniqueSolves++;
      }
    });

    updatedLinkedAccount.solvesCount = platformUniqueSolves;

    await adminDb.collection('users').doc(userId).set(
      sanitizeFirestorePayload({
        linkedAccounts: {
          [normPlatform.id]: updatedLinkedAccount
        },
        totalUniqueSolves,
        updatedAt: nowIso
      }),
      { merge: true }
    );

    // Sync to userSummaries as well
    await adminDb.collection('userSummaries').doc(userId).set(
      sanitizeFirestorePayload({
        totalUniqueSolves,
        updatedAt: nowIso
      }),
      { merge: true }
    ).catch(() => {});

    // Recalculate user XP, level, and ranks
    await recalculateUserXpAndLevel(userId);
    await recalculateAllUserRanks();

    return {
      success: true,
      message: `Sync successful! Imported ${incomingGrouped.size} unique accepted problems (${newSolvesCount} new).`,
      totalUniqueSolves,
      platformUniqueSolves,
      newSolvesImported: newSolvesCount,
      linkedAccount: updatedLinkedAccount
    };
  } finally {
    await releaseDistributedLock(lockKey, lock.claimId);
  }
}

/**
 * Handles account handle change or removal.
 * Cleans up or re-tags orphaned imported solves so old handles' solves are not falsely attributed to new handles.
 */
export async function handleLinkedAccountRemovalOrChange(
  userId: string,
  platformId: string,
  oldHandle: string,
  newHandle?: string
): Promise<void> {
  const normPlatform = normalizePlatform(platformId);

  // 1. Reverse verified XP awarded under old handle
  await reverseVerifiedHandleXp(userId, normPlatform.id, 'handle_changed_or_removed');

  // 2. Query user's solves for this platform
  const solvesSnap = await adminDb
    .collection('solvedProblems')
    .where('userId', '==', userId)
    .where('platformId', '==', normPlatform.id)
    .get();

  let batch = adminDb.batch();
  let batchCount = 0;

  for (const docSnap of solvesSnap.docs) {
    const data = docSnap.data() as SolvedProblemRecord;
    if (data.source === 'imported') {
      // If purely imported from the old handle, delete it
      batch.delete(docSnap.ref);
      batchCount++;
    } else if (data.source === 'merged') {
      // If merged with manual practice, revert to purely manual
      batch.set(
        docSnap.ref,
        sanitizeFirestorePayload({
          source: 'manual',
          importedSubmissionIds: [],
          updatedAt: new Date().toISOString()
        }),
        { merge: true }
      );
      batchCount++;
    }

    if (batchCount >= 450) {
      await batch.commit();
      batch = adminDb.batch();
      batchCount = 0;
    }
  }

  if (batchCount > 0) {
    await batch.commit();
  }

  // 3. Recalculate solve totals, XP, level, and ranks after handle removal/change
  await recalculateUserXpAndLevel(userId);
  await recalculateAllUserRanks();
}

/**
 * Reconciles a manual practice log directly with the solvedProblems collection.
 * Called immediately upon addLog, updateLog, or deleteLog.
 */
export async function reconcileManualLog(
  userId: string,
  action: 'save' | 'delete',
  log: {
    id: string;
    platform?: string;
    problemTitle?: string;
    problemIdentifier?: string;
    problemUrl?: string;
    status?: 'solved' | 'in_progress' | 'attempted';
    notes?: string;
    activeMinutes?: number;
    sessionDate?: string;
    createdAt?: string;
    timestamp?: number;
  }
): Promise<void> {
  const lockKey = `reconcile_${userId}`;
  let lock = await acquireDistributedLock(lockKey);

  // If locked by another concurrent process, retry briefly up to 3 times
  if (!lock.acquired) {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r, 200));
      lock = await acquireDistributedLock(lockKey);
      if (lock.acquired) break;
    }
    if (!lock.acquired) {
      throw new Error("Reconciliation currently in progress for this user. Please try again.");
    }
  }

  try {
    await executeReconcileManualLog(userId, action, log);
  } finally {
    await releaseDistributedLock(lockKey, lock.claimId);
  }
}

async function executeReconcileManualLog(
  userId: string,
  action: 'save' | 'delete',
  log: {
    id: string;
    platform?: string;
    problemTitle?: string;
    problemIdentifier?: string;
    problemUrl?: string;
    status?: 'solved' | 'in_progress' | 'attempted';
    notes?: string;
    activeMinutes?: number;
    sessionDate?: string;
    createdAt?: string;
    timestamp?: number;
  }
): Promise<void> {
  const logId = log.id;
  const nowIso = new Date().toISOString();

  // 1. Determine all existing solved problems linked to this logId via server-stored associations
  const [arraySnap, legacySnap] = await Promise.all([
    adminDb
      .collection('solvedProblems')
      .where('userId', '==', userId)
      .where('manualPracticeLogIds', 'array-contains', logId)
      .get(),
    adminDb
      .collection('solvedProblems')
      .where('userId', '==', userId)
      .where('manualPracticeLogId', '==', logId)
      .get()
  ]);

  const prevDocMap = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
  arraySnap.forEach(d => prevDocMap.set(d.id, d));
  legacySnap.forEach(d => prevDocMap.set(d.id, d));

  // 2. Determine target canonical problem if saving a solved log
  let targetCanonicalId: string | null = null;
  let targetDocId: string | null = null;

  if (action === 'save' && log.status === 'solved') {
    if (!log.platform) {
      throw new Error('Platform is required to save solve record.');
    }
    const { canonicalProblemId } = getCanonicalProblemKey(
      log.platform,
      log.problemIdentifier || log.id,
      log.problemUrl
    );
    targetCanonicalId = canonicalProblemId;
    targetDocId = `${userId}_${canonicalProblemId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  }

  // 3. For any previously associated solved problem that is NOT the current targetDocId:
  // Remove obsolete manual provenance while preserving other manual logs or imported solves!
  for (const [docId, prevSnap] of prevDocMap.entries()) {
    if (docId !== targetDocId) {
      const prevData = prevSnap.data() as SolvedProblemRecord;
      const currentLogIds: string[] = Array.isArray(prevData.manualPracticeLogIds) && prevData.manualPracticeLogIds.length > 0
        ? prevData.manualPracticeLogIds
        : (prevData.manualPracticeLogId ? [prevData.manualPracticeLogId] : []);

      const remainingLogIds = currentLogIds.filter(id => id !== logId);

      if (remainingLogIds.length > 0) {
        // Other manual logs still solve this problem -> preserve solve!
        await prevSnap.ref.set(
          sanitizeFirestorePayload({
            manualPracticeLogIds: remainingLogIds,
            manualPracticeLogId: remainingLogIds[0],
            updatedAt: nowIso
          }),
          { merge: true }
        );
      } else {
        // No remaining manual logs for this problem
        const hasImported = prevData.source === 'merged' ||
          (prevData.importedSubmissionIds && prevData.importedSubmissionIds.length > 0);

        if (hasImported) {
          // Revert cleanly to imported solve, preserving all imported provenance
          await prevSnap.ref.set(
            sanitizeFirestorePayload({
              source: 'imported',
              manualPracticeLogId: null,
              manualPracticeLogIds: [],
              manualNotes: null,
              manualActiveMinutes: null,
              manualSessionDate: null,
              updatedAt: nowIso
            }),
            { merge: true }
          );
        } else {
          // Purely manual solve with no remaining logs -> delete solve record
          await prevSnap.ref.delete();
        }
      }
    }
  }

  // 4. If saving and status is solved: reconcile target problem
  if (action === 'save' && log.status === 'solved' && targetDocId && targetCanonicalId) {
    const targetRef = adminDb.collection('solvedProblems').doc(targetDocId);
    const existingDoc = await targetRef.get();
    const existingData = existingDoc.exists ? (existingDoc.data() as SolvedProblemRecord) : null;

    // Validate active minutes & prevent NaN/undefined
    const rawMinutes = Number(log.activeMinutes);
    const safeActiveMinutes = !isNaN(rawMinutes) && rawMinutes > 0 ? Math.min(1440, Math.floor(rawMinutes)) : undefined;

    // Validate timestamp
    const rawTimestamp = Number(log.timestamp);
    let safeTimestamp = !isNaN(rawTimestamp) && rawTimestamp > 0
      ? rawTimestamp
      : (log.createdAt ? new Date(log.createdAt).getTime() : Date.now());
    if (isNaN(safeTimestamp) || safeTimestamp <= 0) safeTimestamp = Date.now();

    // Validate date string
    const safeSessionDate = (log.sessionDate && typeof log.sessionDate === 'string' && log.sessionDate.trim().length === 10)
      ? log.sessionDate.trim()
      : (log.createdAt ? log.createdAt.split('T')[0] : new Date().toISOString().split('T')[0]);

    let firstSolvedAt = new Date(safeTimestamp).toISOString();
    let firstSolvedTimestamp = safeTimestamp;

    if (existingData?.firstSolvedTimestamp && existingData.firstSolvedTimestamp > 0) {
      if (existingData.firstSolvedTimestamp <= safeTimestamp) {
        firstSolvedTimestamp = existingData.firstSolvedTimestamp;
        firstSolvedAt = existingData.firstSolvedAt || new Date(firstSolvedTimestamp).toISOString();
      }
    }

    const hasImported = existingData?.source === 'imported' ||
      existingData?.source === 'merged' ||
      (existingData?.importedSubmissionIds && existingData.importedSubmissionIds.length > 0);

    const existingLogIds: string[] = Array.isArray(existingData?.manualPracticeLogIds) && existingData.manualPracticeLogIds.length > 0
      ? existingData.manualPracticeLogIds
      : (existingData?.manualPracticeLogId ? [existingData.manualPracticeLogId] : []);

    const updatedLogIds = Array.from(new Set([...existingLogIds, logId]));

    const solveRecord: Partial<SolvedProblemRecord> = sanitizeFirestorePayload({
      id: targetDocId,
      userId,
      canonicalProblemId: targetCanonicalId,
      platformId: normalizePlatform(log.platform || 'other').id,
      problemTitle: log.problemTitle || existingData?.problemTitle || targetCanonicalId,
      problemUrl: log.problemUrl || existingData?.problemUrl,
      firstSolvedAt,
      firstSolvedTimestamp,
      source: hasImported ? 'merged' : 'manual',
      manualPracticeLogId: logId,
      manualPracticeLogIds: updatedLogIds,
      manualNotes: log.notes || existingData?.manualNotes,
      manualActiveMinutes: safeActiveMinutes || existingData?.manualActiveMinutes,
      manualSessionDate: safeSessionDate || existingData?.manualSessionDate,
      importedSubmissionIds: existingData?.importedSubmissionIds || [],
      createdAt: existingData?.createdAt || nowIso,
      updatedAt: nowIso
    });

    await targetRef.set(solveRecord, { merge: true });
  }

  // Recalculate daily/weekly streaks, qualifying dates, and dashboard totals
  try {
    const [allSolvesSnap, allLogsSnap, userDoc] = await Promise.all([
      adminDb.collection('solvedProblems').where('userId', '==', userId).get(),
      adminDb.collection('practiceLogs').where('userId', '==', userId).get(),
      adminDb.collection('users').doc(userId).get()
    ]);

    const totalUniqueSolves = allSolvesSnap.size;
    const userData = userDoc.exists ? (userDoc.data() as UserProfile) : null;

    await adminDb.collection('users').doc(userId).set(
      sanitizeFirestorePayload({
        totalUniqueSolves,
        updatedAt: nowIso
      }),
      { merge: true }
    );

    const allLogs: PracticeLog[] = [];
    allLogsSnap.forEach((doc) => allLogs.push(doc.data() as PracticeLog));

    const streaks = calculateStreaks(allLogs, userData);

    await adminDb.collection('userSummaries').doc(userId).set(
      sanitizeFirestorePayload({
        userId,
        username: userData?.username || 'user',
        displayName: userData?.displayName || userData?.username || 'User',
        avatarUrl: userData?.avatarUrl || '',
        weeklyTarget: streaks.weeklyTarget,
        currentDailyStreak: streaks.currentDailyStreak,
        bestDailyStreak: streaks.bestDailyStreak,
        currentWeeklyStreak: streaks.currentWeeklyStreak,
        bestWeeklyStreak: streaks.bestWeeklyStreak,
        thisWeekMinutes: streaks.thisWeekMinutes,
        thisWeekSolves: streaks.thisWeekSolves,
        thisWeekQualifyingDays: streaks.qualifyingDaysThisWeek,
        thisMonthMinutes: streaks.thisMonthMinutes,
        thisMonthSolves: streaks.thisMonthSolves,
        thisMonthQualifyingDays: streaks.thisMonthQualifyingDays,
        lastQualifyingDate: streaks.lastQualifyingDate,
        updatedAt: nowIso
      }),
      { merge: true }
    );

    // Award habit XP for qualifying dates
    const dateMinutesMap = new Map<string, { minutes: number; count: number; minTs: number }>();
    allLogs.forEach((l) => {
      const dStr = l.sessionDate;
      if (dStr) {
        const cur = dateMinutesMap.get(dStr) || { minutes: 0, count: 0, minTs: Date.now() };
        cur.minutes += Number(l.activeMinutes) || 0;
        cur.count += 1;
        const lTs = l.timestamp || (l.createdAt ? new Date(l.createdAt).getTime() : Date.now());
        if (lTs < cur.minTs) cur.minTs = lTs;
        dateMinutesMap.set(dStr, cur);
      }
    });

    const activeHabitSnap = await adminDb
      .collection('xpLedger')
      .where('userId', '==', userId)
      .where('eventType', '==', 'practice_habit_day')
      .where('status', '==', 'active')
      .get();
    const candidateDates = new Set<string>();
    for (const [dStr] of dateMinutesMap.entries()) {
      candidateDates.add(dStr);
    }
    activeHabitSnap.forEach((doc) => {
      const data = doc.data();
      const dStr = data.metadata?.dateStr || data.canonicalSourceId?.replace('day:', '');
      if (dStr) candidateDates.add(dStr);
    });
    for (const dStr of candidateDates) {
      await reconcileHabitDayXp(userId, dStr);
    }

    await recalculateUserXpAndLevel(userId);
    await recalculateAllUserRanks();
  } catch (err) {
    console.warn("Could not recalculate user summary:", err);
    throw err;
  }
}

/**
 * Dedicated 52-week heatmap aggregates covering all solved problems
 */
export function computeHeatmapCounts(
  allSolves: SolvedProblemRecord[],
  tz: string = 'Asia/Dhaka'
): Record<string, number> {
  const pastYearDate = getRelativeDateInTimezone(-365, tz);
  const todayDate = getTodayInTimezone(tz);
  const solveCountsByDate: Record<string, number> = {};

  for (const s of allSolves) {
    if (s.firstSolvedTimestamp && s.firstSolvedTimestamp > 0) {
      const dStr = formatDateInTimezone(s.firstSolvedTimestamp, tz);
      if (dStr >= pastYearDate && dStr <= todayDate) {
        solveCountsByDate[dStr] = (solveCountsByDate[dStr] || 0) + 1;
      }
    }
  }
  return solveCountsByDate;
}

/**
 * Computes dashboard statistics for solved problems with timezone-aware date range, platform, and source filters.
 */
export async function getSolvedProblemsDashboard(
  userId: string,
  options: {
    platformId?: string;
    source?: 'all' | 'imported' | 'manual' | 'merged';
    startDate?: string; // YYYY-MM-DD
    endDate?: string; // YYYY-MM-DD
    timezone?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  } = {}
) {
  const tz = options.timezone || 'Asia/Dhaka';
  let query: FirebaseFirestore.Query = adminDb.collection('solvedProblems').where('userId', '==', userId);

  if (options.platformId && options.platformId !== 'all') {
    query = query.where('platformId', '==', options.platformId);
  }

  const snap = await query.get();
  const allSolves: SolvedProblemRecord[] = [];

  snap.forEach((doc) => {
    allSolves.push(doc.data() as SolvedProblemRecord);
  });

  const solveCountsByDate = computeHeatmapCounts(allSolves, tz);

  // Filter solves by source and target date range in user's timezone
  let filtered = allSolves;

  if (options.source && options.source !== 'all') {
    filtered = filtered.filter((s) => s.source === options.source);
  }

  if (options.startDate || options.endDate) {
    filtered = filtered.filter((s) => {
      if (!s.firstSolvedTimestamp || s.firstSolvedTimestamp <= 0) {
        return false; // exclude unknown timestamps from dated filtering
      }
      const solveDateStr = formatDateInTimezone(s.firstSolvedTimestamp, tz);
      if (options.startDate && solveDateStr < options.startDate) return false;
      if (options.endDate && solveDateStr > options.endDate) return false;
      return true;
    });
  }

  // Filter by search query across title, canonical ID, and tags
  if (options.search && options.search.trim()) {
    const q = options.search.toLowerCase().trim();
    filtered = filtered.filter((s) =>
      (s.problemTitle && s.problemTitle.toLowerCase().includes(q)) ||
      (s.canonicalProblemId && s.canonicalProblemId.toLowerCase().includes(q)) ||
      (s.tags && s.tags.some((t) => t.toLowerCase().includes(q)))
    );
  }

  // Sort descending by firstSolvedTimestamp
  filtered.sort((a, b) => (b.firstSolvedTimestamp || 0) - (a.firstSolvedTimestamp || 0));

  const totalMatchingSolves = filtered.length;
  const page = Math.max(1, Number(options.page) || 1);
  const pageSize = Math.max(10, Math.min(100, Number(options.pageSize) || 50));
  const startIndex = (page - 1) * pageSize;
  const pagedSolves = filtered.slice(startIndex, startIndex + pageSize);

  // Platform breakdown across all user solves
  const platformBreakdown: Record<string, number> = {};
  const sourceBreakdown = { imported: 0, manual: 0, merged: 0 };

  for (const s of allSolves) {
    platformBreakdown[s.platformId] = (platformBreakdown[s.platformId] || 0) + 1;
    if (s.source in sourceBreakdown) {
      sourceBreakdown[s.source]++;
    }
  }

  // Calculate solve-activity streak (distinct days with >= 1 first-solve in user's timezone)
  const solveDates = new Set<string>();
  for (const s of allSolves) {
    if (s.firstSolvedTimestamp && s.firstSolvedTimestamp > 0) {
      solveDates.add(formatDateInTimezone(s.firstSolvedTimestamp, tz));
    }
  }

  const sortedDates = Array.from(solveDates).sort();
  let currentSolveStreak = 0;
  let bestSolveStreak = 0;

  if (sortedDates.length > 0) {
    const todayStr = getTodayInTimezone(tz);
    const yesterdayStr = getRelativeDateInTimezone(-1, tz);

    if (solveDates.has(todayStr) || solveDates.has(yesterdayStr)) {
      let offset = solveDates.has(todayStr) ? 0 : -1;
      while (true) {
        const checkDateStr = getRelativeDateInTimezone(offset, tz);
        if (solveDates.has(checkDateStr)) {
          currentSolveStreak++;
          offset--;
        } else {
          break;
        }
      }
    }

    let tempStreak = 0;
    for (let i = 0; i < sortedDates.length; i++) {
      if (i === 0) {
        tempStreak = 1;
      } else {
        const prev = new Date(sortedDates[i - 1]).getTime();
        const curr = new Date(sortedDates[i]).getTime();
        const diffDays = Math.round((curr - prev) / (1000 * 3600 * 24));
        if (diffDays === 1) {
          tempStreak++;
        } else if (diffDays > 1) {
          tempStreak = 1;
        }
      }
      if (tempStreak > bestSolveStreak) bestSolveStreak = tempStreak;
    }
  }

  return {
    totalUniqueSolves: allSolves.length,
    platformBreakdown,
    sourceBreakdown,
    solvesInSelectedRange: filtered.length,
    totalMatchingSolves,
    page,
    pageSize,
    totalPages: Math.ceil(totalMatchingSolves / pageSize) || 1,
    currentSolveStreak,
    bestSolveStreak,
    solveCountsByDate, // Full 52-week aggregate counts for the heatmap
    recentSolves: pagedSolves,
    allSolvesCount: allSolves.length
  };
}
