import { adminDb } from './firebaseAdmin';
import { SolvedProblemRecord, XpLedgerEntry } from '../types';
import { normalizeCodeforcesProblemId } from '../lib/canonicalProblem';
import { sanitizeFirestorePayload } from '../lib/firestoreUtils';
import { recalculateUserXpAndLevel } from './xpLedgerService';
import { recalculateAllUserRanks } from './rankingService';

export interface MigrationChangePreview {
  docId: string;
  userId: string;
  oldCanonicalProblemId: string;
  newCanonicalProblemId: string;
  action: 'rename' | 'merge_duplicate';
  preservedEarliestTime: string;
  importedSubmissionsCount: number;
  manualLogsCount: number;
}

export interface MigrationResult {
  dryRun: boolean;
  totalExamined: number;
  malformedCount: number;
  mergedCount: number;
  renamedCount: number;
  reconciledXpCount: number;
  changes: MigrationChangePreview[];
}

/**
 * Normalizes any canonical problem ID, stripping repeated prefixes and canonicalizing casing.
 */
export function sanitizeCanonicalProblemId(rawId: string): string {
  if (!rawId) return '';
  let cleaned = rawId.trim();

  // If starts with codeforces variations
  if (/^(?:codeforces|cf)[_:\-\s]+/i.test(cleaned)) {
    return normalizeCodeforcesProblemId(cleaned);
  }

  // If format is like platform:PLATFORM:id
  const colonParts = cleaned.split(':');
  if (colonParts.length > 2 && colonParts[0].toLowerCase() === colonParts[1].toLowerCase()) {
    return `${colonParts[0].toLowerCase()}:${colonParts.slice(2).join(':')}`;
  }

  return cleaned;
}

/**
 * Safe, resumable, and idempotent migration of malformed canonical problem IDs.
 * Fully reconciles both the solvedProblems collection AND the xpLedger.
 * In dry-run mode, NO mutations are executed.
 */
