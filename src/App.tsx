import React, { useState } from 'react';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PracticeProvider } from './context/PracticeContext';
import { ContestProvider } from './context/ContestContext';
import { FriendsProvider } from './context/FriendsContext';
import { NotificationProvider } from './context/NotificationContext';
import { Header } from './components/Header';
import { Navigation } from './components/Navigation';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingModal } from './components/OnboardingModal';
import { GuideCodeforcesModal } from './components/GuideCodeforcesModal';
import { LoginScreen } from './components/LoginScreen';
const HomeView = React.lazy(() => import('./views/HomeView').then(m => ({ default: m.HomeView })));
const PracticeView = React.lazy(() => import('./views/PracticeView').then(m => ({ default: m.PracticeView })));
const ContestsView = React.lazy(() => import('./views/ContestsView').then(m => ({ default: m.ContestsView })));
const FriendsView = React.lazy(() => import('./views/FriendsView').then(m => ({ default: m.FriendsView })));
const ProfileView = React.lazy(() => import('./views/ProfileView').then(m => ({ default: m.ProfileView })));
const SolvesDashboardView = React.lazy(() => import('./views/SolvesDashboardView').then(m => ({ default: m.SolvesDashboardView })));
import { AlertCircle, X, Activity } from 'lucide-react';

const MainAppContent: React.FC = () => {
  const { user, userProfile, loading, needsOnboarding, isDemoMode, toggleDemoMode } = useAuth();
  const [activeTab, setActiveTab] = useState<string>('home');

  if (loading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-slate-900 text-slate-100">
        <div className="flex flex-col items-center gap-4">
          <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-indigo-600 shadow-xl animate-pulse">
            <svg className="w-8 h-8 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
            </svg>
          </div>
          <span className="text-sm font-semibold tracking-tight text-slate-300">Loading CP Pulse...</span>
        </div>
      </div>
    );
  }

  // Not signed in and not in demo mode -> show Login Screen
  if (!user && !isDemoMode) {
    return <LoginScreen />;
  }

  return (
    <div className="theme-page min-h-screen flex flex-col selection:bg-emerald-500 selection:text-white">
      {/* Offline Status Toast */}
      <OfflineIndicator />

      {/* Demo Sandbox Alert Banner */}
      {isDemoMode && (
        <div className="bg-gradient-to-r from-amber-600 via-amber-700 to-amber-600 text-white px-4 py-1.5 text-xs font-semibold flex items-center justify-between shadow-md">
          <div className="flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            <span>Demo Mode Sandbox: Sample friends &amp; activity loaded. Real account data remains unpolluted.</span>
          </div>
          <button
            onClick={() => toggleDemoMode(false)}
            className="rounded-lg bg-black/20 hover:bg-black/40 px-2.5 py-0.5 text-[11px] font-bold text-white transition"
          >
            Exit Demo
          </button>
        </div>
      )}

      {/* Top Header */}
      <Header activeTab={activeTab} onNavigate={setActiveTab} />

      {/* Main Container: Sidebar (Desktop) + View Area */}
      <div className="flex flex-1 overflow-hidden">
        <Navigation activeTab={activeTab} onNavigate={setActiveTab} />

        <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-8">
          <React.Suspense fallback={<div className="flex items-center justify-center py-20 text-slate-400 text-sm">Loading view...</div>}>
            {activeTab === 'home' && <HomeView onNavigate={setActiveTab} />}
            {activeTab === 'solves' && <SolvesDashboardView onNavigate={setActiveTab} />}
            {activeTab === 'practice' && <PracticeView />}
            {activeTab === 'contests' && <ContestsView />}
            {activeTab === 'friends' && <FriendsView />}
            {activeTab === 'profile' && <ProfileView />}
          </React.Suspense>
        </main>
      </div>

      {/* Onboarding Dialog for First-Time Logins */}
      {needsOnboarding && <OnboardingModal />}

      {/* Guide existing users without Codeforces handle without deleting data */}
      {!isDemoMode && user && userProfile && !userProfile.codeforcesHandle && !needsOnboarding && (
        <GuideCodeforcesModal />
      )}
    </div>
  );
};

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <PracticeProvider>
          <ContestProvider>
            <FriendsProvider>
              <NotificationProvider>
                <MainAppContent />
              </NotificationProvider>
            </FriendsProvider>
          </ContestProvider>
        </PracticeProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
