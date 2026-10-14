/**
 * Canonical Problem Key Engine for CP Pulse.
 * 
 * Provides ONE unified canonical problem identifier format across:
 * - URL detection
 * - Platform adapters (Codeforces, LeetCode, AtCoder, etc.)
 * - Manual practice logs
 * - Background & live sync
 * - Head-to-head comparison
 * - Solving leaderboards
 */

import { PLATFORMS_MAP, normalizePlatform } from './platformRegistry';

export interface CanonicalProblemInfo {
  canonicalProblemId: string;
  platformId: string;
  platformName: string;
  problemIdentifier: string;
  originPlatformId?: string;
  originProblemId?: string;
  displayTitle?: string;
  problemUrl?: string;
}

/**
 * Normalizes Codeforces problem identifier to: codeforces:{contestId}{Index}
 * e.g. "1899A", "codeforces:1899a", "codeforces:CODEFORCES:1899A", "cf_1899A", "https://codeforces.com/contest/1899/problem/A"
 * Index is ALWAYS uppercase.
 */
export function normalizeCodeforcesProblemId(rawId: string): string {
  if (!rawId) return 'codeforces:UNKNOWN';
  let cleaned = rawId.trim();

  // If a full or partial URL is passed
  const urlMatch = cleaned.match(/(?:contest|problemset\/problem)\/(\d+)\/(?:problem\/)?([A-Za-z0-9]+)/i);
  if (urlMatch) {
    return `codeforces:${urlMatch[1]}${urlMatch[2].toUpperCase()}`;
  }

  // Strip all redundant prefixes repeatedly: e.g. "codeforces:", "codeforces_", "cf:", "cf_", "CODEFORCES:"
  while (/^(?:codeforces|cf)[_:\-\s]+/i.test(cleaned)) {
    cleaned = cleaned.replace(/^(?:codeforces|cf)[_:\-\s]+/i, '').trim();
  }

  // Match contest digits and index letters/numbers: e.g. "1899A", "1899_A", "1899/A", "1899-A", "1899 A"
  const match = cleaned.match(/^(\d+)[_/ \-]?([A-Za-z0-9]+)$/);
  if (match) {
    const contestId = match[1];
    const index = match[2].toUpperCase();
    return `codeforces:${contestId}${index}`;
  }

  // Gym or other alphanumeric format without redundant prefix
  return `codeforces:${cleaned.toUpperCase()}`;
}

/**
 * Main canonical problem key generator.
 * Produces deterministic, exact string equality across all ingest sources.
 */
