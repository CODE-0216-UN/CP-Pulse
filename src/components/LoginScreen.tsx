import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from './PWAInstallButton';
import { CPPulseLogo } from './CPPulseLogo';
import { Activity, AlertCircle, Check, Copy, Download, Eye, EyeOff, KeyRound } from 'lucide-react';
import { SegmentedControl } from './SectionControls';

function LoginField({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return <div className="pulse-auth-field"><label htmlFor={id}>{label}</label>{children}</div>;
}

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
  const [passwordVisible, setPasswordVisible] = useState(false);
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
      <div className="pulse-login pulse-recovery">
        <div className="pulse-panel pulse-recovery-panel">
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
              Continue to dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  const busy = isSubmitting || isGoogleSubmitting;
  const titles = { signin: 'Sign in to CP Pulse', signup: 'Create your account', recover: 'Reset your password' };

  return <div className="pulse-login">
    <header className="pulse-auth-header"><CPPulseLogo size="md" showText /><PWAInstallButton /></header>
    <main className="pulse-auth-layout">
      <div className="pulse-auth-art" aria-hidden="true"><div className="pulse-auth-art-logo"><Activity size={92} strokeWidth={1.35} /></div></div>
      <section className="pulse-auth-card" aria-labelledby="auth-title">
        <div className="pulse-auth-intro">
          <h1 id="auth-title">{titles[authMode]}</h1>
          {authMode === 'signin' && <p>Practice, track solves, and save contests.</p>}
        </div>
        {authMode === 'signin' && <>
          <button type="button" className="pulse-button pulse-google" onClick={handleGoogleSignIn} disabled={busy}>
            <svg width="18" height="18" aria-hidden="true" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
            </svg>
            {isGoogleSubmitting ? 'Opening Google…' : 'Continue with Google'}
          </button>
          <div className="pulse-auth-divider"><span>or use a username</span></div>
        </>}
        <SegmentedControl label="Account options" value={authMode} onChange={mode => {
          setAuthMode(mode);
          setErrorMessage(null);
          setPasswordVisible(false);
        }} options={[
          { id: 'signin', label: 'Sign in', accessibleLabel: 'Sign In' },
          { id: 'signup', label: 'Create account', accessibleLabel: 'Create Account' },
          { id: 'recover', label: 'Recover' },
        ]} />
        {errorMessage && <p className="pulse-auth-error" role="alert"><AlertCircle size={18} /> {errorMessage}</p>}
        <form className="pulse-auth-form" onSubmit={handleUsernameAuthSubmit}>
          <LoginField id="auth-username" label="Username">
            <input id="auth-username" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={username}
              onChange={event => setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} placeholder="e.g. tour_fan" />
          </LoginField>
          {authMode === 'signup' && <>
            <LoginField id="auth-display-name" label="Display name">
              <input id="auth-display-name" type="text" autoComplete="nickname" required value={displayName} onChange={event => setDisplayName(event.target.value)} />
            </LoginField>
            <LoginField id="auth-codeforces" label="Codeforces handle">
              <input id="auth-codeforces" type="text" autoCapitalize="none" spellCheck={false} required value={codeforcesHandle}
                onChange={event => setCodeforcesHandle(event.target.value.trim())} placeholder="Your public handle" />
            </LoginField>
            <p className="pulse-auth-note">Save the recovery codes after signing up. Username accounts use those codes to reset passwords.</p>
          </>}
          {authMode === 'recover' && <LoginField id="auth-recovery-code" label="One-time recovery code">
            <input id="auth-recovery-code" type="text" autoCapitalize="characters" spellCheck={false} required value={recoveryCodeInput}
              onChange={event => setRecoveryCodeInput(event.target.value.toUpperCase())} placeholder="CP-XXXX-XXXX" />
          </LoginField>}
          <LoginField id="auth-password" label={authMode === 'recover' ? 'New password' : 'Password'}>
            <div className="pulse-password-field">
              <input id="auth-password" type={passwordVisible ? 'text' : 'password'} autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'} required
                minLength={6} value={password} onChange={event => setPassword(event.target.value)} placeholder="Min 6 characters" />
              <button type="button" className="pulse-icon-button" onClick={() => setPasswordVisible(value => !value)} aria-label={passwordVisible ? 'Hide password' : 'Show password'}>
                {passwordVisible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </LoginField>
          {authMode === 'signup' && <LoginField id="auth-confirm-password" label="Confirm password">
            <input id="auth-confirm-password" type="password" autoComplete="new-password" required minLength={6} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} />
          </LoginField>}
          <button type="submit" className="pulse-button pulse-primary" disabled={busy}>
            {isSubmitting ? 'Please wait…' : authMode === 'signin' ? 'Sign In with Username' : authMode === 'signup' ? 'Create Account & Generate Recovery Codes' : 'Reset Password & Recover Account'}
          </button>
        </form>
        <button type="button" className="pulse-button pulse-demo-link" disabled={busy} onClick={() => toggleDemoMode(true)}>Try demo without signing in</button>
      </section>
    </main>
    <footer className="pulse-auth-credit">Created by MD. Mahadi Hasan Fahim</footer>
  </div>;
};
