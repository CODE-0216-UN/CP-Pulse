import { initializeTestEnvironment, RulesTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import * as fs from 'fs';
import * as path from 'path';
import { doc, setDoc, getDoc, updateDoc, deleteDoc } from 'firebase/firestore';

const PROJECT_ID = 'cp-pulse-rules-test';

export async function runFirestoreSecurityTests() {
  console.log('=== RUNNING REAL FIRESTORE SECURITY RULES TESTS ===\n');

  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  if (!fs.existsSync(rulesPath)) {
    throw new Error(`Rules file not found at ${rulesPath}`);
  }
  const rules = fs.readFileSync(rulesPath, 'utf8');

  let testEnv: RulesTestEnvironment | null = null;

  try {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules,
        host: process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0] || '127.0.0.1',
        port: Number(process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1] || 8088)
      }
    });
  } catch (err: any) {
    console.error(`❌ FATAL: Firestore emulator is unavailable: ${err.message}`);
    console.error(`Rules unit tests cannot run without the live Firestore emulator. Exiting with non-zero code.\n`);
    throw new Error(`Firestore emulator unavailable: ${err.message}`);
  }

  try {
    const aliceContext = testEnv.authenticatedContext('alice_123');
    const bobContext = testEnv.authenticatedContext('bob_456');
    const unauthContext = testEnv.unauthenticatedContext();

    const aliceDb = aliceContext.firestore();
    const bobDb = bobContext.firestore();
    const unauthDb = unauthContext.firestore();

    console.log('--- Test 1: Reject unauthenticated writes ---');
    await assertFails(
      setDoc(doc(unauthDb, 'users', 'alice_123'), {
        userId: 'alice_123',
        username: 'alice',
        displayName: 'Alice'
      })
    );
    console.log('✅ PASSED: Unauthenticated user write rejected.');

    console.log('--- Test 2: Reject cross-user profile write ---');
    await assertFails(
      setDoc(doc(bobDb, 'users', 'alice_123'), {
        userId: 'alice_123',
        username: 'alice',
        displayName: 'Alice'
      })
    );
    console.log('✅ PASSED: Bob cannot write Alice profile.');

    console.log('--- Test 3: Reject direct client profile creation bypass ---');
    await assertFails(
      setDoc(doc(aliceDb, 'users', 'alice_123'), {
        userId: 'alice_123',
        username: 'alice_coder',
        displayName: 'Alice Coder',
        codeforcesHandle: 'bypassed_handle',
        totalUniqueSolves: 0,
        linkedAccounts: {}
      })
    );
    console.log('✅ PASSED: Direct client profile creation rejected (must use server onboarding).');

    console.log('--- Test 3b: Seed profile via admin and verify client handle-edit is rejected ---');
    await testEnv.withSecurityRulesDisabled(async (adminContext) => {
      await setDoc(doc(adminContext.firestore(), 'users', 'alice_123'), {
        userId: 'alice_123',
        username: 'alice_coder',
        displayName: 'Alice Coder',
        codeforcesHandle: 'alice_cf',
        cfValidated: true,
        totalUniqueSolves: 0,
        linkedAccounts: {}
      });
    });

    // Allowed: update displayName
    await assertSucceeds(
      updateDoc(doc(aliceDb, 'users', 'alice_123'), {
        displayName: 'Alice Coder Updated'
      })
    );
    console.log('✅ PASSED: Legitimate owner profile update (displayName) succeeded.');

    // Blocked: direct client change to codeforcesHandle
    await assertFails(
      updateDoc(doc(aliceDb, 'users', 'alice_123'), {
        codeforcesHandle: 'fake_unvalidated_handle'
      })
    );
    console.log('✅ PASSED: Direct client handle tampering rejected (must use server endpoint).');

    console.log('--- Test 4: Reject forged totalUniqueSolves ---');
    await assertFails(
      updateDoc(doc(aliceDb, 'users', 'alice_123'), {
        totalUniqueSolves: 99999
      })
    );
    console.log('✅ PASSED: Forged computed solve count rejected.');

    console.log('--- Test 5: Reject forged linked account verificationStatus ---');
    await assertFails(
      updateDoc(doc(aliceDb, 'users', 'alice_123'), {
        linkedAccounts: {
          codeforces: {
            platformId: 'codeforces',
            handle: 'tourist',
            verificationStatus: 'ownership_verified',
            solvesCount: 5000
          }
        }
      })
    );
    console.log('✅ PASSED: Forged linked account verificationStatus rejected.');

    console.log('--- Test 6: Reject spoofed practice log author (userId != auth.uid) ---');
    await assertFails(
      setDoc(doc(aliceDb, 'practiceLogs', 'log_1'), {
        userId: 'bob_456',
        activeMinutes: 30,
        problemTitle: 'Two Sum',
        problemIdentifier: 'two-sum',
        platform: 'leetcode',
        status: 'solved',
        sessionDate: '2026-10-01'
      })
    );
    console.log('✅ PASSED: Spoofed practice log rejected.');

    console.log('--- Test 7: Reject negative active minutes in practice log ---');
    await assertFails(
      setDoc(doc(aliceDb, 'practiceLogs', 'log_2'), {
        userId: 'alice_123',
        activeMinutes: -15,
        problemTitle: 'Two Sum',
        problemIdentifier: 'two-sum',
        platform: 'leetcode',
        status: 'solved',
        sessionDate: '2026-10-01'
      })
    );
    console.log('✅ PASSED: Negative active minutes rejected.');

    console.log('--- Test 8: Reject server-only collections (scheduledReminders) ---');
    await assertFails(
      setDoc(doc(aliceDb, 'scheduledReminders', 'rem_1'), {
        userId: 'alice_123',
        reminderKey: 'test'
      })
    );
    console.log('✅ PASSED: Direct write to scheduledReminders blocked.');

    console.log('--- Test 9: Reject self-approving friend requests ---');
    await assertFails(
      setDoc(doc(aliceDb, 'friendRequests', 'req_alice_bob'), {
        fromUserId: 'alice_123',
        toUserId: 'bob_456',
        status: 'accepted'
      })
    );
    console.log('✅ PASSED: Pre-accepted friend request rejected.');

    console.log('--- Test 10: Reject cross-user contest registration injection ---');
    await assertFails(
      setDoc(doc(aliceDb, 'contests', 'c_1'), {
        userId: 'bob_456',
        contestId: 'cf_1899',
        name: 'CF Round 900',
        platform: 'codeforces',
        startTime: '2026-10-10T14:35:00Z',
        durationSeconds: 7200,
        registrationStatus: 'registered'
      })
    );
    console.log('✅ PASSED: Cross-user contest injection rejected.');

    console.log('--- Test 11: Reject direct client username registration bypass ---');
    await assertFails(
      setDoc(doc(aliceDb, 'usernames', 'bypassed_name'), {
        userId: 'alice_123',
        username: 'bypassed_name'
      })
    );
    console.log('✅ PASSED: Direct client username registration blocked.');

    console.log('--- Test 12: Reject direct client write to userSummaries (forged streaks/counts) ---');
    await assertFails(
      setDoc(doc(aliceDb, 'userSummaries', 'alice_123'), {
        userId: 'alice_123',
        currentDailyStreak: 999,
        bestDailyStreak: 999,
        totalUniqueSolves: 10000
      })
    );
    console.log('✅ PASSED: Direct client streak/solve count forgery blocked.');

    console.log('--- Test 13: Reject direct client write to xpLedger ---');
    await assertFails(
      setDoc(doc(aliceDb, 'xpLedger', 'xp_forged'), {
        userId: 'alice_123',
        xpAwarded: 5000,
        status: 'active'
      })
    );
    console.log('✅ PASSED: Direct client write to xpLedger blocked.');

    console.log('--- Test 14: Reject direct client read/write to credentials ---');
    await assertFails(
      setDoc(doc(aliceDb, 'credentials', 'alice_123'), {
        hash: 'forged_hash'
      })
    );
    await assertFails(
      getDoc(doc(aliceDb, 'credentials', 'alice_123'))
    );
    console.log('✅ PASSED: Direct client access to server auth credentials blocked.');

    console.log('--- Test 15: Reject direct client write to friendships ---');
    await assertFails(
      setDoc(doc(aliceDb, 'friendships', 'friend_alice_123_bob_456'), {
        id: 'friend_alice_123_bob_456',
        users: ['alice_123', 'bob_456'],
        createdAt: new Date().toISOString()
      })
    );
    await assertFails(
      deleteDoc(doc(aliceDb, 'friendships', 'friend_alice_123_bob_456'))
    );
    console.log('✅ PASSED: Direct client write/delete to friendships blocked.');

    console.log('--- Test 16: Reject direct client write to blockedUsers ---');
    await assertFails(
      setDoc(doc(aliceDb, 'blockedUsers', 'block_alice_bob'), {
        blockerId: 'alice_123',
        blockedUserId: 'bob_456'
      })
    );
    await assertFails(
      deleteDoc(doc(aliceDb, 'blockedUsers', 'block_alice_bob'))
    );
    console.log('✅ PASSED: Direct client write/delete to blockedUsers blocked.');

    console.log('--- Test 17: Reject direct client write to server job collections ---');
    await assertFails(
      setDoc(doc(aliceDb, 'accountDeletionJobs', 'alice_123'), { status: 'completed' })
    );
    await assertFails(
      setDoc(doc(aliceDb, 'codeforcesImportJobs', 'alice_123'), { status: 'complete' })
    );
    await assertFails(
      setDoc(doc(aliceDb, 'handleSwitchJobs', 'alice_123'), { status: 'completed' })
    );
    console.log('✅ PASSED: Direct client write to server job collections blocked.');

    console.log('\n🎉 ALL REAL FIREBASE RULES EMULATOR TESTS COMPLETED SUCCESSFULLY!\n');
    return { connected: true, passedCount: 17 };
  } finally {
    if (testEnv) {
      await testEnv.cleanup();
    }
  }
}

// When executed directly via tsx
if (process.argv[1]?.endsWith('firestore.rules.test.ts')) {
  runFirestoreSecurityTests().then((res) => {
    if (!res || !res.connected || res.passedCount === 0) {
      console.error('❌ Rules tests did not pass.');
      process.exit(1);
    }
  }).catch((e) => {
    console.error('Test execution failed:', e);
    process.exit(1);
  });
}
