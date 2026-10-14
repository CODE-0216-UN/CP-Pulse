export type ActivityType = 'problem_solving' | 'code_review' | 'concept_study';
export type ProblemStatus = 'tried' | 'solved' | 'need_help';
export type AssistanceLevel = 'independent' | 'hint_used' | 'solution_studied';
export type ContestRegistrationStatus = 'not_registered' | 'registered' | 'attended';
export type FriendRequestStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';
export type NotificationType = 'daily_reminder' | 'contest_reminder' | 'weekly_goal' | 'friend_request' | 'system';
export type VerificationStatus = 'self_reported' | 'profile_validated' | 'ownership_verified';

export interface CodeforcesOwnershipChallenge {
  token: string;
  expectedField: 'firstName' | 'organization';
  expiresAt: number; // epoch ms
  attempts: number;
  maxAttempts: number;
  createdAt: number;
}

export type XpEventType =
  | 'verified_solve'
  | 'self_reported_solve'
  | 'practice_habit_day'
  | 'verified_contest_participation'
  | 'solve_reversal'
  | 'handle_removal_reversal'
  | 'canonical_merge_reversal';

export interface XpLedgerEntry {
  id: string; // Deterministic event ID, e.g. `${userId}_solve_${canonicalProblemId}`
  userId: string;
  eventType: XpEventType;
  canonicalSourceId: string; // e.g. "codeforces:1899A", "day:2026-10-01", "contest:1899"
  provenance: 'codeforces_verified' | 'leetcode_verified' | 'atcoder_verified' | 'self_reported' | 'practice_streak' | 'system_adjustment';
  activityTimestamp: number; // epoch ms when the activity occurred
  awardedAt: number; // epoch ms when XP was awarded
  xpAmount: number;
  verificationState: 'verified' | 'unverified';
  status: 'active' | 'superseded' | 'reversed';
  metadata?: Record<string, any>;
  supersededBy?: string;
  reversalReason?: string;
}

export interface LinkedAccount {
  platformId: string;
  handle: string;
  profileUrl?: string;
  verificationStatus: VerificationStatus;
  lastValidatedAt?: string;
  lastSyncedAt?: string;
  lastSyncAttemptAt?: string;
  syncStatus?: 'idle' | 'syncing' | 'success' | 'error' | 'manual_only';
  syncError?: string;
  solvesCount?: number;
  rating?: number;
  rank?: string;
  historyCoverage?: string;
  isCompleteHistory?: boolean;
  completenessState?: 'complete' | 'partial_truncated' | 'empty' | 'importing';
  submissionsFetched?: number;
  oldestSubmissionTimestamp?: number;
  newestSubmissionTimestamp?: number;
  nextCursor?: number;
  truncationReason?: string;
  historyCoverageLabel?: string;
}

