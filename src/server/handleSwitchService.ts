import { adminDb } from './firebaseAdmin';
import { UserProfile, SolvedProblemRecord } from '../types';
import { reverseVerifiedHandleXp, recalculateUserXpAndLevel } from './xpLedgerService';
import { recalculateAllUserRanks } from './rankingService';
import { validateCodeforcesHandle } from './codeforcesService';
import { sanitizeFirestorePayload } from '../lib/firestoreUtils';
import { acquireDistributedLock, releaseDistributedLock } from './distributedLockService';

export interface HandleSwitchJob {
  userId: string;
  operationId: string;
  previousHandle: string | null;
  targetHandle: string | null;
  status: 'pending' | 'in_progress' | 'failed_retryable' | 'completed';
  checkpoints: {
    xpReversed?: boolean;
    solvesCleaned?: boolean;
    profileUpdated?: boolean;
    summaryUpdated?: boolean;
    xpRecalculated?: boolean;
    ranksRecalculated?: boolean;
  };
  reversedXpCount: number;
  removedSolvesCount: number;
  preservedManualSolvesCount: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

/**
 * Server-authoritative service for Codeforces handle changes and switching.
 * Durable, checkpointed operation that supports safe resumption after failures.
 * Handles old-handle reversal, imported solve cleanup, manual log preservation,
 * and total recalculations across the user profile, ledger, summaries, and ranks.
 */
export async function switchCodeforcesHandle(
  userId: string,
  newRawHandle: string | null | undefined,
  failureInjectionStage?: 'xp_reversal' | 'solves_cleanup' | 'profile_update' | 'summary_update' | 'xp_recalc' | 'rank_recalc',
  validationOverride?: typeof validateCodeforcesHandle
): Promise<{
  success: boolean;
  newHandle: string | null;
  previousHandle: string | null;
  reversedXpCount: number;
  removedSolvesCount: number;
  preservedManualSolvesCount: number;
  status: 'completed' | 'failed_retryable';
  error?: string;
}> {
  const userDocRef = adminDb.collection('users').doc(userId);
  const userSnap = await userDocRef.get();
  if (!userSnap.exists) {
    throw new Error('User profile not found.');
  }

  const userData = userSnap.data() as UserProfile;
  const prevHandle = userData.codeforcesHandle ? userData.codeforcesHandle.trim() : null;
  const newCleanHandle = newRawHandle ? newRawHandle.trim() : null;

  const jobRef = adminDb.collection('handleSwitchJobs').doc(userId);
  const jobSnap = await jobRef.get();
  const existingJob = jobSnap.exists ? (jobSnap.data() as HandleSwitchJob) : null;

  // Check if handle is actually changing. An incomplete matching job must
  // resume even when the profile was already updated before a later failure.
  const isSameHandle =
    (!prevHandle && !newCleanHandle) ||
    (prevHandle && newCleanHandle && prevHandle.toLowerCase() === newCleanHandle.toLowerCase());

  const hasIncompleteMatchingJob = !!(
    existingJob &&
    existingJob.status !== 'completed' &&
    ((!existingJob.targetHandle && !newCleanHandle) ||
      (existingJob.targetHandle && newCleanHandle &&
        existingJob.targetHandle.toLowerCase() === newCleanHandle.toLowerCase()))
  );

  if (isSameHandle && !hasIncompleteMatchingJob) {
    return {
      success: true,
      newHandle: prevHandle,
      previousHandle: prevHandle,
      reversedXpCount: 0,
      removedSolvesCount: 0,
      preservedManualSolvesCount: 0,
      status: 'completed'
    };
  }

  const lockKey = `handle_switch_${userId}`;
  const lock = await acquireDistributedLock(lockKey);
  if (!lock.acquired) {
    throw new Error('A Codeforces handle change is already running. Please wait and try again.');
  }

  const nowIso = new Date().toISOString();

  const isResumingSameSwitch =
    existingJob &&
    existingJob.status !== 'completed' &&
    ((!existingJob.targetHandle && !newCleanHandle) ||
      (existingJob.targetHandle && newCleanHandle && existingJob.targetHandle.toLowerCase() === newCleanHandle.toLowerCase()));

  const checkpoints = isResumingSameSwitch ? { ...existingJob.checkpoints } : {};
  let reversedXpCount = isResumingSameSwitch ? existingJob.reversedXpCount : 0;
  let removedSolvesCount = isResumingSameSwitch ? existingJob.removedSolvesCount : 0;
  let preservedManualSolvesCount = isResumingSameSwitch ? existingJob.preservedManualSolvesCount : 0;

  // Initialize or update durable job
  await jobRef.set(
    sanitizeFirestorePayload({
      userId,
      operationId: isResumingSameSwitch
        ? (existingJob.operationId || `switch_${userId}_legacy`)
        : `switch_${userId}_${Date.now().toString(36)}`,
      previousHandle: prevHandle,
      targetHandle: newCleanHandle,
      status: 'in_progress',
      checkpoints,
      reversedXpCount,
      removedSolvesCount,
      preservedManualSolvesCount,
      lastError: null,
      createdAt: isResumingSameSwitch ? (existingJob.createdAt || nowIso) : nowIso,
      updatedAt: nowIso
    }),
    { merge: true }
  );

  let validatedNewHandle: string | null = null;
  let newCfStats: any = null;

  // If a new handle is being set, validate that it exists on Codeforces
  if (newCleanHandle) {
    try {
      const cfUser = await (validationOverride || validateCodeforcesHandle)(newCleanHandle);
      validatedNewHandle = cfUser.handle;
      newCfStats = { userInfo: cfUser };
    } catch (err: any) {
      const errStr = `Codeforces handle "${newCleanHandle}" could not be verified on Codeforces: ${err.message}`;
      await jobRef.update({ status: 'failed_retryable', lastError: errStr, updatedAt: new Date().toISOString() });
      await releaseDistributedLock(lockKey, lock.claimId);
      throw new Error(errStr);
    }
  }

  try {
    // 1. Stage: XP Reversal
    if (!checkpoints.xpReversed) {
      if (failureInjectionStage === 'xp_reversal') {
        throw new Error('Simulated failure during XP reversal stage');
      }

      if (prevHandle) {
        reversedXpCount = await reverseVerifiedHandleXp(
          userId,
          'codeforces',
          validatedNewHandle ? `switched_to_${validatedNewHandle}` : 'handle_disconnected'
        );
      }
      checkpoints.xpReversed = true;
      await jobRef.update({
        'checkpoints.xpReversed': true,
        reversedXpCount,
        updatedAt: new Date().toISOString()
      });
    }

    // 2. Stage: Solves Cleanup & Conversion
    if (!checkpoints.solvesCleaned) {
      if (failureInjectionStage === 'solves_cleanup') {
        throw new Error('Simulated failure during solves cleanup stage');
      }

      const solvesSnap = await adminDb
        .collection('solvedProblems')
        .where('userId', '==', userId)
        .where('platformId', '==', 'codeforces')
        .get();

      let batch = adminDb.batch();
      let batchOps = 0;

      for (const docSnap of solvesSnap.docs) {
        const data = docSnap.data() as SolvedProblemRecord;
        const manualLogIds = Array.isArray(data.manualPracticeLogIds)
          ? data.manualPracticeLogIds
          : data.manualPracticeLogId
          ? [data.manualPracticeLogId]
          : [];

        const hasManualLogs = manualLogIds.length > 0;

        if (!hasManualLogs) {
          // Purely imported solve from old handle -> delete
          batch.delete(docSnap.ref);
          removedSolvesCount++;
          batchOps++;
        } else {
          // Merged solve with manual practice provenance -> convert to manual-only
          batch.set(
            docSnap.ref,
            sanitizeFirestorePayload({
              source: 'manual',
              verified: false,
              importedSubmissionIds: [],
              updatedAt: new Date().toISOString()
            }),
            { merge: true }
          );
          preservedManualSolvesCount++;
          batchOps++;
        }

        if (batchOps >= 400) {
          await batch.commit();
          batch = adminDb.batch();
          batchOps = 0;
        }
      }

      if (batchOps > 0) {
        await batch.commit();
      }

      // Also clean old imported submissions subcollection
      const oldSubsSnap = await adminDb.collection('users').doc(userId).collection('codeforcesSubmissions').get();
      let subBatch = adminDb.batch();
      let subOps = 0;
      for (const subDoc of oldSubsSnap.docs) {
        subBatch.delete(subDoc.ref);
        subOps++;
        if (subOps >= 400) {
          await subBatch.commit();
          subBatch = adminDb.batch();
          subOps = 0;
        }
      }
      if (subOps > 0) await subBatch.commit();

      // Clear any active ownership challenge for the old handle
      await adminDb.collection('ownershipChallenges').doc(userId).delete().catch(() => {});

      checkpoints.solvesCleaned = true;
      await jobRef.update({
        'checkpoints.solvesCleaned': true,
        removedSolvesCount,
        preservedManualSolvesCount,
        updatedAt: new Date().toISOString()
      });
    }

    // 3. Stage: Profile Update
    if (!checkpoints.profileUpdated) {
      if (failureInjectionStage === 'profile_update') {
        throw new Error('Simulated failure during profile update stage');
      }

      const currentLinked = userData.linkedAccounts || {};
      let updatedCfAccount: any = null;
      if (validatedNewHandle) {
        updatedCfAccount = {
          platformId: 'codeforces',
          handle: validatedNewHandle,
          profileUrl: `https://codeforces.com/profile/${encodeURIComponent(validatedNewHandle)}`,
          verificationStatus: 'profile_validated', // Reset to unverified until proven!
          lastValidatedAt: nowIso,
          lastSyncedAt: nowIso,
          rating: newCfStats?.userInfo?.rating,
          rank: newCfStats?.userInfo?.rank,
          historyCoverage: 'Pending verification and import',
          historyCoverageLabel: 'Pending verification and import',
          isCompleteHistory: false,
          completenessState: 'empty',
          submissionsFetched: 0
        };
      }

      const updatedLinkedAccounts = { ...currentLinked };
      if (updatedCfAccount) {
        updatedLinkedAccounts.codeforces = updatedCfAccount;
      } else {
        delete updatedLinkedAccounts.codeforces;
      }

      const remainingSolvesSnap = await adminDb
        .collection('solvedProblems')
        .where('userId', '==', userId)
        .get();
      const remainingUniqueSolves = remainingSolvesSnap.size;

      await userDocRef.set(
        sanitizeFirestorePayload({
          codeforcesHandle: validatedNewHandle || '',
          cfValidated: !!validatedNewHandle,
          cfValidatedAt: validatedNewHandle ? nowIso : null,
          totalUniqueSolves: remainingUniqueSolves,
          linkedAccounts: updatedLinkedAccounts,
          updatedAt: nowIso
        }),
        { merge: true }
      );

      checkpoints.profileUpdated = true;
      await jobRef.update({
        'checkpoints.profileUpdated': true,
        updatedAt: new Date().toISOString()
      });
    }

    // 4. Stage: Summary Update
    if (!checkpoints.summaryUpdated) {
      if (failureInjectionStage === 'summary_update') {
        throw new Error('Simulated failure during summary update stage');
      }

      const remainingSolvesSnap = await adminDb
        .collection('solvedProblems')
        .where('userId', '==', userId)
        .get();

      await adminDb.collection('userSummaries').doc(userId).set(
        sanitizeFirestorePayload({
          totalUniqueSolves: remainingSolvesSnap.size,
          updatedAt: nowIso
        }),
        { merge: true }
      );

      checkpoints.summaryUpdated = true;
      await jobRef.update({
        'checkpoints.summaryUpdated': true,
        updatedAt: new Date().toISOString()
      });
    }

    // 5. Stage: XP Recalculation
    if (!checkpoints.xpRecalculated) {
      if (failureInjectionStage === 'xp_recalc') {
        throw new Error('Simulated failure during XP recalculation stage');
      }

      await recalculateUserXpAndLevel(userId);
      checkpoints.xpRecalculated = true;
      await jobRef.update({
        'checkpoints.xpRecalculated': true,
        updatedAt: new Date().toISOString()
      });
    }

    // 6. Stage: Rank Recalculation
    if (!checkpoints.ranksRecalculated) {
      if (failureInjectionStage === 'rank_recalc') {
        throw new Error('Simulated failure during rank recalculation stage');
      }

      await recalculateAllUserRanks();
      checkpoints.ranksRecalculated = true;
      await jobRef.update({
        'checkpoints.ranksRecalculated': true,
        status: 'completed',
        completedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
    }

    const result = {
      success: true,
      newHandle: validatedNewHandle,
      previousHandle: prevHandle,
      reversedXpCount,
      removedSolvesCount,
      preservedManualSolvesCount,
      status: 'completed'
    } as const;
    await releaseDistributedLock(lockKey, lock.claimId);
    return result;
  } catch (err: any) {
    await jobRef.update({
      status: 'failed_retryable',
      lastError: err.message || 'Error occurred during handle switch',
      updatedAt: new Date().toISOString()
    });
    await releaseDistributedLock(lockKey, lock.claimId);
    throw err;
  }
}
