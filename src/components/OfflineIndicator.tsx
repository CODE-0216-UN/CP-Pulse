import React from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed top-18 right-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600/95 backdrop-blur-md px-3.5 py-2 text-xs font-semibold text-white shadow-xl animate-in fade-in slide-in-from-top-2 border border-amber-400/30">
      <WifiOff className="w-3.5 h-3.5 animate-pulse shrink-0" />
      <span>Offline Mode — Cached data is active.</span>
    </div>
  );
};
