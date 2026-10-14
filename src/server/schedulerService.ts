/**
 * CP Pulse Background Reminder Scheduler
 *
 * ARCHITECTURAL NOTICE:
 * The in-process scheduler runs inside the Node.js backend server process (e.g. server.ts).
 * It requires an always-running backend server and CANNOT dispatch scheduled reminders
 * while the server is stopped, suspended, or sleeping. In serverless environments that
 * scale to zero, an external cron trigger (such as Cloud Scheduler or an external ping)
 * should hit an authenticated scheduler endpoint.
 */

import { adminDb, adminMessaging, isServiceAccountConfigured } from './firebaseAdmin';
import { getLocalDateString } from '../lib/streakEngine';

let isSchedulerRunning = false;
let schedulerIntervalId: NodeJS.Timeout | null = null;

export const CLAIM_LEASE_DURATION_MS = 5 * 60 * 1000; // 5 minute claim lease
export const RETRY_BACKOFF_MS = 60 * 1000; // 1 minute backoff between retries
export const MAX_DISPATCH_RETRIES = 3;

export interface ReminderClaimResult {
  claimed: boolean;
  reason?: 'already_sent' | 'suppressed' | 'currently_claimed' | 'retry_backoff' | 'max_retries_exceeded';
  attempt?: number;
  claimId?: string;
}

/**
 * Atomically claims a reminder using a Firestore transaction.
 * Prevents simultaneous scheduler instances or concurrent ticks from dispatching duplicate reminders.
 * Defines claim lease expiry (5 minutes) and controlled retry after failed attempts.
 */
export async function claimReminderAtomic(
  userId: string,
  reminderKey: string
): Promise<ReminderClaimResult> {
  const docRef = adminDb.collection('scheduledReminders').doc(`${userId}_${reminderKey}`);
  const now = Date.now();
  const claimId = `claim_${now}_${Math.random().toString(36).slice(2, 9)}`;

  try {
    return await adminDb.runTransaction(async (transaction) => {
      const snap = await transaction.get(docRef);

      if (snap.exists) {
        const data = snap.data() || {};
        const status = data.status;

        if (status === 'sent') {
          return { claimed: false, reason: 'already_sent' };
        }
        if (status === 'suppressed_already_qualified' || status === 'suppressed_goal_reached' || status === 'suppressed_disabled') {
          return { claimed: false, reason: 'suppressed' };
        }

        if (status === 'claimed') {
          const claimedAt = Number(data.claimedAt) || 0;
          if (now - claimedAt < CLAIM_LEASE_DURATION_MS) {
            // Another scheduler instance holds an active lease
            return { claimed: false, reason: 'currently_claimed' };
          }
          // Lease expired: instance probably crashed/hung; allow re-claim
        }

        if (status === 'failed') {
          const attempts = Number(data.attempts) || 1;
          const failedAt = Number(data.failedAt) || 0;

          if (attempts >= MAX_DISPATCH_RETRIES) {
            return { claimed: false, reason: 'max_retries_exceeded' };
          }
          if (now - failedAt < RETRY_BACKOFF_MS) {
            return { claimed: false, reason: 'retry_backoff' };
          }
          // Controlled retry allowed!
        }
      }

      const prevAttempts = snap.exists ? (Number(snap.data()?.attempts) || 0) : 0;
      const currentAttempt = prevAttempts + 1;

      transaction.set(docRef, {
        userId,
        reminderKey,
        status: 'claimed',
        claimId,
        claimedAt: now,
        leaseExpiresAt: now + CLAIM_LEASE_DURATION_MS,
        attempts: currentAttempt,
        updatedAt: new Date().toISOString()
      }, { merge: true });

      return { claimed: true, attempt: currentAttempt, claimId };
    });
  } catch (err) {
    console.warn(`Atomic reminder claim error for ${userId}/${reminderKey}:`, err);
    return { claimed: false, reason: 'currently_claimed' };
  }
}

/**
 * Suppresses a reminder atomically (e.g. user already completed daily practice goal)
 */
export async function suppressReminderAtomic(
  userId: string,
  reminderKey: string,
  reason = 'suppressed_already_qualified'
): Promise<void> {
  const docRef = adminDb.collection('scheduledReminders').doc(`${userId}_${reminderKey}`);
  await docRef.set({
    userId,
    reminderKey,
    status: reason,
    timestamp: Date.now(),
    updatedAt: new Date().toISOString()
  }, { merge: true });
}

