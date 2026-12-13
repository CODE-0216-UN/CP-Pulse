import React, { useEffect, useRef, useState } from 'react';
import { Activity, Bell, Moon, Sun, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useNotifications } from '../context/NotificationContext';
import type { PulseTab } from './Navigation';

const pageNames: Record<PulseTab, string> = {
  home: 'Today', practice: 'Practice', contests: 'Contests', solves: 'Progress', friends: 'Friends', profile: 'Profile',
};

export function Header({ activeTab, onNavigate }: { activeTab: PulseTab; onNavigate: (tab: string) => void }) {
  const { userProfile, isDemoMode, toggleDemoMode } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { notifications, unreadCount, markAsRead, markAllAsRead, clearNotification } = useNotifications();
  const [showNotifications, setShowNotifications] = useState(false);
  const notificationArea = useRef<HTMLDivElement>(null);
  const notificationButton = useRef<HTMLButtonElement>(null);
  const initials = userProfile?.displayName?.replace(/[^\p{L}\p{N}\s]/gu, '').trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase() || 'CP';

  useEffect(() => {
    if (!showNotifications) return;
    function handlePointer(event: PointerEvent) {
      if (event.target instanceof Node && !notificationArea.current?.contains(event.target)) setShowNotifications(false);
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setShowNotifications(false);
      notificationButton.current?.focus();
    }
    document.addEventListener('pointerdown', handlePointer);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handlePointer);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [showNotifications]);

  return <header className="pulse-header">
    <div className="pulse-header-copy">
      <button type="button" className="pulse-brand pulse-mobile-brand" onClick={() => onNavigate('home')}><span><Activity size={21} strokeWidth={2.5} /></span> CP Pulse</button>
      <span className="pulse-breadcrumb">{pageNames[activeTab]}</span>
    </div>
    <div className="pulse-header-actions">
      {isDemoMode && <button type="button" className="pulse-demo" onClick={() => toggleDemoMode(false)} aria-label="Exit demo" title="Exit demo">Demo <X size={13} /></button>}
      <button type="button" className="pulse-icon-button" onClick={toggleTheme} aria-label="Toggle theme" title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
        {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
      </button>
      <div ref={notificationArea}>
        <button type="button" ref={notificationButton} className="pulse-icon-button pulse-bell" onClick={() => setShowNotifications(open => !open)} aria-label="Notifications" aria-expanded={showNotifications} aria-controls={showNotifications ? 'pulse-inbox' : undefined}>
          <Bell size={19} />{unreadCount > 0 && <span aria-hidden="true">{unreadCount > 9 ? '9+' : unreadCount}</span>}
        </button>
        {showNotifications && <section className="pulse-inbox" id="pulse-inbox" aria-labelledby="pulse-inbox-title">
          <div className="pulse-panel-head">
            <h2 id="pulse-inbox-title">Notifications</h2>
            <div className="pulse-header-actions">
              {unreadCount > 0 && <button type="button" className="pulse-link" onClick={markAllAsRead}>Mark all read</button>}
              <button type="button" className="pulse-icon-button" aria-label="Close notifications" onClick={() => { setShowNotifications(false); notificationButton.current?.focus(); }}><X size={19} /></button>
            </div>
          </div>
          {notifications.length === 0 ? <p className="pulse-status">You’re all caught up.</p> : <ul>
            {notifications.map(notification => <li key={notification.id} data-unread={!notification.read}>
              <div className="pulse-panel-head"><strong>{notification.title}</strong><button type="button" className="pulse-icon-button" aria-label={`Delete ${notification.title}`} onClick={() => clearNotification(notification.id)}><Trash2 size={17} /></button></div>
              <p>{notification.body}</p>
              {!notification.read && <button type="button" className="pulse-link" onClick={() => markAsRead(notification.id)}>Mark as read</button>}
            </li>)}
          </ul>}
        </section>}
      </div>
      <button type="button" className="pulse-avatar" aria-label="Open profile" onClick={() => onNavigate('profile')}>
        {userProfile?.avatarUrl ? <img src={userProfile.avatarUrl} alt="" onError={event => { event.currentTarget.hidden = true; }} /> : null}<span aria-hidden="true">{initials}</span>
      </button>
    </div>
  </header>;
}
