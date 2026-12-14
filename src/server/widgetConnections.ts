import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Request } from 'express';
import { adminDb, authenticateRequest } from './firebaseAdmin';
import { getAuthenticatedWidgetSummary } from './widgetService';

const PAIR_WINDOW_MS = 5 * 60 * 1000;
const DEVICE_IDLE_MS = 60 * 24 * 60 * 60 * 1000;
const RENEW_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const connections = adminDb.collection('widgetConnections');

class WidgetRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function scopedDigest(req: IncomingMessage, prefix: 'cppair_' | 'cpwidget_') {
  const value = req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]+)$/)?.[1] || '';
  return value.startsWith(prefix) && value.length === prefix.length + 43 ? digest(value) : null;
}

function activeProfile(profile: FirebaseFirestore.DocumentData | undefined) {
  return profile && !profile.locked && !profile.deletionInProgress;
}

async function widgetSnapshot(uid: string) {
  const summary = await getAuthenticatedWidgetSummary(uid);
  const contestTime = Date.parse(summary.nextContest?.startTime ?? '');
  return {
    v: 1,
    streak: Math.max(0, Math.min(9999, summary.streaks.currentDailyStreak)),
    percent: summary.streaks.weeklyPercent,
    goal: summary.streaks.weeklyGoalProgress.slice(0, 32),
    contest: String(summary.nextContest?.name ?? 'No upcoming contest').slice(0, 90),
    contestTime: Number.isFinite(contestTime) ? new Date(contestTime).toISOString() : '',
    updated: summary.generatedAt
  };
}

export async function handleWidgetConnection(req: IncomingMessage, res: ServerResponse, path: string) {
  const send = (status: number, body: object) => {
    res.statusCode = status;
    res.end(JSON.stringify(body));
  };
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    if (path === '/api/widget-connection') {
      const user = await authenticateRequest(req as Request, true);
      if (!user) throw new WidgetRequestError(401, 'Sign in to manage your Android widget.');
      const ref = connections.doc(user.uid);
      if (req.method === 'DELETE') {
        await ref.delete();
        return send(200, { connected: false });
      }
      if (req.method !== 'GET' && req.method !== 'POST') throw new WidgetRequestError(405, 'Method not supported.');
      const profile = (await adminDb.collection('users').doc(user.uid).get()).data();
      if (!activeProfile(profile)) throw new WidgetRequestError(403, 'Complete account setup to connect a widget.');
      if (req.method === 'GET') {
        const current = (await ref.get()).data();
        const connected = Boolean(current?.deviceDigest && current.deviceUntil > Date.now()
          && current.deviceSince >= (profile?.sessionsRevokedAt ?? 0));
        return send(200, { connected });
      }

      const code = 'cppair_' + randomBytes(32).toString('base64url');
      const expiresAt = Date.now() + PAIR_WINDOW_MS;
      await ref.set({ pairDigest: digest(code), pairUntil: expiresAt }, { merge: true });
      return send(200, { code, expiresAt });
    }

    if (path === '/api/widget-connection/claim') {
      if (req.method !== 'POST') throw new WidgetRequestError(405, 'Method not supported.');
      const key = scopedDigest(req, 'cppair_');
      const expired = new WidgetRequestError(401, 'This connection link expired. Open Profile to make a new one.');
      if (!key) throw expired;
      const match = (await connections.where('pairDigest', '==', key).limit(1).get()).docs[0];
      if (!match) throw expired;

      const deviceToken = 'cpwidget_' + randomBytes(32).toString('base64url');
      await adminDb.runTransaction(async transaction => {
        const current = (await transaction.get(match.ref)).data();
        const profile = (await transaction.get(adminDb.collection('users').doc(match.id))).data();
        const now = Date.now();
        if (current?.pairDigest !== key || current.pairUntil <= now || !activeProfile(profile)
          || current.pairUntil - PAIR_WINDOW_MS < (profile?.sessionsRevokedAt ?? 0)) throw expired;
        transaction.set(match.ref, {
          deviceDigest: digest(deviceToken),
          deviceSince: now,
          deviceUntil: now + DEVICE_IDLE_MS
        });
      });
      return send(200, { deviceToken });
    }

    if (req.method !== 'GET' && req.method !== 'DELETE') throw new WidgetRequestError(405, 'Method not supported.');
    const key = scopedDigest(req, 'cpwidget_');
    const disconnected = new WidgetRequestError(401, 'Reconnect your widget in CP Pulse.');
    if (!key) throw disconnected;
    const match = (await connections.where('deviceDigest', '==', key).limit(1).get()).docs[0];
    if (!match) throw disconnected;
    const device = match.data();

    if (req.method === 'DELETE') {
      await adminDb.runTransaction(async transaction => {
        const current = (await transaction.get(match.ref)).data();
        if (current?.deviceDigest === key) {
          transaction.set(match.ref, {
            ...(current.pairDigest && { pairDigest: current.pairDigest, pairUntil: current.pairUntil })
          });
        }
      });
      return send(200, { connected: false });
    }

    const profile = (await adminDb.collection('users').doc(match.id).get()).data();
    if (!activeProfile(profile) || device.deviceUntil <= Date.now()
      || device.deviceSince < (profile?.sessionsRevokedAt ?? 0)) throw disconnected;
    const snapshot = await widgetSnapshot(match.id);
    if (device.deviceUntil - Date.now() < RENEW_WINDOW_MS) {
      await adminDb.runTransaction(async transaction => {
        const current = (await transaction.get(match.ref)).data();
        if (current?.deviceDigest !== key || current.deviceUntil <= Date.now()) throw disconnected;
        transaction.update(match.ref, { deviceUntil: Date.now() + DEVICE_IDLE_MS });
      });
    }
    return send(200, snapshot);
  } catch (error) {
    if (error instanceof WidgetRequestError) return send(error.status, { error: error.message });
    return send(503, { error: 'Widget service is temporarily unavailable. Try again soon.' });
  }
}
