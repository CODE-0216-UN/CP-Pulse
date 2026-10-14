import { PlatformAdapter, PlatformSyncResult } from './types';
import { fetchCodeforcesUserData, validateCodeforcesHandle } from '../codeforcesService';

export const codeforcesAdapter: PlatformAdapter = {
  platformId: 'codeforces',

  async validateHandle(handle: string) {
    const clean = handle.trim();
    if (!clean) return { exists: false, error: 'Empty handle.' };

    try {
      const u = await validateCodeforcesHandle(clean);
      return {
        exists: true,
        profileUrl: `https://codeforces.com/profile/${u.handle}`,
        userInfo: {
          handle: u.handle,
          rating: u.rating,
          maxRating: u.maxRating,
          rank: u.rank,
          avatar: u.titlePhoto || u.avatar,
          exists: true
        }
      };
    } catch (err: any) {
      return { exists: false, error: `Could not reach Codeforces API: ${err.message}` };
    }
  },

  async fetchUserData(handle: string): Promise<PlatformSyncResult> {
    try {
      const cfData = await fetchCodeforcesUserData(handle);

      const submissions = (cfData.submissions || []).map((s) => {
      const contestId = s.problem?.contestId || s.contestId || 0;
      const index = (s.problem?.index || '').toUpperCase();
      const canonicalId = `codeforces:${contestId}${index}`;

      return {
        submissionId: `cf_${s.id}`,
        canonicalProblemId: canonicalId,
        problemTitle: s.problem?.name ? `${contestId}${index}. ${s.problem.name}` : `CF ${contestId}${index}`,
        problemUrl: contestId ? `https://codeforces.com/problemset/problem/${contestId}/${index}` : undefined,
        platformId: 'codeforces',
        verdict: (s.verdict === 'OK' ? 'OK' : 'FAILED') as 'OK' | 'FAILED',
        solvedTimestamp: (s.creationTimeSeconds || 0) * 1000,
        rating: s.problem?.rating,
        tags: s.problem?.tags
      };
    });

    return {
      success: true,
      platformId: 'codeforces',
      handle: cfData.stats?.handle || handle,
      userInfo: {
        handle: cfData.stats?.handle || handle,
        rating: cfData.stats?.userInfo?.rating,
        maxRating: cfData.stats?.userInfo?.maxRating,
        rank: cfData.stats?.userInfo?.rank,
        avatar: cfData.stats?.userInfo?.titlePhoto || cfData.stats?.userInfo?.avatar,
        solvedCount: cfData.stats?.uniqueAcceptedProblemsCount,
        exists: true
      },
      submissions,
      historyCoverage: cfData.historyCoverage || 'Complete official history (Codeforces REST API)',
      isCompleteHistory: cfData.isCompleteHistory,
      completenessState: cfData.stats?.completenessState || (cfData.isCompleteHistory ? 'complete' : 'partial_truncated'),
      submissionsFetched: cfData.stats?.submissionsFetched || cfData.submissions.length,
      oldestSubmissionTimestamp: cfData.stats?.oldestSubmissionTimestamp,
      newestSubmissionTimestamp: cfData.stats?.newestSubmissionTimestamp,
      nextCursor: (cfData.stats as any)?.nextCursor,
      truncationReason: cfData.stats?.truncationReason,
      historyCoverageLabel: (cfData.stats as any)?.historyCoverageLabel || cfData.historyCoverage
    };
    } catch (err: any) {
      return {
        success: false,
        platformId: 'codeforces',
        handle,
        submissions: [],
        historyCoverage: 'Codeforces REST API',
        error: err.message || 'Failed to fetch data from Codeforces API.'
      };
    }
  }
};
