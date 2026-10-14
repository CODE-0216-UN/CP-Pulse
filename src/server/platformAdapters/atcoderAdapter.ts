import { PlatformAdapter, PlatformSyncResult, StandardSubmission } from './types';

export const atcoderAdapter: PlatformAdapter = {
  platformId: 'atcoder',

  async validateHandle(handle: string) {
    const clean = handle.trim();
    if (!clean) return { exists: false, error: 'Empty handle.' };

    try {
      // 1. Kenkoooo API returns an array of submissions for user
      const res = await fetch(`https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions?user=${encodeURIComponent(clean)}&from_second=0`);
      if (res.ok) {
        const submissions = await res.json();
        if (Array.isArray(submissions) && submissions.length > 0) {
          const uniqueAcProblems = new Set(
            submissions.filter((s: any) => s.result === 'AC').map((s: any) => s.problem_id)
          );

          return {
            exists: true,
            profileUrl: `https://atcoder.jp/users/${clean}`,
            userInfo: {
              handle: clean,
              solvedCount: uniqueAcProblems.size,
              exists: true
            }
          };
        }
      }

      // 2. If no submissions in Kenkoooo archive, verify profile on atcoder.jp directly (do not assume existence!)
      const profileCheck = await fetch(`https://atcoder.jp/users/${encodeURIComponent(clean)}`, {
        method: 'GET',
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
      });

      if (profileCheck.status === 404) {
        return { exists: false, error: `AtCoder user "${clean}" does not exist.` };
      }

      if (profileCheck.ok) {
        return {
          exists: true,
          profileUrl: `https://atcoder.jp/users/${clean}`,
          userInfo: {
            handle: clean,
            solvedCount: 0,
            exists: true
          }
        };
      }

      return { exists: false, error: `Could not verify AtCoder handle (HTTP ${profileCheck.status}).` };
    } catch (err: any) {
      return { exists: false, error: `Could not reach AtCoder API/site: ${err.message}` };
    }
  },

  async fetchUserData(handle: string): Promise<PlatformSyncResult> {
    const clean = handle.trim();
    const validation = await this.validateHandle(clean);
    if (!validation.exists) {
      return {
        success: false,
        platformId: 'atcoder',
        handle: clean,
        submissions: [],
        historyCoverage: 'AtCoder Problems community archive (Kenkoooo API)',
        error: validation.error || `AtCoder user "${clean}" not found.`
      };
    }

    try {
      const allSubmissions: StandardSubmission[] = [];
      const seenSubIds = new Set<string>();
      let fromSecond = 0;
      let hasMore = true;
      let pageCount = 0;
      const maxPages = 10; // 500 per page = up to 5000 submissions
      let isCompleteHistory = true;

      while (hasMore && pageCount < maxPages) {
        pageCount++;
        const res = await fetch(`https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions?user=${encodeURIComponent(clean)}&from_second=${fromSecond}`);
        if (!res.ok) {
          if (pageCount === 1) {
            return {
              success: false,
              platformId: 'atcoder',
              handle: clean,
              submissions: [],
              historyCoverage: 'AtCoder Problems community archive (Kenkoooo API)',
              error: `Kenkoooo API error (HTTP ${res.status})`
            };
          }
          isCompleteHistory = false;
          break;
        }

        const rawList = await res.json();
        if (!Array.isArray(rawList) || rawList.length === 0) {
          break;
        }

        let maxEpochInPage = fromSecond;
        for (const s of rawList) {
          const subId = `ac_${s.id}`;
          if (!seenSubIds.has(subId)) {
            seenSubIds.add(subId);
            const probId = String(s.problem_id || '').toLowerCase();
            const contestId = s.contest_id || '';
            const epochSec = Number(s.epoch_second);
            if (epochSec > maxEpochInPage) {
              maxEpochInPage = epochSec;
            }

            allSubmissions.push({
              submissionId: subId,
              canonicalProblemId: `atcoder:${probId}`,
              problemTitle: `${contestId.toUpperCase()} ${probId}`,
              problemUrl: contestId ? `https://atcoder.jp/contests/${contestId}/tasks/${s.problem_id}` : undefined,
              platformId: 'atcoder',
              verdict: s.result === 'AC' ? 'OK' : 'FAILED',
              solvedTimestamp: epochSec > 0 ? epochSec * 1000 : undefined,
              rating: s.point ? Math.round(s.point) : undefined
            });
          }
        }

        if (rawList.length < 500) {
          hasMore = false;
        } else {
          fromSecond = maxEpochInPage + 1;
        }
      }

      if (hasMore && pageCount >= maxPages) {
        isCompleteHistory = false;
      }

      const uniqueAcProblems = new Set(
        allSubmissions.filter((s) => s.verdict === 'OK').map((s) => s.canonicalProblemId)
      );

      return {
        success: true,
        platformId: 'atcoder',
        handle: clean,
        userInfo: {
          handle: clean,
          solvedCount: uniqueAcProblems.size,
          exists: true
        },
        submissions: allSubmissions,
        historyCoverage: isCompleteHistory
          ? 'Full submission history via Kenkoooo / AtCoder Problems API (Unofficial community proxy)'
          : `Partial history (${allSubmissions.length} submissions loaded, paginated up to limit)`
      };
    } catch (err: any) {
      return {
        success: false,
        platformId: 'atcoder',
        handle: clean,
        submissions: [],
        historyCoverage: 'AtCoder Problems community archive (Kenkoooo API)',
        error: `Failed to fetch AtCoder data: ${err.message}`
      };
    }
  }
};