export interface SolvedProblemRecord {
  id: string; // `${userId}_${canonicalProblemId}`
  userId: string;
  canonicalProblemId: string; // e.g. "codeforces:2207A"
  platformId: string;
  originPlatformId?: string;
  originProblemId?: string;
  problemTitle: string;
  problemUrl?: string;
  rating?: number;
  tags?: string[];
  firstSolvedAt: string; // ISO 8601
  firstSolvedTimestamp: number; // epoch ms
  source: 'manual' | 'imported' | 'merged';
  verified?: boolean;
  manualPracticeLogId?: string;
  manualPracticeLogIds?: string[];
  manualNotes?: string;
  manualActiveMinutes?: number;
  manualSessionDate?: string;
  importedSubmissionIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SolvesDashboardStats {
  totalUniqueSolves: number;
  platformBreakdown: Record<string, number>;
  sourceBreakdown: {
    imported: number;
    manual: number;
    merged: number;
  };
  solvesInSelectedRange: number;
  currentSolveStreak: number;
  bestSolveStreak: number;
  solveCountsByDate?: Record<string, number>;
  allSolvesCount?: number;
  totalMatchingSolves?: number;
  page?: number;
  pageSize?: number;
  totalPages?: number;
  recentSolves: SolvedProblemRecord[];
}

export interface UserProfile {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  university?: string;
  department?: string;
  bio?: string;
  codeforcesHandle?: string;
  cfValidated?: boolean;
  cfValidatedAt?: string;
  totalUniqueSolves?: number;
  level?: number;
  title?: string;
  totalXp?: number;
  xpBreakdown?: {
    solvesXp: number;
    practiceHabitXp: number;
    contestXp: number;
  };
  ranks?: {
    overall?: number | string;
    solving?: number | string;
    solvingMonthly?: number | string;
    contest?: number | string;
    friends?: number | string;
  };
  linkedAccounts?: Record<string, LinkedAccount>;
  linkedAccountsVisibility?: 'public' | 'friends' | 'private';
  profileVisibility?: 'public' | 'friends' | 'private';
  universityVisibility?: 'public' | 'friends' | 'private';
  activityVisibility?: 'public' | 'friends' | 'private';
  allowComparison?: boolean;
  timezone: string;
  weeklyTarget: number; // 1 to 7
  targetEffectiveDate?: string; // Week start ISO date
  historicalTargets?: Record<string, number>; // e.g. { "2026-09-21": 4, "2026-09-28": 5 }
  nextWeekTarget?: number;
  preferredReminderTime: string; // e.g. "20:00"
  enableDailyReminder: boolean;
  enableContestReminder: boolean;
  enableWeeklyGoalReminder: boolean;
  contestLeadTimes: number[]; // e.g. [1440, 60, 15] in minutes
  privacySettings: {
    shareProgressWithFriends: boolean;
    shareProblemTitles: boolean;
    allowFriendRequests: boolean;
  };
  sessionsRevokedAt?: number;
  createdAt: string;
  updatedAt: string;
}

export interface PracticeLog {
  id: string;
  userId: string;
  problemTitle: string;
  problemUrl?: string;
  platform: string;
  problemIdentifier: string; // Normalized ID (e.g. "cf:1899a", "lc:two-sum")
  topic?: string;
  activityType: ActivityType;
  status: ProblemStatus;
  assistance: AssistanceLevel;
  notes?: string;
  activeMinutes: number;
  sessionDate: string; // YYYY-MM-DD in user's timezone
  timestamp: number; // epoch ms
  createdAt: string;
  updatedAt: string;
}

export interface Contest {
  id: string;
  userId: string;
  name: string;
  platform: string;
  division?: string;
  url: string;
  startTime: string; // ISO 8601 string
  durationMinutes: number;
  registrationStatus: ContestRegistrationStatus;
  reminders: number[]; // lead times in minutes
  isPublicDiscovered?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FriendRequest {
  id: string;
  fromUserId: string;
  fromUsername: string;
  fromDisplayName: string;
  fromAvatarUrl: string;
  toUserId: string;
  toUsername: string;
  status: FriendRequestStatus;
  createdAt: string;
}

export interface Friendship {
  id: string;
  users: string[]; // [user1, user2]
  user1: string;
  user2: string;
  createdAt: string;
}

export interface BlockedUser {
  id: string;
  blockerId: string;
  blockedUserId: string;
  blockedUsername: string;
  createdAt: string;
}

export interface UserSummary {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  weeklyTarget: number;
  currentDailyStreak: number;
  bestDailyStreak: number;
  currentWeeklyStreak: number;
  bestWeeklyStreak: number;
  thisWeekMinutes: number;
  thisWeekSolves: number;
  thisWeekQualifyingDays: number;
  thisMonthMinutes: number;
  thisMonthQualifyingDays: number;
  thisMonthSolves: number;
  totalUniqueSolves?: number;
  level?: number;
  title?: string;
  totalXp?: number;
  monthlyXp?: number;
  xpBreakdown?: {
    solvesXp: number;
    practiceHabitXp: number;
    contestXp: number;
  };
  ranks?: {
    overall?: number | string;
    solving?: number | string;
    solvingMonthly?: number | string;
    contest?: number | string;
    friends?: number | string;
  };
  lastQualifyingDate?: string;
  privacySettings?: {
    shareProgressWithFriends: boolean;
    shareProblemTitles: boolean;
  };
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  body: string;
  type: NotificationType;
  read: boolean;
  link?: string;
  createdAt: string;
}

export interface StreakStats {
  currentDailyStreak: number;
  bestDailyStreak: number;
  currentWeeklyStreak: number;
  bestWeeklyStreak: number;
  qualifyingDaysThisWeek: number;
  weeklyTarget: number;
  isTodayQualifying: number; // 0 or 1
  todayMinutes: number;
  todayLogsCount: number;
  thisWeekMinutes: number;
  thisWeekSolves: number;
  thisMonthMinutes: number;
  thisMonthQualifyingDays: number;
  thisMonthSolves: number;
  lastQualifyingDate: string | null;
  daysSinceLastPractice: number;
  qualifyingDatesSet: Set<string>;
}

export interface TimerState {
  startedAt: number | null; // epoch timestamp
  pausedAt: number | null;
  accumulatedSeconds: number;
  targetSeconds: number;
  isRunning: boolean;
  presetMinutes: number;
  sessionUserId?: string; // Account-scoped timer
  uncertainElapsedWarning?: boolean;
}

export interface LeaderboardUser {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  score: number;
  rank: number;
  qualifyingDays: number;
  solvedCount: number;
  weeklyTarget: number;
  currentDailyStreak: number;
  currentWeeklyStreak: number;
  isCurrentUser: boolean;
  level?: number;
  title?: string;
  totalXp?: number;
}

export interface WeeklyReviewStats {
  weekMonday: string;
  weekSunday: string;
  qualifyingDays: number;
  targetDays: number;
  totalMinutes: number;
  uniqueSolves: number;
  needHelpTopics: { topic: string; count: number }[];
  metTarget: boolean;
}

export interface CodeforcesUserInfo {
  handle: string;
  rating?: number;
  maxRating?: number;
  rank?: string;
  maxRank?: string;
  avatar?: string;
  titlePhoto?: string;
  firstName?: string;
  lastName?: string;
  organization?: string;
  city?: string;
  country?: string;
  contribution?: number;
}

export interface CodeforcesRatingChange {
  contestId: number;
  contestName: string;
  handle: string;
  rank: number;
  ratingUpdateTimeSeconds: number;
  oldRating: number;
  newRating: number;
}

export interface CodeforcesProblem {
  contestId?: number;
  problemsetName?: string;
  index: string;
  name: string;
  type?: string;
  points?: number;
  rating?: number;
  tags: string[];
}

export interface CodeforcesSubmission {
  id: number;
  contestId?: number;
  creationTimeSeconds: number;
  relativeTimeSeconds?: number;
  problem: CodeforcesProblem;
  programmingLanguage: string;
  verdict?: string; // "OK", "WRONG_ANSWER", "TIME_LIMIT_EXCEEDED", etc.
  testset?: string;
  passedTestCount: number;
  timeConsumedMillis: number;
  memoryConsumedBytes: number;
}

export interface CodeforcesStats {
  handle: string;
  userInfo: CodeforcesUserInfo | null;
  ratingHistory: CodeforcesRatingChange[];
  uniqueAcceptedProblemsCount: number;
  uniqueAcceptedLast30Days: number;
  uniqueAcceptedLast365Days: number;
  totalSubmissionsCount: number;
  verdictBreakdown: Record<string, number>;
  lastSyncedAt: string;
  submissionsLoadedCount: number;
  isOwnershipVerified: boolean;
  submissionsFetched?: number;
  submissionsRetained?: number;
  oldestSubmissionTimestamp?: number;
  newestSubmissionTimestamp?: number;
  pageLimitReached?: boolean;
  nextCursor?: number;
  truncationReason?: string;
  completenessState?: 'complete' | 'partial_truncated' | 'empty';
}

export interface UserPublicProfile {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  bio?: string;
  university?: string;
  department?: string;
  codeforcesHandle?: string;
  profileVisibility: 'public' | 'friends' | 'private';
  universityVisibility: 'public' | 'friends' | 'private';
  activityVisibility: 'public' | 'friends' | 'private';
  linkedAccountsVisibility?: 'public' | 'friends' | 'private';
  linkedAccounts?: Record<string, LinkedAccount>;
  canViewLinkedAccounts?: boolean;
  totalUniqueSolves?: number;
  platformSolves?: Record<string, number>;
  allowComparison: boolean;
  isFriend: boolean;
  isSelf: boolean;
  canViewUniversity: boolean;
  canViewActivity: boolean;
  currentDailyStreak?: number;
  bestDailyStreak?: number;
  currentWeeklyStreak?: number;
  bestWeeklyStreak?: number;
  weeklyTarget?: number;
  thisWeekMinutes?: number;
  thisWeekSolves?: number;
  thisMonthMinutes?: number;
  thisMonthSolves?: number;
  thisMonthQualifyingDays?: number;
  codeforcesStats?: CodeforcesStats | null;
  level?: number;
  title?: string;
  totalXp?: number;
  xpBreakdown?: {
    solvesXp: number;
    practiceHabitXp: number;
    contestXp: number;
  };
  ranks?: {
    overall?: number | string;
    solving?: number | string;
    solvingMonthly?: number | string;
    contest?: number | string;
    friends?: number | string;
  };
}

export interface UserComparisonData {
  user1: {
    profile: UserPublicProfile;
    codeforcesStats: CodeforcesStats | null;
    submissions: CodeforcesSubmission[];
    solvedProblemsMap: Record<string, { title: string; rating?: number; contestId?: number; index?: string }>;
  };
  user2: {
    profile: UserPublicProfile;
    codeforcesStats: CodeforcesStats | null;
    submissions: CodeforcesSubmission[];
    solvedProblemsMap: Record<string, { title: string; rating?: number; contestId?: number; index?: string }>;
  };
  commonSolvedProblems: {
    canonicalId: string;
    title: string;
    rating?: number;
    contestId?: number;
    index?: string;
  }[];
  user1OnlyProblems: {
    canonicalId: string;
    title: string;
    rating?: number;
    contestId?: number;
    index?: string;
  }[];
  user2OnlyProblems: {
    canonicalId: string;
    title: string;
    rating?: number;
    contestId?: number;
    index?: string;
  }[];
  difficultyDistribution: {
    bracket: string;
    minRating: number;
    maxRating: number;
    user1Count: number;
    user2Count: number;
  }[];
  startDate?: string;
  endDate?: string;
}

