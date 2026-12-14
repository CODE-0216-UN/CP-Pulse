import type { IncomingMessage, ServerResponse } from 'http';
import crypto from 'crypto';
import {
  authenticateRequest,
  getFirebaseAdminConfigInfo,
  adminDb
} from './firebaseAdmin';
import {
  hashPassword,
  verifyPassword,
  generateRecoveryCodes,
  checkRateLimit,
  recordFailedAttempt,
  clearRateLimit,
  createAccountCustomToken,
  purgeUserAccount,
  getAccountDeletionJobStatus,
  retryAccountDeletion,
  consumeRecoveryCodeAtomic,
  regenerateUserRecoveryCodes
} from './authService';
import { executeCodeforcesImport, getOrCreateImportJob } from './codeforcesImportJobService';
import { fetchVerifiedContests } from './contestService';
import { getAuthenticatedWidgetSummary } from './widgetService';
import { handleWidgetConnection } from './widgetConnections';
import { calculateServerLeaderboard } from './leaderboardService';
import { dispatchNotification } from './schedulerService';
import { fetchCodeforcesUserData, computeCodeforcesHeatmap, validateCodeforcesHandle } from './codeforcesService';
import { getUserPublicProfile, compareUsers, areUsersFriends, isBlockedEitherWay } from './profileService';
import { validatePlatformHandle } from './platformAdapters';
import { syncUserPlatformAccount, getSolvedProblemsDashboard, handleLinkedAccountRemovalOrChange, reconcileManualLog, sanitizeFirestorePayload } from './syncService';
import { calculateLevelFromXp, calculateSolveXp, PRACTICE_HABIT_DAY_XP, VERIFIED_CONTEST_PARTICIPATION_XP } from '../lib/xpEngine';
import { startOwnershipChallenge, verifyOwnershipChallenge } from './codeforcesOwnershipService';
import { recalculateUserXpAndLevel, reconcileHabitDayXp } from './xpLedgerService';
import { switchCodeforcesHandle } from './handleSwitchService';
import { recalculateAllUserRanks } from './rankingService';
import { generateUserJsonBackup, generateUserPdfReport } from './exportService';

import { handleClientStorage } from './clientStorage';
import { migrateCanonicalProblemIds } from './migrationService';

