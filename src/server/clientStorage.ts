import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Request } from 'express';
import { adminDb, authenticateRequest } from './firebaseAdmin';
import { isBlockedEitherWay } from './profileService';

class ClientStorageError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const practiceFields = [
  'problemTitle', 'problemUrl', 'platform', 'problemIdentifier', 'topic', 'activityType', 'status',
  'assistance', 'notes', 'activeMinutes', 'sessionDate', 'timestamp',
];
const contestFields = [
  'name', 'platform', 'division', 'url', 'startTime', 'durationMinutes', 'registrationStatus',
  'reminders', 'isPublicDiscovered',
];

async function listFriends(uid: string) {
  const [friendships, incoming, outgoing, blocked] = await Promise.all([
    adminDb.collection('friendships').where('users', 'array-contains', uid).get(),
    adminDb.collection('friendRequests').where('toUserId', '==', uid).where('status', '==', 'pending').get(),
    adminDb.collection('friendRequests').where('fromUserId', '==', uid).where('status', '==', 'pending').get(),
    adminDb.collection('blockedUsers').where('blockerId', '==', uid).get(),
  ]);
  const friendIds = new Set<string>(friendships.docs.flatMap(snap =>
    (snap.data().users as string[]).filter(id => id !== uid)));
  const summaries = await Promise.all([...friendIds].map(async (id) => {
    if (await isBlockedEitherWay(uid, id)) return undefined;
    return (await adminDb.collection('userSummaries').doc(id).get()).data();
  }));
  return {
    friendships: friendships.docs.map(doc => doc.data()),
    incomingRequests: incoming.docs.map(doc => doc.data()),
    outgoingRequests: outgoing.docs.map(doc => doc.data()),
    blockedUsers: blocked.docs.map(doc => doc.data()),
    friendSummaries: summaries.filter(Boolean),
  };
}

export async function handleClientStorage(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  parseBody: () => Promise<unknown>,
) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const user = await authenticateRequest(req as Request, true);
    if (!user) throw new ClientStorageError(401, 'Sign in to access your data.');

    const match = /^\/api\/storage\/(profile|practiceLogs|contests|notifications|friends)(?:\/([A-Za-z0-9_-]{1,180}))?$/.exec(pathname);
    if (!match) throw new ClientStorageError(404, 'Data route not found.');
    const [, resource, id] = match;
    const method = req.method;

    if (!id && method === 'GET') {
      if (resource === 'profile') {
        const profile = await adminDb.collection('users').doc(user.uid).get();
        res.end(JSON.stringify(profile.data() ?? null));
        return;
      }
      if (resource === 'friends') {
        res.end(JSON.stringify(await listFriends(user.uid)));
        return;
      }
      const result = await adminDb.collection(resource).where('userId', '==', user.uid).get();
      res.end(JSON.stringify(result.docs.map(doc => doc.data())));
      return;
    }

    if (!id || resource === 'profile' || resource === 'friends') {
      throw new ClientStorageError(405, 'Method not supported.');
    }
    if (method !== 'POST' && method !== 'PUT' && method !== 'DELETE') {
      throw new ClientStorageError(405, 'Method not supported.');
    }
    if (resource === 'notifications' && method === 'POST') {
      throw new ClientStorageError(405, 'Method not supported.');
    }
    if (resource === 'practiceLogs' && method === 'DELETE') {
      throw new ClientStorageError(405, 'Use the practice log reconciliation endpoint to delete.');
    }

    const body = method === 'DELETE' || resource === 'notifications' ? {} : await parseBody();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new ClientStorageError(400, 'Invalid request.');
    }

    const ref = adminDb.collection(resource).doc(id);
    const result = await adminDb.runTransaction(async (transaction) => {
      const current = (await transaction.get(ref)).data();
      if (current && current.userId !== user.uid) {
        throw new ClientStorageError(404, 'Record not found.');
      }
      if (method === 'POST' && current) {
        return current; // An ambiguous network failure can be retried with the same ID.
      }
      if (method !== 'POST' && !current) {
        if (method === 'DELETE') return null;
        throw new ClientStorageError(404, 'Record not found.');
      }
      if (method === 'DELETE') {
        transaction.delete(ref);
        return null;
      }
      if (resource === 'notifications') {
        transaction.update(ref, { read: true });
        return { ...current, read: true };
      }

      const allowed = resource === 'practiceLogs' ? practiceFields : contestFields;
      const updates = Object.fromEntries(Object.entries(body).filter(([field]) => allowed.includes(field)));
      const now = new Date().toISOString();
      const data: Record<string, unknown> = {
        ...current, ...updates, id, userId: user.uid, createdAt: current?.createdAt ?? now, updatedAt: now,
      };
      if (resource === 'practiceLogs') {
        if (typeof data.activeMinutes !== 'number' || !Number.isFinite(data.activeMinutes) ||
            data.activeMinutes < 1 || data.activeMinutes > 1440 ||
            typeof data.problemTitle !== 'string' || data.problemTitle.length > 150) {
          throw new ClientStorageError(400, 'Invalid practice title or duration.');
        }
      } else if (typeof data.name !== 'string' || data.name.length > 150 || typeof data.platform !== 'string') {
        throw new ClientStorageError(400, 'Invalid contest name or platform.');
      }
      transaction.set(ref, data);
      return data;
    });
    res.end(JSON.stringify(result));
  } catch (error) {
    if (error instanceof ClientStorageError || error instanceof SyntaxError) {
      res.statusCode = error instanceof ClientStorageError ? error.status : 400;
      res.end(JSON.stringify({ error: error.message }));
      return;
    }
    console.error('Client storage operation failed:', error instanceof Error ? error.name : 'UnknownError');
    res.statusCode = 503;
    res.end(JSON.stringify({ error: 'Could not access saved data. Please try again.' }));
  }
}
