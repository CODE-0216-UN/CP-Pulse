import { PlatformAdapter, PlatformSyncResult } from './types';
import { codeforcesAdapter } from './codeforcesAdapter';
import { leetcodeAdapter } from './leetcodeAdapter';
import { atcoderAdapter } from './atcoderAdapter';
import { PLATFORMS_MAP, normalizePlatform } from '../../lib/platformRegistry';

export * from './types';

const ADAPTERS = new Map<string, PlatformAdapter>([
  ['codeforces', codeforcesAdapter],
  ['leetcode', leetcodeAdapter],
  ['atcoder', atcoderAdapter]
]);

export function getPlatformAdapter(platformId: string): PlatformAdapter | null {
  const norm = normalizePlatform(platformId);
  return ADAPTERS.get(norm.id) || null;
}

export function isPlatformSyncSupported(platformId: string): boolean {
  const norm = normalizePlatform(platformId);
  return ADAPTERS.has(norm.id);
}

/**
 * Validates a user handle on any platform.
 * If sync is supported, calls the adapter.
 * If manual tracking only, returns basic existence check based on standard profile pattern.
 */
export async function validatePlatformHandle(platformId: string, handle: string) {
  const clean = handle.trim();
  const platform = normalizePlatform(platformId);
  const adapter = ADAPTERS.get(platform.id);

  if (adapter) {
    return adapter.validateHandle(clean);
  }

  // Fallback for manual-only platforms - do not claim verified existence merely from a URL template
  if (!clean) {
    return { exists: false, error: 'Handle cannot be empty.' };
  }

  const profileUrl = platform.profileUrlTemplate
    ? platform.profileUrlTemplate.replace('{handle}', encodeURIComponent(clean))
    : undefined;

  return {
    exists: false,
    profileUrl,
    error: `Manual tracking only. Public existence on ${platform.name} cannot be automatically verified without an API.`
  };
}

/**
 * Syncs user data for a platform.
 * Returns honest failure for manual-only platforms without pretending to sync.
 */
export async function syncPlatformUserData(platformId: string, handle: string): Promise<PlatformSyncResult> {
  const clean = handle.trim();
  const platform = normalizePlatform(platformId);
  const adapter = ADAPTERS.get(platform.id);

  if (!adapter) {
    return {
      success: false,
      platformId: platform.id,
      handle: clean,
      submissions: [],
      historyCoverage: 'Manual tracking only',
      error: `Automatic sync is not available for ${platform.name}. ${platform.syncLimitations || 'Manual tracking only.'}`
    };
  }

  return adapter.fetchUserData(clean);
}
