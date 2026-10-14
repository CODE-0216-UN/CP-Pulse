import { adminDb } from './firebaseAdmin';

export const DEFAULT_LEASE_DURATION_MS = 5 * 60 * 1000; // 5 minutes

export interface DistributedLockResult {
  acquired: boolean;
  lockId: string;
  claimId: string;
  reason?: 'currently_locked' | 'stale_worker' | 'error';
  expiresAt?: number;
}

/**
 * Distributed Firestore transaction-based lease lock.
 * Safe across multiple Node.js instances, workers, or serverless containers.
 */
export async function acquireDistributedLock(
  lockKey: string,
  workerId: string = `worker_${process.pid}_${Math.random().toString(36).slice(2, 7)}`,
  leaseDurationMs: number = DEFAULT_LEASE_DURATION_MS,
  idempotencyKey?: string
): Promise<DistributedLockResult> {
  const cleanKey = lockKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  const lockRef = adminDb.collection('syncLocks').doc(cleanKey);
  const now = Date.now();
  const claimId = `claim_${now}_${Math.random().toString(36).slice(2, 9)}`;

  try {
    return await adminDb.runTransaction(async (transaction) => {
      const snap = await transaction.get(lockRef);

      if (snap.exists) {
        const data = snap.data() || {};
        const isLocked = data.status === 'locked';
        const expiresAt = Number(data.leaseExpiresAt) || 0;

        // If existing active lease has not expired yet
        if (isLocked && now < expiresAt) {
          // If the same claim/idempotency key is re-claiming
          if (idempotencyKey && data.idempotencyKey === idempotencyKey && data.workerId === workerId) {
            transaction.set(lockRef, {
              leaseExpiresAt: now + leaseDurationMs,
              renewedAt: now
            }, { merge: true });
            return {
              acquired: true,
              lockId: cleanKey,
              claimId: data.claimId || claimId,
              expiresAt: now + leaseDurationMs
            };
          }

          return {
            acquired: false,
            lockId: cleanKey,
            claimId,
            reason: 'currently_locked',
            expiresAt
          };
        }
        // If expired, stale worker lease is superseded
      }

      const expiresAt = now + leaseDurationMs;
      transaction.set(lockRef, {
        lockId: cleanKey,
        workerId,
        claimId,
        idempotencyKey: idempotencyKey || claimId,
        status: 'locked',
        lockedAt: now,
        leaseExpiresAt: expiresAt,
        updatedAt: new Date().toISOString()
      }, { merge: true });

      return {
        acquired: true,
        lockId: cleanKey,
        claimId,
        expiresAt
      };
    });
  } catch (err) {
    console.warn(`Distributed lock error on ${lockKey}:`, err);
    return {
      acquired: false,
      lockId: cleanKey,
      claimId,
      reason: 'error'
    };
  }
}

/**
 * Releases an acquired distributed lock.
 * Requires matching claimId so late workers cannot release another instance's freshly acquired lock.
 */
export async function releaseDistributedLock(
  lockKey: string,
  claimId: string
): Promise<boolean> {
  const cleanKey = lockKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  const lockRef = adminDb.collection('syncLocks').doc(cleanKey);

  try {
    return await adminDb.runTransaction(async (transaction) => {
      const snap = await transaction.get(lockRef);
      if (!snap.exists) return true;

      const data = snap.data() || {};
      if (data.claimId && data.claimId !== claimId) {
        // Late worker: another instance already acquired a new lease, do not release!
        return false;
      }

      transaction.set(lockRef, {
        status: 'released',
        releasedAt: Date.now(),
        updatedAt: new Date().toISOString()
      }, { merge: true });

      return true;
    });
  } catch (err) {
    console.warn(`Could not release distributed lock ${lockKey}:`, err);
    return false;
  }
}
