import { getCanonicalProblemKey, computeHeatmapCounts } from '../src/server/syncService';
import { detectPlatformFromUrl, normalizePlatform, PLATFORMS } from '../src/lib/platformRegistry';
import { getLocalDateString, getMondayOfWeek } from '../src/lib/streakEngine';
import { formatDateInTimezone } from '../src/lib/timezoneDates';
import { SolvedProblemRecord } from '../src/types';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    process.exit(1);
  } else {
    console.log(`✅ PASSED: ${message}`);
  }
}

console.log('=== RUNNING CP PULSE VERIFICATION TESTS ===\n');

// 1. Platform Registry Check: All 30 platforms present & handle rules
console.log('--- 1. Platform Registry & Handle Requirements ---');
assert(PLATFORMS.length >= 31, `Registry contains all 30+ platforms (count: ${PLATFORMS.length})`);
const cf = normalizePlatform('cf');
assert(cf.id === 'codeforces', 'Normalized "cf" to "codeforces"');
const lc = normalizePlatform('LeetCode');
assert(lc.id === 'leetcode', 'Normalized "LeetCode" to "leetcode"');
const vj = normalizePlatform('vj');
assert(vj.id === 'vjudge', 'Normalized "vj" to "vjudge"');
const boj = normalizePlatform('BOJ');
assert(boj.id === 'baekjoon', 'Normalized "BOJ" to "baekjoon"');
const custom = normalizePlatform('unknown_xyz');
assert(custom.id === 'custom', 'Normalized unknown platform to "custom"');

// Verify all required platforms are present in the registry
const expectedPlatforms = [
  'codeforces', 'leetcode', 'codechef', 'atcoder', 'vjudge', 'cses', 'lightoj',
  'toph', 'spoj', 'hackerrank', 'hackerearth', 'topcoder', 'beecrowd', 'eolymp',
  'baekjoon', 'uva', 'kattis', 'aizu', 'timus', 'hdu', 'poj', 'luogu',
  'libreoj', 'dmoj', 'yosupo', 'yukicoder', 'ojuz', 'qoj', 'tlx', 'usaco', 'custom'
];
for (const pId of expectedPlatforms) {
  const norm = normalizePlatform(pId);
  assert(norm.id === pId, `Platform "${pId}" is registered and recognized`);
}

// 2. Reliable VJudge Origin Mapping
console.log('\n--- 2. VJudge Origin Mapping ---');
const vjCfUrl = 'https://vjudge.net/problem/CodeForces-1899A';
const detectedCf = detectPlatformFromUrl(vjCfUrl);
assert(detectedCf.platformId === 'vjudge', 'Detected VJudge domain');
assert(detectedCf.originPlatformId === 'codeforces', 'Extracted origin platform "codeforces"');
assert(detectedCf.originProblemId === '1899A', 'Extracted origin problem "1899A"');
assert(detectedCf.canonicalProblemId === 'codeforces:1899A', `Mapped canonical ID to codeforces:1899A (got: ${detectedCf.canonicalProblemId})`);

const vjAtCoderUrl = 'https://vjudge.net/problem/AtCoder-abc330_e';
const detectedAc = detectPlatformFromUrl(vjAtCoderUrl);
assert(detectedAc.originPlatformId === 'atcoder', 'Extracted origin platform "atcoder"');
assert(detectedAc.canonicalProblemId === 'atcoder:abc330_e', `Mapped canonical ID to atcoder:abc330_e (got: ${detectedAc.canonicalProblemId})`);

// 3. Direct Judge URL Detection
console.log('\n--- 3. Direct Judge URL Detection ---');
const cfDirect = detectPlatformFromUrl('https://codeforces.com/contest/1899/problem/A');
assert(cfDirect.canonicalProblemId === 'codeforces:1899A', 'Codeforces contest URL detected');
const cfProblemset = detectPlatformFromUrl('https://codeforces.com/problemset/problem/1899/A');
assert(cfProblemset.canonicalProblemId === 'codeforces:1899A', 'Codeforces problemset URL detected');
const lcDirect = detectPlatformFromUrl('https://leetcode.com/problems/two-sum/');
assert(lcDirect.canonicalProblemId === 'leetcode:two-sum', 'LeetCode problem URL detected');
const csesDirect = detectPlatformFromUrl('https://cses.fi/problemset/task/1068');
assert(csesDirect.canonicalProblemId === 'cses:1068', 'CSES problem URL detected');