export function startScheduler() {
  if (isSchedulerRunning) return;
  if (!isServiceAccountConfigured()) {
    console.warn('Reminder scheduler is disabled because Firebase Admin credentials are not configured.');
    return;
  }
  isSchedulerRunning = true;

  // Run immediately then every 60 seconds
  runSchedulerTick();
  schedulerIntervalId = setInterval(runSchedulerTick, 60 * 1000);
}

export function stopScheduler() {
  if (schedulerIntervalId) {
    clearInterval(schedulerIntervalId);
    schedulerIntervalId = null;
  }
  isSchedulerRunning = false;
}

export async function runSchedulerTick() {
  try {
    const now = Date.now();

    // 1. Process Contest Reminders
    await checkContestReminders(now);

    // 2. Process Daily Practice Reminders
    await checkDailyPracticeReminders(now);

    // 3. Process Weekly Goal Reminders
    await checkWeeklyGoalReminders(now);
  } catch (err) {
    console.warn("Scheduler tick error:", err);
  }
}

async function checkContestReminders(now: number) {
  // Query all contests where registrationStatus == 'registered'
  const contestsSnap = await adminDb
    .collection('contests')
    .where('registrationStatus', '==', 'registered')
    .get();

  for (const docSnap of contestsSnap.docs) {
    const contest = docSnap.data();

    // Enforce enableContestReminder setting: skip alert if user disabled contest reminders
    const userDoc = await adminDb.collection('users').doc(contest.userId).get();
    if (userDoc.exists && userDoc.data()?.enableContestReminder === false) {
      continue;
    }

    const startTimeMs = new Date(contest.startTime).getTime();
    const diffMs = startTimeMs - now;

    // Only process future contests starting within next 25 hours
    if (diffMs <= 0 || diffMs > 25 * 3600 * 1000) continue;

    const diffMinutes = Math.round(diffMs / (1000 * 60));
    const leadTimes: number[] = Array.isArray(contest.reminders) ? contest.reminders : [1440, 60, 15];

    for (const lead of leadTimes) {
      // Check if we are within a 5-minute window of the lead time
      if (Math.abs(diffMinutes - lead) <= 2) {
        const reminderKey = `contest_${docSnap.id}_lead_${lead}`;
        const claim = await claimReminderAtomic(contest.userId, reminderKey);
        if (claim.claimed) {
          const title = `Contest in ${lead >= 60 ? `${Math.floor(lead / 60)}h` : `${lead}m`}: ${contest.name}`;
          const body = `${contest.platform} contest starts soon. Ensure your compiler and environment are ready!`;
          await dispatchNotification(contest.userId, title, body, 'contest_reminder', '/contests', reminderKey, claim.claimId);
        }
      }
    }
  }
}

async function checkWeeklyGoalReminders(now: number) {
  const usersSnap = await adminDb
    .collection('users')
    .where('enableWeeklyGoalReminder', '==', true)
    .get();

  for (const docSnap of usersSnap.docs) {
    const user = docSnap.data();
    const tz = user.timezone || 'Asia/Dhaka';
    const userDate = new Date();

    const localDayOfWeek = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short'
    }).format(userDate);

    // Run weekly check on Sunday
    if (localDayOfWeek !== 'Sun') continue;

    const localTimeStr = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(userDate);

    const [currentHour, currentMinute] = localTimeStr.split(':').map(Number);
    // Sunday 18:00 (6:00 PM) reminder
    if (currentHour === 18 && Math.abs(currentMinute - 0) <= 2) {
      const todayStr = getLocalDateString(userDate, tz);
      const reminderKey = `weekly_goal_${todayStr}`;

      const sumSnap = await adminDb.collection('userSummaries').doc(docSnap.id).get();
      const sumData = sumSnap.exists ? sumSnap.data() : null;
      const qualifyingDays = sumData?.thisWeekQualifyingDays || 0;
      const target = user.weeklyTarget || 4;

      if (qualifyingDays >= target) {
        await suppressReminderAtomic(docSnap.id, reminderKey, 'suppressed_goal_reached');
        continue;
      }

      const claim = await claimReminderAtomic(docSnap.id, reminderKey);
      if (claim.claimed) {
        const title = 'Weekly Practice Goal Reminder';
        const body = `You have completed ${qualifyingDays}/${target} practice days this week. Get a 5-minute session in before midnight to hit your weekly goal!`;
        await dispatchNotification(docSnap.id, title, body, 'weekly_goal', '/practice', reminderKey, claim.claimId);
      }
    }
  }
}

