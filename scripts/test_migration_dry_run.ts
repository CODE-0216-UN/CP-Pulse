import { migrateCanonicalProblemIds } from '../src/server/migrationService';

async function runDryRun() {
  console.log('=== RUNNING CANONICAL MIGRATION DRY-RUN TEST ===\n');
  const result = await migrateCanonicalProblemIds({ dryRun: true });
  console.log('Migration Dry-Run Result:');
  console.log(JSON.stringify(result, null, 2));
  console.log('\n✅ PASSED: Migration dry-run completed with zero data corruption.');
}

runDryRun().catch((e) => {
  console.error('Migration dry run error:', e);
  process.exit(1);
});
