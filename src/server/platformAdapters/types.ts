export interface StandardSubmission {
  submissionId: string;
  canonicalProblemId: string; // e.g. "codeforces:2207A", "leetcode:two-sum", "atcoder:abc330_e"
  problemTitle: string;
  problemUrl?: string;
  platformId: string;
  originPlatformId?: string;
  originProblemId?: string;
  verdict: 'OK' | 'FAILED'; // OK indicates Accepted
  solvedTimestamp?: number; // epoch ms of submission, or undefined if unknown
  rating?: number;
  tags?: string[];
}

export interface PlatformUserInfo {
  handle: string;
  rating?: number;
  maxRating?: number;
  rank?: string;
  avatar?: string;
  solvedCount?: number;
  exists: boolean;
}

export interface PlatformSyncResult {
  success: boolean;
  platformId: string;
  handle: string;
  userInfo?: PlatformUserInfo;
  submissions: StandardSubmission[];
  historyCoverage: string;
  isCompleteHistory?: boolean;
  completenessState?: 'complete' | 'partial_truncated' | 'empty' | 'importing';
  submissionsFetched?: number;
  oldestSubmissionTimestamp?: number;
  newestSubmissionTimestamp?: number;
  nextCursor?: number;
  truncationReason?: string;
  historyCoverageLabel?: string;
  error?: string;
}

export interface PlatformAdapter {
  platformId: string;
  validateHandle(handle: string): Promise<{ exists: boolean; profileUrl?: string; userInfo?: PlatformUserInfo; error?: string }>;
  fetchUserData(handle: string): Promise<PlatformSyncResult>;
}
