export interface PlatformMetadata {
  id: string;
  name: string;
  shortName: string;
  category: 'global' | 'regional' | 'specialized' | 'custom';
  domains: string[];
  aliases: string[];
  syncSupported: boolean;
  syncType: 'official_api' | 'unofficial_api' | 'manual_only';
  syncLimitations?: string;
  profileUrlTemplate?: string; // e.g. "https://codeforces.com/profile/{handle}"
  problemUrlTemplate?: string;
  ratingSystem?: string; // e.g. "Elo (0-3800)", "LeetCode Contest Rating", "AtCoder Rating"
  color: string;
}

export const PLATFORMS: PlatformMetadata[] = [
  {
    id: 'codeforces',
    name: 'Codeforces',
    shortName: 'CF',
    category: 'global',
    domains: ['codeforces.com', 'codeforces.net', 'm1.codeforces.com'],
    aliases: ['cf', 'codeforces', 'code forces'],
    syncSupported: true,
    syncType: 'official_api',
    syncLimitations: 'Complete official history via public REST API. Throttled at 1 req/sec.',
    profileUrlTemplate: 'https://codeforces.com/profile/{handle}',
    problemUrlTemplate: 'https://codeforces.com/problemset/problem/{contestId}/{index}',
    ratingSystem: 'Codeforces Rank & Rating (0 - 3800+)',
    color: '#3B82F6'
  },
  {
    id: 'leetcode',
    name: 'LeetCode',
    shortName: 'LC',
    category: 'global',
    domains: ['leetcode.com', 'leetcode.cn'],
    aliases: ['lc', 'leetcode', 'leet code'],
    syncSupported: true,
    syncType: 'official_api',
    syncLimitations: 'Public GraphQL endpoint syncs profile stats, contest ranking, and recent Accepted submissions. Full historical backlog requires manual logs or direct problem entry.',
    profileUrlTemplate: 'https://leetcode.com/{handle}/',
    problemUrlTemplate: 'https://leetcode.com/problems/{slug}/',
    ratingSystem: 'Contest Rating (1200 - 3500+)',
    color: '#F59E0B'
  },
  {
    id: 'codechef',
    name: 'CodeChef',
    shortName: 'CC',
    category: 'global',
    domains: ['codechef.com'],
    aliases: ['cc', 'codechef', 'code chef'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only. CodeChef does not provide an open unauthenticated public API for full user submission archives.',
    profileUrlTemplate: 'https://www.codechef.com/users/{handle}',
    ratingSystem: 'Divisions 1-4 (0 - 3000+)',
    color: '#8B5CF6'
  },
  {
    id: 'atcoder',
    name: 'AtCoder',
    shortName: 'AC',
    category: 'global',
    domains: ['atcoder.jp'],
    aliases: ['ac', 'atcoder', 'at coder'],
    syncSupported: true,
    syncType: 'unofficial_api',
    syncLimitations: 'Public submissions synced via the community-maintained Kenkoooo / AtCoder Problems API. Official AtCoder itself has no open public submission dump endpoint.',
    profileUrlTemplate: 'https://atcoder.jp/users/{handle}',
    ratingSystem: 'AtCoder Dan/Kyu Color Tiers (0 - 3200+)',
    color: '#10B981'
  },
  {
    id: 'vjudge',
    name: 'VJudge',
    shortName: 'VJ',
    category: 'specialized',
    domains: ['vjudge.net'],
    aliases: ['vj', 'vjudge', 'virtual judge'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only. VJudge blocks unauthenticated scraping. Origin platform and problem identifiers are automatically extracted from problem URLs.',
    profileUrlTemplate: 'https://vjudge.net/user/{handle}',
    problemUrlTemplate: 'https://vjudge.net/problem/{originJudge}-{originId}',
    color: '#06B6D4'
  },
  {
    id: 'cses',
    name: 'CSES',
    shortName: 'CSES',
    category: 'specialized',
    domains: ['cses.fi'],
    aliases: ['cses', 'cses.fi'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only. CSES Problem Set does not provide an open public API.',
    profileUrlTemplate: 'https://cses.fi/user/{handle}',
    problemUrlTemplate: 'https://cses.fi/problemset/task/{id}',
    color: '#6366F1'
  },
  {
    id: 'lightoj',
    name: 'LightOJ',
    shortName: 'LOJ',
    category: 'regional',
    domains: ['lightoj.com'],
    aliases: ['loj', 'lightoj', 'light oj'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only. LightOJ requires authenticated session credentials.',
    profileUrlTemplate: 'https://lightoj.com/user/{handle}',
    color: '#EC4899'
  },
  {
    id: 'toph',
    name: 'Toph',
    shortName: 'Toph',
    category: 'regional',
    domains: ['toph.co'],
    aliases: ['toph', 'toph.co'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only. No public submission API without private session credentials.',
    profileUrlTemplate: 'https://toph.co/u/{handle}',
    color: '#14B8A6'
  },
  {
    id: 'spoj',
    name: 'SPOJ',
    shortName: 'SPOJ',
    category: 'global',
    domains: ['spoj.com'],
    aliases: ['spoj', 'sphere online judge'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only. SPOJ does not provide an official JSON API.',
    profileUrlTemplate: 'https://www.spoj.com/users/{handle}/',
    color: '#3B82F6'
  },
  {
    id: 'hackerrank',
    name: 'HackerRank',
    shortName: 'HR',
    category: 'global',
    domains: ['hackerrank.com'],
    aliases: ['hr', 'hackerrank', 'hacker rank'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://www.hackerrank.com/profile/{handle}',
    color: '#22C55E'
  },
  {
    id: 'hackerearth',
    name: 'HackerEarth',
    shortName: 'HE',
    category: 'global',
    domains: ['hackerearth.com'],
    aliases: ['he', 'hackerearth', 'hacker earth'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://www.hackerearth.com/@{handle}',
    color: '#0284C7'
  },
  {
    id: 'topcoder',
    name: 'Topcoder',
    shortName: 'TC',
    category: 'global',
    domains: ['topcoder.com'],
    aliases: ['tc', 'topcoder', 'top coder'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://www.topcoder.com/members/{handle}',
    color: '#EF4444'
  },
  {
    id: 'beecrowd',
    name: 'beecrowd / URI',
    shortName: 'beecrowd',
    category: 'global',
    domains: ['beecrowd.com.br', 'urionlinejudge.com.br'],
    aliases: ['uri', 'beecrowd', 'uri online judge'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://judge.beecrowd.com/en/profile/{handle}',
    color: '#F97316'
  },
  {
    id: 'eolymp',
    name: 'Eolymp',
    shortName: 'Eolymp',
    category: 'global',
    domains: ['eolymp.com'],
    aliases: ['eolymp', 'e-olymp'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://www.eolymp.com/en/users/{handle}',
    color: '#84CC16'
  },
  {
    id: 'baekjoon',
    name: 'Baekjoon Online Judge',
    shortName: 'BOJ',
    category: 'regional',
    domains: ['acmicpc.net'],
    aliases: ['boj', 'baekjoon', 'acmicpc'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only. BOJ has Cloudflare protection on web pages.',
    profileUrlTemplate: 'https://www.acmicpc.net/user/{handle}',
    color: '#0076C0'
  },
  {
    id: 'uva',
    name: 'UVa Online Judge',
    shortName: 'UVa',
    category: 'global',
    domains: ['onlinejudge.org', 'uhunt.onlinejudge.org'],
    aliases: ['uva', 'uva online judge', 'uhunt'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://uhunt.onlinejudge.org/id/{handle}',
    color: '#EAB308'
  },
  {
    id: 'kattis',
    name: 'Kattis',
    shortName: 'Kattis',
    category: 'global',
    domains: ['open.kattis.com', 'kattis.com'],
    aliases: ['kattis'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://open.kattis.com/users/{handle}',
    color: '#475569'
  },
  {
    id: 'aizu',
    name: 'Aizu Online Judge',
    shortName: 'AOJ',
    category: 'regional',
    domains: ['judge.u-aizu.ac.jp'],
    aliases: ['aoj', 'aizu'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://judge.u-aizu.ac.jp/onlinejudge/user.jsp?id={handle}',
    color: '#0D9488'
  },
  {
    id: 'timus',
    name: 'Timus Online Judge',
    shortName: 'Timus',
    category: 'global',
    domains: ['acm.timus.ru'],
    aliases: ['timus'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://acm.timus.ru/author.aspx?id={handle}',
    color: '#EA580C'
  },
  {
    id: 'hdu',
    name: 'HDU',
    shortName: 'HDU',
    category: 'regional',
    domains: ['acm.hdu.edu.cn'],
    aliases: ['hdu'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://acm.hdu.edu.cn/userstatus.php?user={handle}',
    color: '#2563EB'
  },
  {
    id: 'poj',
    name: 'POJ',
    shortName: 'POJ',
    category: 'regional',
    domains: ['poj.org'],
    aliases: ['poj'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'http://poj.org/userstatus?user_id={handle}',
    color: '#4B5563'
  },
  {
    id: 'luogu',
    name: 'Luogu',
    shortName: 'Luogu',
    category: 'regional',
    domains: ['luogu.com.cn'],
    aliases: ['luogu'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only. Luogu requires Chinese mobile verification and captcha.',
    profileUrlTemplate: 'https://www.luogu.com.cn/user/{handle}',
    color: '#059669'
  },
  {
    id: 'libreoj',
    name: 'LibreOJ',
    shortName: 'LOJ.ac',
    category: 'regional',
    domains: ['libreoj.ac', 'loj.ac'],
    aliases: ['libreoj'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://loj.ac/user/{handle}',
    color: '#7C3AED'
  },
  {
    id: 'dmoj',
    name: 'DMOJ',
    shortName: 'DMOJ',
    category: 'global',
    domains: ['dmoj.ca'],
    aliases: ['dmoj'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://dmoj.ca/user/{handle}',
    color: '#D97706'
  },
  {
    id: 'yosupo',
    name: 'Yosupo Library Checker',
    shortName: 'Yosupo',
    category: 'specialized',
    domains: ['judge.yosupo.jp'],
    aliases: ['yosupo', 'library-checker', 'library checker'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://judge.yosupo.jp/user/{handle}',
    color: '#65A30D'
  },
  {
    id: 'yukicoder',
    name: 'yukicoder',
    shortName: 'yuki',
    category: 'regional',
    domains: ['yukicoder.me'],
    aliases: ['yukicoder'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://yukicoder.me/users/{handle}',
    color: '#0284C7'
  },
  {
    id: 'ojuz',
    name: 'oj.uz',
    shortName: 'oj.uz',
    category: 'specialized',
    domains: ['oj.uz'],
    aliases: ['oj.uz', 'ojuz'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://oj.uz/profile/{handle}',
    color: '#9333EA'
  },
  {
    id: 'qoj',
    name: 'QOJ',
    shortName: 'QOJ',
    category: 'specialized',
    domains: ['qoj.ac'],
    aliases: ['qoj', 'qoj.ac'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://qoj.ac/user/{handle}',
    color: '#DC2626'
  },
  {
    id: 'tlx',
    name: 'TLX',
    shortName: 'TLX',
    category: 'regional',
    domains: ['tlx.toki.id'],
    aliases: ['tlx', 'toki'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    profileUrlTemplate: 'https://tlx.toki.id/profiles/{handle}',
    color: '#4F46E5'
  },
  {
    id: 'usaco',
    name: 'USACO',
    shortName: 'USACO',
    category: 'specialized',
    domains: ['usaco.org', 'usaco.guide'],
    aliases: ['usaco', 'usaco guide'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only. Contest results are published in static contest archives.',
    profileUrlTemplate: 'http://www.usaco.org/',
    color: '#B91C1C'
  },
  {
    id: 'custom',
    name: 'Other / Custom Platform',
    shortName: 'Other',
    category: 'custom',
    domains: [],
    aliases: ['other', 'custom'],
    syncSupported: false,
    syncType: 'manual_only',
    syncLimitations: 'Manual tracking only.',
    color: '#64748B'
  }
];

export const PLATFORMS_MAP = new Map<string, PlatformMetadata>(
  PLATFORMS.map((p) => [p.id, p])
);

/**
 * Normalizes any platform string, alias, or legacy ID to the canonical platform metadata
 */
export function normalizePlatform(raw: string): PlatformMetadata {
  if (!raw) return PLATFORMS_MAP.get('custom')!;
  const cleaned = raw.trim().toLowerCase();

  // Direct ID check
  if (PLATFORMS_MAP.has(cleaned)) {
    return PLATFORMS_MAP.get(cleaned)!;
  }

  // Alias or name search
  for (const p of PLATFORMS) {
    if (p.name.toLowerCase() === cleaned || p.shortName.toLowerCase() === cleaned) {
      return p;
    }
    if (p.aliases.some((a) => a.toLowerCase() === cleaned)) {
      return p;
    }
  }

  return PLATFORMS_MAP.get('custom')!;
}

import { getCanonicalProblemKey } from './canonicalProblem';

/**
 * Inspects a problem URL to automatically detect the platform and problem identifier
 */
export function detectPlatformFromUrl(url: string): {
  platformId: string;
  platformName: string;
  canonicalProblemId: string;
  extractedTitle?: string;
  originPlatformId?: string;
  originProblemId?: string;
} {
  if (!url || typeof url !== 'string') {
    return { platformId: 'custom', platformName: 'Other / Custom Platform', canonicalProblemId: '' };
  }

  const result = getCanonicalProblemKey('custom', '', url.trim());
  return {
    platformId: result.platformId,
    platformName: result.platformName,
    canonicalProblemId: result.canonicalProblemId,
    extractedTitle: result.displayTitle,
    originPlatformId: result.originPlatformId,
    originProblemId: result.originProblemId
  };
}
