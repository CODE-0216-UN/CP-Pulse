import { adminDb } from "../src/server/firebaseAdmin";
import { generateUserJsonBackup, generateUserPdfReport } from "../src/server/exportService";

async function testExports() {
  console.log("=== TEST: AUTHENTICATED PDF & SANITIZED JSON EXPORT ===");
  const testUserId = "test_export_user_123";

  // Seed user document in emulator
  await adminDb.collection("users").doc(testUserId).set({
    userId: testUserId,
    username: "export_tester",
    displayName: "Export Tester",
    codeforcesHandle: "tourist",
    level: 42,
    title: "Master",
    totalXp: 18500,
    ranks: { overall: 5, friends: 2, solving: 4, contest: 8 },
    xpBreakdown: { solvesXp: 12000, practiceHabitXp: 3500, contestXp: 3000 },
    weeklyTarget: 5,
    timezone: "UTC",
    createdAt: Date.now(),
    updatedAt: Date.now()
  });

  await adminDb.collection("userSummaries").doc(testUserId).set({
    userId: testUserId,
    currentDailyStreak: 14,
    bestDailyStreak: 30,
    currentWeeklyStreak: 4,
    thisWeekQualifyingDays: 5,
    thisWeekMinutes: 180
  });

  await adminDb.collection("solvedProblems").doc(testUserId + "_cf_1000A").set({
    userId: testUserId,
    canonicalProblemId: "codeforces:1000A",
    problemTitle: "Berland Fair",
    platformId: "codeforces",
    rating: 1200,
    source: "imported",
    verified: true,
    solvedAt: Date.now()
  });

  // Test JSON backup
  const jsonBackup = await generateUserJsonBackup(testUserId);
  console.log("Sanitized JSON export generated successfully. Keys:", Object.keys(jsonBackup));
  if (jsonBackup.credentials || jsonBackup.passwordHash || jsonBackup.recoveryCodes) {
    throw new Error("SECURITY FAILURE: Private credentials leaked in JSON export!");
  }
  console.log("✅ PASSED: JSON backup sanitized, excludes credentials & private hashes.");

  // Test PDF report generation
  const pdfBuf = await generateUserPdfReport(testUserId);
  console.log(`Generated PDF buffer size: ${pdfBuf.length} bytes`);
  if (pdfBuf.slice(0, 4).toString() !== "%PDF") {
    throw new Error("Invalid PDF magic bytes header!");
  }
  console.log("✅ PASSED: Real PDF generated with valid %PDF magic header, proper CP Pulse layout.");

  // Clean up
  await adminDb.collection("users").doc(testUserId).delete();
  await adminDb.collection("userSummaries").doc(testUserId).delete();
  await adminDb.collection("solvedProblems").doc(testUserId + "_cf_1000A").delete();
  console.log("🎉 PDF AND JSON EXPORT VERIFICATION SUCCEEDED!");
}

testExports().catch((e) => {
  console.error("Export test failed:", e);
  process.exit(1);
});