function parseRequestBody(req: IncomingMessage): Promise<any> {
  // If already parsed by Express express.json()
  if ((req as any).body !== undefined && (req as any).body !== null) {
    return Promise.resolve((req as any).body);
  }

  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export function handleApiRequest(req: IncomingMessage, res: ServerResponse): boolean {
  const rawUrl = (req as any).originalUrl || req.url || '/';
  const url = new URL(rawUrl, `http://${req.headers.host || 'localhost'}`);
  let pathname = url.pathname;

  // Support both /api/path and /path if stripped by Express route mount
  if (!pathname.startsWith('/api/') && pathname.startsWith('/')) {
    pathname = '/api' + pathname;
  }

  if (!pathname.startsWith('/api/')) {
    return false;
  }

  res.setHeader('Content-Type', 'application/json');

  // Configure backend CORS using FRONTEND_ORIGINS allowlist (never unrestricted * in production)
  const reqOrigin = (req.headers.origin as string) || '';
  const frontendOriginsEnv = process.env.FRONTEND_ORIGINS || '';
  const allowedOrigins = frontendOriginsEnv
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);

  let isAllowedOrigin = false;
  if (reqOrigin) {
    if (allowedOrigins.length > 0) {
      isAllowedOrigin = allowedOrigins.includes(reqOrigin) ||
        allowedOrigins.some(pattern => pattern.startsWith('*.') && reqOrigin.endsWith(pattern.slice(1)));
    } else {
      // In development or if not explicitly configured, permit localhost and 127.0.0.1
      isAllowedOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(reqOrigin);
    }
  }

  if (reqOrigin && isAllowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }

  if (pathname.startsWith('/api/storage/')) {
    void handleClientStorage(req, res, pathname, () => parseRequestBody(req));
    return true;
  }

  // 1. Health & Config status
  if (pathname === '/api/health') {
    res.statusCode = 200;
    res.end(JSON.stringify({ status: 'ok', service: 'CP Pulse API', timestamp: new Date().toISOString() }));
    return true;
  }

  if (pathname === '/api/config-status') {
    res.statusCode = 200;
    res.end(JSON.stringify(getFirebaseAdminConfigInfo()));
    return true;
  }

  // 2. Email-Free Username + Password Signup
  if (pathname === '/api/auth/register-username' && req.method === 'POST') {
    parseRequestBody(req).then(async (body) => {
      const { username, displayName, password, timezone, weeklyTarget, codeforcesHandle } = body;

      const cleanUsername = String(username || '').toLowerCase().trim().replace(/[^a-z0-9_]/g, '');
      if (cleanUsername.length < 3 || cleanUsername.length > 30) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: "Username must be 3-30 lowercase alphanumeric characters." }));
        return;
      }

      if (!password || String(password).length < 6) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: "Password must be at least 6 characters." }));
        return;
      }

      // Enforce Codeforces handle requirement for all new accounts
      const cleanCf = String(codeforcesHandle || '').trim();
      if (!cleanCf) {
        res.statusCode = 400;
        res.end(JSON.stringify({
          success: false,
          error: "A valid public Codeforces handle is required for account creation. (Other platforms remain optional)."
        }));
        return;
      }

      // Validate Codeforces handle exists via official API
      let cfUser;
      try {
        cfUser = await validateCodeforcesHandle(cleanCf);
      } catch (err: any) {
        if (err.code === 'HANDLE_NOT_FOUND') {
          res.statusCode = 400;
          res.end(JSON.stringify({
            success: false,
            error: `Codeforces handle "${cleanCf}" does not exist. Please check your handle spelling.`
          }));
          return;
        }
        res.statusCode = 503;
        res.end(JSON.stringify({
          success: false,
          error: `Codeforces API is temporarily unavailable or unreachable. Could not validate handle "${cleanCf}". Please try again in a few moments.`
        }));
        return;
      }

      const verifiedCfHandle = cfUser.handle;
      const userId = `u_${cleanUsername}_${Date.now().toString(36)}`;
      const usernameRef = adminDb.collection('usernames').doc(cleanUsername);

      // Atomic username reservation in transaction
      try {
        await adminDb.runTransaction(async (t) => {
          const uSnap = await t.get(usernameRef);
          if (uSnap.exists && uSnap.data()?.userId !== userId) {
            throw new Error('USERNAME_TAKEN');
          }
          t.set(usernameRef, {
            userId,
            username: cleanUsername,
            displayName: displayName || cleanUsername,
            avatarUrl: '',
            createdAt: new Date().toISOString()
          });
        });
      } catch (err: any) {
        if (err.message === 'USERNAME_TAKEN') {
          res.statusCode = 409;
          res.end(JSON.stringify({ success: false, error: "Username is already taken. Please choose another." }));
          return;
        }
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: "Failed to reserve username." }));
        return;
      }

      const { salt, hash } = hashPassword(String(password));
      const { rawCodes, hashedCodes } = generateRecoveryCodes(8);
      const nowIso = new Date().toISOString();

      try {
        // Save server-only credentials
        await adminDb.collection('credentials').doc(userId).set({
          userId,
          username: cleanUsername,
          salt,
          hash,
          createdAt: nowIso,
          updatedAt: nowIso
        });

        // Save server-only hashed recovery codes
        await adminDb.collection('recoveryCodes').doc(userId).set({
          userId,
          username: cleanUsername,
          hashedCodes,
          createdAt: nowIso,
          updatedAt: nowIso
        });

        // Public profile found — ownership NOT verified!
        // An unverified public handle gives 0 initial XP, 0 initial level, and 0 verified solves.
        // tourist cannot give a new CP Pulse user tourist's XP, level, or rank!
        const initialSolvesCount = 0;
        const initialSolvesXp = 0;
        const initialContestXp = 0;
        const initialTotalXp = 0;
        const initialLevelInfo = calculateLevelFromXp(0);

        // Create user profile
        const userProfile = {
          userId,
          username: cleanUsername,
          displayName: displayName?.trim() || cleanUsername,
          avatarUrl: '',
          codeforcesHandle: verifiedCfHandle,
          cfValidated: true,
          cfValidatedAt: nowIso,
          timezone: timezone || 'Asia/Dhaka',
          weeklyTarget: Number(weeklyTarget) || 4,
          historicalTargets: {},
          preferredReminderTime: '20:00',
          enableDailyReminder: true,
          enableContestReminder: true,
          enableWeeklyGoalReminder: true,
          contestLeadTimes: [1440, 60, 15],
          privacySettings: {
            shareProgressWithFriends: true,
            shareProblemTitles: true,
            allowFriendRequests: true
          },
          linkedAccounts: {
            codeforces: {
              platformId: 'codeforces',
              handle: verifiedCfHandle,
              profileUrl: `https://codeforces.com/profile/${encodeURIComponent(verifiedCfHandle)}`,
              verificationStatus: 'profile_validated', // Note: public existence confirms profile exists on CF; ownership is unverified
              lastValidatedAt: nowIso,
              lastSyncedAt: nowIso,
              lastSyncAttemptAt: nowIso,
              syncStatus: 'idle',
              solvesCount: initialSolvesCount,
              rating: cfUser.rating,
              rank: cfUser.rank,
              historyCoverage: 'Ownership verification and history import required',
              isCompleteHistory: false,
              completenessState: 'importing'
            }
          },
          totalUniqueSolves: initialSolvesCount,
          totalXp: initialTotalXp,
          level: initialLevelInfo.level,
          title: initialLevelInfo.title,
          xpBreakdown: {
            solvesXp: initialSolvesXp,
            practiceHabitXp: 0,
            contestXp: initialContestXp
          },
          createdAt: nowIso,
          updatedAt: nowIso
        };

        await adminDb.collection('users').doc(userId).set(sanitizeFirestorePayload(userProfile));

        // Create initial summary
        await adminDb.collection('userSummaries').doc(userId).set(sanitizeFirestorePayload({
          userId,
          username: cleanUsername,
          displayName: userProfile.displayName,
          avatarUrl: userProfile.avatarUrl,
          weeklyTarget: userProfile.weeklyTarget,
          currentDailyStreak: 0,
          bestDailyStreak: 0,
          currentWeeklyStreak: 0,
          bestWeeklyStreak: 0,
          thisWeekMinutes: 0,
          thisWeekSolves: 0,
          thisWeekQualifyingDays: 0,
          thisMonthMinutes: 0,
          thisMonthQualifyingDays: 0,
          thisMonthSolves: 0,
          totalUniqueSolves: initialSolvesCount,
          totalXp: initialTotalXp,
          level: initialLevelInfo.level,
          title: initialLevelInfo.title,
          xpBreakdown: {
            solvesXp: initialSolvesXp,
            practiceHabitXp: 0,
            contestXp: initialContestXp
          },
          updatedAt: nowIso
        }));

        // Mint custom token
        const customToken = await createAccountCustomToken(userId, cleanUsername);

        res.statusCode = 200;
        res.end(JSON.stringify({
          success: true,
          customToken,
          recoveryCodes: rawCodes, // Returned ONLY on creation for user download
          userProfile
        }));
      } catch (err: any) {
        // Complete rollback of all created documents on partial failure
        try {
          await adminDb.collection("credentials").doc(userId).delete().catch(() => {});
          await adminDb.collection("recoveryCodes").doc(userId).delete().catch(() => {});
          await adminDb.collection("users").doc(userId).delete().catch(() => {});
          await adminDb.collection("userSummaries").doc(userId).delete().catch(() => {});
          await adminDb.runTransaction(async (t) => {
            const snap = await t.get(usernameRef);
            if (snap.exists && snap.data()?.userId === userId) {
              t.delete(usernameRef);
            }
          });
        } catch (e) {}
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message || "Failed to create account." }));
      }
    }).catch(err => {
      res.statusCode = 400;
      res.end(JSON.stringify({ success: false, error: "Invalid JSON payload" }));
    });
    return true;
  }

  // 3. Username + Password Login
  if (pathname === '/api/auth/login-username' && req.method === 'POST') {
    parseRequestBody(req).then(async (body) => {
      const { username, password } = body;
      const cleanUsername = String(username || '').toLowerCase().trim();

      if (!cleanUsername || !password) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: "Username and password required." }));
        return;
      }

      // Check persistent rate limit by username
      const rateLimitKey = `login_${cleanUsername}`;
      const rateStatus = await checkRateLimit(rateLimitKey);
      if (!rateStatus.allowed) {
        res.statusCode = 429;
        res.end(JSON.stringify({
          success: false,
          error: `Too many failed attempts. Account temporarily locked. Try again in ${rateStatus.remainingMinutes} minutes.`
        }));
        return;
      }

      // Lookup username in /usernames
      const usernameSnap = await adminDb.collection('usernames').doc(cleanUsername).get();
      if (!usernameSnap.exists) {
        await recordFailedAttempt(rateLimitKey);
        res.statusCode = 401;
        // Generic error to prevent username enumeration!
        res.end(JSON.stringify({ success: false, error: "Invalid username or password." }));
        return;
      }

      const userId = usernameSnap.data()?.userId;
      const credSnap = await adminDb.collection('credentials').doc(userId).get();

      if (!credSnap.exists) {
        await recordFailedAttempt(rateLimitKey);
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: "Invalid username or password." }));
        return;
      }

      const cred = credSnap.data()!;
      const isValid = verifyPassword(String(password), cred.salt, cred.hash);

      if (!isValid) {
        await recordFailedAttempt(rateLimitKey);
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: "Invalid username or password." }));
        return;
      }

      // Login success -> clear rate limit
      await clearRateLimit(rateLimitKey);

      try {
        const customToken = await createAccountCustomToken(userId, cleanUsername);
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, customToken }));
      } catch (err: any) {
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message || "Failed to generate authentication token." }));
      }
    });
    return true;
  }

  // 4. Change Password (Authenticated)
  if (pathname === '/api/auth/change-password' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: "Unauthorized. Please sign in." }));
        return;
      }

      const body = await parseRequestBody(req);
      const { oldPassword, newPassword } = body;

      if (!newPassword || String(newPassword).length < 6) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: "New password must be at least 6 characters." }));
        return;
      }

      const credRef = adminDb.collection('credentials').doc(authUser.uid);
      const credSnap = await credRef.get();
      if (!credSnap.exists) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: "Password login not set up for this account." }));
        return;
      }

      const cred = credSnap.data()!;
      const isOldValid = verifyPassword(String(oldPassword), cred.salt, cred.hash);
      if (!isOldValid) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: "Current password is incorrect." }));
        return;
      }

      const { salt, hash } = hashPassword(String(newPassword));
      await credRef.update({ salt, hash, updatedAt: new Date().toISOString() });

      // Revoke previous sessions
      const nowMs = Date.now();
      await adminDb.collection('users').doc(authUser.uid).update({ sessionsRevokedAt: nowMs }).catch(() => {});

      res.statusCode = 200;
      res.end(JSON.stringify({ success: true, message: "Password updated successfully. Other sessions revoked." }));
    });
    return true;
  }

  // 5. Account Recovery Using One-Time Code (Atomic & Rate-Limited)
  if (pathname === '/api/auth/recover-account' && req.method === 'POST') {
    parseRequestBody(req).then(async (body) => {
      const { username, recoveryCode, newPassword } = body;
      const cleanUsername = String(username || '').toLowerCase().trim();
      const codeInput = String(recoveryCode || '').trim().toUpperCase();

      if (!cleanUsername || !codeInput || !newPassword || String(newPassword).length < 6) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: "Username, recovery code, and new password (6+ chars) required." }));
        return;
      }

      const recoveryResult = await consumeRecoveryCodeAtomic(cleanUsername, codeInput, String(newPassword));
      if (!recoveryResult.success) {
        res.statusCode = recoveryResult.error?.includes('locked') ? 429 : 401;
        res.end(JSON.stringify({ success: false, error: recoveryResult.error || "Account recovery failed." }));
        return;
      }

      // Mint custom token on successful recovery
      try {
        const uSnap = await adminDb.collection('usernames').doc(cleanUsername).get();
        const userId = uSnap.data()?.userId || cleanUsername;
        const customToken = await createAccountCustomToken(userId, cleanUsername);
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, customToken }));
      } catch (err: any) {
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, message: "Password reset. Please log in with your new password." }));
      }
    });
    return true;
  }

  // 5a. Credential Status (Check if account has password credentials)
  if (pathname === '/api/auth/credential-status' && req.method === 'GET') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }
      const credSnap = await adminDb.collection('credentials').doc(authUser.uid).get();
      res.statusCode = 200;
      res.end(JSON.stringify({
        success: true,
        hasPasswordCredentials: credSnap.exists
      }));
    });
    return true;
  }

  // 5b. Regenerate Recovery Codes (Authenticated)
  if (pathname === '/api/auth/regenerate-recovery-codes' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: "Unauthorized. Please sign in." }));
        return;
      }

      const body = await parseRequestBody(req);
      const password = String(body.password || '');
      if (!password) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: "Current password is required to regenerate recovery codes." }));
        return;
      }

      const regenResult = await regenerateUserRecoveryCodes(authUser.uid, password);
      if (!regenResult.success) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: regenResult.error || "Failed to regenerate recovery codes." }));
        return;
      }

      res.statusCode = 200;
      res.end(JSON.stringify({
        success: true,
        recoveryCodes: regenResult.rawCodes,
        message: "Fresh recovery codes generated successfully."
      }));
    });
    return true;
  }

  // 6. Complete Account Deletion (Authenticated)
  if (pathname === '/api/auth/account' && req.method === 'DELETE') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: "Unauthorized. Please sign in to delete your account." }));
        return;
      }

      const userDoc = await adminDb.collection('users').doc(authUser.uid).get();
      const username = userDoc.exists ? userDoc.data()?.username : undefined;

      const result = await purgeUserAccount(authUser.uid, username);
      res.statusCode = result.success ? 200 : 207;
      res.end(JSON.stringify({
        success: result.success,
        message: result.success ? "Account and all associated records permanently purged." : "Partial cleanup with errors.",
        status: result.status,
        jobId: result.jobId,
        checkpoints: result.checkpoints,
        errors: result.errors
      }));
    });
    return true;
  }

  // 6b. Account Deletion Status (Authenticated)
  if (pathname === '/api/auth/account-deletion-status' && req.method === 'GET') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: "Unauthorized." }));
        return;
      }
      const status = await getAccountDeletionJobStatus(authUser.uid);
      res.statusCode = 200;
      res.end(JSON.stringify({ success: true, ...status }));
    });
    return true;
  }

  // 6c. Retry Account Deletion (Authenticated)
  if (pathname === '/api/auth/retry-account-deletion' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: "Unauthorized." }));
        return;
      }
      const result = await retryAccountDeletion(authUser.uid);
      res.statusCode = result.success ? 200 : 207;
      res.end(JSON.stringify(result));
    });
    return true;
  }

  // Privileged recovery path for jobs that must continue after Firebase Auth
  // has already been deleted. This secret must never be exposed to the client.
  if (pathname === '/api/internal/account-deletion/retry' && req.method === 'POST') {
    const configuredSecret = process.env.ACCOUNT_DELETION_RETRY_SECRET || '';
    const suppliedSecret = String(req.headers['x-internal-job-secret'] || '');
    const authorized =
      configuredSecret.length >= 32 &&
      suppliedSecret.length === configuredSecret.length &&
      crypto.timingSafeEqual(Buffer.from(suppliedSecret), Buffer.from(configuredSecret));
    if (!authorized) {
      res.statusCode = 401;
      res.end(JSON.stringify({ success: false, error: 'Unauthorized internal request.' }));
      return true;
    }

    parseRequestBody(req).then(async (body) => {
      const userId = String(body?.userId || '').trim();
      if (!userId) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'userId is required.' }));
        return;
      }
      const result = await retryAccountDeletion(userId);
      res.statusCode = result.success ? 200 : 207;
      res.end(JSON.stringify(result));
    }).catch((error: any) => {
      res.statusCode = 500;
      res.end(JSON.stringify({ success: false, error: error?.message || 'Deletion retry failed.' }));
    });
    return true;
  }

  // 6d. Codeforces Historical Import Job Status & Trigger
  if (pathname === '/api/codeforces/import-status' && req.method === 'GET') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: "Unauthorized." }));
        return;
      }
      const userDoc = await adminDb.collection('users').doc(authUser.uid).get();
      const handle = userDoc.exists ? userDoc.data()?.codeforcesHandle : '';
      if (!handle) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: "No Codeforces handle configured." }));
        return;
      }
      const job = await getOrCreateImportJob(authUser.uid, handle);
      res.statusCode = 200;
      res.end(JSON.stringify({ success: true, job }));
    });
    return true;
  }

  if (pathname === '/api/codeforces/import-history' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: "Unauthorized." }));
        return;
      }
      const userDoc = await adminDb.collection('users').doc(authUser.uid).get();
      const handle = userDoc.exists ? userDoc.data()?.codeforcesHandle : '';
      if (!handle) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: "No Codeforces handle configured." }));
        return;
      }
      try {
        const job = await executeCodeforcesImport(authUser.uid, handle);
        res.statusCode = job.isCompleteHistory ? 200 : 202;
        res.end(JSON.stringify({ success: true, job }));
      } catch (err: any) {
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return true;
  }

  // 7. Verified Contest Discovery (No fabricated fake rounds!)
  if (pathname === '/api/public-contests') {
    fetchVerifiedContests().then((result) => {
      res.statusCode = 200;
      res.end(JSON.stringify(result));
    });
    return true;
  }

  // 8. Authenticated Widget Summary
  if (['/api/widget-connection', '/api/widget-connection/claim', '/api/widget-sync'].includes(pathname)) {
    void handleWidgetConnection(req, res, pathname);
    return true;
  }

  if (pathname === '/api/widget-summary') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({
          error: "Unauthorized widget query. Bearer token required. Client-supplied query parameters are not trusted."
        }));
        return;
      }

      try {
        const summary = await getAuthenticatedWidgetSummary(authUser.uid);
        res.statusCode = 200;
        res.end(JSON.stringify(summary));
      } catch (err: any) {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: err.message || "Failed to generate widget summary." }));
      }
    });
    return true;
  }

  // 9. Server-Authoritative Leaderboards (Asia/Dhaka)
  if (pathname === '/api/leaderboard-calc') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ error: "Unauthorized. Sign in to view friends leaderboard." }));
        return;
      }

      const period = (url.searchParams.get('period') === 'monthly' ? 'monthly' : 'weekly') as 'weekly' | 'monthly';
      const rankBy = (url.searchParams.get('rankBy') === 'solving' ? 'solving' : 'consistency') as 'consistency' | 'solving';

      try {
        const lb = await calculateServerLeaderboard(authUser.uid, period, rankBy);
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, leaderboard: lb }));
      } catch (err: any) {
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message || "Failed to calculate leaderboard." }));
      }
    });
    return true;
  }

  // 10. FCM Token Registration
  if (pathname === '/api/fcm/register-token' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ error: "Unauthorized." }));
        return;
      }

      const body = await parseRequestBody(req);
      const { token, userAgent } = body;
      if (!token) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: "FCM token required." }));
        return;
      }

      await adminDb
        .collection('deviceTokens')
        .doc(authUser.uid)
        .collection('tokens')
        .doc(token)
        .set({
          token,
          userId: authUser.uid,
          userAgent: userAgent || 'Unknown browser',
          updatedAt: new Date().toISOString()
        });

      res.statusCode = 200;
      res.end(JSON.stringify({ success: true }));
    });
    return true;
  }

  // 10b. FCM Token Unregistration on Logout
  if (pathname === '/api/fcm/unregister-token' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ error: "Unauthorized." }));
        return;
      }

      const body = await parseRequestBody(req);
      const { token } = body;

      if (!token || typeof token !== 'string' || !token.trim()) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: "A valid non-empty device token is required." }));
        return;
      }

      const cleanToken = token.trim();
      try {
        const tokenRef = adminDb
          .collection('deviceTokens')
          .doc(authUser.uid)
          .collection('tokens')
          .doc(cleanToken);
        const tokenSnap = await tokenRef.get();
        if (tokenSnap.exists) {
          await tokenRef.delete();
        }
      } catch (err) {
        console.warn("Could not unregister FCM token:", err);
      }

      res.statusCode = 200;
      res.end(JSON.stringify({ success: true }));
    });
    return true;
  }

  // 11. Send Test Reminder Dispatch
  if (pathname === '/api/notifications/dispatch-test' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ error: "Unauthorized." }));
        return;
      }

      const body = await parseRequestBody(req);
      const title = body.title || "CP Pulse: Consistency Test Notification";
      const notifBody = body.body || "Backend scheduler active. Contests and streak reminders will dispatch automatically.";

      const dispatchResult = await dispatchNotification(authUser.uid, title, notifBody, 'system', '/practice');

      if (!dispatchResult.success) {
        res.statusCode = 500;
        res.end(JSON.stringify({
          success: false,
          error: dispatchResult.error || "Failed to dispatch notification.",
          result: dispatchResult
        }));
        return;
      }

      let deliveryMessage = '';
      if (dispatchResult.fcmDeliveredCount > 0) {
        deliveryMessage = `Notification saved in-app and accepted by FCM for ${dispatchResult.fcmDeliveredCount} device(s).`;
      } else if (!getFirebaseAdminConfigInfo().serviceAccountConfigured) {
        deliveryMessage = `Notification saved in-app. Background remote push is unavailable because FIREBASE_SERVICE_ACCOUNT_KEY is not configured on the server.`;
      } else {
        deliveryMessage = `Notification saved in-app. No registered device tokens found for this account. Enable notifications to register this device.`;
      }

      res.statusCode = 200;
      res.end(JSON.stringify({
        success: true,
        message: deliveryMessage,
        result: dispatchResult
      }));
    });
    return true;
  }

  // 12. Codeforces User Data & Heatmap
  if (pathname === '/api/codeforces/user-data') {
    const handle = url.searchParams.get('handle') || '';
    const forceRefresh = url.searchParams.get('refresh') === 'true';
    const tz = url.searchParams.get('timezone') || 'Asia/Dhaka';

    if (!handle) {
      res.statusCode = 400;
      res.end(JSON.stringify({ success: false, error: 'Codeforces handle is required.' }));
      return true;
    }

    fetchCodeforcesUserData(handle, forceRefresh, tz).then(({ stats, submissions }) => {
      const heatmap = computeCodeforcesHeatmap(submissions, tz);
      res.statusCode = 200;
      res.end(JSON.stringify({
        success: true,
        stats,
        submissions: submissions.slice(0, 500),
        heatmap
      }));
    }).catch((err) => {
      res.statusCode = 400;
      res.end(JSON.stringify({ success: false, error: err.message || 'Failed to fetch Codeforces data.' }));
    });
    return true;
  }

  // 13. Canonical Codeforces Sync for Authenticated User (UNIFIED WORKFLOW)
  if (pathname === '/api/codeforces/sync' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }

      const body = await parseRequestBody(req);
      const userDoc = await adminDb.collection('users').doc(authUser.uid).get();
      const storedHandle = userDoc.exists ? userDoc.data()?.codeforcesHandle : undefined;
      // Do not allow arbitrary client input to change stored handle without validation & switch service
      const requestedHandle = body.handle ? String(body.handle).trim() : undefined;
      if (requestedHandle && storedHandle && requestedHandle.toLowerCase() !== storedHandle.toLowerCase()) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'Cannot change Codeforces handle via sync. Use profile update.' }));
        return;
      }
      const handleToSync = storedHandle || requestedHandle;

      if (!handleToSync) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'No Codeforces handle linked to this account.' }));
        return;
      }

      try {
        const result = await syncUserPlatformAccount(authUser.uid, 'codeforces', handleToSync);
        res.statusCode = result.success ? 200 : 400;
        res.end(JSON.stringify(result));
      } catch (err: any) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: err.message || 'Sync failed.' }));
      }
    });
    return true;
  }

  // 13b. Codeforces Ownership Verification Challenge - Start
  if (pathname === '/api/codeforces/ownership/start-challenge' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }

      try {
        const challenge = await startOwnershipChallenge(authUser.uid);
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, challenge }));
      } catch (err: any) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: err.message || 'Failed to start ownership challenge.' }));
      }
    });
    return true;
  }

  // 13c. Codeforces Ownership Verification Challenge - Verify
  if (pathname === '/api/codeforces/ownership/verify-challenge' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }

      const body = await parseRequestBody(req);
      const operationId = body?.operationId;

      try {
        const result = await verifyOwnershipChallenge(authUser.uid, operationId);
        res.statusCode = result.success ? 200 : 400;
        res.end(JSON.stringify(result));
      } catch (err: any) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, verified: false, error: err.message || 'Verification failed.' }));
      }
    });
    return true;
  }

  // 14. User Public Profile with Privacy Enforcement
  if (pathname.startsWith('/api/users/profile/')) {
    const targetUserId = pathname.replace('/api/users/profile/', '').trim();
    authenticateRequest(req as any).then(async (authUser) => {
      try {
        const profile = await getUserPublicProfile(targetUserId, authUser?.uid);
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, profile }));
      } catch (err: any) {
        res.statusCode = err.message.includes('not found') ? 404 : 403;
        res.end(JSON.stringify({ success: false, error: err.message || 'Could not load profile.' }));
      }
    });
    return true;
  }

  // 15. User Comparison
  if (pathname === '/api/users/compare') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }

      const user1 = url.searchParams.get('user1') || authUser.uid;
      const user2 = url.searchParams.get('user2') || '';
      const startDate = url.searchParams.get('startDate') || undefined;
      const endDate = url.searchParams.get('endDate') || undefined;
      const timezone = url.searchParams.get('timezone') || 'Asia/Dhaka';

      if (!user2) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'Second user ID is required for comparison.' }));
        return;
      }

      try {
        const comparison = await compareUsers(user1, user2, authUser.uid, {
          startDate,
          endDate,
          timezone
        });
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, comparison }));
      } catch (err: any) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: err.message || 'Failed to compare users.' }));
      }
    });
    return true;
  }

  // 15b. Server-Authoritative User Onboarding (Idempotent & Codeforces Validated)
  if (pathname === '/api/users/onboarding' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }

      // 0. Idempotency Check: if user is already onboarded, return existing profile without resetting summaries
      const existingUserDoc = await adminDb.collection('users').doc(authUser.uid).get();
      if (existingUserDoc.exists) {
        const existingData = existingUserDoc.data()!;
        if (existingData.codeforcesHandle && existingData.username) {
          res.statusCode = 200;
          res.end(JSON.stringify({ success: true, profile: existingData, message: 'Profile already onboarded' }));
          return;
        }
      }

      const body = await parseRequestBody(req);
      const rawUsername = String(body.username || '').trim();
      const rawDisplayName = String(body.displayName || '').trim();
      const rawCf = String(body.codeforcesHandle || '').trim();
      const rawUniversity = String(body.university || '').trim();
      const timezone = String(body.timezone || 'Asia/Dhaka').trim();
      const weeklyTarget = Math.max(1, Math.min(7, Number(body.weeklyTarget) || 4));
      const preferredReminderTime = String(body.preferredReminderTime || '20:00').trim();

      // 1. Enforce Codeforces handle requirement for real users
      if (!rawCf) {
        res.statusCode = 400;
        res.end(JSON.stringify({
          success: false,
          error: 'A valid Codeforces handle is required for account onboarding. Other platform handles remain optional.'
        }));
        return;
      }

      // 2. Validate Codeforces handle exists via official Codeforces API
      let cfUser;
      try {
        cfUser = await validateCodeforcesHandle(rawCf);
      } catch (e: any) {
        if (e.code === 'HANDLE_NOT_FOUND') {
          res.statusCode = 400;
          res.end(JSON.stringify({
            success: false,
            error: `Codeforces handle "${rawCf}" does not exist. Please enter a valid handle.`
          }));
          return;
        }
        res.statusCode = 503;
        res.end(JSON.stringify({
          success: false,
          error: `Codeforces API is temporarily unavailable or unreachable. Could not validate handle "${rawCf}". Please try again in a few moments.`
        }));
        return;
      }

      const verifiedCfHandle = cfUser.handle;

      // 3. Validate username
      if (rawUsername.length < 3 || rawUsername.length > 30) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'Username must be between 3 and 30 characters.' }));
        return;
      }

      const cleanUsername = rawUsername.toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (cleanUsername.length < 3) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'Username must contain at least 3 valid alphanumeric characters or underscores.' }));
        return;
      }

      const nowIso = new Date().toISOString();
      const avatarUrl = body.avatarUrl || '';
      const usernameRef = adminDb.collection('usernames').doc(cleanUsername);

      // Atomic username reservation in transaction
      try {
        await adminDb.runTransaction(async (t) => {
          const uSnap = await t.get(usernameRef);
          if (uSnap.exists && uSnap.data()?.userId !== authUser.uid) {
            throw new Error('USERNAME_TAKEN');
          }
          t.set(usernameRef, {
            userId: authUser.uid,
            username: cleanUsername,
            displayName: rawDisplayName || cleanUsername,
            avatarUrl,
            updatedAt: nowIso
          });
        });
      } catch (err: any) {
        if (err.message === 'USERNAME_TAKEN') {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'This username is already taken. Please choose another.' }));
          return;
        }
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: 'Failed to reserve username.' }));
        return;
      }

      // Reconcile old username reservation if user previously held a different name
      if (existingUserDoc.exists && existingUserDoc.data()?.username && existingUserDoc.data()?.username !== cleanUsername) {
        const oldUsername = existingUserDoc.data()?.username;
        try {
          await adminDb.runTransaction(async (t) => {
            const oldSnap = await t.get(adminDb.collection('usernames').doc(oldUsername));
            if (oldSnap.exists && oldSnap.data()?.userId === authUser.uid) {
              t.delete(adminDb.collection('usernames').doc(oldUsername));
            }
          });
        } catch (e) {}
      }

      // Public profile found — ownership NOT verified!
      // An ownership-unverified handle must NOT affect competitive XP, level, or ranks.
      const initialTotalXp = 0;
      const initialLevelInfo = calculateLevelFromXp(0);

      // Construct verified user profile
      const newProfile = {
        userId: authUser.uid,
        username: cleanUsername,
        displayName: rawDisplayName || cleanUsername,
        avatarUrl,
        codeforcesHandle: verifiedCfHandle,
        cfValidated: true,
        cfValidatedAt: nowIso,
        university: rawUniversity,
        department: '',
        bio: '',
        profileVisibility: 'friends',
        universityVisibility: 'friends',
        activityVisibility: 'friends',
        linkedAccountsVisibility: 'friends',
        allowComparison: true,
        timezone,
        weeklyTarget,
        historicalTargets: {},
        preferredReminderTime,
        enableDailyReminder: true,
        enableContestReminder: true,
        enableWeeklyGoalReminder: true,
        contestLeadTimes: [1440, 60, 15],
        privacySettings: {
          shareProgressWithFriends: true,
          shareProblemTitles: true,
          allowFriendRequests: true
        },
        linkedAccounts: {
          codeforces: {
            platformId: 'codeforces',
            handle: verifiedCfHandle,
            profileUrl: `https://codeforces.com/profile/${encodeURIComponent(verifiedCfHandle)}`,
            verificationStatus: 'profile_validated', // Public profile found - ownership NOT yet verified
            lastValidatedAt: nowIso,
            lastSyncedAt: nowIso,
            lastSyncAttemptAt: nowIso,
            syncStatus: 'idle',
            solvesCount: 0,
            rating: cfUser.rating,
            rank: cfUser.rank,
            historyCoverage: 'Ownership verification and history import required',
            isCompleteHistory: false,
            completenessState: 'importing'
          }
        },
        totalUniqueSolves: 0,
        totalXp: 0,
        monthlyXp: 0,
        level: 0,
        title: 'Newcomer',
        xpBreakdown: {
          solvesXp: 0,
          practiceHabitXp: 0,
          contestXp: 0
        },
        ranks: {
          overall: 'Unranked',
          friends: 'Unranked',
          solving: 'Unranked',
          contest: 'Unranked'
        },
        createdAt: nowIso,
        updatedAt: nowIso
      };

      await adminDb.collection('users').doc(authUser.uid).set(sanitizeFirestorePayload(newProfile), { merge: true });

      // Create or non-destructively update user summary (NEVER reset existing streaks/counts)
      const existingSummaryDoc = await adminDb.collection('userSummaries').doc(authUser.uid).get();
      if (!existingSummaryDoc.exists) {
        await adminDb.collection('userSummaries').doc(authUser.uid).set(sanitizeFirestorePayload({
          userId: authUser.uid,
          username: cleanUsername,
          displayName: rawDisplayName || cleanUsername,
          avatarUrl,
          weeklyTarget,
          currentDailyStreak: 0,
          bestDailyStreak: 0,
          currentWeeklyStreak: 0,
          bestWeeklyStreak: 0,
          thisWeekMinutes: 0,
          thisWeekSolves: 0,
          thisWeekQualifyingDays: 0,
          thisMonthMinutes: 0,
          thisMonthSolves: 0,
          thisMonthQualifyingDays: 0,
          totalUniqueSolves: 0,
          totalXp: 0,
          monthlyXp: 0,
          level: 0,
          title: 'Newcomer',
          xpBreakdown: {
            solvesXp: 0,
            practiceHabitXp: 0,
            contestXp: 0
          },
          ranks: {
            overall: 'Unranked',
            friends: 'Unranked',
            solving: 'Unranked',
            contest: 'Unranked'
          },
          updatedAt: nowIso
        }));
      } else {
        await adminDb.collection('userSummaries').doc(authUser.uid).set(sanitizeFirestorePayload({
          username: cleanUsername,
          displayName: rawDisplayName || cleanUsername,
          avatarUrl,
          weeklyTarget,
          updatedAt: nowIso
        }), { merge: true });
      }

      res.statusCode = 200;
      res.end(JSON.stringify({ success: true, profile: newProfile }));
    });
    return true;
  }

  // 15c. Privacy-Safe Server-Validated Friend Request
  if (pathname === '/api/friends/request' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }

      const body = await parseRequestBody(req);
      const targetUserId = String(body.targetUserId || '').trim();
      const targetUsername = String(body.targetUsername || '').trim();

      if (!targetUserId) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'Target user ID is required.' }));
        return;
      }

      if (targetUserId === authUser.uid) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'Cannot send friend request to yourself.' }));
        return;
      }

      // Check bilateral blocks
      const isBlocked = await isBlockedEitherWay(authUser.uid, targetUserId);
      if (isBlocked) {
        res.statusCode = 403;
        res.end(JSON.stringify({ success: false, error: 'Cannot send friend request to this user.' }));
        return;
      }

      // Check if already friends
      const alreadyFriends = await areUsersFriends(authUser.uid, targetUserId);
      if (alreadyFriends) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'You are already friends with this user.' }));
        return;
      }

      // Check target user's privacy settings
      const targetDoc = await adminDb.collection('users').doc(targetUserId).get();
      if (!targetDoc.exists) {
        res.statusCode = 404;
        res.end(JSON.stringify({ success: false, error: 'Target user not found.' }));
        return;
      }

      const targetData = targetDoc.data()!;
      if (targetData.privacySettings?.allowFriendRequests === false) {
        res.statusCode = 403;
        res.end(JSON.stringify({ success: false, error: 'This user is not accepting friend requests.' }));
        return;
      }

      // Fetch requester's profile for request payload
      const requesterDoc = await adminDb.collection('users').doc(authUser.uid).get();
      const requesterData = requesterDoc.exists ? requesterDoc.data()! : {};

      const requestId = 'req_' + [authUser.uid, targetUserId].sort().join('_');
      const nowIso = new Date().toISOString();

      await adminDb.collection('friendRequests').doc(requestId).set({
        id: requestId,
        fromUserId: authUser.uid,
        fromUsername: requesterData.username || authUser.email?.split('@')[0] || 'coder',
        fromDisplayName: requesterData.displayName || requesterData.username || 'Coder',
        fromAvatarUrl: requesterData.avatarUrl || '',
        toUserId: targetUserId,
        toUsername: targetUsername || targetData.username || 'coder',
        status: 'pending',
        createdAt: nowIso,
        updatedAt: nowIso
      });

      res.statusCode = 200;
      res.end(JSON.stringify({ success: true, requestId, message: 'Friend request sent.' }));
    });
    return true;
  }

  // 16. Update Profile
  if (pathname === '/api/users/update-profile' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }

      const body = await parseRequestBody(req);

      // Server validations on types, lengths, and enums
      const updates: Record<string, any> = { updatedAt: new Date().toISOString() };

      if (body.displayName !== undefined) {
        const dn = String(body.displayName).trim();
        if (dn.length < 1 || dn.length > 50) {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'Display name must be between 1 and 50 characters.' }));
          return;
        }
        updates.displayName = dn;
      }

      if (body.university !== undefined) {
        const u = String(body.university).trim();
        if (u.length > 100) {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'University name cannot exceed 100 characters.' }));
          return;
        }
        updates.university = u;
      }

      if (body.department !== undefined) {
        const d = String(body.department).trim();
        if (d.length > 100) {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'Department cannot exceed 100 characters.' }));
          return;
        }
        updates.department = d;
      }

      if (body.bio !== undefined) {
        const b = String(body.bio).trim();
        if (b.length > 500) {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'Bio cannot exceed 500 characters.' }));
          return;
        }
        updates.bio = b;
      }

      if (body.weeklyTarget !== undefined) {
        const wt = Number(body.weeklyTarget);
        if (isNaN(wt) || wt < 1 || wt > 7) {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'Weekly target must be an integer between 1 and 7.' }));
          return;
        }
        updates.weeklyTarget = Math.round(wt);
      }

      if (body.preferredReminderTime !== undefined) {
        const prt = String(body.preferredReminderTime).trim();
        if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(prt)) {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'Preferred reminder time must be in HH:MM format (00:00–23:59).' }));
          return;
        }
        updates.preferredReminderTime = prt;
      }

      const validVisEnums = ['public', 'friends', 'private'];
      if (body.profileVisibility !== undefined) {
        if (!validVisEnums.includes(body.profileVisibility)) {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'Invalid profileVisibility enum.' }));
          return;
        }
        updates.profileVisibility = body.profileVisibility;
      }

      if (body.universityVisibility !== undefined) {
        if (!validVisEnums.includes(body.universityVisibility)) {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'Invalid universityVisibility enum.' }));
          return;
        }
        updates.universityVisibility = body.universityVisibility;
      }

      if (body.activityVisibility !== undefined) {
        if (!validVisEnums.includes(body.activityVisibility)) {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'Invalid activityVisibility enum.' }));
          return;
        }
        updates.activityVisibility = body.activityVisibility;
      }

      if (body.linkedAccountsVisibility !== undefined) {
        if (!validVisEnums.includes(body.linkedAccountsVisibility)) {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'Invalid linkedAccountsVisibility enum.' }));
          return;
        }
        updates.linkedAccountsVisibility = body.linkedAccountsVisibility;
      }

      if (body.timezone !== undefined) {
        const tzStr = String(body.timezone).trim() || 'Asia/Dhaka';
        try {
          Intl.DateTimeFormat(undefined, { timeZone: tzStr });
          updates.timezone = tzStr;
        } catch {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: `Invalid IANA timezone: "${tzStr}".` }));
          return;
        }
      }

      if (body.avatarUrl !== undefined) {
        const av = String(body.avatarUrl).trim();
        if (av && !/^https?:\/\//i.test(av) && !av.startsWith('data:image/')) {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'Avatar URL must use http or https protocol.' }));
          return;
        }
        if (av.length > 500) {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'Avatar URL cannot exceed 500 characters.' }));
          return;
        }
        updates.avatarUrl = av;
      }

      if (body.allowComparison !== undefined) {
        updates.allowComparison = !!body.allowComparison;
      }

      if (body.enableDailyReminder !== undefined) updates.enableDailyReminder = !!body.enableDailyReminder;
      if (body.enableContestReminder !== undefined) updates.enableContestReminder = !!body.enableContestReminder;
      if (body.enableWeeklyGoalReminder !== undefined) updates.enableWeeklyGoalReminder = !!body.enableWeeklyGoalReminder;
      if (body.contestLeadTimes !== undefined) {
        if (!Array.isArray(body.contestLeadTimes) || body.contestLeadTimes.some((t: any) => typeof t !== 'number' || t < 1 || t > 10080)) {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'Contest lead times must be an array of positive integers (1 to 10080 minutes).' }));
          return;
        }
        updates.contestLeadTimes = body.contestLeadTimes.map((t: number) => Math.round(t));
      }

      // CRITICAL SECURITY RULE: Never apply client-supplied linkedAccounts.codeforces!
      // Codeforces account state and verificationStatus are strictly server-controlled.
      if (body.linkedAccounts && typeof body.linkedAccounts === 'object') {
        delete (body.linkedAccounts as any).codeforces;
      }

      // 1. If codeforcesHandle changed, execute switchCodeforcesHandle FIRST
      let handleSwitched = false;
      if (body.codeforcesHandle !== undefined) {
        const cleanCf = String(body.codeforcesHandle).trim();
        const existingDoc = await adminDb.collection('users').doc(authUser.uid).get();
        const prevCf = existingDoc.exists ? existingDoc.data()?.codeforcesHandle : undefined;

        if (cleanCf) {
          if (!prevCf || prevCf.toLowerCase() !== cleanCf.toLowerCase()) {
            try {
              await switchCodeforcesHandle(authUser.uid, cleanCf);
              handleSwitched = true;
            } catch (e: any) {
              res.statusCode = 400;
              res.end(JSON.stringify({ success: false, error: `Invalid Codeforces handle: ${e.message}` }));
              return;
            }
          }
        } else {
          if (existingDoc.exists && existingDoc.data()?.codeforcesHandle) {
            res.statusCode = 400;
            res.end(JSON.stringify({ success: false, error: 'Codeforces handle is required and cannot be left empty.' }));
            return;
          }
        }
      }

      // 2. Sanitize remaining linkedAccounts (e.g. leetcode, atcoder) - MERGE with existing accounts!
      if (body.linkedAccounts && typeof body.linkedAccounts === 'object') {
        const existingDoc = await adminDb.collection('users').doc(authUser.uid).get();
        const existingAccounts = existingDoc.exists ? (existingDoc.data()?.linkedAccounts || {}) : {};
        // Preserves all existing accounts; omitted accounts are NEVER wiped!
        const sanitizedAccounts: Record<string, any> = { ...existingAccounts };

        for (const [pId, rawAcc] of Object.entries(body.linkedAccounts)) {
          if (!rawAcc || typeof rawAcc !== 'object' || pId === 'codeforces') continue;

          // Check if explicit removal was requested
          if ((rawAcc as any).remove === true || (rawAcc as any)._delete === true) {
            const prev = existingAccounts[pId];
            if (prev?.handle) {
              await handleLinkedAccountRemovalOrChange(authUser.uid, pId, prev.handle, '');
            }
            delete sanitizedAccounts[pId];
            continue;
          }

          const prev = existingAccounts[pId] || {};
          const prevHandle = String(prev.handle || '').trim();
          const newHandle = String((rawAcc as any).handle || '').trim();
          if (!newHandle) continue; // Do not overwrite existing account with an empty handle
          const handleChanged = newHandle.toLowerCase() !== prevHandle.toLowerCase();

          sanitizedAccounts[pId] = {
            ...prev,
            platformId: pId,
            handle: newHandle,
            profileUrl: (rawAcc as any).profileUrl || prev.profileUrl,
            verificationStatus: handleChanged
              ? 'self_reported'
              : (prev.verificationStatus === 'ownership_verified' ? 'ownership_verified' : (prev.verificationStatus || 'self_reported')),
            lastValidatedAt: handleChanged ? undefined : prev.lastValidatedAt,
            lastSyncedAt: handleChanged ? undefined : prev.lastSyncedAt,
            lastSyncAttemptAt: handleChanged ? undefined : prev.lastSyncAttemptAt,
            syncStatus: handleChanged ? 'idle' : (prev.syncStatus || 'idle'),
            syncError: handleChanged ? undefined : prev.syncError,
            solvesCount: handleChanged ? 0 : (prev.solvesCount || 0),
            rating: handleChanged ? undefined : prev.rating,
            rank: handleChanged ? undefined : prev.rank,
            historyCoverage: handleChanged ? undefined : prev.historyCoverage
          };

          if (handleChanged && prevHandle) {
            await handleLinkedAccountRemovalOrChange(authUser.uid, pId, prevHandle, newHandle);
          }
        }

        // Always preserve server-authoritative Codeforces linked account state!
        if (existingAccounts.codeforces) {
          sanitizedAccounts.codeforces = existingAccounts.codeforces;
        }

        updates.linkedAccounts = sanitizedAccounts;
      }

      // Atomically sync public profile changes to users and userSummaries via Firestore batch
      const summaryUpdates: Record<string, any> = { updatedAt: new Date().toISOString() };
      if (updates.displayName) summaryUpdates.displayName = updates.displayName;
      if (updates.avatarUrl) summaryUpdates.avatarUrl = updates.avatarUrl;
      if (updates.weeklyTarget !== undefined) summaryUpdates.weeklyTarget = updates.weeklyTarget;

      const profileBatch = adminDb.batch();
      profileBatch.set(adminDb.collection('users').doc(authUser.uid), updates, { merge: true });
      profileBatch.set(adminDb.collection('userSummaries').doc(authUser.uid), summaryUpdates, { merge: true });
      await profileBatch.commit();

      const updatedUserDoc = await adminDb.collection('users').doc(authUser.uid).get();
      res.statusCode = 200;
      res.end(JSON.stringify({ success: true, updates, user: updatedUserDoc.data() }));
    });
    return true;
  }

  // 16b. Server-Authoritative Refresh Summary
  if (pathname === '/api/users/refresh-summary' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }
      try {
        await recalculateUserXpAndLevel(authUser.uid);
        await recalculateAllUserRanks();
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, message: 'User summary refreshed successfully.' }));
      } catch (err: any) {
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message || 'Failed to refresh summary.' }));
      }
    });
    return true;
  }

  // 16c. Server-Authoritative Friend Search with Bilateral Block & Privacy Protection
  if (pathname === '/api/friends/search' && req.method === 'GET') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }

      const q = (url.searchParams.get('username') || '').toLowerCase().trim();
      if (!q || q.length < 3) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'Username must be at least 3 characters.' }));
        return;
      }

      const uSnap = await adminDb.collection('usernames').doc(q).get();
      if (!uSnap.exists) {
        res.statusCode = 404;
        res.end(JSON.stringify({ success: false, error: `No user found with exact handle "${q}".` }));
        return;
      }

      const targetUserId = uSnap.data()?.userId;
      if (targetUserId === authUser.uid) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: "That's your own username!" }));
        return;
      }

      // Bilateral block check
      const blocked = await isBlockedEitherWay(authUser.uid, targetUserId);
      if (blocked) {
        res.statusCode = 403;
        res.end(JSON.stringify({ success: false, error: 'This user is unavailable.' }));
        return;
      }

      const userDoc = await adminDb.collection('users').doc(targetUserId).get();
      if (!userDoc.exists) {
        res.statusCode = 404;
        res.end(JSON.stringify({ success: false, error: 'User not found.' }));
        return;
      }

      const uData = userDoc.data()!;
      if (uData.profileVisibility === 'private') {
        res.statusCode = 403;
        res.end(JSON.stringify({ success: false, error: 'This user profile is private.' }));
        return;
      }

      res.statusCode = 200;
      res.end(JSON.stringify({
        success: true,
        user: {
          userId: targetUserId,
          username: uData.username,
          displayName: uData.displayName || uData.username,
          avatarUrl: uData.avatarUrl,
          level: uData.level ?? 0,
          title: uData.title || 'Newcomer',
          allowFriendRequests: uData.privacySettings?.allowFriendRequests !== false
        }
      }));
    });
    return true;
  }

  // 16d. Server-Authoritative Friend Request Response (Accept, Reject, Cancel, Remove)
  if (pathname === '/api/friends/respond' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }

      const body = await parseRequestBody(req);
      const { action, requestId, friendUserId } = body;

      try {
        if (action === 'accept') {
          if (!requestId) {
            res.statusCode = 400;
            res.end(JSON.stringify({ success: false, error: 'requestId required.' }));
            return;
          }

          const reqRef = adminDb.collection('friendRequests').doc(requestId);
          let senderId = '';

          await adminDb.runTransaction(async (t) => {
            const reqDoc = await t.get(reqRef);
            if (!reqDoc.exists) {
              throw new Error('NOT_FOUND');
            }
            const reqData = reqDoc.data()!;
            if (reqData.toUserId !== authUser.uid) {
              throw new Error('FORBIDDEN');
            }
            if (reqData.status !== 'pending') {
              throw new Error('NOT_PENDING');
            }
            senderId = reqData.fromUserId;
            if (!senderId) {
              throw new Error('INVALID_SENDER');
            }

            const blocked = await isBlockedEitherWay(authUser.uid, senderId);
            if (blocked) {
              throw new Error('BLOCKED');
            }

            t.update(reqRef, {
              status: 'accepted',
              updatedAt: new Date().toISOString()
            });

            const friendshipId = 'friend_' + [authUser.uid, senderId].sort().join('_');
            const friendshipRef = adminDb.collection('friendships').doc(friendshipId);
            t.set(friendshipRef, {
              id: friendshipId,
              users: [authUser.uid, senderId],
              user1: authUser.uid,
              user2: senderId,
              createdAt: new Date().toISOString()
            });
          });

          await recalculateAllUserRanks();
          res.statusCode = 200;
          res.end(JSON.stringify({ success: true, message: 'Friend request accepted.' }));
          return;
        }

        if (action === 'reject') {
          if (!requestId) {
            res.statusCode = 400;
            res.end(JSON.stringify({ success: false, error: 'requestId required.' }));
            return;
          }
          const reqRef = adminDb.collection('friendRequests').doc(requestId);
          const reqDoc = await reqRef.get();
          if (!reqDoc.exists || reqDoc.data()?.toUserId !== authUser.uid) {
            res.statusCode = 403;
            res.end(JSON.stringify({ success: false, error: 'Forbidden or request not found.' }));
            return;
          }
          await reqRef.update({ status: 'rejected', updatedAt: new Date().toISOString() });
          res.statusCode = 200;
          res.end(JSON.stringify({ success: true }));
          return;
        }

        if (action === 'cancel') {
          if (!requestId) {
            res.statusCode = 400;
            res.end(JSON.stringify({ success: false, error: 'requestId required.' }));
            return;
          }
          const reqRef = adminDb.collection('friendRequests').doc(requestId);
          const reqDoc = await reqRef.get();
          if (!reqDoc.exists || reqDoc.data()?.fromUserId !== authUser.uid) {
            res.statusCode = 403;
            res.end(JSON.stringify({ success: false, error: 'Forbidden or request not found.' }));
            return;
          }
          await reqRef.delete();
          res.statusCode = 200;
          res.end(JSON.stringify({ success: true }));
          return;
        }

        if (action === 'remove') {
          if (!friendUserId) {
            res.statusCode = 400;
            res.end(JSON.stringify({ success: false, error: 'friendUserId required.' }));
            return;
          }
          const friendshipId = 'friend_' + [authUser.uid, friendUserId].sort().join('_');
          await adminDb.collection('friendships').doc(friendshipId).delete();
          await recalculateAllUserRanks();
          res.statusCode = 200;
          res.end(JSON.stringify({ success: true }));
          return;
        }

        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'Invalid action.' }));
      } catch (err: any) {
        if (err.message === 'NOT_FOUND') {
          res.statusCode = 404;
          res.end(JSON.stringify({ success: false, error: 'Friend request not found.' }));
          return;
        }
        if (err.message === 'FORBIDDEN') {
          res.statusCode = 403;
          res.end(JSON.stringify({ success: false, error: 'Forbidden: You are not the recipient of this request.' }));
          return;
        }
        if (err.message === 'NOT_PENDING') {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'Friend request is no longer pending.' }));
          return;
        }
        if (err.message === 'BLOCKED') {
          res.statusCode = 403;
          res.end(JSON.stringify({ success: false, error: 'Cannot accept request from blocked user.' }));
          return;
        }
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return true;
  }

  // 16d-2. Server-Authoritative User Block
  if (pathname === '/api/friends/block' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }

      const body = await parseRequestBody(req);
      const { targetUserId, targetUsername } = body;

      if (!targetUserId) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'targetUserId required.' }));
        return;
      }

      if (targetUserId === authUser.uid) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'Cannot block yourself.' }));
        return;
      }

      const blockId = `${authUser.uid}_${targetUserId}`;
      await adminDb.collection('blockedUsers').doc(blockId).set({
        id: blockId,
        blockerId: authUser.uid,
        blockedUserId: targetUserId,
        blockedUsername: targetUsername || '',
        createdAt: new Date().toISOString()
      });

      // Remove existing friendship and cancel requests
      const friendshipId = 'friend_' + [authUser.uid, targetUserId].sort().join('_');
      await adminDb.collection('friendships').doc(friendshipId).delete().catch(() => {});
      const req1 = 'req_' + [authUser.uid, targetUserId].sort().join('_');
      const req2 = 'req_' + [targetUserId, authUser.uid].sort().join('_');
      await adminDb.collection('friendRequests').doc(req1).delete().catch(() => {});
      await adminDb.collection('friendRequests').doc(req2).delete().catch(() => {});

      await recalculateAllUserRanks();
      res.statusCode = 200;
      res.end(JSON.stringify({ success: true, message: 'User blocked.' }));
    });
    return true;
  }

  // 16d-3. Server-Authoritative User Unblock
  if (pathname === '/api/friends/unblock' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }

      const body = await parseRequestBody(req);
      const { targetUserId } = body;

      if (!targetUserId) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'targetUserId required.' }));
        return;
      }

      const blockId = `${authUser.uid}_${targetUserId}`;
      await adminDb.collection('blockedUsers').doc(blockId).delete();

      await recalculateAllUserRanks();
      res.statusCode = 200;
      res.end(JSON.stringify({ success: true, message: 'User unblocked.' }));
    });
    return true;
  }

  // 16e. Safe Migration for Malformed Canonical Problem IDs
  if (pathname === '/api/migration/canonical-ids' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }
      const body = await parseRequestBody(req);
      const dryRun = body.dryRun !== false;
      try {
        const result = await migrateCanonicalProblemIds({ userId: authUser.uid, dryRun });
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, result }));
      } catch (err: any) {
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return true;
  }

  // 16f. Platform Rank Recalculation (Authenticated & Scalable Throttled)
  if (pathname === '/api/ranks/calculate') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized. Authentication required.' }));
        return;
      }
      try {
        await recalculateAllUserRanks();
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, message: 'Platform ranks recalculated.' }));
      } catch (err: any) {
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return true;
  }

  // 16g. Authenticated PDF Report Export
  if (pathname === '/api/export/pdf' && req.method === 'GET') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }
      try {
        const userDoc = await adminDb.collection('users').doc(authUser.uid).get();
        const username = userDoc.data()?.username || 'user';
        const pdfBuffer = await generateUserPdfReport(authUser.uid);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="cp_pulse_report_${username}_${new Date().toISOString().slice(0, 10)}.pdf"`);
        res.setHeader('Content-Length', pdfBuffer.length);
        res.end(pdfBuffer);
      } catch (err: any) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ success: false, error: err.message || 'Failed to generate PDF report.' }));
      }
    });
    return true;
  }

  // 16h. Authenticated Sanitized JSON Backup Export
  if (pathname === '/api/export/json' && req.method === 'GET') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }
      try {
        const userDoc = await adminDb.collection('users').doc(authUser.uid).get();
        const username = userDoc.data()?.username || 'user';
        const backupData = await generateUserJsonBackup(authUser.uid);
        const jsonStr = JSON.stringify(backupData, null, 2);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="cp_pulse_backup_${username}_${new Date().toISOString().slice(0, 10)}.json"`);
        res.end(jsonStr);
      } catch (err: any) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ success: false, error: err.message || 'Failed to export JSON backup.' }));
      }
    });
    return true;
  }

  // 17. Validate Platform Handle
  if (pathname === '/api/platforms/validate-handle') {
    const platform = url.searchParams.get('platform') || '';
    const handle = url.searchParams.get('handle') || '';

    if (!platform || !handle) {
      res.statusCode = 400;
      res.end(JSON.stringify({ exists: false, error: 'Platform and handle are required.' }));
      return true;
    }

    validatePlatformHandle(platform, handle)
      .then((result) => {
        res.statusCode = 200;
        res.end(JSON.stringify(result));
      })
      .catch((err) => {
        res.statusCode = 400;
        res.end(JSON.stringify({ exists: false, error: err.message || 'Validation failed.' }));
      });
    return true;
  }

  // 18. Sync Platform Solves
  if (pathname === '/api/platforms/sync' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }

      const platform = url.searchParams.get('platform') || '';
      const handle = url.searchParams.get('handle') || '';

      if (!platform || !handle) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'Platform and handle are required.' }));
        return;
      }

      // Authoritative verification: caller cannot sync arbitrary handles
      const userDoc = await adminDb.collection('users').doc(authUser.uid).get();
      if (!userDoc.exists) {
        res.statusCode = 404;
        res.end(JSON.stringify({ success: false, error: 'User profile not found.' }));
        return;
      }
      const userData = userDoc.data()!;
      if (platform === 'codeforces') {
        const topHandle = userData.codeforcesHandle || '';
        if (!topHandle || topHandle.toLowerCase() !== handle.trim().toLowerCase()) {
          res.statusCode = 400;
          res.end(JSON.stringify({
            success: false,
            error: 'Cannot sync arbitrary Codeforces handle. Handle must match your validated profile handle.'
          }));
          return;
        }
      } else {
        const linkedAcc = userData.linkedAccounts?.[platform];
        if (!linkedAcc || !linkedAcc.handle || linkedAcc.handle.toLowerCase() !== handle.trim().toLowerCase()) {
          res.statusCode = 400;
          res.end(JSON.stringify({
            success: false,
            error: `Handle "${handle}" is not configured in your linked accounts for ${platform}.`
          }));
          return;
        }
      }

      try {
        const result = await syncUserPlatformAccount(authUser.uid, platform, handle);
        res.statusCode = result.success ? 200 : 400;
        res.end(JSON.stringify(result));
      } catch (err: any) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: err.message || 'Sync failed.' }));
      }
    });
    return true;
  }

  // 18b. Explicit Platform Account Removal
  if (pathname === '/api/platforms/remove' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }
      const body = await parseRequestBody(req);
      const platformId = String(body.platformId || '').trim();
      if (!platformId) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'platformId is required.' }));
        return;
      }
      if (platformId === 'codeforces') {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'Codeforces account cannot be removed without switching handle or deleting account.' }));
        return;
      }

      const userDoc = await adminDb.collection('users').doc(authUser.uid).get();
      if (!userDoc.exists) {
        res.statusCode = 404;
        res.end(JSON.stringify({ success: false, error: 'User not found.' }));
        return;
      }
      const existingAccounts = userDoc.data()?.linkedAccounts || {};
      const targetAcc = existingAccounts[platformId];
      if (!targetAcc) {
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, message: 'Account was not linked.' }));
        return;
      }

      await handleLinkedAccountRemovalOrChange(authUser.uid, platformId, targetAcc.handle, '');
      const updatedAccounts = { ...existingAccounts };
      delete updatedAccounts[platformId];

      await adminDb.collection('users').doc(authUser.uid).update({
        linkedAccounts: updatedAccounts,
        updatedAt: new Date().toISOString()
      });

      res.statusCode = 200;
      res.end(JSON.stringify({ success: true, message: `Removed ${platformId} account.` }));
    });
    return true;
  }

  // 19. Reconcile Manual Practice Log with Solved Problems (SECURE)
  if (pathname === '/api/practice-logs/reconcile' && req.method === 'POST') {
    authenticateRequest(req as any).then(async (authUser) => {
      if (!authUser) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Unauthorized.' }));
        return;
      }

      const body = await parseRequestBody(req);
      const action = body.action === 'delete' ? 'delete' : 'save';
      const logId = String(body.logId || body.log?.id || '').trim();

      if (!logId) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'logId is required.' }));
        return;
      }

      try {
        if (action === 'save') {
          // DO NOT trust client-supplied log! Read actual practiceLogs doc from Firestore
          const logDoc = await adminDb.collection('practiceLogs').doc(logId).get();
          if (!logDoc.exists) {
            res.statusCode = 404;
            res.end(JSON.stringify({ success: false, error: 'Practice log not found in database.' }));
            return;
          }

          const storedLog = logDoc.data();
          if (storedLog?.userId !== authUser.uid) {
            res.statusCode = 403;
            res.end(JSON.stringify({ success: false, error: 'Forbidden: You do not own this practice log.' }));
            return;
          }

          // If status is solved, create or update solve record
          if (storedLog.status === 'solved') {
            await reconcileManualLog(authUser.uid, 'save', storedLog as any);
          } else {
            // Log was updated to unsolved status (e.g. attempted/in_progress) -> safely revert solve
            await reconcileManualLog(authUser.uid, 'delete', storedLog as any);
          }
        } else {
          // action === 'delete'
          // Secure deletion workflow: read and verify stored practice log before deletion
          const logDoc = await adminDb.collection('practiceLogs').doc(logId).get();
          if (logDoc.exists) {
            const storedLog = logDoc.data();
            if (storedLog?.userId !== authUser.uid) {
              res.statusCode = 403;
              res.end(JSON.stringify({ success: false, error: 'Forbidden: You do not own this practice log.' }));
              return;
            }
            // Delete practiceLogs document server-side
            await logDoc.ref.delete();
          } else {
            // Log doc does not exist: verify if there is an existing server-stored solve association for this user
            const [arraySnap, legacySnap] = await Promise.all([
              adminDb.collection('solvedProblems')
                .where('userId', '==', authUser.uid)
                .where('manualPracticeLogIds', 'array-contains', logId)
                .get(),
              adminDb.collection('solvedProblems')
                .where('userId', '==', authUser.uid)
                .where('manualPracticeLogId', '==', logId)
                .get()
            ]);
            if (arraySnap.empty && legacySnap.empty) {
              res.statusCode = 404;
              res.end(JSON.stringify({
                success: false,
                error: 'Practice log not found. Invented or unowned IDs cannot alter solve records.'
              }));
              return;
            }
          }

          // Use server-stored association ONLY. Never accept or use client-supplied problem fields!
          // (Any client-supplied deletedLogData, canonicalProblemId, etc. in body is strictly ignored)
          await reconcileManualLog(authUser.uid, 'delete', {
            id: logId,
            status: 'attempted'
          });
        }

        res.statusCode = 200;
        res.end(JSON.stringify({ success: true }));
      } catch (err: any) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: err.message || 'Failed to reconcile log.' }));
      }
    });
    return true;
  }

  // 20. Solves Dashboard Summary & Deduplication
  if (pathname === '/api/solves/dashboard') {
    authenticateRequest(req as any).then(async (authUser) => {
      const targetUserId = authUser?.uid || 'demo_user';
      const platformId = url.searchParams.get('platform') || 'all';
      const source = (url.searchParams.get('source') || 'all') as any;
      const startDate = url.searchParams.get('startDate') || undefined;
      const endDate = url.searchParams.get('endDate') || undefined;
      const tz = url.searchParams.get('timezone') || 'Asia/Dhaka';
      const search = url.searchParams.get('search') || undefined;
      const page = parseInt(url.searchParams.get('page') || '1', 10);
      const pageSize = parseInt(url.searchParams.get('pageSize') || '50', 10);

      try {
        const dashboard = await getSolvedProblemsDashboard(targetUserId, {
          platformId,
          source,
          startDate,
          endDate,
          timezone: tz,
          search,
          page,
          pageSize
        });

        res.statusCode = 200;
        res.end(JSON.stringify(dashboard));
      } catch (err: any) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: err.message || 'Failed to fetch solve dashboard.' }));
      }
    });
    return true;
  }

  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'Endpoint not found' }));
  return true;
}
