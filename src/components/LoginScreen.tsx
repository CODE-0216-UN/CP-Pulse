import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from './PWAInstallButton';
import { CPPulseLogo } from './CPPulseLogo';
import { Flame, Trophy, Users, Shield, ArrowRight, CheckCircle2, Lock, User, KeyRound, Download, AlertCircle, RefreshCw, Copy, Check , Activity } from 'lucide-react';

export const LoginScreen: React.FC = () => {
  const {
    signInWithGoogle,
    signInWithUsernamePassword,
    signUpWithUsernamePassword,
    recoverAccount,
    toggleDemoMode,
    generatedRecoveryCodes,
    clearGeneratedRecoveryCodes
  } = useAuth();

  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'recover'>('signin');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [codeforcesHandle, setCodeforcesHandle] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [recoveryDownloaded, setRecoveryDownloaded] = useState(false);
  const [codesCopied, setCodesCopied] = useState(false);
  const [confirmedSavedCodes, setConfirmedSavedCodes] = useState(false);

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setIsGoogleSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      const code = (error as { code?: string })?.code;
      setErrorMessage(code === 'auth/popup-closed-by-user' ? 'The Google sign-in window was closed. Try again when ready.' : 'Google sign-in could not finish. Check your connection and try again.');
    } finally {
      setIsGoogleSubmitting(false);
    }
  };

  const handleUsernameAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      if (authMode === 'signin') {
        await signInWithUsernamePassword(username, password);
      } else if (authMode === 'signup') {
        if (!codeforcesHandle.trim()) {
          throw new Error("A valid public Codeforces handle is required for account creation.");
        }
        if (password !== confirmPassword) {
          throw new Error("Passwords do not match.");
        }
        await signUpWithUsernamePassword({
          username,
          displayName: displayName || username,
          password,
          codeforcesHandle: codeforcesHandle.trim()
        });
      } else if (authMode === 'recover') {
        await recoverAccount(username, recoveryCodeInput, password);
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Authentication failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyRecoveryCodes = async () => {
    if (!generatedRecoveryCodes) return;
    setErrorMessage(null);
    try {
      await navigator.clipboard.writeText(generatedRecoveryCodes.join('\n'));
      setCodesCopied(true);
      setTimeout(() => setCodesCopied(false), 3000);
    } catch {
      setErrorMessage('Clipboard access is unavailable. Download the codes instead.');
    }
  };

  const handleDownloadRecoveryCodes = () => {
    if (!generatedRecoveryCodes) return;
    const content = `CP PULSE ACCOUNT RECOVERY CODES\nAccount: ${username}\nGenerated: ${new Date().toISOString()}\n\nKeep these codes safe and offline. Each code can be used exactly once to reset your password if you ever forget it.\n\n` +
      generatedRecoveryCodes.map((code, idx) => `${idx + 1}. ${code}`).join('\n') +
      `\n\nDo not share these codes with anyone.`;

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cp_pulse_recovery_codes_${username}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    setRecoveryDownloaded(true);
  };

  // If user just signed up with username + password, show recovery codes modal
  if (generatedRecoveryCodes && generatedRecoveryCodes.length > 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 text-slate-100 p-4">
        <div className="w-full max-w-md rounded-3xl border border-slate-700 bg-slate-850 p-6 sm:p-8 shadow-2xl text-center space-y-5 animate-in fade-in zoom-in-95">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400 mx-auto">
            <KeyRound className="w-6 h-6" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-white tracking-tight">Save Your Recovery Codes</h2>
            <div className="rounded-xl bg-slate-900 border border-slate-800 p-3 text-left text-xs text-slate-300 space-y-1">
              <p className="font-semibold text-emerald-400">Notice on Account Recovery</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                CP Pulse accounts use offline one-time recovery codes instead of email or SMS OTP. 
                There is <strong>no email or phone delivery</strong>. These 8 codes are the <strong>only way</strong> to reset your password if forgotten.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 p-3.5 rounded-2xl bg-slate-900 border border-slate-800 text-xs font-mono text-emerald-300">
            {generatedRecoveryCodes.map((code, idx) => (
              <span key={idx} className="p-1.5 rounded-lg bg-slate-800/80">
                {code}
              </span>
            ))}
          </div>

          <div className="space-y-3">
            {errorMessage && <p role="alert" className="text-sm text-rose-400">{errorMessage}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleCopyRecoveryCodes}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-750 py-2.5 text-xs font-semibold text-white transition active:scale-95"
              >
                {codesCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
                <span>{codesCopied ? 'Copied to Clipboard' : 'Copy All Codes'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadRecoveryCodes}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-bold text-white shadow-md transition active:scale-95"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{recoveryDownloaded ? 'Downloaded (.txt)' : 'Download (.txt)'}</span>
              </button>
            </div>

            {/* Explicit confirmation checkbox required before dismissal */}
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer text-left">
              <input
                type="checkbox"
                checked={confirmedSavedCodes}
                onChange={(e) => setConfirmedSavedCodes(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded-sm border-slate-700 bg-slate-800 text-emerald-600 focus:ring-0"
              />
              <span className="text-[11px] text-slate-300 leading-tight">
                I have saved or downloaded these 8 recovery codes in a secure location and understand they cannot be recovered by email.
              </span>
            </label>

            <button
              disabled={!confirmedSavedCodes}
              onClick={clearGeneratedRecoveryCodes}
              className="w-full py-2.5 rounded-xl bg-emerald-600 disabled:bg-slate-800 disabled:text-slate-500 hover:bg-emerald-500 text-xs font-bold text-white transition disabled:cursor-not-allowed"
            >
              Continue to Dashboard &rarr;
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pulse-login flex flex-col p-4 sm:p-6 lg:p-8">
      {/* Top bar */}
      <header className="flex items-center justify-between max-w-4xl mx-auto w-full py-2">
        <CPPulseLogo size="md" showText={true} />
        <PWAInstallButton />
      </header>

      {/* Main hero card */}
      <main className="max-w-md mx-auto w-full my-auto py-5 space-y-4">
        <div className="space-y-2">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">Your CP workspace</h1>
          <p className="text-sm sm:text-base text-slate-400">Track practice, solves, and upcoming contests.</p>
        </div>

        {/* Auth Box */}
        <div className="rounded-3xl border border-slate-800 bg-slate-850 p-6 sm:p-7 shadow-2xl space-y-5">
          {/* Google Sign In Option */}
          <button
            type="button"
            disabled={isGoogleSubmitting || isSubmitting}
            onClick={handleGoogleSignIn}
            className="flex w-full items-center justify-center gap-3 rounded-2xl bg-white hover:bg-slate-100 py-3 px-4 text-sm font-bold text-slate-900 shadow-md transition active:scale-98"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
            </svg>
            <span>{isGoogleSubmitting ? 'Opening Google…' : 'Continue with Google'}</span>
          </button>

          <div className="relative flex items-center justify-center">
            <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-700"></div></div>
            <span className="relative bg-slate-850 px-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Or with username (no email)
            </span>
          </div>

          {/* Mode Switcher */}
          <div className="flex items-center gap-1 rounded-xl bg-slate-900 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => { setAuthMode('signin'); setErrorMessage(null); }}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition ${
                authMode === 'signin' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-400 hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setAuthMode('signup'); setErrorMessage(null); }}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition ${
                authMode === 'signup' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-400 hover:text-white'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => { setAuthMode('recover'); setErrorMessage(null); }}
              className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition ${
                authMode === 'recover' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-500 hover:text-white'
              }`}
            >
              Recover
            </button>
          </div>

          {errorMessage && (
            <div role="alert" className="flex items-center gap-2 rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-300 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Username + Password Form */}
          <form onSubmit={handleUsernameAuthSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                Username
              </label>
              <div className="relative">
                <User className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                  placeholder="e.g. tour_fan"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            {authMode === 'signup' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    Display Name
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your Display Name"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-400">
                      Codeforces Handle <span className="text-rose-400 font-bold">*</span>
                    </label>
                    <span className="text-[10px] text-slate-500">Public handle required</span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-500 font-mono">CF</span>
                    <input
                      type="text"
                      required
                      value={codeforcesHandle}
                      onChange={(e) => setCodeforcesHandle(e.target.value.trim())}
                      placeholder="e.g. tourist, Benq, errichto"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-10 pr-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500">
                    We only confirm that this public profile exists. Ownership and history are verified separately. Other handles are optional.
                  </p>
                </div>

                <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-[11px] text-amber-200 leading-relaxed">
                  This account will not use email or SMS recovery. After signup, save the eight one-time recovery codes. If you lose every code, CP Pulse cannot automatically reset your password.
                </div>
              </>
            )}

            {authMode === 'recover' && (
              <div className="rounded-xl bg-slate-800/60 p-3 text-[11px] text-slate-400 space-y-1">
                <p className="font-semibold text-slate-300">Single-Use Offline Recovery Code</p>
                <p>No email or SMS OTP. Enter your username, one of your format `CP-XXXX-XXXX` recovery codes, and your new password.</p>
              </div>
            )}

            {authMode === 'recover' && (
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  One-Time Recovery Code
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
                  <input
                    type="text"
                    required
                    value={recoveryCodeInput}
                    onChange={(e) => setRecoveryCodeInput(e.target.value.toUpperCase())}
                    placeholder="CP-XXXX-XXXX"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3.5 py-2 text-xs text-white uppercase font-mono placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                {authMode === 'recover' ? 'New Password' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            {authMode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting || isGoogleSubmitting}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-2.5 text-xs font-bold text-white shadow-md transition active:scale-98"
            >
              {isSubmitting
                ? "Processing..."
                : authMode === 'signin'
                ? "Sign In with Username"
                : authMode === 'signup'
                ? "Create Account & Generate Recovery Codes"
                : "Reset Password & Recover Account"}
            </button>
          </form>

          {/* Sandbox mode button */}
          <div className="pt-2 text-center border-t border-slate-800">
            <button
              type="button"
              onClick={() => toggleDemoMode(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-emerald-400 transition"
            >
              <span>Try demo without signing in</span>
            </button>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="text-center text-xs text-slate-500 py-3 space-y-1">
        <p className="text-[11px] text-slate-400 font-medium">Created by MD. MAHADI HASAN FAHIM</p>
      </footer>
    </div>
  );
};
