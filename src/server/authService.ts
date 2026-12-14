import crypto from 'crypto';
import { adminAuth, adminDb, isServiceAccountConfigured } from './firebaseAdmin';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

export interface HashResult {
  salt: string;
  hash: string;
}

export function hashPassword(password: string): HashResult {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  try {
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(expectedHash, 'hex'));
  } catch (err) {
    return false;
  }
}

export function generateRecoveryCodes(count: number = 8): { rawCodes: string[]; hashedCodes: { hash: string; used: boolean }[] } {
  const rawCodes: string[] = [];
  const hashedCodes: { hash: string; used: boolean }[] = [];

  for (let i = 0; i < count; i++) {
    const part1 = crypto.randomBytes(2).toString('hex').toUpperCase();
    const part2 = crypto.randomBytes(2).toString('hex').toUpperCase();
    const code = `CP-${part1}-${part2}`;
    rawCodes.push(code);

    const hash = crypto.createHash('sha256').update(code).digest('hex');
    hashedCodes.push({ hash, used: false });
  }

  return { rawCodes, hashedCodes };
}

/**
 * Checks persistent rate limiting for login attempts
 */
export async function checkRateLimit(key: string): Promise<{ allowed: boolean; remainingMinutes?: number }> {
  try {
    const rateLimitDoc = await adminDb.collection('rateLimits').doc(key).get();
    if (!rateLimitDoc.exists) {
      return { allowed: true };
    }

    const data = rateLimitDoc.data()!;
    const now = Date.now();

    if (data.lockedUntil && now < data.lockedUntil) {
      const remainingMinutes = Math.ceil((data.lockedUntil - now) / (1000 * 60));
      return { allowed: false, remainingMinutes };
    }

    return { allowed: true };
  } catch (err) {
    return { allowed: true };
  }
}

export async function recordFailedAttempt(key: string): Promise<void> {
  try {
    const ref = adminDb.collection('rateLimits').doc(key);
    const docSnap = await ref.get();
    const now = Date.now();

    if (!docSnap.exists) {
      await ref.set({
        failedAttempts: 1,
        lastAttempt: now,
        lockedUntil: null
      });
      return;
    }

    const data = docSnap.data()!;
    // Reset counter if last attempt was more than 15 minutes ago
    const count = (now - (data.lastAttempt || 0) > 15 * 60 * 1000) ? 1 : (data.failedAttempts || 0) + 1;
    let lockedUntil = null;

    if (count >= MAX_FAILED_ATTEMPTS) {
      lockedUntil = now + LOCKOUT_MINUTES * 60 * 1000;
    }

    await ref.set({
      failedAttempts: count,
      lastAttempt: now,
      lockedUntil
    });
  } catch (err) {
    console.warn("Error recording rate limit:", err);
  }
}

export async function clearRateLimit(key: string): Promise<void> {
  try {
    await adminDb.collection('rateLimits').doc(key).delete();
  } catch (err) {
    // ignore
  }
}

/**
 * Creates custom token for email-free username + password accounts
 */
export async function createAccountCustomToken(userId: string, username: string): Promise<string> {
  if (!isServiceAccountConfigured()) {
    throw new Error(
      "Firebase Service Account is not configured in the environment (FIREBASE_SERVICE_ACCOUNT_KEY). Custom token generation requires a service account key."
    );
  }
  return await adminAuth.createCustomToken(userId, { username });
}

/**
 * Completely purges all data associated with a user
 */
/**
 * Safely deletes document references in batches of up to 400.
 * Deduplicates by document path to prevent duplicate write operations in Firestore batches.
 */
async function deleteDocumentReferencesChunked(
  refs: (FirebaseFirestore.DocumentReference | undefined | null)[],
  chunkSize = 400
): Promise<number> {
  const uniqueRefs = new Map<string, FirebaseFirestore.DocumentReference>();
  for (const ref of refs) {
    if (ref && ref.path) {
      uniqueRefs.set(ref.path, ref);
    }
  }

  const allRefs = Array.from(uniqueRefs.values());
  let deletedCount = 0;

  for (let i = 0; i < allRefs.length; i += chunkSize) {
    const chunk = allRefs.slice(i, i + chunkSize);
    const batch = adminDb.batch();
    for (const r of chunk) {
      batch.delete(r);
    }
    await batch.commit();
    deletedCount += chunk.length;
  }

  return deletedCount;
}