async function checkDailyPracticeReminders(now: number) {
  // Query users with enableDailyReminder == true
  const usersSnap = await adminDb
    .collection('users')
    .where('enableDailyReminder', '==', true)
    .get();

  for (const docSnap of usersSnap.docs) {
    const user = docSnap.data();
    const tz = user.timezone || 'Asia/Dhaka';
    const preferredTime = user.preferredReminderTime || '20:00'; // "HH:mm"
    const [targetHour, targetMinute] = preferredTime.split(':').map(Number);

    // Current local time for user
    const userDate = new Date();
    const localTimeStr = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(userDate);

    const [currentHour, currentMinute] = localTimeStr.split(':').map(Number);

    // Check if within 2 minutes of preferred reminder time
    if (currentHour === targetHour && Math.abs(currentMinute - targetMinute) <= 1) {
      const todayStr = getLocalDateString(userDate, tz);
      const reminderKey = `daily_habit_${todayStr}`;

      // Check if practice has already qualified today (>= 5 minutes active AND >= 1 log)
      const isQualified = await checkUserQualifiedToday(docSnap.id, todayStr);
      if (isQualified) {
        await suppressReminderAtomic(docSnap.id, reminderKey, 'suppressed_already_qualified');
        continue;
      }

      const claim = await claimReminderAtomic(docSnap.id, reminderKey);
      if (claim.claimed) {
        const title = "CP Pulse: Daily Practice Time";
        const body = "Keep your consistency sharp! A quick 5-minute session today secures your daily streak.";
        await dispatchNotification(docSnap.id, title, body, 'daily_reminder', '/practice', reminderKey, claim.claimId);
      }
    }
  }
}

async function checkUserQualifiedToday(userId: string, todayStr: string): Promise<boolean> {
  try {
    const logsSnap = await adminDb
      .collection('practiceLogs')
      .where('userId', '==', userId)
      .where('sessionDate', '==', todayStr)
      .get();

    let totalMins = 0;
    logsSnap.forEach((d) => {
      totalMins += Number(d.data().activeMinutes) || 0;
    });

    return totalMins >= 5 && logsSnap.size >= 1;
  } catch (err) {
    return false;
  }
}

export interface DispatchResult {
  success: boolean;
  inAppSaved: boolean;
  fcmAcceptedCount: number; // Accepted by FCM Multicast endpoint (note: NOT device delivery)
  fcmDeliveredCount: number; // Kept as alias for backward compatibility
  fcmAttemptedCount: number;
  invalidTokensRemoved: number;
  error?: string;
}

