import crypto from 'crypto';
import { adminDb } from './firebaseAdmin';
import { fetchCodeforcesRatingHistory, getCanonicalCfProblemId, validateCodeforcesHandle } from './codeforcesService';
import { executeCodeforcesImport, getStoredCodeforcesSubmissions } from './codeforcesImportJobService';
import { awardSolveXp, awardVerifiedContestXp, recalculateUserXpAndLevel, reverseVerifiedHandleXp } from './xpLedgerService';
import { recalculateAllUserRanks } from './rankingService';
import { SolvedProblemRecord, UserProfile } from '../types';
import { sanitizeFirestorePayload } from '../lib/firestoreUtils';
import { acquireDistributedLock, releaseDistributedLock } from './distributedLockService';

export const CHALLENGE_EXPIRY_MS = 15 * 60 * 1000; // 15 minutes
export const MAX_CHALLENGE_ATTEMPTS = 5;

export interface OwnershipChallengeDoc {
  token: string;
  handle: string;
  userId: string;
  operationId: string;
  expectedField: 'organization' | 'firstName';
  createdAt: number;
  expiresAt: number;
  attempts: number;
  maxAttempts: number;
  status: 'pending' | 'proof_verified' | 'importing' | 'recalculating' | 'completed' | 'expired' | 'failed' | 'failed_retryable';
  proofVerifiedAt?: number;
  lastAttemptAt?: number;
  completedAt?: number;
  updatedAt?: string;
  error?: string;
}

/**
 * Starts a secure server-authoritative Codeforces ownership challenge.
 * Uses stored handle from user document.
 * Uses 80+ bits of cryptographic entropy (10 bytes = 80 bits hex = 20 chars).
 * Challenge is uniquely bound to user ID, exact normalized handle, and secure operation ID.
 */
export async function startOwnershipChallenge(
  userId: string
): Promise<{
  token: string;
  expectedField: string;
  expiresAt: number;
  maxAttempts: number;
  operationId: string;
  instructions: string;
  status: OwnershipChallengeDoc['status'];
}> {
  const userDoc = await adminDb.collection('users').doc(userId).get();
  if (!userDoc.exists) {
    throw new Error('User profile not found.');
  }

  const storedHandle = (userDoc.data()?.codeforcesHandle || '').trim();
  if (!storedHandle) {
    throw new Error('Please set and save your Codeforces handle in your profile settings before starting verification.');
  }

  // Rate limit challenge creation per user (max 1 every 20 seconds)
  const challengeRef = adminDb.collection('ownershipChallenges').doc(userId);
  const existingSnap = await challengeRef.get();
  const now = Date.now();
  if (existingSnap.exists) {
    const existing = existingSnap.data() as OwnershipChallengeDoc;
    if (
      existing.operationId &&
      ['proof_verified', 'importing', 'recalculating', 'failed_retryable'].includes(existing.status)
    ) {
      return {
        token: existing.token,
        expectedField: existing.expectedField,
        expiresAt: existing.expiresAt,
        maxAttempts: existing.maxAttempts,
        operationId: existing.operationId,
        instructions: 'Ownership is already confirmed. Continue the saved history import.',
        status: existing.status
      };
    }
    if (existing.status === 'pending' && now - (existing.createdAt || 0) < 20000) {
      throw new Error('Please wait 20 seconds before generating a new verification challenge.');
    }
  }

  // Validate handle exists on Codeforces
  const cfUser = await validateCodeforcesHandle(storedHandle);
  const validatedHandle = cfUser.handle;

  // Generate at least 80 bits of secure entropy (10 bytes hex = 80 bits)
  const secureEntropy = crypto.randomBytes(10).toString('hex').toUpperCase();
  const token = `CP-AUTH-${secureEntropy}`;
  const operationId = `op_${crypto.randomBytes(12).toString('hex')}`;
  const expiresAt = now + CHALLENGE_EXPIRY_MS;

  const challenge: OwnershipChallengeDoc = {
    token,
    handle: validatedHandle,
    userId,
    operationId,
    expectedField: 'organization',
    createdAt: now,
    expiresAt,
    attempts: 0,
    maxAttempts: MAX_CHALLENGE_ATTEMPTS,
    status: 'pending'
  };

  await challengeRef.set(challenge);

  return {
    token,
    expectedField: 'organization',
    expiresAt,
    maxAttempts: MAX_CHALLENGE_ATTEMPTS,
    operationId,
    instructions: `Temporarily set your Codeforces Organization or First Name to: "${token}" in your profile settings (codeforces.com/settings/social), then click "Confirm Ownership".`,
    status: 'pending'
  };
}