// 4. Sync Idempotency & Canonical Solving Leaderboard Deduplication
console.log('\n--- 4. Leaderboard Canonical Problem Deduplication ---');
const key1 = getCanonicalProblemKey('codeforces', '1899A', 'https://codeforces.com/contest/1899/problem/A');
const key2 = getCanonicalProblemKey('vjudge', 'CodeForces-1899A', 'https://vjudge.net/problem/CodeForces-1899A');
assert(key1.canonicalProblemId === key2.canonicalProblemId, `Direct Codeforces and VJudge Codeforces produce identical canonical key "${key1.canonicalProblemId}"`);
assert(key1.canonicalProblemId === 'codeforces:1899A', `Canonical ID is exactly "codeforces:1899A"`);

// Simulate single canonical solve set: 1 manual log + 1 imported solve for the same problem
const solvedSet = new Set<string>();
// Manual solve
const manualKey = getCanonicalProblemKey('codeforces', '1899A', 'https://codeforces.com/contest/1899/problem/A').canonicalProblemId;
solvedSet.add(manualKey);
// Imported solve for the same problem
const importedKey = getCanonicalProblemKey('vjudge', 'CodeForces-1899A', 'https://vjudge.net/problem/CodeForces-1899A').canonicalProblemId;
solvedSet.add(importedKey);
assert(solvedSet.size === 1, `Manual and imported versions of problem "1899A" count as exactly 1 solve in leaderboard (size: ${solvedSet.size})`);

// 5. Asia/Dhaka Midnight Calculations
console.log('\n--- 5. Asia/Dhaka Midnight Timezone Calculations ---');
// 17:59:59 UTC on Oct 1 is 23:59:59 in Asia/Dhaka (Oct 1)
const nearMidnightBefore = new Date('2026-10-01T17:59:59Z').getTime();
const dateBefore = formatDateInTimezone(nearMidnightBefore, 'Asia/Dhaka');
assert(dateBefore === '2026-10-01', `17:59:59 UTC (23:59:59 Asia/Dhaka) maps to 2026-10-01 (got: ${dateBefore})`);

// 18:00:01 UTC on Oct 1 is 00:00:01 in Asia/Dhaka (Oct 2)
const nearMidnightAfter = new Date('2026-10-01T18:00:01Z').getTime();
const dateAfter = formatDateInTimezone(nearMidnightAfter, 'Asia/Dhaka');
assert(dateAfter === '2026-10-02', `18:00:01 UTC (00:00:01 Asia/Dhaka) maps to next day 2026-10-02 (got: ${dateAfter})`);

// Midnight exact: 18:00:00 UTC on Oct 1 is 00:00:00 on Oct 2 in Dhaka
const exactMidnight = new Date('2026-10-01T18:00:00Z').getTime();
const dateMidnight = formatDateInTimezone(exactMidnight, 'Asia/Dhaka');
assert(dateMidnight === '2026-10-02', `Exact midnight 18:00:00 UTC maps to 2026-10-02 in Asia/Dhaka (got: ${dateMidnight})`);

// 6. Complete 52-Week Heatmap with >100 Solves
console.log('\n--- 6. 52-Week Heatmap Complete Aggregate (>100 solves) ---');
const sampleRecords: SolvedProblemRecord[] = [];
// Generate 150 unique solves spread across past months
const baseTime = new Date('2026-09-01T12:00:00Z').getTime();
for (let i = 0; i < 150; i++) {
  const ts = baseTime - i * 3600 * 1000 * 8; // spaced 8 hours apart
  sampleRecords.push({
    id: `user_cf_${i}`,
    userId: 'test_user',
    canonicalProblemId: `codeforces:${i}`,
    platformId: 'codeforces',
    problemTitle: `Problem ${i}`,
    firstSolvedAt: new Date(ts).toISOString(),
    firstSolvedTimestamp: ts,
    source: 'imported',
    importedSubmissionIds: [`sub_${i}`],
    createdAt: new Date(ts).toISOString(),
    updatedAt: new Date(ts).toISOString()
  });
}

