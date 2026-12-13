import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Info, UsersRound } from 'lucide-react';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PracticeProvider } from './context/PracticeContext';
import { ContestProvider } from './context/ContestContext';
import { FriendsProvider } from './context/FriendsContext';
import { NotificationProvider } from './context/NotificationContext';
import { AboutModal } from './components/AboutModal';
import { Header } from './components/Header';
import { PulseNavigation, pulseHref, readPulseRoute } from './components/Navigation';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingModal } from './components/OnboardingModal';
import { GuideCodeforcesModal } from './components/GuideCodeforcesModal';
import { LoginScreen } from './components/LoginScreen';
import { PWAInstallButton } from './components/PWAInstallButton';
const HomeView = React.lazy(() => import('./views/HomeView').then(m => ({ default: m.HomeView })));
const PracticeView = React.lazy(() => import('./views/PracticeView').then(m => ({ default: m.PracticeView })));
const ContestsView = React.lazy(() => import('./views/ContestsView').then(m => ({ default: m.ContestsView })));
const FriendsView = React.lazy(() => import('./views/FriendsView').then(m => ({ default: m.FriendsView })));
const ProfileView = React.lazy(() => import('./views/ProfileView').then(m => ({ default: m.ProfileView })));
const SolvesDashboardView = React.lazy(() => import('./views/SolvesDashboardView').then(m => ({ default: m.SolvesDashboardView })));

function MainAppContent() {
  const { user, userProfile, loading, needsOnboarding, isDemoMode } = useAuth();
  const [showAbout, setShowAbout] = useState(false);
  const [route, setRoute] = useState(readPulseRoute);
  const { tab, logPractice } = route;

  useEffect(() => {
    const syncRoute = () => setRoute(readPulseRoute());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  const navigate = (nextTab: string, openLog = false) => {
    const next = pulseHref(nextTab, openLog);
    if (window.location.hash !== next) window.history.pushState(null, '', next);
    setRoute(readPulseRoute());
    if (nextTab !== tab) window.scrollTo({ top: 0 });
  };

  const clearLogRoute = useCallback(() => {
    if (!readPulseRoute().logPractice) return;
    window.history.replaceState(null, '', pulseHref('practice'));
    setRoute(readPulseRoute());
  }, []);

  if (loading) return <div className="pulse-loading" role="status"><Activity size={26} /> Loading CP Pulse…</div>;
  if (!user && !isDemoMode) return <LoginScreen />;

  return <div className="pulse-shell theme-page">
    <OfflineIndicator />
    <PulseNavigation tab={tab} onNavigate={navigate} />
    <div className="pulse-shell-content">
      <Header activeTab={tab} onNavigate={navigate} />
      <main className={`pulse-main ${tab === 'home' ? '' : 'pulse-inner'}`}>
        <React.Suspense fallback={<p className="pulse-status" role="status">Loading view…</p>}>
          {tab === 'home' && <HomeView onNavigate={navigate} onLogPractice={() => navigate('practice', true)} />}
          {tab === 'solves' && <SolvesDashboardView onNavigate={navigate} />}
          {tab === 'practice' && <PracticeView openLog={logPractice} clearLogRoute={clearLogRoute} />}
          {tab === 'contests' && <ContestsView />}
          {tab === 'friends' && <FriendsView />}
          {tab === 'profile' && <>
            <div className="pulse-profile-actions">
              <button type="button" className="pulse-button pulse-secondary" onClick={() => navigate('friends')}><UsersRound size={18} /> Friends &amp; leaderboard</button>
              <button type="button" className="pulse-button pulse-secondary" onClick={() => setShowAbout(true)}><Info size={18} /> About CP Pulse</button>
              <PWAInstallButton />
            </div>
            <ProfileView />
          </>}
        </React.Suspense>
      </main>
    </div>
    <AboutModal isOpen={showAbout} onClose={() => setShowAbout(false)} />
    {needsOnboarding && <OnboardingModal />}
    {!isDemoMode && user && userProfile && !userProfile.codeforcesHandle && !needsOnboarding && <GuideCodeforcesModal />}
  </div>;
}

export default function App() {
  return <ThemeProvider>
    <AuthProvider>
      <PracticeProvider>
        <ContestProvider>
          <FriendsProvider>
            <NotificationProvider><MainAppContent /></NotificationProvider>
          </FriendsProvider>
        </ContestProvider>
      </PracticeProvider>
    </AuthProvider>
  </ThemeProvider>;
}
