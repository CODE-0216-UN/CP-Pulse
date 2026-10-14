import { sanitizeCanonicalProblemId } from '../src/server/migrationService';

function testSanitizeIds() {
  console.log('=== TEST: CANONICAL PROBLEM ID NORMALIZATION & DEDUPLICATION ===');
  
  const cases = [
    { input: 'cf:1899a', expected: 'codeforces:1899A' },
    { input: 'cf:1899A', expected: 'codeforces:1899A' },
    { input: 'codeforces:1899A', expected: 'codeforces:1899A' },
    { input: 'codeforces:codeforces:1899A', expected: 'codeforces:1899A' },
    { input: 'leetcode:leetcode:two-sum', expected: 'leetcode:two-sum' },
    { input: 'atcoder:abc330_e', expected: 'atcoder:abc330_e' }
  ];

  for (const c of cases) {
    const res = sanitizeCanonicalProblemId(c.input);
    if (res !== c.expected) {
      throw new Error(`Failed for ${c.input}: expected ${c.expected}, got ${res}`);
    }
  }
  
  console.log('✅ PASSED: All canonical problem ID variations correctly normalized.');
}

testSanitizeIds();
