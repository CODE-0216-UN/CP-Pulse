import type { User } from 'firebase/auth';
import { apiFetch } from './apiClient';

type Resource = 'profile' | 'practiceLogs' | 'contests' | 'notifications' | 'friends';
const refreshEvents = new EventTarget();

export class ClientStorageRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function request<T>(user: User, path: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(`/api/storage/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${await user.getIdToken()}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new ClientStorageRequestError(response.status, body?.error ?? `Storage request failed (HTTP ${response.status}).`);
  return body as T;
}

export function getSavedProfile<T>(user: User) {
  return request<T | null>(user, 'profile', { cache: 'no-store' });
}

export function watchSavedData<T>(
  user: User,
  resource: Resource,
  onData: (data: T) => void,
  onError: (error: unknown) => void,
) {
  const controller = new AbortController();
  let running = false;
  let repeat = false;

  const load = async () => {
    if (document.hidden || controller.signal.aborted) return;
    if (running) {
      repeat = true;
      return;
    }
    running = true;
    try {
      const data = await request<T>(user, resource, { signal: controller.signal, cache: 'no-store' });
      if (!controller.signal.aborted && !repeat) onData(data);
    } catch (error) {
      if (!controller.signal.aborted && !repeat) onError(error);
    } finally {
      running = false;
      if (repeat) {
        repeat = false;
        void load();
      }
    }
  };

  void load();
  refreshEvents.addEventListener(resource, load);
  document.addEventListener('visibilitychange', load);
  window.addEventListener('online', load);
  const interval = window.setInterval(load, 30_000);
  return () => {
    controller.abort();
    window.clearInterval(interval);
    refreshEvents.removeEventListener(resource, load);
    document.removeEventListener('visibilitychange', load);
    window.removeEventListener('online', load);
  };
}

export function refreshSavedData(resource: Resource) {
  refreshEvents.dispatchEvent(new Event(resource));
}

export async function changeSavedData<T>(
  user: User,
  resource: Resource,
  id: string,
  method: 'POST' | 'PUT' | 'DELETE',
  body?: unknown,
) {
  const data = await request<T>(user, `${resource}/${encodeURIComponent(id)}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  refreshSavedData(resource);
  return data;
}