/**
 * Atomically consumes a single-use recovery code and updates the account password.
 * Protected by persistent rate limiting.
 */
export async function consumeRecoveryCodeAtomic(
  username: string,
  recoveryCode: string,
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  const cleanUsername = username.toLowerCase().trim();
  const codeInput = recoveryCode.trim().toUpperCase();

  if (!cleanUsername || !codeInput || !newPassword || newPassword.length < 6) {
    return { success: false, error: 'Username, recovery code, and new password (6+ chars) required.' };
  }

  const rateLimitKey = `recover_${cleanUsername}`;
  const rateStatus = await checkRateLimit(rateLimitKey);
  if (!rateStatus.allowed) {
    return {
      success: false,
      error: `Too many failed recovery attempts. Account temporarily locked. Try again in ${rateStatus.remainingMinutes} minutes.`
    };
  }

  const inputHash = crypto.createHash('sha256').update(codeInput).digest('hex');

  try {
    const result = await adminDb.runTransaction(async (t) => {
      const usernameRef = adminDb.collection('usernames').doc(cleanUsername);
      const usernameSnap = await t.get(usernameRef);
      if (!usernameSnap.exists) {
        return { success: false, error: 'Invalid username or recovery code.' };
      }

      const userId = usernameSnap.data()?.userId;
      if (!userId) {
        return { success: false, error: 'User record not found.' };
      }

      const recRef = adminDb.collection('recoveryCodes').doc(userId);
      const credRef = adminDb.collection('credentials').doc(userId);
      const userRef = adminDb.collection('users').doc(userId);

      const [recSnap, credSnap] = await Promise.all([t.get(recRef), t.get(credRef)]);

      if (!recSnap.exists || !credSnap.exists) {
        return { success: false, error: 'Recovery data not found for this account.' };
      }

      const hashedCodes: { hash: string; used: boolean }[] = recSnap.data()?.hashedCodes || [];
      const matchIdx = hashedCodes.findIndex((c) => c.hash === inputHash && !c.used);

      if (matchIdx === -1) {
        return { success: false, error: 'Invalid or already used recovery code.' };
      }

      // Mark matched code as used
      hashedCodes[matchIdx].used = true;

      // Hash new password
      const { salt, hash } = hashPassword(newPassword);
      const nowIso = new Date().toISOString();

      t.update(recRef, {
        hashedCodes,
        updatedAt: nowIso
      });

      t.update(credRef, {
        salt,
        hash,
        updatedAt: nowIso
      });

      t.update(userRef, {
        sessionsRevokedAt: Date.now(),
        updatedAt: nowIso
      });

      return { success: true };
    });

    if (result.success) {
      await clearRateLimit(rateLimitKey);
    } else {
      await recordFailedAttempt(rateLimitKey);
    }
    return result;
  } catch (err: any) {
    await recordFailedAttempt(rateLimitKey);
    return { success: false, error: err.message || 'Recovery failed.' };
  }
}

/**
 * Regenerates a fresh batch of 8 recovery codes for an authenticated user
 * after verifying their current password.
 */
export async function regenerateUserRecoveryCodes(
  userId: string,
  currentPassword: string
): Promise<{ success: boolean; rawCodes?: string[]; error?: string }> {
  try {
    const credRef = adminDb.collection('credentials').doc(userId);
    const credSnap = await credRef.get();
    if (!credSnap.exists) {
      return { success: false, error: 'Password authentication not configured for this account.' };
    }

    const cred = credSnap.data()!;
    const isPasswordValid = verifyPassword(currentPassword, cred.salt, cred.hash);
    if (!isPasswordValid) {
      return { success: false, error: 'Incorrect current password.' };
    }

    const { rawCodes, hashedCodes } = generateRecoveryCodes(8);
    const nowIso = new Date().toISOString();

    await adminDb.collection('recoveryCodes').doc(userId).set({
      userId,
      username: cred.username || '',
      hashedCodes,
      regeneratedAt: nowIso,
      updatedAt: nowIso
    }, { merge: true });

    return { success: true, rawCodes };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to regenerate recovery codes.' };
  }
}

