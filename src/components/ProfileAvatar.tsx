import { Flower2 } from 'lucide-react';

export function ProfileAvatar({ className = '' }: { className?: string }) {
  return <span className={`pulse-flower-avatar ${className}`} aria-hidden="true"><Flower2 /></span>;
}