export async function migrateCanonicalProblemIds(
  options: {
    userId?: string;
    dryRun?: boolean;
  } = {}
): Promise<MigrationResult> {
  const dryRun = options.dryRun !== false; // Default true (safe dry-run)

  let query: FirebaseFirestore.Query = adminDb.collection('solvedProblems');
  if (options.userId) {
    query = query.where('userId', '==', options.userId);
  }

  const snap = await query.get();
  const changes: MigrationChangePreview[] = [];
  const affectedUserIds = new Set<string>();

  // Group by userId for duplicate detection
  const userRecordsMap = new Map<string, { docId: string; data: SolvedProblemRecord }[]>();

  snap.forEach((d) => {
    const data = d.data() as SolvedProblemRecord;
    const uid = data.userId;
    if (!userRecordsMap.has(uid)) userRecordsMap.set(uid, []);
    userRecordsMap.get(uid)!.push({ docId: d.id, data });
  });

  let malformedCount = 0;
  let mergedCount = 0;
  let renamedCount = 0;
  let reconciledXpCount = 0;

  for (const [uid, userDocs] of userRecordsMap.entries()) {
    const canonicalMap = new Map<string, { docId: string; data: SolvedProblemRecord }>();

    for (const item of userDocs) {
      const oldId = item.data.canonicalProblemId || item.docId.replace(`${uid}_`, '');
      const newId = sanitizeCanonicalProblemId(oldId);

      if (oldId !== newId) {
        malformedCount++;
        affectedUserIds.add(uid);

        const existingTarget = canonicalMap.get(newId) || userDocs.find(
          (other) => other.docId !== item.docId && other.data.canonicalProblemId === newId
        );

        if (existingTarget) {
          // Merge needed!
          mergedCount++;
          const targetData = existingTarget.data;
          const sourceData = item.data;

          // Earliest solve time
          const t1 = targetData.firstSolvedTimestamp || (targetData.firstSolvedAt ? new Date(targetData.firstSolvedAt).getTime() : Infinity);
          const t2 = sourceData.firstSolvedTimestamp || (sourceData.firstSolvedAt ? new Date(sourceData.firstSolvedAt).getTime() : Infinity);
          const earliestTs = Math.min(t1, t2);
          const earliestAt = new Date(earliestTs).toISOString();

          // Merge submission IDs
          const allSubs = Array.from(new Set([...(targetData.importedSubmissionIds || []), ...(sourceData.importedSubmissionIds || [])]));

          // Merge manual log IDs
          const allManualLogs = Array.from(new Set([
            ...(targetData.manualPracticeLogIds || (targetData.manualPracticeLogId ? [targetData.manualPracticeLogId] : [])),
            ...(sourceData.manualPracticeLogIds || (sourceData.manualPracticeLogId ? [sourceData.manualPracticeLogId] : []))
          ]));

          // Merge source provenance
          const hasImported = allSubs.length > 0;
          const hasManual = allManualLogs.length > 0;
          const sourceProvenance: 'imported' | 'manual' | 'merged' =
            hasImported && hasManual ? 'merged' : hasImported ? 'imported' : 'manual';

          // Merge notes, minutes, tags, rating
          const mergedNotes = targetData.manualNotes || sourceData.manualNotes;
          const mergedMinutes = targetData.manualActiveMinutes || sourceData.manualActiveMinutes;
          const mergedTags = Array.from(new Set([...(targetData.tags || []), ...(sourceData.tags || [])]));
          const mergedRating = targetData.rating || sourceData.rating;

          changes.push({
            docId: item.docId,
            userId: uid,
            oldCanonicalProblemId: oldId,
            newCanonicalProblemId: newId,
            action: 'merge_duplicate',
            preservedEarliestTime: earliestAt,
            importedSubmissionsCount: allSubs.length,
            manualLogsCount: allManualLogs.length
          });

          if (!dryRun) {
            // Update existing target document
            await adminDb.collection('solvedProblems').doc(existingTarget.docId).set(
              sanitizeFirestorePayload({
                canonicalProblemId: newId,
                firstSolvedAt: earliestAt,
                firstSolvedTimestamp: earliestTs,
                source: sourceProvenance,
                importedSubmissionIds: allSubs,
                manualPracticeLogIds: allManualLogs,
                manualNotes: mergedNotes,
                manualActiveMinutes: mergedMinutes,
                tags: mergedTags,
                rating: mergedRating,
                updatedAt: new Date().toISOString()
              }),
              { merge: true }
            );

            // Delete old duplicate document
            await adminDb.collection('solvedProblems').doc(item.docId).delete();

            // Reconcile XP Ledger for the merged problem
            const oldXpEventId = `${uid}_solve_${oldId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
            const newXpEventId = `${uid}_solve_${newId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

            const [oldXpDoc, newXpDoc] = await Promise.all([
              adminDb.collection('xpLedger').doc(oldXpEventId).get(),
              adminDb.collection('xpLedger').doc(newXpEventId).get()
            ]);

            if (oldXpDoc.exists) {
              if (newXpDoc.exists && newXpDoc.data()?.status === 'active') {
                // Duplicate active XP entry! Reverse the old entry to ensure 1 solve = 1 XP award
                await adminDb.collection('xpLedger').doc(oldXpEventId).set({
                  status: 'reversed',
                  reversalReason: 'canonical_migration_duplicate',
                  reversedAt: Date.now(),
                  updatedAt: new Date().toISOString()
                }, { merge: true });
                reconciledXpCount++;
              } else {
                // Move old entry to new canonical event ID
                const oldData = oldXpDoc.data() as XpLedgerEntry;
                await adminDb.collection('xpLedger').doc(newXpEventId).set(
                  sanitizeFirestorePayload({
                    ...oldData,
                    id: newXpEventId,
                    canonicalSourceId: newId,
                    updatedAt: new Date().toISOString()
                  })
                );
                await adminDb.collection('xpLedger').doc(oldXpEventId).delete();
                reconciledXpCount++;
              }
            }
          }
        } else {
          // Rename document to new canonical key
          renamedCount++;
          const targetDocId = `${uid}_${newId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

          changes.push({
            docId: item.docId,
            userId: uid,
            oldCanonicalProblemId: oldId,
            newCanonicalProblemId: newId,
            action: 'rename',
            preservedEarliestTime: item.data.firstSolvedAt || new Date().toISOString(),
            importedSubmissionsCount: item.data.importedSubmissionIds?.length || 0,
            manualLogsCount: item.data.manualPracticeLogIds?.length || 0
          });

          if (!dryRun) {
            // Write new document with corrected ID
            await adminDb.collection('solvedProblems').doc(targetDocId).set(
              sanitizeFirestorePayload({
                ...item.data,
                id: targetDocId,
                canonicalProblemId: newId,
                updatedAt: new Date().toISOString()
              })
            );

            // Delete old document if different path
            if (targetDocId !== item.docId) {
              await adminDb.collection('solvedProblems').doc(item.docId).delete();
            }

            // Reconcile XP Ledger for the renamed problem
            const oldXpEventId = `${uid}_solve_${oldId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
            const newXpEventId = `${uid}_solve_${newId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

            if (oldXpEventId !== newXpEventId) {
              const oldXpDoc = await adminDb.collection('xpLedger').doc(oldXpEventId).get();
              if (oldXpDoc.exists) {
                const oldData = oldXpDoc.data() as XpLedgerEntry;
                await adminDb.collection('xpLedger').doc(newXpEventId).set(
                  sanitizeFirestorePayload({
                    ...oldData,
                    id: newXpEventId,
                    canonicalSourceId: newId,
                    updatedAt: new Date().toISOString()
                  })
                );
                await adminDb.collection('xpLedger').doc(oldXpEventId).delete();
                reconciledXpCount++;
              }
            }
          }

          canonicalMap.set(newId, { docId: targetDocId, data: { ...item.data, canonicalProblemId: newId } });
        }
      } else {
        canonicalMap.set(newId, item);
      }
    }
  }

  // Recalculate totals, XP, levels, and ranks if live execution
  if (!dryRun && affectedUserIds.size > 0) {
    for (const uId of affectedUserIds) {
      // Re-query total unique solves for this user
      const remainingSolves = await adminDb.collection('solvedProblems').where('userId', '==', uId).get();
      await adminDb.collection('users').doc(uId).set({
        totalUniqueSolves: remainingSolves.size,
        updatedAt: new Date().toISOString()
      }, { merge: true });

      await recalculateUserXpAndLevel(uId);
    }
    await recalculateAllUserRanks();
  }

  return {
    dryRun,
    totalExamined: snap.size,
    malformedCount,
    mergedCount,
    renamedCount,
    reconciledXpCount,
    changes
  };
}
