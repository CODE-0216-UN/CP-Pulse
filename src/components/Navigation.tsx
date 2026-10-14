import React from 'react';
import { Home, Layers, Timer, Trophy, Users, User, Flame, CalendarCheck } from 'lucide-react';
import { usePractice } from '../context/PracticeContext';

interface NavigationProps {
  activeTab: string;
  onNavigate: (tab: string) => void;
}

export const Navigation: React.FC<NavigationProps> = ({ activeTab, onNavigate }) => {
  const { streaks, timer } = usePractice();

  const navItems = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'solves', label: 'Solves', icon: Layers },
    { id: 'practice', label: 'Practice', icon: Timer, badge: timer.isRunning ? 'Active' : undefined },
    { id: 'contests', label: 'Contests', icon: Trophy },
    { id: 'friends', label: 'Friends', icon: Users },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <>
      {/* Desktop Sidebar (hidden on mobile, visible on lg screens) */}
      <aside className="hidden lg:flex w-64 flex-col justify-between border-r border-slate-800 bg-slate-900/60 p-4 shrink-0">
        <div className="space-y-6">
          {/* Quick Streak Card */}
          <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-850 to-slate-900 p-4 text-slate-100 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
              <span>Daily Rhythm</span>
              <span className="flex items-center gap-1 text-emerald-400">
                <Flame className="w-3.5 h-3.5 fill-current" />
                {streaks.currentDailyStreak} days
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between">
              <div>
                <span className="text-xl font-bold text-white tracking-tight">{streaks.qualifyingDaysThisWeek} of {streaks.weeklyTarget}</span>
                <span className="block text-[11px] text-slate-400">days this week</span>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <CalendarCheck className="w-4 h-4" />
              </div>
            </div>
            {/* Progress bar */}
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${Math.min(100, (streaks.qualifyingDaysThisWeek / Math.max(1, streaks.weeklyTarget)) * 100)}%` }}
              />
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-semibold transition ${
                    isActive
                      ? 'bg-emerald-600/10 text-emerald-400 border border-emerald-500/20 shadow-xs'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon className={`w-4 h-4 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </div>
                  {item.badge && (
                    <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Calm encouragement badge */}
        <div className="space-y-2">
          <div className="rounded-xl border border-slate-800/80 bg-slate-800/30 p-3 text-[11px] text-slate-400 leading-relaxed">
            <p className="font-semibold text-slate-300">Consistency &gt; Intensity</p>
            <p className="mt-0.5 text-slate-400">Even 5 active minutes today secures your habit.</p>
          </div>
          <p className="text-[10px] text-slate-500 text-center px-1">
            Created by MD. MAHADI HASAN FAHIM
          </p>
        </div>
      </aside>

      {/* Mobile Bottom Navigation (visible on mobile, hidden on lg screens, 320px responsive) */}
      <nav aria-label="Mobile Navigation" className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-800 bg-slate-900/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg">
        <div className="flex h-14 sm:h-16 items-center justify-between px-1 sm:px-2 max-w-md mx-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex-1 min-w-0 flex flex-col items-center justify-center py-1 transition focus:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400 rounded-lg ${
                  isActive ? 'text-emerald-400 font-semibold' : 'text-slate-400 hover:text-slate-300 font-medium'
                }`}
              >
                <div className="relative">
                  <Icon className={`w-4 h-4 sm:w-5 sm:h-5 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`} />
                  {item.badge && (
                    <span className="absolute -top-0.5 -right-0.5 flex h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-emerald-500 animate-pulse" />
                  )}
                </div>
                <span className="mt-0.5 text-[9px] sm:text-[11px] tracking-tight truncate w-full text-center px-0.5">
                  {item.label}
                </span>
                {isActive && (
                  <span className="absolute -bottom-0.5 h-0.5 w-4 sm:w-6 rounded-full bg-emerald-500" />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
