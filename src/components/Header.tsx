import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { usePractice } from '../context/PracticeContext';
import { useNotifications } from '../context/NotificationContext';
import { PWAInstallButton } from './PWAInstallButton';
import { CPPulseLogo } from './CPPulseLogo';
import { AboutModal } from './AboutModal';
import { Bell, Flame, Moon, Sun, Check, ExternalLink, X, Trash2, Info } from 'lucide-react';

export const Header: React.FC<{ activeTab: string; onNavigate: (tab: string) => void }> = ({ onNavigate }) => {
  const { user, userProfile, isDemoMode, toggleDemoMode } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { streaks } = usePractice();
  const { notifications, unreadCount, markAsRead, markAllAsRead, clearNotification } = useNotifications();
  const [showNotifications, setShowNotifications] = useState(false);
  const [showAbout, setShowAbout] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-slate-800 bg-slate-900/90 px-4 sm:px-6 backdrop-blur-md">
      {/* Brand logo & mobile title */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => onNavigate('home')}
          className="flex items-center gap-2.5 text-left focus:outline-none group"
        >
          <div className="relative group-hover:scale-105 transition-transform">
            <CPPulseLogo size="md" showText={false} />
            <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold tracking-tight text-white text-base">CP Pulse</span>
              {isDemoMode && (
                <span className="rounded-md bg-amber-500/20 px-1.5 py-0.2 text-[10px] font-semibold text-amber-300 border border-amber-500/30">
                  DEMO
                </span>
              )}
            </div>
            <span className="hidden sm:block text-[11px] text-slate-400 font-medium">Daily consistency &amp; contests</span>
          </div>
        </button>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Streak indicator */}
        <button
          onClick={() => onNavigate('practice')}
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition border ${
            streaks.isTodayQualifying
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
              : streaks.currentDailyStreak > 0
              ? 'border-amber-500/30 bg-amber-500/10 text-amber-400'
              : 'border-slate-800 bg-slate-800/80 text-slate-400'
          }`}
          title={`${streaks.currentDailyStreak} day streak (Best: ${streaks.bestDailyStreak})`}
        >
          <Flame className={`w-3.5 h-3.5 ${streaks.currentDailyStreak > 0 ? 'fill-current' : ''}`} />
          <span>{streaks.currentDailyStreak}d</span>
        </button>

        {/* PWA Install Button */}
        <PWAInstallButton />

        {/* Notifications Bell */}
        <div className="relative">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="relative rounded-xl border border-slate-800 bg-slate-800/60 p-2 text-slate-300 hover:text-white hover:bg-slate-700/60 transition"
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </button>

          {/* Notifications Dropdown */}
          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl p-4 text-slate-100 z-50 animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold">Notifications</h3>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {unreadCount > 0 && (
                    <button
                      onClick={markAllAsRead}
                      className="text-[11px] text-slate-400 hover:text-emerald-400 transition"
                    >
                      Mark read
                    </button>
                  )}
                  <button
                    onClick={() => setShowNotifications(false)}
                    className="rounded-lg p-1 text-slate-400 hover:text-white hover:bg-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="mt-3 max-h-72 overflow-y-auto space-y-2">
                {notifications.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    No notifications yet. You'll receive contest & streak reminders here.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`group relative rounded-xl p-3 text-xs transition border ${
                        n.read
                          ? 'border-slate-800/80 bg-slate-800/30 text-slate-400'
                          : 'border-emerald-500/20 bg-emerald-500/5 text-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-white">{n.title}</span>
                        <button
                          onClick={() => clearNotification(n.id)}
                          className="opacity-0 group-hover:opacity-100 p-1 text-slate-500 hover:text-rose-400 transition"
                          title="Delete notification"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <p className="mt-1 text-slate-300 leading-relaxed">{n.body}</p>
                      <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
                        <span>{new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        {!n.read && (
                          <button
                            onClick={() => markAsRead(n.id)}
                            className="text-emerald-400 hover:underline"
                          >
                            Mark as read
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Theme toggle */}
        <button
          onClick={toggleTheme}
          className="rounded-xl border border-slate-800 bg-slate-800/60 p-2 text-slate-300 hover:text-white hover:bg-slate-700/60 transition"
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        {/* About / Credits */}
        <button
          onClick={() => setShowAbout(true)}
          className="rounded-xl border border-slate-800 bg-slate-800/60 p-2 text-slate-300 hover:text-white hover:bg-slate-700/60 transition"
          aria-label="About & Credits"
          title="About CP Pulse"
        >
          <Info className="w-4 h-4" />
        </button>

        {/* User avatar / profile button */}
        <button
          onClick={() => onNavigate('profile')}
          className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-800/60 p-1 pr-2 text-slate-200 hover:bg-slate-700/60 transition"
        >
          <img
            src={userProfile?.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${user?.uid || 'guest'}`}
            alt="Avatar"
            className="h-7 w-7 rounded-lg object-cover ring-1 ring-emerald-500/40"
          />
          <span className="hidden md:block text-xs font-semibold max-w-[80px] truncate">
            {userProfile?.displayName || 'Profile'}
          </span>
        </button>
      </div>

      {/* About & Credits Modal */}
      <AboutModal isOpen={showAbout} onClose={() => setShowAbout(false)} />
    </header>
  );
};