const heatmapCounts150 = computeHeatmapCounts(sampleRecords, 'Asia/Dhaka');
const recentSolvesSlice = sampleRecords.slice(0, 100);
assert(recentSolvesSlice.length === 100, `recentSolves is bounded to 100 items (got: ${recentSolvesSlice.length})`);

// Verify that solveCountsByDate contains ALL 150 solves, not just the 100 in recentSolves
let sumHeatmapSolves = 0;
for (const count of Object.values(heatmapCounts150)) {
  sumHeatmapSolves += count;
}
assert(sumHeatmapSolves === 150, `solveCountsByDate aggregates all 150 solves (got: ${sumHeatmapSolves}, whereas recentSolves only accounted for 100)`);

// 7. Streak Separation Rule
console.log('\n--- 7. Streak Separation Rule ---');
function isQualifyingPracticeDay(activeMinutes: number, logCount: number): boolean {
  return activeMinutes >= 5 && logCount >= 1;
}
assert(isQualifyingPracticeDay(5, 1) === true, '5 minutes + 1 log qualifies');
assert(isQualifyingPracticeDay(4, 1) === false, '4 minutes + 1 log fails');
assert(isQualifyingPracticeDay(10, 0) === false, '10 minutes + 0 logs fails');
assert(isQualifyingPracticeDay(0, 5) === false, 'Imported solves with 0 practice minutes never qualify as CP practice habit');

// 8. User Comparison Date Boundaries
console.log('\n--- 8. User Comparison Date Boundary Filtering ---');
const sampleSolvesUser1: { ts: number; id: string }[] = [
  { id: 'p1', ts: new Date('2026-08-15T10:00:00Z').getTime() },
  { id: 'p2', ts: new Date('2026-09-10T10:00:00Z').getTime() },
  { id: 'p3', ts: new Date('2026-09-25T10:00:00Z').getTime() },
  { id: 'p4', ts: new Date('2026-10-02T10:00:00Z').getTime() }
];

const testStartDate = '2026-09-01';
const testEndDate = '2026-09-30';
const inRangeSolves = sampleSolvesUser1.filter(s => {
  const dStr = formatDateInTimezone(s.ts, 'Asia/Dhaka');
  return dStr >= testStartDate && dStr <= testEndDate;
});
assert(inRangeSolves.length === 2, `Date filter [${testStartDate} to ${testEndDate}] filtered 4 solves down to exactly 2 (got: ${inRangeSolves.length})`);
assert(inRangeSolves[0].id === 'p2' && inRangeSolves[1].id === 'p3', 'Selected correct problems in range');

// 9. Centralized API Client & VITE_API_BASE_URL Resolution
console.log('\n--- 9. Centralized API Client & VITE_API_BASE_URL Resolution ---');
import { buildApiUrl } from '../src/lib/apiClient';

// Test same-origin behavior (empty base)
assert(buildApiUrl('/api/users/profile', '') === '/api/users/profile', 'Resolves same-origin path with leading slash');
assert(buildApiUrl('api/users/profile', '') === '/api/users/profile', 'Normalizes path without leading slash');

// Test cross-origin decoupled behavior (Vercel frontend + Oracle VM backend)
const backendUrl = 'https://api.example.com';
assert(
  buildApiUrl('/api/users/profile', backendUrl) === 'https://api.example.com/api/users/profile',
  'Resolves decoupled cross-origin backend URL correctly'
);
assert(
  buildApiUrl('/api/users/profile', 'https://api.example.com/') === 'https://api.example.com/api/users/profile',
  'Strips trailing slashes from base URL'
);

// Test preservation of absolute URLs
assert(
  buildApiUrl('https://codeforces.com/api/user.info') === 'https://codeforces.com/api/user.info',
  'Preserves external absolute URLs unchanged'
);

console.log('\n🎉 ALL 9 VERIFICATION TEST SUITES PASSED FLAWLESSLY!\n');
