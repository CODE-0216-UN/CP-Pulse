import crypto from 'crypto';
import { adminDb } from './firebaseAdmin';
import { CodeforcesSubmission } from '../types';
import { sanitizeFirestorePayload } from '../lib/firestoreUtils';
import { acquireDistributedLock, releaseDistributedLock } from './distributedLockService';

export interface CodeforcesImportJob {
  jobId: string;
  operationId: string;
  userId: string;
  handle: string;
  nextCursor: number;
  submissionsFetched: number;
  lastSuccessfulPage: number;
  oldestSubmissionTimestamp: number | null;
  newestSubmissionTimestamp: number | null;
  importStatus: 'empty' | 'importing' | 'partial_truncated' | 'complete' | 'failed_retryable';
  isCompleteHistory: boolean;
  retryCount: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

const COUNT_PER_PAGE = 1000;
const MAX_BACKOFF_ATTEMPTS = 3;
const DEFAULT_MAX_PAGES_PER_RUN = 3;
const DEFAULT_TIME_BUDGET_MS = 12_000;

export type FetchFunction = (url: string, init?: any) => Promise<any>;

function newOperationId(userId: string): string {
  return `cf_${userId}_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
}

export async function getOrCreateImportJob(userId: string, handle: string): Promise<CodeforcesImportJob> {
  const cleanHandle = String(handle || '').trim();
  if (!cleanHandle) throw new Error('Codeforces handle is required.');

  const jobRef = adminDb.collection('codeforcesImportJobs').doc(userId);
  const snap = await jobRef.get();
  const nowIso = new Date().toISOString();
  if (snap.exists) {
    const existing = snap.data() as CodeforcesImportJob;
    if (existing.handle.toLowerCase() === cleanHandle.toLowerCase()) return existing;
  }

  const operationId = newOperationId(userId);
  const job: CodeforcesImportJob = {
    jobId: operationId,
    operationId,
    userId,
    handle: cleanHandle,
    nextCursor: 1,
    submissionsFetched: 0,
    lastSuccessfulPage: 0,
    oldestSubmissionTimestamp: null,
    newestSubmissionTimestamp: null,
    importStatus: 'importing',
    isCompleteHistory: false,
    retryCount: 0,
    lastError: null,
    createdAt: nowIso,
    updatedAt: nowIso
  };
  await jobRef.set(job);
  return job;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeSubmission(rawSub: any, operationId: string, handle: string) {
  return sanitizeFirestorePayload({
    operationId,
    handle,
    id: rawSub.id,
    contestId: rawSub.contestId,
    creationTimeSeconds: rawSub.creationTimeSeconds,
    relativeTimeSeconds: rawSub.relativeTimeSeconds,
    problem: rawSub.problem,
    programmingLanguage: rawSub.programmingLanguage,
    verdict: rawSub.verdict || 'OTHER',
    passedTestCount: rawSub.passedTestCount || 0,
    timeConsumedMillis: rawSub.timeConsumedMillis || 0,
    memoryConsumedBytes: rawSub.memoryConsumedBytes || 0,
    importedAt: new Date().toISOString()
  });
}

/**
 * Runs a bounded, durable slice of a historical import. Call repeatedly until
 * the job is complete/empty. A transactional page marker makes page counters
 * idempotent even if submission writes finish just before a process crash.
 */
export async function executeCodeforcesImport(
  userId: string,
  handle: string,
  options?: {
    customFetch?: FetchFunction;
    failureInjectionPage?: number;
    delayMs?: number;
    maxPages?: number;
    timeBudgetMs?: number;
  }
): Promise<CodeforcesImportJob> {
  const cleanHandle = String(handle || '').trim();
  const jobRef = adminDb.collection('codeforcesImportJobs').doc(userId);
  let job = await getOrCreateImportJob(userId, cleanHandle);
  if ((job.importStatus === 'complete' || job.importStatus === 'empty') && job.isCompleteHistory) return job;

  const lock = await acquireDistributedLock(`cf_import_${userId}`);
  if (!lock.acquired) {
    return { ...job, importStatus: 'importing', lastError: 'Another history import step is already running.' };
  }

  const fetchFn = options?.customFetch || fetch;
  const delayMs = options?.delayMs ?? 1500;
  const maxPages = Math.max(1, Math.min(options?.maxPages ?? DEFAULT_MAX_PAGES_PER_RUN, 10));
  const timeBudgetMs = Math.max(1000, options?.timeBudgetMs ?? DEFAULT_TIME_BUDGET_MS);
  const startedAt = Date.now();

  try {
    const freshSnap = await jobRef.get();
    job = freshSnap.data() as CodeforcesImportJob;
    if (job.handle.toLowerCase() !== cleanHandle.toLowerCase()) {
      throw new Error('Import handle changed. Start a new handle-switch operation.');
    }

    await jobRef.update({ importStatus: 'importing', lastError: null, updatedAt: new Date().toISOString() });
    let pagesThisRun = 0;

    while (pagesThisRun < maxPages && Date.now() - startedAt < timeBudgetMs) {
      const cursor = job.nextCursor || 1;
      const pageNumber = (job.lastSuccessfulPage || 0) + 1;
      const pageMarkerRef = jobRef.collection('pages').doc(String(cursor));
      const existingMarker = await pageMarkerRef.get();
      if (existingMarker.exists) {
        const marker = existingMarker.data()!;
        if (job.nextCursor === cursor) {
          await jobRef.update({ nextCursor: Number(marker.nextCursor || cursor), updatedAt: new Date().toISOString() });
        }
        const refreshed = await jobRef.get();
        job = refreshed.data() as CodeforcesImportJob;
        pagesThisRun++;
        continue;
      }

      if (options?.failureInjectionPage === pageNumber) {
        throw new Error(`Simulated network error on page ${pageNumber}`);
      }

      let pageResult: any[] | null = null;
      let lastFetchError: any = null;
      for (let attempt = 1; attempt <= MAX_BACKOFF_ATTEMPTS; attempt++) {
        try {
          if (delayMs > 0) await sleep(delayMs);
          const response = await fetchFn(
            `https://codeforces.com/api/user.status?handle=${encodeURIComponent(cleanHandle)}&from=${cursor}&count=${COUNT_PER_PAGE}`,
            { headers: { 'User-Agent': 'CPPulseApp/1.0' } }
          );
          if (!response.ok) throw new Error(`Codeforces API returned HTTP ${response.status}`);
          const body = await response.json();
          if (body?.status !== 'OK' || !Array.isArray(body.result)) {
            throw new Error(body?.comment || 'Codeforces API failed.');
          }
          pageResult = body.result;
          break;
        } catch (error: any) {
          lastFetchError = error;
          if (attempt < MAX_BACKOFF_ATTEMPTS) await sleep(Math.min(1000 * (2 ** attempt), 4000));
        }
      }
      if (!pageResult) throw lastFetchError || new Error('Codeforces history request failed.');

      let oldest = job.oldestSubmissionTimestamp;
      let newest = job.newestSubmissionTimestamp;
      let batch = adminDb.batch();
      let batchOps = 0;
      for (const rawSub of pageResult) {
        const submissionId = String(rawSub.id);
        const submissionRef = adminDb
          .collection('users')
          .doc(userId)
          .collection('codeforcesSubmissions')
          .doc(`${job.operationId}_${submissionId}`);
        batch.set(submissionRef, normalizeSubmission(rawSub, job.operationId, cleanHandle), { merge: true });
        batchOps++;

        const timestamp = Number(rawSub.creationTimeSeconds || 0) * 1000;
        if (timestamp > 0) {
          oldest = oldest === null ? timestamp : Math.min(oldest, timestamp);
          newest = newest === null ? timestamp : Math.max(newest, timestamp);
        }
        if (batchOps >= 400) {
          await batch.commit();
          batch = adminDb.batch();
          batchOps = 0;
        }
      }
      if (batchOps > 0) await batch.commit();

      const isFinalPage = pageResult.length < COUNT_PER_PAGE;
      const nextCursor = isFinalPage ? cursor : cursor + COUNT_PER_PAGE;
      const nowIso = new Date().toISOString();

      await adminDb.runTransaction(async (transaction) => {
        const currentJobSnap = await transaction.get(jobRef);
        const markerSnap = await transaction.get(pageMarkerRef);
        if (markerSnap.exists) return;
        const current = currentJobSnap.data() as CodeforcesImportJob;
        if (current.operationId !== job.operationId || current.nextCursor !== cursor) {
          throw new Error('Import checkpoint changed while processing this page.');
        }
        const totalFetched = Number(current.submissionsFetched || 0) + pageResult!.length;
        const finalStatus: CodeforcesImportJob['importStatus'] = isFinalPage
          ? (totalFetched === 0 ? 'empty' : 'complete')
          : 'importing';
        transaction.set(pageMarkerRef, {
          operationId: job.operationId,
          cursor,
          nextCursor,
          itemCount: pageResult!.length,
          completedAt: nowIso
        });
        transaction.update(jobRef, {
          nextCursor,
          submissionsFetched: totalFetched,
          lastSuccessfulPage: pageNumber,
          oldestSubmissionTimestamp: oldest,
          newestSubmissionTimestamp: newest,
          importStatus: finalStatus,
          isCompleteHistory: isFinalPage,
          lastError: null,
          updatedAt: nowIso,
          ...(isFinalPage ? { completedAt: nowIso } : {})
        });
      });

      const updatedSnap = await jobRef.get();
      job = updatedSnap.data() as CodeforcesImportJob;
      pagesThisRun++;
      if (job.isCompleteHistory) break;
    }

    return job;
  } catch (error: any) {
    const message = error?.message || 'Codeforces import failed.';
    await jobRef.set({
      importStatus: 'failed_retryable',
      lastError: message,
      retryCount: Number(job.retryCount || 0) + 1,
      updatedAt: new Date().toISOString()
    }, { merge: true });
    const failedSnap = await jobRef.get();
    const retryable: any = new Error(message);
    retryable.retryable = true;
    retryable.job = failedSnap.data();
    throw retryable;
  } finally {
    await releaseDistributedLock(`cf_import_${userId}`, lock.claimId);
  }
}

export async function getStoredCodeforcesSubmissions(
  userId: string,
  operationId?: string
): Promise<CodeforcesSubmission[]> {
  let selectedOperationId = operationId;
  if (!selectedOperationId) {
    const jobSnap = await adminDb.collection('codeforcesImportJobs').doc(userId).get();
    selectedOperationId = jobSnap.exists ? (jobSnap.data() as CodeforcesImportJob).operationId : undefined;
  }
  if (!selectedOperationId) return [];

  const snap = await adminDb
    .collection('users')
    .doc(userId)
    .collection('codeforcesSubmissions')
    .where('operationId', '==', selectedOperationId)
    .get();
  const submissions = snap.docs.map((doc) => doc.data() as CodeforcesSubmission);
  submissions.sort((a, b) => b.creationTimeSeconds - a.creationTimeSeconds);
  return submissions;
}
