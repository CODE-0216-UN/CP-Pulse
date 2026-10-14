import { Contest, NotificationItem, PracticeLog, UserProfile, UserSummary } from '../types';
import { getLocalDateString, getPreviousDayString } from './streakEngine';

const today = getLocalDateString(new Date(), 'Asia/Dhaka');
const d1 = getPreviousDayString(today);
const d2 = getPreviousDayString(d1);
const d3 = getPreviousDayString(d2);
const d4 = getPreviousDayString(d3);
const d5 = getPreviousDayString(d4);

export const DEMO_USER_PROFILE: UserProfile = {
  userId: 'demo_user_101',
  username: 'cpmaster',
  displayName: 'Mohammad (Demo)',
  avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
  codeforcesHandle: 'cpmaster_99',
  level: 42,
  title: 'Solver',
  totalXp: 16850,
  totalUniqueSolves: 128,
  ranks: {
    overall: 2,
    solving: 2,
    contest: 'Unranked',
    friends: 2
  },
  timezone: 'Asia/Dhaka',
  weeklyTarget: 5,
  preferredReminderTime: '20:30',
  enableDailyReminder: true,
  enableContestReminder: true,
  enableWeeklyGoalReminder: true,
  contestLeadTimes: [1440, 60, 15],
  privacySettings: {
    shareProgressWithFriends: true,
    shareProblemTitles: true,
    allowFriendRequests: true
  },
  createdAt: '2026-09-01T00:00:00Z',
  updatedAt: new Date().toISOString()
};

export const DEMO_PRACTICE_LOGS: PracticeLog[] = [
  {
    id: 'demo_log_1',
    userId: 'demo_user_101',
    problemTitle: '1899A - Game with Integers',
    problemUrl: 'https://codeforces.com/problemset/problem/1899/A',
    platform: 'Codeforces',
    problemIdentifier: 'codeforces:1899a',
    topic: 'Number Theory',
    activityType: 'problem_solving',
    status: 'solved',
    assistance: 'independent',
    notes: 'Simple modulo 3 check. If n % 3 !== 0, Vanya can always make it divisible in 1 move.',
    activeMinutes: 15,
    sessionDate: today,
    timestamp: Date.now() - 3600000,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'demo_log_2',
    userId: 'demo_user_101',
    problemTitle: 'LC 42 - Trapping Rain Water',
    problemUrl: 'https://leetcode.com/problems/trapping-rain-water/',
    platform: 'LeetCode',
    problemIdentifier: 'leetcode:trapping-rain-water',
    topic: 'Two Pointers',
    activityType: 'problem_solving',
    status: 'solved',
    assistance: 'independent',
    notes: 'Maintained leftMax and rightMax pointers moving inwards. O(N) time and O(1) auxiliary space.',
    activeMinutes: 25,
    sessionDate: d1,
    timestamp: Date.now() - 86400000,
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 86400000).toISOString()
  },
  {
    id: 'demo_log_3',
    userId: 'demo_user_101',
    problemTitle: 'CSES 1666 - Building Roads',
    problemUrl: 'https://cses.fi/problemset/task/1666',
    platform: 'CSES',
    problemIdentifier: 'cses:building-roads',
    topic: 'Graphs',
    activityType: 'problem_solving',
    status: 'solved',
    assistance: 'hint_used',
    notes: 'Used Disjoint Set Union (DSU) to count connected components and connect representative nodes.',
    activeMinutes: 20,
    sessionDate: d2,
    timestamp: Date.now() - 86400000 * 2,
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    updatedAt: new Date(Date.now() - 86400000 * 2).toISOString()
  },
  {
    id: 'demo_log_4',
    userId: 'demo_user_101',
    problemTitle: '1907D - Jumping Through Segments',
    problemUrl: 'https://codeforces.com/problemset/problem/1907/D',
    platform: 'Codeforces',
    problemIdentifier: 'codeforces:1907d',
    topic: 'Binary Search',
    activityType: 'problem_solving',
    status: 'solved',
    assistance: 'solution_studied',
    notes: 'Binary search on answer k. In check function, maintain [max(0, L - k), R + k] intersection with each segment.',
    activeMinutes: 35,
    sessionDate: d3,
    timestamp: Date.now() - 86400000 * 3,
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
    updatedAt: new Date(Date.now() - 86400000 * 3).toISOString()
  },
  {
    id: 'demo_log_5',
    userId: 'demo_user_101',
    problemTitle: 'ABC 330 D - Counting Ls',
    problemUrl: 'https://atcoder.jp/contests/abc330/tasks/abc330_d',
    platform: 'AtCoder',
    problemIdentifier: 'atcoder:abc330_d',
    topic: 'Combinatorics',
    activityType: 'problem_solving',
    status: 'solved',
    assistance: 'independent',
    notes: 'Precomputed row counts and col counts of "o". For each cell with "o", answer += (rowCount - 1) * (colCount - 1).',
    activeMinutes: 15,
    sessionDate: d4,
    timestamp: Date.now() - 86400000 * 4,
    createdAt: new Date(Date.now() - 86400000 * 4).toISOString(),
    updatedAt: new Date(Date.now() - 86400000 * 4).toISOString()
  },
  {
    id: 'demo_log_6',
    userId: 'demo_user_101',
    problemTitle: 'LC 300 - Longest Increasing Subsequence',
    problemUrl: 'https://leetcode.com/problems/longest-increasing-subsequence/',
    platform: 'LeetCode',
    problemIdentifier: 'leetcode:longest-increasing-subsequence',
    topic: 'Dynamic Programming',
    activityType: 'code_review',
    status: 'solved',
    assistance: 'independent',
    notes: 'Reviewed O(N log N) patience sorting method using binary search (std::lower_bound).',
    activeMinutes: 20,
    sessionDate: d5,
    timestamp: Date.now() - 86400000 * 5,
    createdAt: new Date(Date.now() - 86400000 * 5).toISOString(),
    updatedAt: new Date(Date.now() - 86400000 * 5).toISOString()
  }
];

