import React from 'react';
import { Activity, BarChart3, CalendarDays, CircleUserRound, House, Timer, UsersRound } from 'lucide-react';

const sections = [
  { id: 'home', label: 'Today', icon: House },
  { id: 'practice', label: 'Practice', icon: Timer },
  { id: 'contests', label: 'Contests', icon: CalendarDays },
  { id: 'solves', label: 'Progress', icon: BarChart3 },
  { id: 'friends', label: 'Friends', icon: UsersRound },
  { id: 'profile', label: 'Profile', icon: CircleUserRound },
] as const;

export type PulseTab = typeof sections[number]['id'];

export function readPulseRoute() {
  const [segment, action] = window.location.hash.slice(1).split('/');
  const invite = new URLSearchParams(window.location.search).get('invite');
  const tab = sections.find(section => section.id === segment)?.id || (invite ? 'friends' : 'home');
  return { tab, logPractice: tab === 'practice' && action === 'log' };
}

export function pulseHref(tab: string, logPractice = false) {
  return `#${tab}${logPractice ? '/log' : ''}`;
}

export function PulseNavigation({ tab, onNavigate }: { tab: PulseTab; onNavigate: (tab: string) => void }) {
  const follow = (event: React.MouseEvent<HTMLAnchorElement>, id: PulseTab) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(id);
  };
  return <>
    <aside className="pulse-sidebar">
      <a className="pulse-brand" href={pulseHref('home')} onClick={event => follow(event, 'home')}>
        <span><Activity size={22} strokeWidth={2.5} /></span> CP Pulse
      </a>
      <nav aria-label="Workspace navigation">
        {sections.map(({ id, label, icon: Icon }) => <a key={id} href={pulseHref(id)} aria-current={tab === id ? 'page' : undefined}
          onClick={event => follow(event, id)}>
          <Icon size={19} /> <span>{label}</span>
        </a>)}
      </nav>
      <p className="pulse-credit">Created by<br /><strong>MD. Mahadi Hasan Fahim</strong></p>
    </aside>
    <nav className="pulse-mobile-nav" aria-label="Mobile navigation">
      {sections.filter(section => section.id !== 'friends').map(({ id, label, icon: Icon }) => <a key={id} href={pulseHref(id)}
        aria-current={(tab === id || (id === 'profile' && tab === 'friends')) ? 'page' : undefined} onClick={event => follow(event, id)}>
        <span className="pulse-mobile-nav-icon"><Icon size={21} /></span><span>{label}</span>
      </a>)}
    </nav>
  </>;
}
