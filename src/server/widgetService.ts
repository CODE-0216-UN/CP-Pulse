import { adminDb } from './firebaseAdmin';
import { calculateStreaks } from '../lib/streakEngine';
import { PracticeLog, UserProfile } from '../types';

export async function getAuthenticatedWidgetSummary(userId: string) {
  // 1. Fetch user profile
  const userDoc = await adminDb.collection('users').doc(userId).get();
  if (!userDoc.exists) {
    throw new Error("User not found");
  }
  const userProfile = userDoc.data() as UserProfile;

  // 2. Fetch user's real practice logs
  const logsSnap = await adminDb
    .collection('practiceLogs')
    .where('userId', '==', userId)
    .get();

  const logs: PracticeLog[] = [];
  logsSnap.forEach((d) => logs.push(d.data() as PracticeLog));

  // 3. Compute real streak stats
  const streaks = calculateStreaks(logs, userProfile);

  // 4. Fetch user's next upcoming saved contest
  const now = Date.now();
  const contestsSnap = await adminDb
    .collection('contests')
    .where('userId', '==', userId)
    .get();

  let nextContest: any = null;
  let minStartDiff = Infinity;

  contestsSnap.forEach((d) => {
    const c = d.data();
    const startMs = new Date(c.startTime).getTime();
    const endMs = startMs + (c.durationMinutes || 120) * 60 * 1000;
    if (endMs > now) {
      const diff = startMs - now;
      if (diff < minStartDiff) {
        minStartDiff = diff;
        nextContest = {
          name: c.name,
          platform: c.platform,
          startTime: c.startTime,
          minutesUntil: Math.max(0, Math.round(diff / (1000 * 60))),
          registrationStatus: c.registrationStatus,
          url: c.url
        };
      }
    }
  });

  return {
    version: "2.0",
    generatedAt: new Date().toISOString(),
    authenticatedUser: {
      userId,
      username: userProfile.username,
      displayName: userProfile.displayName
    },
    streaks: {
      currentDailyStreak: streaks.currentDailyStreak,
      bestDailyStreak: streaks.bestDailyStreak,
      currentWeeklyStreak: streaks.currentWeeklyStreak,
      bestWeeklyStreak: streaks.bestWeeklyStreak,
      weeklyGoalProgress: `${streaks.qualifyingDaysThisWeek} of ${streaks.weeklyTarget} days`,
      weeklyPercent: Math.min(100, Math.round((streaks.qualifyingDaysThisWeek / Math.max(1, streaks.weeklyTarget)) * 100)),
      isTodayQualifying: streaks.isTodayQualifying === 1,
      todayMinutes: streaks.todayMinutes
    },
    nextContest,
    shortcuts: {
      startPractice: "cppulse://practice",
      viewContests: "cppulse://contests"
    },
    nativeArchitectureNotice: "Real phone home-screen and lock-screen widgets require separate native extensions (SwiftUI WidgetKit on iOS, Kotlin Glance/AppWidget on Android). PWA shortcuts and browser dashboard cards are not native widgets."
  };
}
