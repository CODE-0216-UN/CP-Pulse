import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Trophy, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';

export const GuideCodeforcesModal: React.FC = () => {
  const { user, userProfile, updateProfile } = useAuth();
  const [handle, setHandle] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanHandle = handle.trim();
    if (!cleanHandle) {
      setErrorMsg('Codeforces handle is required.');
      return;
    }

    setIsValidating(true);
    setErrorMsg(null);

    try {
      // Validate that public Codeforces profile exists
      const res = await apiFetch(`/api/platforms/validate-handle?platform=codeforces&handle=${encodeURIComponent(cleanHandle)}`);
      const data = await res.json().catch(() => ({}));

      if (!data.exists) {
        setErrorMsg(data.error || `Codeforces handle "${cleanHandle}" was not found. Please verify the spelling.`);
        setIsValidating(false);
        return;
      }

      const verifiedHandle = data.userInfo?.handle || cleanHandle;

      // Update via updateProfile (persists to Firestore users doc and syncs profile)
      await updateProfile({
        codeforcesHandle: verifiedHandle
      });

      setSuccessMsg(`Codeforces handle @${verifiedHandle} connected! Your existing data has been preserved.`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to link Codeforces handle. Please try again.');
    } finally {
      setIsValidating(false);
    }
  };

  return (
    <div className="pulse-onboarding-overlay bg-black/80 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-labelledby="codeforces-setup-title" className="pulse-onboarding-card w-full max-w-md rounded-3xl border border-emerald-500/30 bg-slate-900 p-6 sm:p-7 shadow-2xl text-slate-100 animate-in fade-in duration-200">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <Trophy className="w-6 h-6" />
          </div>
          <div>
            <h2 id="codeforces-setup-title" className="text-lg font-bold text-white tracking-tight">Connect Codeforces Handle</h2>
            <p className="text-xs text-slate-400">Required for official rating &amp; contest analytics</p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-850 p-3.5 text-xs text-slate-300 leading-relaxed">
          CP Pulse requires a public Codeforces handle for every active programmer.
          <strong className="block text-emerald-400 mt-1">All your existing practice logs, streaks, and personal data are safe and preserved.</strong>
        </div>

        {errorMsg && (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3 text-xs text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="codeforces-setup-handle" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Codeforces Handle <span className="text-rose-400">*</span>
            </label>
            <input
              id="codeforces-setup-handle"
              type="text"
              required
              value={handle}
              onChange={(e) => {
                setHandle(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="e.g. tourist, ecnerwala"
              maxLength={50}
              className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
            <p className="mt-1.5 text-[11px] text-slate-400 leading-normal">
              Public profile will be validated via Codeforces REST API. (Note: Public existence confirms the account exists on Codeforces; ownership is not verified).
            </p>
          </div>

          <button
            type="submit"
            disabled={isValidating || !handle.trim()}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 px-4 py-3 text-sm font-bold text-white transition disabled:opacity-40 shadow-lg active:scale-98"
          >
            {isValidating ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Validating with Codeforces...</span>
              </>
            ) : (
              <span>Save &amp; Continue</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
