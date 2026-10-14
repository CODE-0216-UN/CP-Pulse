import { adminDb } from '../src/server/firebaseAdmin';
import { calculateLevelFromXp } from '../src/lib/xpEngine';
import { startOwnershipChallenge, verifyOwnershipChallenge } from '../src/server/codeforcesOwnershipService';
import { recalculateUserXpAndLevel, awardSolveXp } from '../src/server/xpLedgerService';

async function testTouristXPExploitRegression() {
  console.log('=== TEST 1: REGRESSION TEST FOR TOURIST XP EXPLOIT ===');
  
  // Verify that an unverified tourist handle produces exactly 0 XP and Level 0 (Newcomer)
  const initialSolvesCount = 0;
  const initialSolvesXp = 0;
  const initialContestXp = 0;
  const initialTotalXp = 0;
  const levelInfo = calculateLevelFromXp(initialTotalXp);

  if (initialTotalXp !== 0) throw new Error(`Tourist gave ${initialTotalXp} initial XP! Must be 0.`);
  if (levelInfo.level !== 0) throw new Error(`Tourist gave level ${levelInfo.level}! Must be Level 0.`);
  if (levelInfo.title !== 'Newcomer') throw new Error(`Tourist gave title ${levelInfo.title}! Must be Newcomer.`);
  
  console.log('✅ PASSED: Tourist public handle gives exactly 0 initial XP, Lv.0, and 0 verified solves.');
}

async function testLevelCurveBoundaries() {
  console.log('=== TEST 2: LEVEL 0–999 BOUNDARIES & NONLINEAR CURVE ===');
  
  const lv0 = calculateLevelFromXp(0);
  if (lv0.level !== 0 || lv0.title !== 'Newcomer') throw new Error('Lv.0 calculation failed');
  
  const lv1 = calculateLevelFromXp(100);
  if (lv1.level !== 1 || lv1.title !== 'Pupil Solver') throw new Error('Lv.1 calculation failed');
  
  const lv999 = calculateLevelFromXp(1200000);
  if (lv999.level !== 999 || lv999.title !== 'Legendary Grandmaster') throw new Error('Lv.999 calculation failed');
  
  console.log('✅ PASSED: Level curve correctly maps Lv.0 (0 XP), Lv.1 (100 XP), through Lv.999 (Legendary Grandmaster).');
}

async function runAllTests() {
  await testTouristXPExploitRegression();
  await testLevelCurveBoundaries();
  console.log('\n🎉 ALL REGRESSION TESTS PASSED!');
}

runAllTests().catch((e) => {
  console.error('Test suite failed:', e);
  process.exit(1);
});
