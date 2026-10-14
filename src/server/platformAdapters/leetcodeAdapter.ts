import { PlatformAdapter, PlatformSyncResult, StandardSubmission } from './types';

export const leetcodeAdapter: PlatformAdapter = {
  platformId: 'leetcode',

  async validateHandle(handle: string) {
    const clean = handle.trim();
    if (!clean) return { exists: false, error: 'Empty handle.' };

    const query = `
      query userPublicProfile($username: String!) {
        matchedUser(username: $username) {
          username
          profile {
            ranking
            userAvatar
            realName
          }
          submitStats: submitStatsGlobal {
            acSubmissionNum {
              difficulty
              count
            }
          }
        }
        userContestRanking(username: $username) {
          rating
          globalRanking
        }
      }
    `;

    try {
      const res = await fetch('https://leetcode.com/graphql', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        },
        body: JSON.stringify({ query, variables: { username: clean } })
      });

      if (!res.ok) {
        return { exists: false, error: `LeetCode responded with HTTP ${res.status}` };
      }

      const json = await res.json();
      const user = json.data?.matchedUser;

      if (!user) {
        return { exists: false, error: 'LeetCode user not found.' };
      }

      const contest = json.data?.userContestRanking;
      const totalSolved = user.submitStats?.acSubmissionNum?.find((x: any) => x.difficulty === 'All')?.count || 0;

      return {
        exists: true,
        profileUrl: `https://leetcode.com/${user.username}/`,
        userInfo: {
          handle: user.username,
          rating: contest?.rating ? Math.round(contest.rating) : undefined,
          rank: contest?.globalRanking ? `#${contest.globalRanking}` : (user.profile?.ranking ? `#${user.profile.ranking}` : undefined),
          avatar: user.profile?.userAvatar,
          solvedCount: totalSolved,
          exists: true
        }
      };
    } catch (err: any) {
      return { exists: false, error: `Could not connect to LeetCode: ${err.message}` };
    }
  },

  async fetchUserData(handle: string): Promise<PlatformSyncResult> {
    const clean = handle.trim();
    const validation = await this.validateHandle(clean);

    if (!validation.exists) {
      return {
        success: false,
        platformId: 'leetcode',
        handle,
        submissions: [],
        historyCoverage: 'Recent submissions & profile metrics (LeetCode Public GraphQL)',
        error: validation.error || 'LeetCode profile not found.'
      };
    }

    // Fetch recent submissions
    const recentQuery = `
      query recentAcSubmissions($username: String!) {
        recentSubmissionList(username: $username) {
          title
          titleSlug
          timestamp
          statusDisplay
          lang
        }
      }
    `;

    const submissions: StandardSubmission[] = [];

    try {
      const res = await fetch('https://leetcode.com/graphql', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        },
        body: JSON.stringify({ query: recentQuery, variables: { username: clean } })
      });

      if (!res.ok) {
        return {
          success: false,
          platformId: 'leetcode',
          handle: validation.userInfo?.handle || clean,
          userInfo: validation.userInfo,
          submissions: [],
          historyCoverage: 'Recent submissions via LeetCode public GraphQL (unsupported endpoint)',
          error: `LeetCode GraphQL error HTTP ${res.status}`
        };
      }

      const json = await res.json();
      const list = json.data?.recentSubmissionList || [];

      list.forEach((sub: any, idx: number) => {
        const isAc = sub.statusDisplay === 'Accepted';
        const slug = sub.titleSlug || sub.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const epochSec = Number(sub.timestamp);
        const timestampMs = epochSec > 0 ? epochSec * 1000 : undefined;

        submissions.push({
          submissionId: `lc_${slug}_${sub.timestamp || idx}`,
          canonicalProblemId: `leetcode:${slug}`,
          problemTitle: sub.title || slug,
          problemUrl: `https://leetcode.com/problems/${slug}/`,
          platformId: 'leetcode',
          verdict: isAc ? 'OK' : 'FAILED',
          solvedTimestamp: timestampMs
        });
      });
    } catch (err: any) {
      console.warn("Could not fetch LeetCode recent submissions:", err);
      return {
        success: false,
        platformId: 'leetcode',
        handle: validation.userInfo?.handle || clean,
        userInfo: validation.userInfo,
        submissions: [],
        historyCoverage: 'Recent submissions via LeetCode public GraphQL (unsupported endpoint)',
        error: `Failed to fetch LeetCode submissions: ${err.message}`
      };
    }

    return {
      success: true,
      platformId: 'leetcode',
      handle: validation.userInfo?.handle || clean,
      userInfo: validation.userInfo,
      submissions,
      historyCoverage: 'Recent accepted submissions & question statistics (LeetCode public GraphQL query. Note: Full historical submission archives are not provided without private session credentials).'
    };
  }
};
