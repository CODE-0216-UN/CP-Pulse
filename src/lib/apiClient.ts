/**
 * Centralized API Client for CP Pulse
 * Resolves API requests against VITE_API_BASE_URL (for decoupled frontend/backend deployments e.g. Vercel + Oracle VM)
 * Defaults to same-origin ("") for unified development or reverse-proxy deployments.
 */

const getEnvBaseUrl = (): string => {
  try {
    if (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_BASE_URL) {
      return (import.meta as any).env.VITE_API_BASE_URL;
    }
  } catch {}
  try {
    if (typeof process !== 'undefined' && process.env?.VITE_API_BASE_URL) {
      return process.env.VITE_API_BASE_URL;
    }
  } catch {}
  return '';
};

const RAW_API_BASE = getEnvBaseUrl();
export const API_BASE_URL = RAW_API_BASE.replace(/\/+$/, '');

export function buildApiUrl(path: string, customBaseUrl?: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const base = customBaseUrl !== undefined ? customBaseUrl.replace(/\/+$/, '') : API_BASE_URL;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const url = buildApiUrl(path);
  const options: RequestInit = { ...init };
  if (API_BASE_URL && !options.credentials) {
    options.credentials = 'include';
  }
  return fetch(url, options);
}
