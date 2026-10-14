import { PracticeLog, StreakStats, UserProfile, WeeklyReviewStats } from '../types';
import { normalizeCodeforcesProblemId } from './canonicalProblem';

/**
 * Returns YYYY-MM-DD string representation of a date in a specified IANA timezone.
 */
export function getLocalDateString(date: Date = new Date(), timeZone: string = 'UTC'): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(date);
  } catch (err) {
    return date.toISOString().split('T')[0];
  }
}

/**
 * Parses YYYY-MM-DD into a Date at UTC midnight
 */
export function parseDateString(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Returns previous day's YYYY-MM-DD string
 */
export function getPreviousDayString(dateStr: string): string {
  const d = parseDateString(dateStr);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().split('T')[0];
}

/**
 * Returns next day's YYYY-MM-DD string
 */
export function getNextDayString(dateStr: string): string {
  const d = parseDateString(dateStr);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().split('T')[0];
}

/**
 * Computes difference in calendar days between two YYYY-MM-DD dates (d2 - d1)
 */
export function getDayDifference(dateStr1: string, dateStr2: string): number {
  const d1 = parseDateString(dateStr1);
  const d2 = parseDateString(dateStr2);
  const diffMs = d2.getTime() - d1.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Formats a normalized problem identifier to prevent duplicate solve count
 * e.g. "codeforces:1899a" or "leetcode:two-sum"
 */
export function normalizeProblemIdentifier(platform: string, titleOrUrl: string, identifier?: string): string {
  const normPlatform = (platform || '').toLowerCase().trim();
  if (identifier && identifier.trim()) {
    const raw = identifier.trim();
    if (normPlatform === 'codeforces' || normPlatform === 'cf') {
      return normalizeCodeforcesProblemId(raw);
    }
    const cleanId = raw.toLowerCase().replace(new RegExp(`^${normPlatform}[:_\\-\\s]+`, 'i'), '');
    return `${normPlatform}:${cleanId}`;
  }
  if (normPlatform === 'codeforces' || normPlatform === 'cf') {
    return normalizeCodeforcesProblemId(titleOrUrl);
  }
  const clean = titleOrUrl
    .toLowerCase()
    .replace(/^https?:\/\/[^/]+/i, '')
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return `${normPlatform}:${clean}`;
}

/**
 * Returns the Monday YYYY-MM-DD for the week containing dateStr
 */
export function getMondayOfWeek(dateStr: string): string {
  const date = parseDateString(dateStr);
  // getUTCDay: 0=Sun, 1=Mon, ..., 6=Sat
  const day = date.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  date.setUTCDate(date.getUTCDate() + diffToMonday);
  return date.toISOString().split('T')[0];
}

/**
 * Returns the Sunday YYYY-MM-DD for the week containing dateStr
 */
export function getSundayOfWeek(dateStr: string): string {
  const monday = getMondayOfWeek(dateStr);
  const d = parseDateString(monday);
  d.setUTCDate(d.getUTCDate() + 6);
  return d.toISOString().split('T')[0];
}

/**
 * Resolves the applicable weekly target for a given week Monday.
 * Preserves historical targets so changing targets does not rewrite history!
 */
export function getTargetForWeek(
  weekMonday: string,
  userProfile?: Partial<UserProfile> | null
): number {
  if (!userProfile) return 4;

  // 1. Check if user has an explicit historical targets record
  if (userProfile.historicalTargets && userProfile.historicalTargets[weekMonday] !== undefined) {
    return userProfile.historicalTargets[weekMonday];
  }

  // 2. Check if a future effective date is scheduled
  if (userProfile.targetEffectiveDate && userProfile.nextWeekTarget !== undefined) {
    if (weekMonday < userProfile.targetEffectiveDate) {
      return userProfile.weeklyTarget ?? 4;
    } else {
      return userProfile.nextWeekTarget ?? 4;
    }
  }

  return userProfile.weeklyTarget ?? 4;
}

export interface DayActivity {
  totalMinutes: number;
  logCount: number;
  solves: Set<string>;
  logs: PracticeLog[];
}

export function groupLogsByLocalDate(logs: PracticeLog[], maxDateStr?: string): Map<string, DayActivity> {
  const map = new Map<string, DayActivity>();

  for (const log of logs) {
    const day = log.sessionDate;
    // Exclude future dates if maxDateStr provided
    if (maxDateStr && day > maxDateStr) continue;

    if (!map.has(day)) {
      map.set(day, { totalMinutes: 0, logCount: 0, solves: new Set(), logs: [] });
    }
    const entry = map.get(day)!;
    entry.totalMinutes += Number(log.activeMinutes) || 0;
    entry.logCount += 1;
    entry.logs.push(log);
    if (log.status === 'solved') {
      const normId = normalizeProblemIdentifier(log.platform, log.problemTitle, log.problemIdentifier);
      entry.solves.add(normId);
    }
  }

  return map;
}

/**
 * Full calculation of daily and weekly streaks according to CP Pulse requirements
 */
export function calculateStreaks(
  logs: PracticeLog[],
  userProfile?: Partial<UserProfile> | null,
  referenceDate: Date = new Date()
): StreakStats {
  const timezone = userProfile?.timezone || 'UTC';
  const todayStr = getLocalDateString(referenceDate, timezone);
  const yesterdayStr = getPreviousDayString(todayStr);

  // Group logs excluding future dates
  const dayMap = groupLogsByLocalDate(logs, todayStr);

  // Filter qualifying dates: totalMinutes >= 5 && logCount >= 1
  const qualifyingDates = new Set<string>();
  for (const [dateStr, act] of dayMap.entries()) {
    if (act.totalMinutes >= 5 && act.logCount >= 1) {
      qualifyingDates.add(dateStr);
    }
  }

  // Sorted qualifying dates in ascending order
  const sortedQualifying = Array.from(qualifyingDates).sort();

  // 1. Calculate Daily Streak:
  // - Counts consecutive qualifying local calendar days.
  // - Remains intact during current unfinished day.
  // - Breaks when a full local day passes without qualifying activity.
  let currentDailyStreak = 0;
  let bestDailyStreak = 0;

  if (sortedQualifying.length > 0) {
    let checkDate: string | null = null;
    if (qualifyingDates.has(todayStr)) {
      checkDate = todayStr;
    } else if (qualifyingDates.has(yesterdayStr)) {
      checkDate = yesterdayStr;
    }

    if (checkDate) {
      let streak = 0;
      let curr = checkDate;
      while (qualifyingDates.has(curr)) {
        streak++;
        curr = getPreviousDayString(curr);
      }
      currentDailyStreak = streak;
    }

    // Historical best daily streak
    let tempStreak = 0;
    let prevDate: string | null = null;

    for (const d of sortedQualifying) {
      if (!prevDate) {
        tempStreak = 1;
      } else {
        const diff = getDayDifference(prevDate, d);
        if (diff === 1) {
          tempStreak += 1;
        } else if (diff > 1) {
          tempStreak = 1;
        }
      }
      if (tempStreak > bestDailyStreak) {
        bestDailyStreak = tempStreak;
      }
      prevDate = d;
    }
  }

  bestDailyStreak = Math.max(bestDailyStreak, currentDailyStreak);

  // 2. Weekly Streak & Weekly Progress:
  // Monday-Sunday weeks
  const currentWeekMonday = getMondayOfWeek(todayStr);
  const currentWeeklyTarget = getTargetForWeek(currentWeekMonday, userProfile);

  // Group qualifying days by Monday of their week
  const weekQualifyingCount = new Map<string, number>();
  for (const qDate of qualifyingDates) {
    const monday = getMondayOfWeek(qDate);
    weekQualifyingCount.set(monday, (weekQualifyingCount.get(monday) || 0) + 1);
  }

  const qualifyingDaysThisWeek = weekQualifyingCount.get(currentWeekMonday) || 0;

  // Calculate current weekly streak:
  // - Counts consecutive weeks meeting user's weekly target for THAT specific week.
  // - Does not reset during an unfinished current week.
  // - Incomplete finished week breaks streak.
  let currentWeeklyStreak = 0;
  let bestWeeklyStreak = 0;

  const currentWeekMet = qualifyingDaysThisWeek >= currentWeeklyTarget;

  // Start evaluating from current week (if met) or previous week
  let weekCheckDate = currentWeekMonday;
  if (!currentWeekMet) {
    const prevMon = parseDateString(currentWeekMonday);
    prevMon.setUTCDate(prevMon.getUTCDate() - 7);
    weekCheckDate = prevMon.toISOString().split('T')[0];
  }

  let streakWeeks = 0;
  let iterWeek = weekCheckDate;
  while (true) {
    const daysInWeek = weekQualifyingCount.get(iterWeek) || 0;
    const targetForIterWeek = getTargetForWeek(iterWeek, userProfile);
    if (daysInWeek >= targetForIterWeek) {
      streakWeeks++;
      const nextPrev = parseDateString(iterWeek);
      nextPrev.setUTCDate(nextPrev.getUTCDate() - 7);
      iterWeek = nextPrev.toISOString().split('T')[0];
    } else {
      break;
    }
  }

  currentWeeklyStreak = streakWeeks;

  // Calculate historical best weekly streak
  if (sortedQualifying.length > 0) {
    const firstMonday = getMondayOfWeek(sortedQualifying[0]);
    let iter = firstMonday;
    let tempWeekStreak = 0;

    while (iter <= currentWeekMonday) {
      const days = weekQualifyingCount.get(iter) || 0;
      const targetForIter = getTargetForWeek(iter, userProfile);

      if (iter === currentWeekMonday) {
        if (days >= targetForIter) {
          tempWeekStreak++;
        }
      } else {
        if (days >= targetForIter) {
          tempWeekStreak++;
        } else {
          tempWeekStreak = 0;
        }
      }

      if (tempWeekStreak > bestWeeklyStreak) {
        bestWeeklyStreak = tempWeekStreak;
      }

      const next = parseDateString(iter);
      next.setUTCDate(next.getUTCDate() + 7);
      iter = next.toISOString().split('T')[0];
    }
  }

  bestWeeklyStreak = Math.max(bestWeeklyStreak, currentWeeklyStreak);

  // Today stats
  const todayAct = dayMap.get(todayStr);
  const todayMinutes = todayAct ? todayAct.totalMinutes : 0;
  const todayLogsCount = todayAct ? todayAct.logCount : 0;
  const isTodayQualifying = (todayMinutes >= 5 && todayLogsCount >= 1) ? 1 : 0;

  // This Week Metrics
  let thisWeekMinutes = 0;
  const uniqueSolvesThisWeek = new Set<string>();

  for (const log of logs) {
    if (log.sessionDate > todayStr) continue;
    if (getMondayOfWeek(log.sessionDate) === currentWeekMonday) {
      thisWeekMinutes += Number(log.activeMinutes) || 0;
      if (log.status === 'solved') {
        uniqueSolvesThisWeek.add(normalizeProblemIdentifier(log.platform, log.problemTitle, log.problemIdentifier));
      }
    }
  }

  // Monthly Metrics (ACCURATELY calculated, NOT copying weekly!)
  const currentMonthPrefix = todayStr.substring(0, 7); // "YYYY-MM"
  let thisMonthMinutes = 0;
  let thisMonthQualifyingDays = 0;
  const uniqueSolvesThisMonth = new Set<string>();

  for (const [dateStr, act] of dayMap.entries()) {
    if (dateStr.startsWith(currentMonthPrefix)) {
      thisMonthMinutes += act.totalMinutes;
      if (act.totalMinutes >= 5 && act.logCount >= 1) {
        thisMonthQualifyingDays++;
      }
    }
  }

  for (const log of logs) {
    if (log.sessionDate > todayStr) continue;
    if (log.sessionDate.startsWith(currentMonthPrefix) && log.status === 'solved') {
      uniqueSolvesThisMonth.add(normalizeProblemIdentifier(log.platform, log.problemTitle, log.problemIdentifier));
    }
  }

  // Last qualifying date & inactivity days
  const lastQualifyingDate = sortedQualifying.length > 0 ? sortedQualifying[sortedQualifying.length - 1] : null;
  const daysSinceLastPractice = lastQualifyingDate ? getDayDifference(lastQualifyingDate, todayStr) : 999;

  return {
    currentDailyStreak,
    bestDailyStreak,
    currentWeeklyStreak,
    bestWeeklyStreak,
    qualifyingDaysThisWeek,
    weeklyTarget: currentWeeklyTarget,
    isTodayQualifying,
    todayMinutes,
    todayLogsCount,
    thisWeekMinutes,
    thisWeekSolves: uniqueSolvesThisWeek.size,
    thisMonthMinutes,
    thisMonthQualifyingDays,
    thisMonthSolves: uniqueSolvesThisMonth.size,
    lastQualifyingDate,
    daysSinceLastPractice,
    qualifyingDatesSet: qualifyingDates,
  };
}

/**
 * Calculates a complete weekly review for a specific week Monday
 */
export function calculateWeeklyReview(
  logs: PracticeLog[],
  weekMondayStr: string,
  userProfile?: Partial<UserProfile> | null
): WeeklyReviewStats {
  const weekSundayStr = getSundayOfWeek(weekMondayStr);
  const targetDays = getTargetForWeek(weekMondayStr, userProfile);

  const dayMap = groupLogsByLocalDate(logs);
  let qualifyingDays = 0;
  let totalMinutes = 0;
  const uniqueSolves = new Set<string>();
  const needHelpTopicCounts = new Map<string, number>();

  for (const log of logs) {
    if (log.sessionDate >= weekMondayStr && log.sessionDate <= weekSundayStr) {
      totalMinutes += Number(log.activeMinutes) || 0;
      if (log.status === 'solved') {
        uniqueSolves.add(normalizeProblemIdentifier(log.platform, log.problemTitle, log.problemIdentifier));
      }
      if (log.status === 'need_help') {
        const top = log.topic || 'General';
        needHelpTopicCounts.set(top, (needHelpTopicCounts.get(top) || 0) + 1);
      }
    }
  }

  // Check qualifying days in the week
  let curr = weekMondayStr;
  for (let i = 0; i < 7; i++) {
    const act = dayMap.get(curr);
    if (act && act.totalMinutes >= 5 && act.logCount >= 1) {
      qualifyingDays++;
    }
    curr = getNextDayString(curr);
  }

  const needHelpTopics = Array.from(needHelpTopicCounts.entries())
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count);

  return {
    weekMonday: weekMondayStr,
    weekSunday: weekSundayStr,
    qualifyingDays,
    targetDays,
    totalMinutes,
    uniqueSolves: uniqueSolves.size,
    needHelpTopics,
    metTarget: qualifyingDays >= targetDays,
  };
}