/**
 * Completely purges all data associated with a user in safe, resumable order.
 * 1. Data collections first (chunked in batches of 400).
 * 2. If data collections have errors, ABORTS without stranding credentials or releasing username.
 * 3. Credentials and user document.
 * 4. Username reservation.
 * 5. Firebase Auth user account.
 */
export async function purgeUserAccount(
  userId: string,
  username?: string,
  authProviderOverride?: { deleteUser: (uid: string) => Promise<void> },
  failureInjectionStep?: 'auth_deletion' | 'cleanup_stage',
  idempotencyKey?: string
): Promise<{ success: boolean; status: 'completed' | 'failed' | 'pending'; errors: string[]; jobId?: string; checkpoints?: Record<string, boolean> }> {
  const errors: string[] = [];
  const jobRef = adminDb.collection('accountDeletionJobs').doc(userId);
  const nowIso = new Date().toISOString();

  // Load existing job to support safe resumption without re-authenticating
  const jobSnap = await jobRef.get();
  const existingJob = jobSnap.exists ? jobSnap.data() : null;
  const checkpoints: Record<string, boolean> = existingJob?.checkpoints || {};

  // If already completed, return idempotent success
  if (existingJob?.status === 'completed') {
    return {
      success: true,
      status: 'completed',
      errors: [],
      jobId: userId,
      checkpoints
    };
  }

  // Step 1: Initialize deletion job, lock account, and revoke sessions
  await jobRef.set({
    userId,
    status: 'locked',
    currentStage: 'firestore_cleanup',
    idempotencyKey: idempotencyKey || existingJob?.idempotencyKey || userId,
    checkpoints,
    errors: [],
    startedAt: existingJob?.startedAt || Date.now(),
    updatedAt: nowIso
  }, { merge: true });

  await adminDb.collection('users').doc(userId).set({
    locked: true,
    deletionInProgress: true,
    updatedAt: nowIso
  }, { merge: true }).catch(() => {});

  // Step 2: Delete Firestore records FIRST in safe chunks (Auth is NOT deleted first!)
  // If Firestore cleanup fails, user/auth/job state remains intact so cleanup can be safely retried.
  if (failureInjectionStep === 'cleanup_stage') {
    errors.push('Simulated failure during background Firestore cleanup phase');
    await jobRef.set({
      status: 'failed',
      currentStage: 'firestore_cleanup',
      errors,
      updatedAt: nowIso
    }, { merge: true });
    return { success: false, status: 'failed', errors, jobId: userId, checkpoints };
  }

  // 1. Delete practice logs (chunked safely for >500 records)
  if (!checkpoints.practiceLogs) {
    try {
      const logsSnap = await adminDb.collection('practiceLogs').where('userId', '==', userId).get();
      await deleteDocumentReferencesChunked(logsSnap.docs.map(d => d.ref));
      checkpoints.practiceLogs = true;
      await jobRef.update({ 'checkpoints.practiceLogs': true });
    } catch (e: any) { errors.push(`Practice logs error: ${e.message}`); }
  }

  // 2. Delete solved problems (chunked safely for >500 records)
  if (!checkpoints.solvedProblems) {
    try {
      const solvedSnap = await adminDb.collection('solvedProblems').where('userId', '==', userId).get();
      await deleteDocumentReferencesChunked(solvedSnap.docs.map(d => d.ref));
      checkpoints.solvedProblems = true;
      await jobRef.update({ 'checkpoints.solvedProblems': true });
    } catch (e: any) { errors.push(`Solved problems error: ${e.message}`); }
  }

  // 3. Delete imported codeforces submissions
  if (!checkpoints.codeforcesSubmissions) {
    try {
      const cfSubsSnap = await adminDb.collection('users').doc(userId).collection('codeforcesSubmissions').get();
      await deleteDocumentReferencesChunked(cfSubsSnap.docs.map(d => d.ref));
      checkpoints.codeforcesSubmissions = true;
      await jobRef.update({ 'checkpoints.codeforcesSubmissions': true });
    } catch (e: any) { errors.push(`Codeforces submissions error: ${e.message}`); }
  }

  // 4. Delete XP ledger records (chunked safely)
  if (!checkpoints.xpLedger) {
    try {
      const xpSnap = await adminDb.collection('xpLedger').where('userId', '==', userId).get();
      await deleteDocumentReferencesChunked(xpSnap.docs.map(d => d.ref));
      checkpoints.xpLedger = true;
      await jobRef.update({ 'checkpoints.xpLedger': true });
    } catch (e: any) { errors.push(`XP ledger error: ${e.message}`); }
  }

  // 5. Delete contests (chunked safely)
  if (!checkpoints.contests) {
    try {
      const contestsSnap = await adminDb.collection('contests').where('userId', '==', userId).get();
      await deleteDocumentReferencesChunked(contestsSnap.docs.map(d => d.ref));
      checkpoints.contests = true;
      await jobRef.update({ 'checkpoints.contests': true });
    } catch (e: any) { errors.push(`Contests error: ${e.message}`); }
  }

  // 6. Delete notifications
  if (!checkpoints.notifications) {
    try {
      const notifsSnap = await adminDb.collection('notifications').where('userId', '==', userId).get();
      await deleteDocumentReferencesChunked(notifsSnap.docs.map(d => d.ref));
      checkpoints.notifications = true;
      await jobRef.update({ 'checkpoints.notifications': true });
    } catch (e: any) { errors.push(`Notifications error: ${e.message}`); }
  }

  // 7. Delete device tokens
  if (!checkpoints.deviceTokens) {
    try {
      const tokensSnap = await adminDb.collection('deviceTokens').doc(userId).collection('tokens').get();
      const allTokenRefs = [...tokensSnap.docs.map(d => d.ref), adminDb.collection('deviceTokens').doc(userId)];
      await deleteDocumentReferencesChunked(allTokenRefs);
      checkpoints.deviceTokens = true;
      await jobRef.update({ 'checkpoints.deviceTokens': true });
    } catch (e: any) { errors.push(`Device tokens error: ${e.message}`); }
  }

  if (!checkpoints.widgetConnection) {
    try {
      await adminDb.collection('widgetConnections').doc(userId).delete();
      checkpoints.widgetConnection = true;
      await jobRef.update({ 'checkpoints.widgetConnection': true });
    } catch (e: any) { errors.push(`Widget connection error: ${e.message}`); }
  }

  // 8. Delete scheduled reminders
  if (!checkpoints.scheduledReminders) {
    try {
      const remindersSnap = await adminDb.collection('scheduledReminders').where('userId', '==', userId).get();
      await deleteDocumentReferencesChunked(remindersSnap.docs.map(d => d.ref));
      checkpoints.scheduledReminders = true;
      await jobRef.update({ 'checkpoints.scheduledReminders': true });
    } catch (e: any) { errors.push(`Scheduled reminders error: ${e.message}`); }
  }

  // 9. Delete ownership challenges
  if (!checkpoints.ownershipChallenges) {
    try {
      await adminDb.collection('ownershipChallenges').doc(userId).delete();
      checkpoints.ownershipChallenges = true;
      await jobRef.update({ 'checkpoints.ownershipChallenges': true });
    } catch (e: any) { errors.push(`Ownership challenge error: ${e.message}`); }
  }

  if (!checkpoints.codeforcesImportJobs) {
    try {
      const importJobRef = adminDb.collection('codeforcesImportJobs').doc(userId);
      const pageSnap = await importJobRef.collection('pages').get();
      await deleteDocumentReferencesChunked(pageSnap.docs.map((doc) => doc.ref));
      await importJobRef.delete();
      checkpoints.codeforcesImportJobs = true;
      await jobRef.update({ 'checkpoints.codeforcesImportJobs': true });
    } catch (e: any) { errors.push(`Codeforces import job error: ${e.message}`); }
  }

  if (!checkpoints.handleSwitchJobs) {
    try {
      await adminDb.collection('handleSwitchJobs').doc(userId).delete();
      checkpoints.handleSwitchJobs = true;
      await jobRef.update({ 'checkpoints.handleSwitchJobs': true });
    } catch (e: any) { errors.push(`Handle-switch job error: ${e.message}`); }
  }

  // 10. Delete friend requests (deduplicated both directions)
  if (!checkpoints.friendRequests) {
    try {
      const [req1, req2] = await Promise.all([
        adminDb.collection('friendRequests').where('fromUserId', '==', userId).get(),
        adminDb.collection('friendRequests').where('toUserId', '==', userId).get()
      ]);
      const allReqRefs = [...req1.docs.map(d => d.ref), ...req2.docs.map(d => d.ref)];
      await deleteDocumentReferencesChunked(allReqRefs);
      checkpoints.friendRequests = true;
      await jobRef.update({ 'checkpoints.friendRequests': true });
    } catch (e: any) { errors.push(`Friend requests error: ${e.message}`); }
  }

  // 11. Delete friendships
  if (!checkpoints.friendships) {
    try {
      const friendsSnap = await adminDb.collection('friendships').where('users', 'array-contains', userId).get();
      await deleteDocumentReferencesChunked(friendsSnap.docs.map(d => d.ref));
      checkpoints.friendships = true;
      await jobRef.update({ 'checkpoints.friendships': true });
    } catch (e: any) { errors.push(`Friendships error: ${e.message}`); }
  }

  // 12. Delete blocked user relationships (both directions)
  if (!checkpoints.blockedUsers) {
    try {
      const [b1, b2] = await Promise.all([
        adminDb.collection('blockedUsers').where('blockerId', '==', userId).get(),
        adminDb.collection('blockedUsers').where('blockedUserId', '==', userId).get()
      ]);
      const allBlockedRefs = [...b1.docs.map(d => d.ref), ...b2.docs.map(d => d.ref)];
      await deleteDocumentReferencesChunked(allBlockedRefs);
      checkpoints.blockedUsers = true;
      await jobRef.update({ 'checkpoints.blockedUsers': true });
    } catch (e: any) { errors.push(`Blocked users error: ${e.message}`); }
  }

  // 13. Delete user summary
  if (!checkpoints.userSummaries) {
    try {
      await adminDb.collection('userSummaries').doc(userId).delete();
      checkpoints.userSummaries = true;
      await jobRef.update({ 'checkpoints.userSummaries': true });
    } catch (e: any) { errors.push(`User summary error: ${e.message}`); }
  }

  // If ANY Firestore cleanup error occurred, stop here so job remains retryable!
  if (errors.length > 0) {
    await jobRef.set({
      status: 'failed',
      currentStage: 'firestore_cleanup',
      errors,
      updatedAt: nowIso
    }, { merge: true });
    return { success: false, status: 'failed', errors, jobId: userId, checkpoints };
  }

  checkpoints.firestore_cleanup = true;
  await jobRef.update({ 'checkpoints.firestore_cleanup': true, currentStage: 'auth_deletion' });

  // Step 3: Firebase Auth deletion ONLY after Firestore data cleanup succeeded!
  if (!checkpoints.auth) {
    if (failureInjectionStep === 'auth_deletion') {
      errors.push('Firebase Auth deletion error: Simulated network timeout during Firebase Auth deletion');
      await jobRef.set({
        status: 'failed',
        currentStage: 'auth_deletion',
        errors,
        updatedAt: nowIso
      }, { merge: true });
      return { success: false, status: 'failed', errors, jobId: userId, checkpoints };
    }

    try {
      const authService = authProviderOverride || adminAuth;
      await authService.deleteUser(userId);
      checkpoints.auth = true;
      await jobRef.update({ 'checkpoints.auth': true, updatedAt: nowIso });
    } catch (e: any) {
      const errCode = String(e.code || e.errorInfo?.code || '').toLowerCase();
      const errMsg = String(e.message || e).toLowerCase();
      const isAlreadyDeleted =
        errCode.includes('user-not-found') ||
        errMsg.includes('user-not-found') ||
        errMsg.includes('does not exist') ||
        errMsg.includes('no user record found');

      if (!isAlreadyDeleted) {
        errors.push(`Firebase Auth deletion error: ${e.message || e.code || String(e)}`);
        await jobRef.set({
          status: 'failed',
          currentStage: 'auth_deletion',
          errors,
          updatedAt: nowIso
        }, { merge: true });
        return { success: false, status: 'failed', errors, jobId: userId, checkpoints };
      }
      checkpoints.auth = true;
      await jobRef.update({ 'checkpoints.auth': true, updatedAt: nowIso });
    }
  }

  // Step 4: Auth has been removed. Server-only credentials can now be purged.
  // If these steps fail, a privileged background retry can continue without
  // requiring the deleted user's Firebase token.
  if (!checkpoints.credentials) {
    try {
      await adminDb.collection('credentials').doc(userId).delete();
      checkpoints.credentials = true;
      await jobRef.update({ 'checkpoints.credentials': true });
    } catch (e: any) { errors.push(`Credentials error: ${e.message}`); }
  }

  if (!checkpoints.recoveryCodes) {
    try {
      await adminDb.collection('recoveryCodes').doc(userId).delete();
      checkpoints.recoveryCodes = true;
      await jobRef.update({ 'checkpoints.recoveryCodes': true });
    } catch (e: any) { errors.push(`Recovery codes error: ${e.message}`); }
  }

  if (errors.length > 0) {
    await jobRef.set({
      status: 'failed',
      currentStage: 'post_auth_cleanup',
      errors,
      updatedAt: new Date().toISOString()
    }, { merge: true });
    return { success: false, status: 'failed', errors, jobId: userId, checkpoints };
  }

  // Step 5: Final stage — release username reservation and clean user doc/tombstone
  if (!checkpoints.usernames) {
    if (username) {
      try {
        const uDocRef = adminDb.collection('usernames').doc(username.toLowerCase());
        const uSnap = await uDocRef.get();
        if (uSnap.exists && uSnap.data()?.userId === userId) {
          await uDocRef.delete();
        }
        checkpoints.usernames = true;
        await jobRef.update({ 'checkpoints.usernames': true });
      } catch (e: any) { errors.push(`Username deletion error: ${e.message}`); }
    } else {
      checkpoints.usernames = true;
    }
  }

  // Delete user profile document or leave tombstone
  if (!checkpoints.users) {
    try {
      await adminDb.collection('users').doc(userId).delete();
      checkpoints.users = true;
      await jobRef.update({ 'checkpoints.users': true });
    } catch (e: any) { errors.push(`User doc error: ${e.message}`); }
  }

  const allSuccess = errors.length === 0;
  await jobRef.set({
    status: allSuccess ? 'completed' : 'failed',
    currentStage: allSuccess ? 'completed' : 'final_cleanup',
    errors,
    completedAt: allSuccess ? Date.now() : undefined,
    updatedAt: new Date().toISOString()
  }, { merge: true });

  return {
    success: allSuccess,
    status: allSuccess ? 'completed' : 'failed',
    errors,
    jobId: userId,
    checkpoints
  };
}

/**
 * Retrieves the status of an account deletion job.
 */
export async function getAccountDeletionJobStatus(userId: string): Promise<any> {
  const snap = await adminDb.collection('accountDeletionJobs').doc(userId).get();
  if (!snap.exists) {
    return { exists: false, status: 'none' };
  }
  return { exists: true, ...snap.data() };
}

/**
 * Retries an incomplete or failed account deletion job safely.
 */
export async function retryAccountDeletion(
  userId: string,
  authProviderOverride?: { deleteUser: (uid: string) => Promise<void> }
): Promise<any> {
  const userDoc = await adminDb.collection('users').doc(userId).get();
  const username = userDoc.exists ? userDoc.data()?.username : undefined;
  return purgeUserAccount(userId, username, authProviderOverride);
}