/**
 * Resumable verification workflow:
 * pending → proof_verified → importing → recalculating → completed
 *
 * Requirements:
 * - Mark completed ONLY after solves, contests, XP, level, totals, summaries, and ranks are successfully finalized.
 * - If a later step fails, retry resumes and repairs incomplete work.
 * - ALREADY_COMPLETED verifies derived state exists or runs idempotent repair.
 * - Proof attempts are not consumed during import/recalculation retries.
 * - Missing or mismatched operation IDs are rejected.
 * - Never exposes user's personal name or organization in error messages.
 */
export async function verifyOwnershipChallenge(
  userId: string,
  operationId?: string,
  failureInjectionStep?: 'import' | 'recalculate_xp' | 'recalculate_ranks'
): Promise<{
  success: boolean;
  verified: boolean;
  status: string;
  error?: string;
  remainingAttempts?: number;
  newSolvesImported?: number;
  totalXp?: number;
  level?: number;
  importProgress?: {
    submissionsFetched: number;
    nextCursor: number;
    pagesCompleted: number;
  };
}> {
  if (!operationId) {
    return {
      success: false,
      verified: false,
      status: 'failed',
      error: 'Missing verification operation ID. Please restart the verification flow.'
    };
  }

  const lockKey = `verify_cf_${userId}`;
  const lock = await acquireDistributedLock(lockKey);
  if (!lock.acquired) {
    return {
      success: false,
      verified: false,
      status: 'in_progress',
      error: 'Verification is currently in progress. Please wait a moment.'
    };
  }

  try {
    const challengeRef = adminDb.collection('ownershipChallenges').doc(userId);
    const now = Date.now();

    // 1. Transaction: read challenge, validate operationId, check expiry, consume attempt if pending
    let challenge!: OwnershipChallengeDoc;
    let currentAttempt = 0;

    await adminDb.runTransaction(async (t) => {
      const snap = await t.get(challengeRef);
      if (!snap.exists) {
        throw new Error('NO_CHALLENGE');
      }
      const data = snap.data() as OwnershipChallengeDoc;

      if (!data.operationId || data.operationId !== operationId) {
        throw new Error('OPERATION_MISMATCH');
      }

      if (data.status === 'completed') {
        throw new Error('ALREADY_COMPLETED');
      }

      if (data.status === 'expired' || (data.status === 'pending' && now > data.expiresAt)) {
        if (data.status !== 'expired') {
          t.update(challengeRef, { status: 'expired' });
        }
        throw new Error('EXPIRED');
      }

      if (data.status === 'pending') {
        if (data.attempts >= data.maxAttempts) {
          t.update(challengeRef, { status: 'failed' });
          throw new Error('MAX_ATTEMPTS_EXCEEDED');
        }
        currentAttempt = data.attempts + 1;
        t.update(challengeRef, { attempts: currentAttempt, lastAttemptAt: now });
      } else {
        // Resuming from proof_verified, importing, or recalculating: DO NOT consume an extra attempt!
        currentAttempt = data.attempts;
        t.update(challengeRef, { lastAttemptAt: now });
      }

      challenge = data;
    });

    const isProofAlreadyDone =
      challenge.status === 'proof_verified' ||
      challenge.status === 'importing' ||
      challenge.status === 'recalculating' ||
      challenge.status === 'failed_retryable';

    // 2. Proof verification step (only if not yet verified)
    let cfUser;
    try {
      cfUser = await validateCodeforcesHandle(challenge.handle);
    } catch (err: any) {
      return {
        success: false,
        verified: false,
        status: challenge.status,
        error: `Could not reach Codeforces API: ${err.message}`,
        remainingAttempts: Math.max(0, challenge.maxAttempts - currentAttempt)
      };
    }

    if (!isProofAlreadyDone) {
      const userInfo = cfUser;
      const targetToken = challenge.token.toUpperCase().trim();
      const orgValue = (userInfo?.organization || '').toUpperCase().trim();
      const firstNameValue = (userInfo?.firstName || '').toUpperCase().trim();
      const lastNameValue = (userInfo?.lastName || '').toUpperCase().trim();

      const matched =
        orgValue.includes(targetToken) ||
        firstNameValue.includes(targetToken) ||
        lastNameValue.includes(targetToken);

      if (!matched) {
        const remaining = Math.max(0, challenge.maxAttempts - currentAttempt);
        if (remaining === 0) {
          await challengeRef.update({ status: 'failed' });
        }
        // Never expose user's current Codeforces name or organization in error messages
        return {
          success: false,
          verified: false,
          status: remaining === 0 ? 'failed' : 'pending',
          error: `Verification token was not found in your Codeforces profile. Please confirm that your Organization or First Name on Codeforces is set to "${challenge.token}" and try again.`,
          remainingAttempts: remaining
        };
      }

      // Transition: pending -> proof_verified
      await challengeRef.update({
        status: 'proof_verified',
        proofVerifiedAt: now
      });
    }

    // 3. Transition: proof_verified -> importing
    await challengeRef.update({ status: 'importing' });

    // Check failure injection for testing resilience
    if (failureInjectionStep === 'import') {
      throw new Error('Simulated failure during import phase');
    }

    const importJob = await executeCodeforcesImport(userId, challenge.handle);
    if (!importJob.isCompleteHistory) {
      await challengeRef.update({
        status: 'importing',
        importOperationId: importJob.operationId,
        updatedAt: new Date().toISOString()
      });
      return {
        success: true,
        verified: true,
        status: 'importing',
        importProgress: {
          submissionsFetched: importJob.submissionsFetched,
          nextCursor: importJob.nextCursor,
          pagesCompleted: importJob.lastSuccessfulPage
        }
      };
    }

    const [storedSubmissions, ratingHistory] = await Promise.all([
      getStoredCodeforcesSubmissions(userId, importJob.operationId),
      fetchCodeforcesRatingHistory(challenge.handle)
    ]);
    const cfData = {
      submissions: storedSubmissions,
      isCompleteHistory: true,
      historyCoverage: storedSubmissions.length === 0
        ? 'No submissions found on Codeforces'
        : 'Complete official history (Codeforces REST API)',
      stats: {
        handle: cfUser.handle,
        userInfo: cfUser,
        ratingHistory,
        submissionsFetched: importJob.submissionsFetched,
        oldestSubmissionTimestamp: importJob.oldestSubmissionTimestamp || undefined,
        newestSubmissionTimestamp: importJob.newestSubmissionTimestamp || undefined,
        completenessState: storedSubmissions.length === 0 ? 'empty' : 'complete',
        nextCursor: importJob.nextCursor,
        truncationReason: undefined,
        historyCoverageLabel: storedSubmissions.length === 0
          ? 'No submissions found on Codeforces'
          : 'Complete official history'
      }
    };

    // 4. Reverse old verified handle XP if switching verified handles
    const userDoc = await adminDb.collection('users').doc(userId).get();
    const userData = userDoc.exists ? (userDoc.data() as UserProfile) : ({} as UserProfile);
    const prevHandle = userData.codeforcesHandle;
    if (prevHandle && prevHandle.toLowerCase() !== challenge.handle.toLowerCase()) {
      await reverseVerifiedHandleXp(userId, 'codeforces', `switched_to_${challenge.handle}`);
    }

    const nowIso = new Date().toISOString();
    const currentLinked = userData.linkedAccounts || {};
    const updatedCfAccount = {
      ...(currentLinked.codeforces || {}),
      platformId: 'codeforces',
      handle: challenge.handle,
      profileUrl: `https://codeforces.com/profile/${encodeURIComponent(challenge.handle)}`,
      verificationStatus: 'ownership_verified',
      lastValidatedAt: nowIso,
      lastSyncedAt: nowIso,
      rating: cfData.stats.userInfo?.rating,
      rank: cfData.stats.userInfo?.rank,
      historyCoverage: cfData.historyCoverage,
      isCompleteHistory: cfData.isCompleteHistory !== false,
      completenessState: (cfData.stats as any)?.completenessState || (cfData.isCompleteHistory ? 'complete' : 'partial_truncated'),
      submissionsFetched: cfData.stats?.submissionsFetched || cfData.submissions?.length || 0,
      oldestSubmissionTimestamp: cfData.stats?.oldestSubmissionTimestamp,
      newestSubmissionTimestamp: cfData.stats?.newestSubmissionTimestamp,
      nextCursor: (cfData.stats as any)?.nextCursor,
      truncationReason: cfData.stats?.truncationReason,
      historyCoverageLabel: (cfData.stats as any)?.historyCoverageLabel || cfData.historyCoverage
    };

    // 5. Import all eligible AC submissions idempotently
    const acceptedSubs = cfData.submissions.filter((s) => s.verdict === 'OK');
    const groupedAC = new Map<string, typeof acceptedSubs>();
    for (const sub of acceptedSubs) {
      const cKey = getCanonicalCfProblemId(sub.problem);
      if (!groupedAC.has(cKey)) {
        groupedAC.set(cKey, []);
      }
      groupedAC.get(cKey)!.push(sub);
    }

    let batch = adminDb.batch();
    let batchCount = 0;
    let newSolvesCount = 0;

    for (const [canonicalProblemId, subs] of groupedAC.entries()) {
      subs.sort((a, b) => a.creationTimeSeconds - b.creationTimeSeconds);
      const earliestSub = subs[0];
      const subIds = subs.map((s) => String(s.id));
      const earliestTs = earliestSub.creationTimeSeconds * 1000;
      const docId = `${userId}_${canonicalProblemId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      const docRef = adminDb.collection('solvedProblems').doc(docId);
      const existingDoc = await docRef.get();

      if (!existingDoc.exists) {
        newSolvesCount++;
        batch.set(
          docRef,
          sanitizeFirestorePayload({
            id: docId,
            userId,
            canonicalProblemId,
            platformId: 'codeforces',
            problemTitle: earliestSub.problem.name || canonicalProblemId,
            rating: earliestSub.problem.rating,
            tags: earliestSub.problem.tags,
            firstSolvedAt: new Date(earliestTs).toISOString(),
            firstSolvedTimestamp: earliestTs,
            source: 'imported',
            importedSubmissionIds: subIds,
            createdAt: nowIso,
            updatedAt: nowIso
          })
        );
        batchCount++;
      } else {
        batch.set(
          docRef,
          sanitizeFirestorePayload({
            importedSubmissionIds: Array.from(new Set([...(existingDoc.data()?.importedSubmissionIds || []), ...subIds])),
            rating: earliestSub.problem.rating || existingDoc.data()?.rating,
            tags: earliestSub.problem.tags || existingDoc.data()?.tags,
            updatedAt: nowIso
          }),
          { merge: true }
        );
        batchCount++;
      }

      // Award verified solve XP into ledger exactly once
      await awardSolveXp(
        userId,
        canonicalProblemId,
        'codeforces',
        true,
        {
          rating: earliestSub.problem.rating,
          activityTimestamp: earliestTs
        }
      );

      if (batchCount >= 400) {
        await batch.commit();
        batch = adminDb.batch();
        batchCount = 0;
      }
    }

    if (batchCount > 0) {
      await batch.commit();
    }

    // Award verified contest participation XP
    if (Array.isArray(cfData.stats.ratingHistory)) {
      for (const contest of cfData.stats.ratingHistory) {
        await awardVerifiedContestXp(
          userId,
          contest.contestId,
          contest.contestName,
          contest.ratingUpdateTimeSeconds
        );
      }
    }

    // 6. Transition: importing -> recalculating
    await challengeRef.update({ status: 'recalculating' });

    // Check failure injection for testing resilience
    if (failureInjectionStep === 'recalculate_xp') {
      throw new Error('Simulated failure during XP recalculation phase');
    }

    // Update user profile to ownership_verified with total solved count
    const allSolvesSnap = await adminDb.collection('solvedProblems').where('userId', '==', userId).get();
    const totalSolves = allSolvesSnap.size;

    await adminDb.collection('users').doc(userId).set(
      sanitizeFirestorePayload({
        codeforcesHandle: challenge.handle,
        cfValidated: true,
        cfValidatedAt: nowIso,
        totalUniqueSolves: totalSolves,
        linkedAccounts: {
          ...currentLinked,
          codeforces: {
            ...updatedCfAccount,
            solvesCount: totalSolves
          }
        },
        updatedAt: nowIso
      }),
      { merge: true }
    );

    // Sync to userSummaries - NEVER silently ignore a failed userSummaries write!
    try {
      await adminDb.collection('userSummaries').doc(userId).set(
        sanitizeFirestorePayload({
          totalUniqueSolves: totalSolves,
          updatedAt: nowIso
        }),
        { merge: true }
      );
    } catch (summaryErr: any) {
      await challengeRef.update({
        status: 'failed_retryable',
        error: `Failed to update user summary: ${summaryErr.message}`,
        updatedAt: nowIso
      });
      throw new Error(`Failed to synchronize user summary: ${summaryErr.message}`);
    }

    // Recalculate user XP, level
    const computedXp = await recalculateUserXpAndLevel(userId);

    // Check failure injection for testing resilience
    if (failureInjectionStep === 'recalculate_ranks') {
      throw new Error('Simulated failure during rank recalculation phase');
    }

    // Recalculate platform ranks
    await recalculateAllUserRanks();

    // 7. Transition: recalculating -> completed (ONLY marked completed if history is truly COMPLETE!)
    const isHistoryComplete = cfData.isCompleteHistory !== false;
    const finalStatus = isHistoryComplete ? 'completed' : 'partial_truncated';

    await challengeRef.update({
      status: finalStatus,
      isCompleteHistory: isHistoryComplete,
      completedAt: isHistoryComplete ? now : undefined,
      updatedAt: nowIso
    });

    return {
      success: true,
      verified: true,
      status: finalStatus,
      newSolvesImported: newSolvesCount,
      totalXp: computedXp.totalXp,
      level: computedXp.level
    };
  } catch (err: any) {
    if (err.message === 'NO_CHALLENGE') {
      return { success: false, verified: false, status: 'none', error: 'No active ownership challenge found. Please start a new challenge.' };
    }
    if (err.message === 'OPERATION_MISMATCH') {
      return { success: false, verified: false, status: 'failed', error: 'Challenge operation ID mismatch. Please restart verification.' };
    }
    if (err.message === 'ALREADY_COMPLETED') {
      // Idempotently repair derived totals/ranks before confirming completion.
      const uDoc = await adminDb.collection('users').doc(userId).get();
      const uData = uDoc.data() as UserProfile | undefined;
      const isVerified = uData?.linkedAccounts?.codeforces?.verificationStatus === 'ownership_verified';
      if (isVerified) {
        const solveSnap = await adminDb.collection('solvedProblems').where('userId', '==', userId).get();
        await adminDb.collection('userSummaries').doc(userId).set({
          totalUniqueSolves: solveSnap.size,
          updatedAt: new Date().toISOString()
        }, { merge: true });
        await recalculateUserXpAndLevel(userId);
        await recalculateAllUserRanks();
      }
      const refreshedDoc = await adminDb.collection('users').doc(userId).get();
      const refreshedData = refreshedDoc.data() as UserProfile | undefined;
      const finalVerified = refreshedData?.linkedAccounts?.codeforces?.verificationStatus === 'ownership_verified';
      return {
        success: !!finalVerified,
        verified: !!finalVerified,
        status: finalVerified ? 'completed' : 'failed',
        error: finalVerified ? undefined : 'Derived verification state is inconsistent or unverified.',
        totalXp: refreshedData?.totalXp || 0,
        level: refreshedData?.level || 0
      };
    }
    if (err.message === 'EXPIRED') {
      return { success: false, verified: false, status: 'expired', error: 'Verification challenge has expired. Please start a new challenge.' };
    }
    if (err.message === 'MAX_ATTEMPTS_EXCEEDED') {
      return { success: false, verified: false, status: 'failed', error: 'Maximum verification attempts exceeded. Please generate a new challenge.' };
    }

    const failedChallengeRef = adminDb.collection('ownershipChallenges').doc(userId);
    const failedChallengeSnap = await failedChallengeRef.get().catch(() => null);
    const failedChallenge = failedChallengeSnap?.exists
      ? (failedChallengeSnap.data() as OwnershipChallengeDoc)
      : null;
    const proofWasVerified = !!failedChallenge?.proofVerifiedAt;
    if (proofWasVerified) {
      await failedChallengeRef.set({
        status: 'failed_retryable',
        error: err.message || 'Verification could not finish.',
        updatedAt: new Date().toISOString()
      }, { merge: true }).catch(() => {});
    }

    return {
      success: false,
      verified: proofWasVerified,
      status: proofWasVerified ? 'failed_retryable' : 'failed',
      error: err.message || 'Verification process encountered an error.'
    };
  } finally {
    await releaseDistributedLock(lockKey, lock.claimId);
  }
}