export const DEMO_CONTESTS: Contest[] = [
  {
    id: 'demo_contest_1',
    userId: 'demo_user_101',
    name: 'Codeforces Round 1010 (Div. 2)',
    platform: 'Codeforces',
    division: 'Div. 2',
    url: 'https://codeforces.com/contests',
    startTime: new Date(Date.now() + 14 * 3600 * 1000).toISOString(),
    durationMinutes: 120,
    registrationStatus: 'registered',
    reminders: [1440, 60, 15],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'demo_contest_2',
    userId: 'demo_user_101',
    name: 'AtCoder Beginner Contest 398',
    platform: 'AtCoder',
    division: 'Beginner',
    url: 'https://atcoder.jp/contests',
    startTime: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
    durationMinutes: 100,
    registrationStatus: 'not_registered',
    reminders: [60],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'demo_contest_3',
    userId: 'demo_user_101',
    name: 'LeetCode Biweekly Contest 130',
    platform: 'LeetCode',
    division: 'Biweekly',
    url: 'https://leetcode.com/contest/',
    startTime: new Date(Date.now() - 36 * 3600 * 1000).toISOString(),
    durationMinutes: 90,
    registrationStatus: 'attended',
    reminders: [60],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
];

export const DEMO_FRIENDS_SUMMARIES: UserSummary[] = [
  {
    userId: 'friend_1',
    username: 'elena_v',
    displayName: 'Elena Voronova',
    avatarUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=120&auto=format&fit=crop&q=80',
    weeklyTarget: 5,
    level: 78,
    title: 'Skilled Solver',
    totalXp: 39500,
    monthlyXp: 2800,
    totalUniqueSolves: 245,
    ranks: {
      overall: 1,
      solving: 1,
      contest: 2,
      friends: 1
    },
    currentDailyStreak: 9,
    bestDailyStreak: 18,
    currentWeeklyStreak: 4,
    bestWeeklyStreak: 6,
    thisWeekMinutes: 185,
    thisWeekSolves: 8,
    thisWeekQualifyingDays: 5,
    thisMonthMinutes: 620,
    thisMonthQualifyingDays: 21,
    thisMonthSolves: 34,
    lastQualifyingDate: today,
    updatedAt: new Date().toISOString()
  },
  {
    userId: 'demo_user_101',
    username: 'cpmaster',
    displayName: 'Mohammad (You)',
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
    weeklyTarget: 5,
    level: 42,
    title: 'Solver',
    totalXp: 16850,
    monthlyXp: 1950,
    totalUniqueSolves: 128,
    ranks: {
      overall: 2,
      solving: 2,
      contest: 'Unranked',
      friends: 2
    },
    currentDailyStreak: 6,
    bestDailyStreak: 12,
    currentWeeklyStreak: 3,
    bestWeeklyStreak: 4,
    thisWeekMinutes: 125,
    thisWeekSolves: 6,
    thisWeekQualifyingDays: 4,
    thisMonthMinutes: 480,
    thisMonthQualifyingDays: 17,
    thisMonthSolves: 26,
    lastQualifyingDate: today,
    updatedAt: new Date().toISOString()
  },
  {
    userId: 'friend_2',
    username: 'rahul_codes',
    displayName: 'Rahul Sharma',
    avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80',
    weeklyTarget: 4,
    level: 35,
    title: 'Solver',
    totalXp: 12400,
    monthlyXp: 1450,
    totalUniqueSolves: 98,
    ranks: {
      overall: 3,
      solving: 3,
      contest: 4,
      friends: 3
    },
    currentDailyStreak: 4,
    bestDailyStreak: 14,
    currentWeeklyStreak: 3,
    bestWeeklyStreak: 5,
    thisWeekMinutes: 90,
    thisWeekSolves: 4,
    thisWeekQualifyingDays: 3,
    thisMonthMinutes: 390,
    thisMonthQualifyingDays: 14,
    thisMonthSolves: 19,
    lastQualifyingDate: today,
    updatedAt: new Date().toISOString()
  },
  {
    userId: 'friend_3',
    username: 'amina_k',
    displayName: 'Amina Khan',
    avatarUrl: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=120&auto=format&fit=crop&q=80',
    weeklyTarget: 4,
    level: 21,
    title: 'Apprentice',
    totalXp: 6800,
    monthlyXp: 980,
    totalUniqueSolves: 62,
    ranks: {
      overall: 4,
      solving: 4,
      contest: 'Unranked',
      friends: 4
    },
    currentDailyStreak: 2,
    bestDailyStreak: 10,
    currentWeeklyStreak: 2,
    bestWeeklyStreak: 3,
    thisWeekMinutes: 65,
    thisWeekSolves: 3,
    thisWeekQualifyingDays: 3,
    thisMonthMinutes: 310,
    thisMonthQualifyingDays: 12,
    thisMonthSolves: 15,
    lastQualifyingDate: today,
    updatedAt: new Date().toISOString()
  },
  {
    userId: 'friend_4',
    username: 'kenji_dp',
    displayName: 'Kenji Takahashi',
    avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=120&auto=format&fit=crop&q=80',
    weeklyTarget: 3,
    level: 8,
    title: 'Pupil Solver',
    totalXp: 2100,
    monthlyXp: 450,
    totalUniqueSolves: 24,
    ranks: {
      overall: 5,
      solving: 5,
      contest: 3,
      friends: 5
    },
    currentDailyStreak: 0,
    bestDailyStreak: 8,
    currentWeeklyStreak: 1,
    bestWeeklyStreak: 2,
    thisWeekMinutes: 40,
    thisWeekSolves: 2,
    thisWeekQualifyingDays: 1,
    thisMonthMinutes: 190,
    thisMonthQualifyingDays: 8,
    thisMonthSolves: 11,
    lastQualifyingDate: d3,
    updatedAt: new Date().toISOString()
  }
];

export const DEMO_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'demo_notif_1',
    userId: 'demo_user_101',
    title: 'Codeforces Round 1010 in 14 hours',
    body: 'Contest reminder: Codeforces Round 1010 (Div. 2) starts at 8:05 PM. Double check your setup!',
    type: 'contest_reminder',
    read: false,
    link: '/contests',
    createdAt: new Date(Date.now() - 3600000 * 2).toISOString()
  },
  {
    id: 'demo_notif_2',
    userId: 'demo_user_101',
    title: 'Daily Practice Qualified!',
    body: 'Great job! You logged 15 active minutes today. Your 6-day streak is secure.',
    type: 'daily_reminder',
    read: true,
    link: '/practice',
    createdAt: new Date(Date.now() - 3600000 * 8).toISOString()
  }
];
