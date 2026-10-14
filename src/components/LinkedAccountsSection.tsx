import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { PLATFORMS, PLATFORMS_MAP, normalizePlatform, PlatformMetadata } from '../lib/platformRegistry';
import { LinkedAccount, VerificationStatus } from '../types';
import {
  Link2,
  Plus,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  ShieldCheck,
  Search,
  Check,
  Info,
  Clock
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';

interface LinkedAccountsSectionProps {
  linkedAccounts?: Record<string, LinkedAccount>;
  visibility?: 'public' | 'friends' | 'private';
  onUpdateAccounts: (accounts: Record<string, LinkedAccount>) => Promise<void>;
  onUpdateVisibility: (visibility: 'public' | 'friends' | 'private') => void;
  isSaving?: boolean;
}

export const LinkedAccountsSection: React.FC<LinkedAccountsSectionProps> = ({
  linkedAccounts = {},
  visibility = 'friends',
  onUpdateAccounts,
  onUpdateVisibility
}) => {
  const { user, isDemoMode } = useAuth();
  const [isAdding, setIsAdding] = useState(false);
  const [selectedPlatformId, setSelectedPlatformId] = useState<string>('codeforces');
  const [handleInput, setHandleInput] = useState('');
  const [customNameInput, setCustomNameInput] = useState('');
  const [platformSearch, setPlatformSearch] = useState('');
  const [isSyncing, setIsSyncing] = useState<Record<string, boolean>>({});
  const [statusMessage, setStatusMessage] = useState<{ platformId: string; message: string; isError?: boolean } | null>(null);

  const filteredPlatforms = PLATFORMS.filter(
    (p) =>
      p.name.toLowerCase().includes(platformSearch.toLowerCase()) ||
      p.shortName.toLowerCase().includes(platformSearch.toLowerCase()) ||
      p.aliases.some((a) => a.toLowerCase().includes(platformSearch.toLowerCase()))
  );

  const selectedPlatform = PLATFORMS_MAP.get(selectedPlatformId) || PLATFORMS[0];

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanHandle = handleInput.trim();
    if (!cleanHandle) return;

    const platformKey = selectedPlatform.id === 'custom' && customNameInput.trim()
      ? `custom_${customNameInput.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_')}`
      : selectedPlatform.id;

    const profileUrl = selectedPlatform.profileUrlTemplate
      ? selectedPlatform.profileUrlTemplate.replace('{handle}', encodeURIComponent(cleanHandle))
      : undefined;

    const newAccount: LinkedAccount = {
      platformId: platformKey,
      handle: cleanHandle,
      profileUrl,
      verificationStatus: 'self_reported',
      syncStatus: selectedPlatform.syncSupported ? 'idle' : 'manual_only',
      historyCoverage: selectedPlatform.syncLimitations
    };

    const updated = {
      ...linkedAccounts,
      [platformKey]: newAccount
    };

    await onUpdateAccounts(updated);
    setHandleInput('');
    setCustomNameInput('');
    setIsAdding(false);
    setStatusMessage({
      platformId: platformKey,
      message: `Added ${selectedPlatform.name} account. Handle is saved as self-reported.`
    });
    setTimeout(() => setStatusMessage(null), 5000);
  };

  const handleRemoveAccount = async (platformId: string) => {
    const updated = { ...linkedAccounts };
    delete updated[platformId];
    await onUpdateAccounts(updated);
  };

  const handleValidateAccount = async (account: LinkedAccount) => {
    setIsSyncing((prev) => ({ ...prev, [account.platformId]: true }));
    setStatusMessage(null);

    try {
      const res = await apiFetch(`/api/platforms/validate-handle?platform=${account.platformId}&handle=${encodeURIComponent(account.handle)}`);
      const data = await res.json();

      if (data.exists) {
        const updated = {
          ...linkedAccounts,
          [account.platformId]: {
            ...account,
            verificationStatus: 'profile_validated' as VerificationStatus,
            lastValidatedAt: new Date().toISOString(),
            profileUrl: data.profileUrl || account.profileUrl,
            rating: data.userInfo?.rating || account.rating,
            rank: data.userInfo?.rank || account.rank,
            solvesCount: data.userInfo?.solvedCount !== undefined ? data.userInfo.solvedCount : account.solvesCount
          }
        };
        await onUpdateAccounts(updated);
        setStatusMessage({
          platformId: account.platformId,
          message: `Public profile verified on ${normalizePlatform(account.platformId).name}. (Note: Profile exists, ownership not verified).`
        });
      } else {
        setStatusMessage({
          platformId: account.platformId,
          message: data.error || 'Profile could not be found on platform.',
          isError: true
        });
      }
    } catch (err: any) {
      setStatusMessage({
        platformId: account.platformId,
        message: `Validation request failed: ${err.message}`,
        isError: true
      });
    } finally {
      setIsSyncing((prev) => ({ ...prev, [account.platformId]: false }));
      setTimeout(() => setStatusMessage(null), 6000);
    }
  };

  const handleSyncAccount = async (account: LinkedAccount) => {
    const platform = normalizePlatform(account.platformId);
    if (!platform.syncSupported) return;

    setIsSyncing((prev) => ({ ...prev, [account.platformId]: true }));
    setStatusMessage(null);

    // Isolate Demo Mode: simulate local sync without writing real Firestore documents
    if (isDemoMode) {
      await new Promise((r) => setTimeout(r, 600));
      const simulatedCount = (account.solvesCount || 20) + 2;
      const updated = {
        ...linkedAccounts,
        [account.platformId]: {
          ...account,
          syncStatus: 'success' as const,
          lastSyncedAt: new Date().toISOString(),
          solvesCount: simulatedCount,
          verificationStatus: 'profile_validated' as const
        }
      };
      await onUpdateAccounts(updated);
      setIsSyncing((prev) => ({ ...prev, [account.platformId]: false }));
      setStatusMessage({
        platformId: account.platformId,
        message: `Demo Mode: Simulated sync for ${platform.name}. Real accounts remain isolated.`
      });
      setTimeout(() => setStatusMessage(null), 5000);
      return;
    }

    if (!user) {
      setIsSyncing((prev) => ({ ...prev, [account.platformId]: false }));
      setStatusMessage({
        platformId: account.platformId,
        message: 'You must be signed in to sync linked accounts.',
        isError: true
      });
      setTimeout(() => setStatusMessage(null), 5000);
      return;
    }

    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch(`/api/platforms/sync?platform=${account.platformId}&handle=${encodeURIComponent(account.handle)}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${idToken}`,
          'Content-Type': 'application/json'
        }
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        const updated = {
          ...linkedAccounts,
          [account.platformId]: {
            ...account,
            ...data.linkedAccount,
            syncStatus: 'success' as const,
            lastSyncedAt: new Date().toISOString()
          }
        };
        await onUpdateAccounts(updated);
        setStatusMessage({
          platformId: account.platformId,
          message: data.message || `Synced solves from ${platform.name}!`
        });
      } else {
        setStatusMessage({
          platformId: account.platformId,
          message: data.error || data.message || `Sync failed (HTTP ${res.status}).`,
          isError: true
        });
      }
    } catch (err: any) {
      setStatusMessage({
        platformId: account.platformId,
        message: `Sync network error: ${err.message}`,
        isError: true
      });
    } finally {
      setIsSyncing((prev) => ({ ...prev, [account.platformId]: false }));
      setTimeout(() => setStatusMessage(null), 7000);
    }
  };

  const accountList = Object.values(linkedAccounts);

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-5">
      {/* Header and Visibility Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">Linked Accounts &amp; Multi-Platform Sync</h3>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Connect handles across 30 supported competitive programming platforms
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-400">Visibility:</label>
          <select
            value={visibility}
            onChange={(e) => onUpdateVisibility(e.target.value as any)}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-white focus:outline-none"
          >
            <option value="public">Public</option>
            <option value="friends">Friends Only</option>
            <option value="private">Private (Only You)</option>
          </select>
        </div>
      </div>

      {/* Account List */}
      {accountList.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center space-y-2">
          <Link2 className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-xs text-slate-400">No linked accounts yet.</p>
          <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
            Link your handles on Codeforces, LeetCode, AtCoder, CSES, and 26+ other judges to track deduplicated solves and compare stats.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {accountList.map((acc) => {
            const platform = normalizePlatform(acc.platformId);
            const syncing = !!isSyncing[acc.platformId];

            return (
              <div
                key={acc.platformId}
                className="rounded-2xl border border-slate-800/90 bg-slate-850/80 p-4 space-y-3 transition hover:border-slate-700"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-bold text-xs text-white shadow-sm"
                      style={{ backgroundColor: platform.color || '#3B82F6' }}
                    >
                      {platform.shortName.slice(0, 3)}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white text-sm">{platform.name}</span>
                        {acc.profileUrl && (
                          <a
                            href={acc.profileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-slate-400 hover:text-cyan-400 transition"
                            title="Open public profile"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                      <span className="text-xs font-mono text-cyan-300">@{acc.handle}</span>
                    </div>
                  </div>

                  {/* Badges */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {acc.verificationStatus === 'ownership_verified' ? (
                      <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" />
                        <span>Ownership Verified</span>
                      </span>
                    ) : acc.verificationStatus === 'profile_validated' ? (
                      <span className="rounded-full bg-blue-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-blue-300 border border-blue-500/30 flex items-center gap-1" title="Public profile exists on platform. Does not verify ownership.">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Validated Profile</span>
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-400 border border-slate-700">
                        Self-Reported
                      </span>
                    )}

                    {platform.syncSupported ? (
                      <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 border border-emerald-500/20">
                        Auto Sync
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-400 border border-slate-700">
                        Manual Tracking Only
                      </span>
                    )}
                  </div>
                </div>

                {/* Metrics / Status info */}
                <div className="flex flex-wrap items-center justify-between text-xs text-slate-400 gap-2 pt-1 border-t border-slate-800/60">
                  <div className="flex items-center gap-4 flex-wrap">
                    {acc.rating !== undefined && (
                      <span>
                        Rating: <strong className="text-white font-mono">{acc.rating}</strong>
                      </span>
                    )}
                    {acc.rank && (
                      <span>
                        Rank: <strong className="text-white font-mono">{acc.rank}</strong>
                      </span>
                    )}
                    {acc.solvesCount !== undefined && (
                      <span>
                        Solves: <strong className="text-emerald-400 font-mono">{acc.solvesCount}</strong>
                      </span>
                    )}
                    {acc.lastSyncedAt && (
                      <span className="flex items-center gap-1 text-[11px] text-slate-500">
                        <Clock className="w-3 h-3" />
                        Synced {new Date(acc.lastSyncedAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2">
                    {acc.verificationStatus === 'self_reported' && (
                      <button
                        type="button"
                        onClick={() => handleValidateAccount(acc)}
                        disabled={syncing}
                        className="rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1 text-xs font-medium text-slate-200 transition disabled:opacity-50"
                      >
                        {syncing ? 'Validating...' : 'Validate Profile'}
                      </button>
                    )}

                    {platform.syncSupported && (
                      <button
                        type="button"
                        onClick={() => handleSyncAccount(acc)}
                        disabled={syncing}
                        className="flex items-center gap-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/30 px-2.5 py-1 text-xs font-semibold transition disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
                        <span>{syncing ? 'Syncing...' : 'Sync Now'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleRemoveAccount(acc.platformId)}
                      className="rounded-lg p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                      title="Remove linked account"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Platform coverage note */}
                {acc.historyCoverage && (
                  <p className="text-[10px] text-slate-500 leading-relaxed italic">
                    Coverage: {acc.historyCoverage}
                  </p>
                )}

                {/* Per-platform status message */}
                {statusMessage && statusMessage.platformId === acc.platformId && (
                  <div className={`p-2.5 rounded-xl text-xs border ${
                    statusMessage.isError
                      ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  }`}>
                    {statusMessage.message}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add New Account Form / Button */}
      {!isAdding ? (
        <button
          type="button"
          onClick={() => setIsAdding(true)}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 hover:border-slate-500 bg-slate-850/50 py-3 text-xs font-semibold text-slate-300 hover:text-white transition"
        >
          <Plus className="w-4 h-4 text-emerald-400" />
          <span>Link Another Platform Account</span>
        </button>
      ) : (
        <form onSubmit={handleAddAccount} className="rounded-2xl border border-slate-700 bg-slate-850 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white">Add Platform Handle</span>
            <button
              type="button"
              onClick={() => setIsAdding(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Cancel
            </button>
          </div>

          {/* Searchable Platform Selector */}
          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Select Platform (30 Supported):</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-500" />
              <input
                type="text"
                value={platformSearch}
                onChange={(e) => setPlatformSearch(e.target.value)}
                placeholder="Search platforms (e.g. Codeforces, LeetCode, CSES, VJudge...)"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 text-xs text-white focus:outline-none"
              />
            </div>

            <div className="max-h-36 overflow-y-auto space-y-1 rounded-xl border border-slate-800 bg-slate-900/80 p-1.5">
              {filteredPlatforms.map((p) => {
                const isSelected = selectedPlatformId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlatformId(p.id);
                      setPlatformSearch('');
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-left transition ${
                      isSelected
                        ? 'bg-emerald-600/20 text-emerald-300 font-semibold'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <span>{p.name}</span>
                    <span className="text-[10px] text-slate-500">
                      {p.syncSupported ? 'Auto Sync' : 'Manual only'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected platform indicator */}
          <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-300">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: selectedPlatform.color }}
            />
            <span className="font-semibold text-white">{selectedPlatform.name}</span>
            <span className="text-[11px] text-slate-400 ml-auto">
              {selectedPlatform.syncSupported ? 'Automatic sync available' : 'Manual tracking only'}
            </span>
          </div>

          {selectedPlatform.id === 'custom' && (
            <div className="space-y-1">
              <label className="text-xs text-slate-400">Custom Platform Name:</label>
              <input
                type="text"
                value={customNameInput}
                onChange={(e) => setCustomNameInput(e.target.value)}
                placeholder="e.g. University OJ, Private Contest Platform"
                required
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:outline-none"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs text-slate-400">Platform Handle / Username:</label>
            <input
              type="text"
              value={handleInput}
              onChange={(e) => setHandleInput(e.target.value)}
              placeholder="e.g. tourist, neal, or your public handle"
              required
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsAdding(false)}
              className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white shadow-md transition"
            >
              Save Linked Account
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
