import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { ShieldCheck, ShieldAlert, Copy, Check, RefreshCw, ExternalLink, Clock, AlertCircle } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';

interface CodeforcesOwnershipCardProps {
  handle: string;
  isVerified: boolean;
  onVerificationSuccess?: () => void;
}

export const CodeforcesOwnershipCard: React.FC<CodeforcesOwnershipCardProps> = ({
  handle,
  isVerified,
  onVerificationSuccess
}) => {
  const { user } = useAuth();
  const [challenge, setChallenge] = useState<{
    token: string;
    expectedField: string;
    expiresAt: number;
    maxAttempts: number;
    operationId: string;
    instructions: string;
    status?: string;
  } | null>(null);

  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [remainingAttempts, setRemainingAttempts] = useState<number>(5);
  const [copied, setCopied] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [importInProgress, setImportInProgress] = useState(false);

  // Timer countdown
  useEffect(() => {
    if (!challenge) {
      setTimeLeft(0);
      return;
    }
    const updateCountdown = () => {
      const remainingSec = Math.max(0, Math.floor((challenge.expiresAt - Date.now()) / 1000));
      setTimeLeft(remainingSec);
    };
    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [challenge]);

  const handleStartChallenge = async () => {
    if (!user || !handle) return;
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/codeforces/ownership/start-challenge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ handle })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to start verification challenge.');
      }
      setChallenge(data.challenge);
      setImportInProgress(['proof_verified', 'importing', 'recalculating', 'failed_retryable'].includes(data.challenge.status));
      setRemainingAttempts(data.challenge.maxAttempts || 5);
    } catch (err: any) {
      setError(err.message || 'Error initiating challenge.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmOwnership = async () => {
    if (!user || !challenge) return;
    setVerifying(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/codeforces/ownership/verify-challenge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ operationId: challenge.operationId })
      });
      const data = await res.json();
      if (!res.ok || !data.verified) {
        if (data.remainingAttempts !== undefined) {
          setRemainingAttempts(data.remainingAttempts);
        }
        throw new Error(data.error || 'Ownership verification failed.');
      }
      if (data.status === 'importing') {
        const saved = Number(data.importProgress?.submissionsFetched || 0);
        setImportInProgress(true);
        setSuccessMsg(`Ownership confirmed. History import is still running — ${saved.toLocaleString()} submissions saved. Click Continue History Import until it finishes.`);
        return;
      }
      setImportInProgress(false);
      setSuccessMsg(`Ownership verified! Imported ${data.newSolvesImported || 0} unique solved problems. Level and ranks updated.`);
      setChallenge(null);
      if (onVerificationSuccess) onVerificationSuccess();
    } catch (err: any) {
      setError(err.message || 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  const handleCancelChallenge = () => {
    setChallenge(null);
    setError(null);
  };

  const handleCopyToken = () => {
    if (!challenge) return;
    navigator.clipboard.writeText(challenge.token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const formatCountdown = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-850/70 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {isVerified ? (
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-amber-400" />
          )}
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-white tracking-tight">Codeforces Account Ownership</h4>
              <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold border ${
                isVerified
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
              }`}>
                {isVerified ? 'Ownership Verified' : 'Public Profile Validated (Unverified)'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Handle: <strong className="text-slate-200">@{handle}</strong>
              {!isVerified && ' — Unverified public handles give 0 competitive XP, 0 initial level, and 0 solving rank.'}
            </p>
          </div>
        </div>

        {!isVerified && !challenge && (
          <button
            type="button"
            onClick={handleStartChallenge}
            disabled={loading}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white transition active:scale-95 disabled:opacity-50 shrink-0"
          >
            {loading ? 'Starting...' : 'Verify Codeforces Ownership'}
          </button>
        )}
      </div>

      {successMsg && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 text-xs text-emerald-300 flex items-center gap-2 animate-in fade-in">
          <Check className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 text-xs text-rose-300 flex items-start gap-2 animate-in fade-in">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p>{error}</p>
            {challenge && (
              <p className="text-[11px] text-rose-400">
                Remaining attempts before challenge resets: <strong>{remainingAttempts}</strong>
              </p>
            )}
          </div>
        </div>
      )}

      {challenge && (
        <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-4 space-y-3.5 animate-in fade-in">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider">
              {importInProgress ? 'Step 2: Import Full Codeforces History' : 'Step 1: Set Profile Token on Codeforces'}
            </span>
            {!importInProgress && <div className="flex items-center gap-1.5 text-xs font-mono text-amber-400">
              <Clock className="w-3.5 h-3.5" />
              <span>Expires in {formatCountdown(timeLeft)}</span>
            </div>}
          </div>

          {importInProgress ? (
            <p className="text-xs text-slate-300 leading-relaxed">
              Your ownership is confirmed. Continue the saved import until your complete history, XP, Level and ranks are ready. Retrying will not duplicate XP.
            </p>
          ) : <><p className="text-xs text-slate-300 leading-relaxed">
            Go to your{' '}
            <a
              href="https://codeforces.com/settings/social"
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-400 hover:underline font-semibold inline-flex items-center gap-1"
            >
              Codeforces Social Settings <ExternalLink className="w-3 h-3" />
            </a>
            , temporarily set your <strong>Organization</strong> or <strong>First Name</strong> to the secure token below, and save changes on Codeforces.
          </p>

          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800">
            <span className="text-xs font-mono font-bold text-emerald-400 select-all flex-1 truncate">
              {challenge.token}
            </span>
            <button
              type="button"
              onClick={handleCopyToken}
              className="flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-750 px-2.5 py-1 text-xs font-semibold text-slate-200 transition"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div></>}

          <div className="flex items-center justify-between pt-2 border-t border-indigo-500/20 flex-wrap gap-2">
            <div className="text-[11px] text-slate-400">
              Attempts remaining: <strong className="text-white">{remainingAttempts}</strong> of {challenge.maxAttempts}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancelChallenge}
                className="rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-400 hover:text-white transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmOwnership}
                disabled={verifying || (!importInProgress && timeLeft <= 0)}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white transition active:scale-95 disabled:opacity-50"
              >
                {verifying && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>{verifying ? (importInProgress ? 'Importing history...' : 'Verifying with Codeforces...') : (importInProgress ? 'Continue History Import' : 'Confirm Ownership')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