export function getCanonicalProblemKey(
  platformId: string,
  rawId: string,
  problemUrl?: string,
  originPlatformId?: string,
  originProblemId?: string
): CanonicalProblemInfo {
  const normPlatform = normalizePlatform(platformId);
  const cleanRawId = (rawId || '').trim();

  // 1. If explicit origin from VJudge is provided: e.g. originPlatform="CodeForces", originProblem="1899A"
  if (originPlatformId && originProblemId) {
    const normOrigin = normalizePlatform(originPlatformId);
    if (normOrigin.id === 'codeforces') {
      const canonicalId = normalizeCodeforcesProblemId(originProblemId);
      return {
        canonicalProblemId: canonicalId,
        platformId: 'vjudge',
        platformName: 'VJudge',
        problemIdentifier: originProblemId,
        originPlatformId: 'codeforces',
        originProblemId: originProblemId,
        displayTitle: `Codeforces ${originProblemId}`
      };
    } else if (normOrigin.id !== 'custom') {
      const canonicalId = `${normOrigin.id}:${originProblemId.toLowerCase().trim()}`;
      return {
        canonicalProblemId: canonicalId,
        platformId: 'vjudge',
        platformName: 'VJudge',
        problemIdentifier: originProblemId,
        originPlatformId: normOrigin.id,
        originProblemId: originProblemId,
        displayTitle: `${normOrigin.name} ${originProblemId}`
      };
    }
  }

  // 2. If problem URL is provided, extract using URL patterns
  if (problemUrl && typeof problemUrl === 'string') {
    const trimmedUrl = problemUrl.trim();

    // VJudge URL: e.g. vjudge.net/problem/CodeForces-1899A or AtCoder-abc330_e
    const vjMatch = trimmedUrl.match(/vjudge\.net\/problem\/([A-Za-z0-9_-]+)/i);
    if (vjMatch) {
      const vjRaw = vjMatch[1];
      const hyphenIdx = vjRaw.indexOf('-');
      if (hyphenIdx > 0) {
        const originJudgeStr = vjRaw.substring(0, hyphenIdx);
        const originProbId = vjRaw.substring(hyphenIdx + 1);
        const normOrigin = normalizePlatform(originJudgeStr);
        if (normOrigin.id === 'codeforces') {
          return {
            canonicalProblemId: normalizeCodeforcesProblemId(originProbId),
            platformId: 'vjudge',
            platformName: 'VJudge',
            problemIdentifier: originProbId,
            originPlatformId: 'codeforces',
            originProblemId: originProbId,
            displayTitle: `Codeforces ${originProbId}`,
            problemUrl: trimmedUrl
          };
        } else if (normOrigin.id !== 'custom') {
          return {
            canonicalProblemId: `${normOrigin.id}:${originProbId.toLowerCase().trim()}`,
            platformId: 'vjudge',
            platformName: 'VJudge',
            problemIdentifier: originProbId,
            originPlatformId: normOrigin.id,
            originProblemId: originProbId,
            displayTitle: `${normOrigin.name} ${originProbId}`,
            problemUrl: trimmedUrl
          };
        }
      }
      return {
        canonicalProblemId: `vjudge:${vjRaw.toLowerCase()}`,
        platformId: 'vjudge',
        platformName: 'VJudge',
        problemIdentifier: vjRaw,
        displayTitle: `VJudge ${vjRaw}`,
        problemUrl: trimmedUrl
      };
    }

    // Codeforces URL: contest or problemset
    const cfMatch = trimmedUrl.match(/codeforces\.com\/(?:contest|problemset\/problem)\/(\d+)\/(?:problem\/)?([A-Za-z0-9]+)/i);
    if (cfMatch) {
      const contestId = cfMatch[1];
      const index = cfMatch[2].toUpperCase();
      return {
        canonicalProblemId: `codeforces:${contestId}${index}`,
        platformId: 'codeforces',
        platformName: 'Codeforces',
        problemIdentifier: `${contestId}${index}`,
        displayTitle: `CF ${contestId}${index}`,
        problemUrl: trimmedUrl
      };
    }

    // LeetCode URL: leetcode.com/problems/two-sum/
    const lcMatch = trimmedUrl.match(/leetcode\.com\/problems\/([a-z0-9-]+)/i);
    if (lcMatch) {
      const slug = lcMatch[1].toLowerCase().trim();
      return {
        canonicalProblemId: `leetcode:${slug}`,
        platformId: 'leetcode',
        platformName: 'LeetCode',
        problemIdentifier: slug,
        displayTitle: slug.split('-').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(' '),
        problemUrl: trimmedUrl
      };
    }

    // AtCoder URL: atcoder.jp/contests/abc330/tasks/abc330_e
    const acMatch = trimmedUrl.match(/atcoder\.jp\/contests\/[a-z0-9_-]+\/tasks\/([a-z0-9_-]+)/i);
    if (acMatch) {
      const task = acMatch[1].toLowerCase().trim();
      return {
        canonicalProblemId: `atcoder:${task}`,
        platformId: 'atcoder',
        platformName: 'AtCoder',
        problemIdentifier: task,
        displayTitle: task.toUpperCase(),
        problemUrl: trimmedUrl
      };
    }

    // CSES URL: cses.fi/problemset/task/1068
    const csesMatch = trimmedUrl.match(/cses\.fi\/problemset\/task\/(\d+)/i);
    if (csesMatch) {
      const taskId = csesMatch[1].trim();
      return {
        canonicalProblemId: `cses:${taskId}`,
        platformId: 'cses',
        platformName: 'CSES',
        problemIdentifier: taskId,
        displayTitle: `CSES ${taskId}`,
        problemUrl: trimmedUrl
      };
    }
  }

  // 3. Direct platform raw ID handling
  if (normPlatform.id === 'codeforces') {
    return {
      canonicalProblemId: normalizeCodeforcesProblemId(cleanRawId),
      platformId: 'codeforces',
      platformName: 'Codeforces',
      problemIdentifier: cleanRawId,
      displayTitle: `Codeforces ${cleanRawId}`,
      problemUrl
    };
  }

  if (normPlatform.id === 'leetcode') {
    const slug = cleanRawId.toLowerCase().trim().replace(/^leetcode[:_/]?/i, '');
    return {
      canonicalProblemId: `leetcode:${slug}`,
      platformId: 'leetcode',
      platformName: 'LeetCode',
      problemIdentifier: slug,
      displayTitle: slug,
      problemUrl
    };
  }

  if (normPlatform.id === 'atcoder') {
    const task = cleanRawId.toLowerCase().trim().replace(/^atcoder[:_/]?/i, '');
    return {
      canonicalProblemId: `atcoder:${task}`,
      platformId: 'atcoder',
      platformName: 'AtCoder',
      problemIdentifier: task,
      displayTitle: task.toUpperCase(),
      problemUrl
    };
  }

  if (normPlatform.id === 'cses') {
    const taskId = cleanRawId.trim().replace(/^cses[:_/]?/i, '');
    return {
      canonicalProblemId: `cses:${taskId}`,
      platformId: 'cses',
      platformName: 'CSES',
      problemIdentifier: taskId,
      displayTitle: `CSES ${taskId}`,
      problemUrl
    };
  }

  // VJudge raw ID parsing (if rawId has e.g. "CodeForces-1899A")
  if (normPlatform.id === 'vjudge') {
    const hyphenIdx = cleanRawId.indexOf('-');
    if (hyphenIdx > 0) {
      const originJudgeStr = cleanRawId.substring(0, hyphenIdx);
      const originProbId = cleanRawId.substring(hyphenIdx + 1);
      const normOrigin = normalizePlatform(originJudgeStr);
      if (normOrigin.id === 'codeforces') {
        return {
          canonicalProblemId: normalizeCodeforcesProblemId(originProbId),
          platformId: 'vjudge',
          platformName: 'VJudge',
          problemIdentifier: originProbId,
          originPlatformId: 'codeforces',
          originProblemId: originProbId,
          displayTitle: `Codeforces ${originProbId}`,
          problemUrl
        };
      } else if (normOrigin.id !== 'custom') {
        return {
          canonicalProblemId: `${normOrigin.id}:${originProbId.toLowerCase().trim()}`,
          platformId: 'vjudge',
          platformName: 'VJudge',
          problemIdentifier: originProbId,
          originPlatformId: normOrigin.id,
          originProblemId: originProbId,
          displayTitle: `${normOrigin.name} ${originProbId}`,
          problemUrl
        };
      }
    }
    return {
      canonicalProblemId: `vjudge:${cleanRawId.toLowerCase()}`,
      platformId: 'vjudge',
      platformName: 'VJudge',
      problemIdentifier: cleanRawId,
      displayTitle: `VJudge ${cleanRawId}`,
      problemUrl
    };
  }

  // Generic platform
  const cleanId = cleanRawId.trim().replace(/^[^:]+:/, '');
  return {
    canonicalProblemId: `${normPlatform.id}:${cleanId}`,
    platformId: normPlatform.id,
    platformName: normPlatform.name,
    problemIdentifier: cleanId,
    displayTitle: `${normPlatform.name} ${cleanId}`,
    problemUrl
  };
}
