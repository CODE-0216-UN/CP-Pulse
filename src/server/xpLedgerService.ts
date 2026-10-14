import { adminDb } from './firebaseAdmin';
import { XpEventType, XpLedgerEntry, UserProfile } from '../types';
import {
  calculateLevelFromXp,
  calculateSolveXp,
  PRACTICE_HABIT_DAY_XP,
  VERIFIED_CONTEST_PARTICIPATION_XP,
  LevelInfo
} from '../lib/xpEngine';
import { sanitizeFirestorePayload } from '../lib/firestoreUtils';
import { formatDateInTimezone, getCurrentMonthInTimezone } from '../lib/timezoneDates';

export const SHARED_TIMEZONE = 'Asia/Dhaka';

export interface UserComputedXp {
  totalXp: number;
  monthlyXp: number;
  level: number;
  title: string;
  xpInCurrentLevel: number;
  xpRequiredForNextLevel: number;
  levelProgressPercent: number;
  xpBreakdown: {
    solvesXp: number;
    practiceHabitXp: number;
    contestXp: number;
  };
}

/**
 * Awards solve XP into the immutable XP ledger.
 * One canonical problem may award solve XP only once.
 */
export async function awardSolveXp(
  userId: string,
  canonicalProblemId: string,
  platformId: string,
  isVerified: boolean,
  options: {
    rating?: number;
    difficulty?: string;
    activityTimestamp?: number;
    metadata?: Record<string, any>;
  } = {}
): Promise<XpLedgerEntry> {
  const eventId = isVerified
    ? `${userId}_solve_${canonicalProblemId.replace(/[^a-zA-Z0-9_-]/g, '_')}`
    : `${userId}_manualsolve_${canonicalProblemId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

  const docRef = adminDb.collection('xpLedger').doc(eventId);
  const now = Date.now();
  const activityTimestamp = options.activityTimestamp && options.activityTimestamp > 0
    ? options.activityTimestamp
    : now;

  const xpAmount = isVerified
    ? calculateSolveXp(platformId, options.rating, options.difficulty)
    : 0; // Self-reported manual solves award 0 competitive XP to preserve integrity

  const entry: XpLedgerEntry = {
    id: eventId,
    userId,
    eventType: isVerified ? 'verified_solve' : 'self_reported_solve',
    canonicalSourceId: canonicalProblemId,
    provenance: isVerified ? (platformId === 'codeforces' ? 'codeforces_verified' : 'system_adjustment') : 'self_reported',
    activityTimestamp,
    awardedAt: now,
    xpAmount,
    verificationState: isVerified ? 'verified' : 'unverified',
    status: 'active',
    metadata: {
      platformId,
      rating: options.rating,
      difficulty: options.difficulty,
      ...(options.metadata || {})
    }
  };

  // Idempotent write: if already active, preserve original award timestamp
  const existingDoc = await docRef.get();
  if (existingDoc.exists) {
    const existing = existingDoc.data() as XpLedgerEntry;
    if (existing.status === 'active') {
      return existing;
    }
  }

  await docRef.set(sanitizeFirestorePayload(entry));
  return entry;
}

/**
 * Awards practice habit XP (20 XP per qualifying calendar date in Asia/Dhaka).
 * Awarded at most once per qualifying date.
 */
export async function awardPracticeHabitDayXp(
  userId: string,
  dateStr: string, // YYYY-MM-DD
  activityTimestamp?: number
): Promise<XpLedgerEntry> {
  const eventId = `${userId}_habit_${dateStr}`;
  const docRef = adminDb.collection('xpLedger').doc(eventId);
  const now = Date.now();

  const entry: XpLedgerEntry = {
    id: eventId,
    userId,
    eventType: 'practice_habit_day',
    canonicalSourceId: `day:${dateStr}`,
    provenance: 'practice_streak',
    activityTimestamp: activityTimestamp || now,
    awardedAt: now,
    xpAmount: PRACTICE_HABIT_DAY_XP,
    verificationState: 'verified',
    status: 'active',
    metadata: { dateStr }
  };

  const existingDoc = await docRef.get();
  if (existingDoc.exists) {
    const existing = existingDoc.data() as XpLedgerEntry;
    if (existing.status === 'active') {
      return existing;
    }
  }

  await docRef.set(sanitizeFirestorePayload(entry));
  return entry;
}

/**
 * Reconciles practice habit XP for a given calendar date in Asia/Dhaka.
 * A date qualifies ONLY if it currently has at least 1 practice log AND at least 5 total active minutes.
 * - If logs are edited, moved, reduced below 5 minutes, or deleted: reverses/deactivates the habit XP event.
 * - If the date qualifies again later: restores/activates the habit XP event idempotently.
 * - Recalculates total XP, Level, summaries, and ranks on state change.
 */
export async function reconcileHabitDayXp(
  userId: string,
  dateStr: string
): Promise<{ dateStr: string; qualifies: boolean; statusChanged: boolean; totalMinutes: number; logCount: number }> {
  const [snap1, snap2] = await Promise.all([
    adminDb.collection('practiceLogs').where('userId', '==', userId).where('sessionDate', '==', dateStr).get(),
    adminDb.collection('practiceLogs').where('userId', '==', userId).where('date', '==', dateStr).get()
  ]);

  const seenIds = new Set<string>();
  let totalMinutes = 0;
  let logCount = 0;

  for (const doc of [...snap1.docs, ...snap2.docs]) {
    if (!seenIds.has(doc.id)) {
      seenIds.add(doc.id);
      const d = doc.data();
      totalMinutes += Number(d.activeMinutes ?? d.durationMinutes ?? 0);
      logCount++;
    }
  }

  const qualifies = logCount >= 1 && totalMinutes >= 5;
  const eventId = `${userId}_habit_${dateStr}`;
  const docRef = adminDb.collection('xpLedger').doc(eventId);
  const now = Date.now();
  const nowIso = new Date().toISOString();

  const existingDoc = await docRef.get();
  let statusChanged = false;

  if (qualifies) {
    if (!existingDoc.exists) {
      statusChanged = true;
      const entry: XpLedgerEntry = {
        id: eventId,
        userId,
        eventType: 'practice_habit_day',
        canonicalSourceId: `day:${dateStr}`,
        provenance: 'practice_streak',
        activityTimestamp: now,
        awardedAt: now,
        xpAmount: PRACTICE_HABIT_DAY_XP,
        verificationState: 'verified',
        status: 'active',
        metadata: { dateStr, totalMinutes, logCount }
      };
      await docRef.set(sanitizeFirestorePayload(entry));
    } else {
      const existing = existingDoc.data() as XpLedgerEntry;
      if (existing.status !== 'active') {
        statusChanged = true;
        await docRef.set(
          sanitizeFirestorePayload({
            status: 'active',
            xpAmount: PRACTICE_HABIT_DAY_XP,
            restoredAt: now,
            reversalReason: null,
            reversedAt: null,
            metadata: { dateStr, totalMinutes, logCount },
            updatedAt: nowIso
          }),
          { merge: true }
        );
      }
    }
  } else {
    if (existingDoc.exists) {
      const existing = existingDoc.data() as XpLedgerEntry;
      if (existing.status === 'active') {
        statusChanged = true;
        await docRef.set(
          sanitizeFirestorePayload({
            status: 'reversed',
            reversalReason: logCount === 0 ? 'all_logs_deleted' : 'active_minutes_below_threshold',
            reversedAt: now,
            metadata: { dateStr, totalMinutes, logCount },
            updatedAt: nowIso
          }),
          { merge: true }
        );
      }
    }
  }

  if (statusChanged) {
    await recalculateUserXpAndLevel(userId);
  }

  return { dateStr, qualifies, statusChanged, totalMinutes, logCount };
}

/**
 * Awards verified contest participation XP (100 XP per authentic rated contest participated in).
 * Contest registration alone gives 0 XP.
 */
export async function awardVerifiedContestXp(
  userId: string,
  contestId: number | string,
  contestName: string,
  ratingUpdateTimeSeconds?: number
): Promise<XpLedgerEntry> {
  const eventId = `${userId}_contest_${contestId}`;
  const docRef = adminDb.collection('xpLedger').doc(eventId);
  const now = Date.now();
  const activityTimestamp = ratingUpdateTimeSeconds ? ratingUpdateTimeSeconds * 1000 : now;

  const entry: XpLedgerEntry = {
    id: eventId,
    userId,
    eventType: 'verified_contest_participation',
    canonicalSourceId: `contest:${contestId}`,
    provenance: 'codeforces_verified',
    activityTimestamp,
    awardedAt: now,
    xpAmount: VERIFIED_CONTEST_PARTICIPATION_XP,
    verificationState: 'verified',
    status: 'active',
    metadata: { contestId, contestName }
  };

  const existingDoc = await docRef.get();
  if (existingDoc.exists) {
    const existing = existingDoc.data() as XpLedgerEntry;
    if (existing.status === 'active') {
      return existing;
    }
  }

  await docRef.set(sanitizeFirestorePayload(entry));
  return entry;
}

/**
 * Safely reverses/recalculates all Codeforces-verified XP events when a handle is changed or removed.
 */
export async function reverseVerifiedHandleXp(
  userId: string,
  platformId: string = 'codeforces',
  reason: string = 'handle_changed_or_removed'
): Promise<number> {
  const snap = await adminDb
    .collection('xpLedger')
    .where('userId', '==', userId)
    .where('provenance', '==', `${platformId}_verified`)
    .where('status', '==', 'active')
    .get();

  let reversedCount = 0;
  let batch = adminDb.batch();

  for (const docSnap of snap.docs) {
    batch.set(
      docSnap.ref,
      {
        status: 'reversed',
        reversalReason: reason,
        reversedAt: Date.now(),
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
    reversedCount++;
    if (reversedCount % 400 === 0) {
      await batch.commit();
      batch = adminDb.batch();
    }
  }

  if (reversedCount % 400 !== 0) {
    await batch.commit();
  }

  return reversedCount;
}

/**
 * Server-authoritative computation of user XP, monthly XP, level, title, and XP breakdown.
 * Evaluates active verified entries from the ledger.
 */
export async function recalculateUserXpAndLevel(userId: string): Promise<UserComputedXp> {
  const snap = await adminDb
    .collection('xpLedger')
    .where('userId', '==', userId)
    .where('status', '==', 'active')
    .where('verificationState', '==', 'verified')
    .get();

  let totalXp = 0;
  let monthlyXp = 0;
  let solvesXp = 0;
  let practiceHabitXp = 0;
  let contestXp = 0;

  const currentMonthDhaka = getCurrentMonthInTimezone(SHARED_TIMEZONE); // e.g. "2026-10"

  snap.forEach((docSnap) => {
    const entry = docSnap.data() as XpLedgerEntry;
    const amount = Number(entry.xpAmount) || 0;
    totalXp += amount;

    if (entry.eventType === 'verified_solve') {
      solvesXp += amount;
    } else if (entry.eventType === 'practice_habit_day') {
      practiceHabitXp += amount;
    } else if (entry.eventType === 'verified_contest_participation') {
      contestXp += amount;
    }

    // Monthly XP in Asia/Dhaka
    const entryMonth = formatDateInTimezone(entry.activityTimestamp, SHARED_TIMEZONE).slice(0, 7);
    if (entryMonth === currentMonthDhaka) {
      monthlyXp += amount;
    }
  });

  const levelInfo: LevelInfo = calculateLevelFromXp(totalXp);
  const nowIso = new Date().toISOString();

  const computed: UserComputedXp = {
    totalXp,
    monthlyXp,
    level: levelInfo.level,
    title: levelInfo.title,
    xpInCurrentLevel: levelInfo.xpInCurrentLevel,
    xpRequiredForNextLevel: levelInfo.level >= 999 ? 0 : levelInfo.xpRequiredForNextLevel,
    levelProgressPercent: levelInfo.levelProgressPercent,
    xpBreakdown: {
      solvesXp,
      practiceHabitXp,
      contestXp
    }
  };

  // Atomically update user document with server-computed fields
  await adminDb.collection('users').doc(userId).set(
    sanitizeFirestorePayload({
      totalXp,
      monthlyXp,
      level: computed.level,
      title: computed.title,
      xpBreakdown: computed.xpBreakdown,
      updatedAt: nowIso
    }),
    { merge: true }
  );

  // Atomically update userSummary document
  await adminDb.collection('userSummaries').doc(userId).set(
    sanitizeFirestorePayload({
      totalXp,
      monthlyXp,
      level: computed.level,
      title: computed.title,
      xpBreakdown: computed.xpBreakdown,
      updatedAt: nowIso
    }),
    { merge: true }
  );

  return computed;
}

/**
 * Idempotently backfills existing users from verified solved problems,
 * qualifying habit days, and rated contests.
 */
export async function backfillUserXpLedger(userId: string): Promise<UserComputedXp> {
  const userDoc = await adminDb.collection('users').doc(userId).get();
  if (!userDoc.exists) {
    throw new Error('User not found for XP backfill.');
  }

  const userData = userDoc.data() as UserProfile;
  const isCfVerified = userData.linkedAccounts?.codeforces?.verificationStatus === 'ownership_verified';

  // 1. Backfill verified solves (if ownership verified)
  if (isCfVerified) {
    const solvedSnap = await adminDb
      .collection('solvedProblems')
      .where('userId', '==', userId)
      .get();

    for (const sDoc of solvedSnap.docs) {
      const s = sDoc.data();
      const ts = s.firstSolvedTimestamp || (s.firstSolvedAt ? new Date(s.firstSolvedAt).getTime() : Date.now());
      await awardSolveXp(
        userId,
        s.canonicalProblemId,
        s.platformId || 'codeforces',
        true,
        {
          rating: s.rating,
          activityTimestamp: ts
        }
      );
    }
  }

  // 2. Backfill practice habit XP from qualifying logs
  const logsSnap = await adminDb
    .collection('practiceLogs')
    .where('userId', '==', userId)
    .get();

  const dateMinutesMap = new Map<string, { minutes: number; count: number; minTs: number }>();
  logsSnap.forEach((lDoc) => {
    const log = lDoc.data();
    const dStr = log.sessionDate;
    if (dStr) {
      const cur = dateMinutesMap.get(dStr) || { minutes: 0, count: 0, minTs: Date.now() };
      cur.minutes += Number(log.activeMinutes) || 0;
      cur.count += 1;
      const lTs = log.timestamp || (log.createdAt ? new Date(log.createdAt).getTime() : Date.now());
      if (lTs < cur.minTs) cur.minTs = lTs;
      dateMinutesMap.set(dStr, cur);
    }
  });

  for (const [dateStr, info] of dateMinutesMap.entries()) {
    if (info.minutes >= 5 && info.count >= 1) {
      await awardPracticeHabitDayXp(userId, dateStr, info.minTs);
    }
  }

  return await recalculateUserXpAndLevel(userId);
}