export async function dispatchNotification(
  userId: string,
  title: string,
  body: string,
  type: string,
  link: string = '/',
  reminderKey?: string,
  claimId?: string
): Promise<DispatchResult> {
  let inAppSaved = false;
  let acceptedTokensCount = 0;
  let attemptedTokensCount = 0;
  let invalidTokensRemoved = 0;

  // 1. Write to in-app notification inbox using deterministic ID to prevent duplicates on retries
  try {
    const notifId = reminderKey
      ? `notif_${userId}_${reminderKey}`.replace(/[^a-zA-Z0-9_-]/g, '_')
      : adminDb.collection('notifications').doc().id;
    const notifRef = adminDb.collection('notifications').doc(notifId);
    await notifRef.set({
      id: notifId,
      userId,
      title,
      body,
      type,
      read: false,
      link,
      createdAt: new Date().toISOString()
    }, { merge: true });
    inAppSaved = true;
  } catch (err) {
    console.warn("Could not save in-app notification:", err);
  }

  // 2. Fetch user's registered FCM device tokens
  try {
    const tokensSnap = await adminDb
      .collection('deviceTokens')
      .doc(userId)
      .collection('tokens')
      .get();

    const registrationTokens: string[] = [];
    tokensSnap.forEach((d) => registrationTokens.push(d.id));
    attemptedTokensCount = registrationTokens.length;

    if (registrationTokens.length > 0 && isServiceAccountConfigured()) {
      const message = {
        notification: { title, body },
        data: { link, type },
        tokens: registrationTokens
      };

      const response = await adminMessaging.sendEachForMulticast(message);
      // NOTE: response.successCount indicates acceptance by the FCM multicast endpoint,
      // NOT confirmed delivery to the physical device screen.
      acceptedTokensCount = response.successCount;

      // Clean up invalid or expired tokens
      const badTokens: string[] = [];
      response.responses.forEach((resp, idx) => {
        if (!resp.success) {
          const errCode = resp.error?.code;
          if (
            errCode === 'messaging/registration-token-not-registered' ||
            errCode === 'messaging/invalid-registration-token'
          ) {
            badTokens.push(registrationTokens[idx]);
          }
        }
      });

      if (badTokens.length > 0) {
        const batch = adminDb.batch();
        for (const bt of badTokens) {
          batch.delete(adminDb.collection('deviceTokens').doc(userId).collection('tokens').doc(bt));
        }
        await batch.commit();
        invalidTokensRemoved = badTokens.length;
      }
    }
  } catch (err) {
    console.warn("FCM dispatch warning:", err);
  }

  // Check overall dispatch success: must have either in-app saved OR at least one token accepted by FCM
  const isAccepted = inAppSaved || acceptedTokensCount > 0;
  if (!isAccepted) {
    console.warn(`Failed to dispatch notification to user ${userId}. Neither in-app nor FCM accepted.`);
    const errorMsg = 'Failed to dispatch notification: in-app write failed and no FCM pushes were accepted.';
    if (reminderKey) {
      // Record failure with timestamp and error; DO NOT mark reminder as sent!
      await recordReminderFailure(userId, reminderKey, errorMsg, claimId);
    }
    return {
      success: false,
      inAppSaved: false,
      fcmAcceptedCount: 0,
      fcmDeliveredCount: 0,
      fcmAttemptedCount: attemptedTokensCount,
      invalidTokensRemoved,
      error: errorMsg
    };
  }

  // 3. Mark reminder as sent ONLY if dispatch succeeded (never mark failed reminders as sent!)
  if (reminderKey) {
    const reminderStatus = (inAppSaved && acceptedTokensCount > 0)
      ? 'in_app_and_fcm'
      : (acceptedTokensCount > 0 ? 'fcm_only' : 'in_app_only');
    await finalizeReminderSent(userId, reminderKey, reminderStatus, inAppSaved, acceptedTokensCount, attemptedTokensCount, claimId);
  }

  return {
    success: true,
    inAppSaved,
    fcmAcceptedCount: acceptedTokensCount,
    fcmDeliveredCount: acceptedTokensCount,
    fcmAttemptedCount: attemptedTokensCount,
    invalidTokensRemoved
  };
}

async function finalizeReminderSent(
  userId: string,
  reminderKey: string,
  status: string,
  inAppSaved: boolean,
  fcmAcceptedCount: number,
  fcmAttemptedCount: number,
  claimId?: string
) {
  try {
    const ref = adminDb.collection('scheduledReminders').doc(`${userId}_${reminderKey}`);
    if (claimId) {
      await adminDb.runTransaction(async (t) => {
        const snap = await t.get(ref);
        if (snap.exists && snap.data()?.claimId && snap.data()?.claimId !== claimId) {
          // Late worker: another instance already re-claimed, abort overwrite
          return;
        }
        t.set(ref, {
          userId,
          reminderKey,
          status: 'sent',
          dispatchMode: status,
          inAppSaved,
          fcmAcceptedCount,
          fcmAttemptedCount,
          timestamp: Date.now(),
          dispatchedAt: new Date().toISOString()
        }, { merge: true });
      });
    } else {
      await ref.set({
        userId,
        reminderKey,
        status: 'sent',
        dispatchMode: status,
        inAppSaved,
        fcmAcceptedCount,
        fcmAttemptedCount,
        timestamp: Date.now(),
        dispatchedAt: new Date().toISOString()
      }, { merge: true });
    }
  } catch (err) {
    // ignore
  }
}

async function recordReminderFailure(userId: string, reminderKey: string, error: string, claimId?: string) {
  try {
    const ref = adminDb.collection('scheduledReminders').doc(`${userId}_${reminderKey}`);
    if (claimId) {
      await adminDb.runTransaction(async (t) => {
        const snap = await t.get(ref);
        if (snap.exists && snap.data()?.claimId && snap.data()?.claimId !== claimId) {
          return;
        }
        t.set(ref, {
          userId,
          reminderKey,
          status: 'failed',
          lastError: error,
          failedAt: Date.now(),
          updatedAt: new Date().toISOString()
        }, { merge: true });
      });
    } else {
      await ref.set({
        userId,
        reminderKey,
        status: 'failed',
        lastError: error,
        failedAt: Date.now(),
        updatedAt: new Date().toISOString()
      }, { merge: true });
    }
  } catch (err) {
    // ignore
  }
}
