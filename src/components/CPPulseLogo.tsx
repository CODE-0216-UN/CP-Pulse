import React from 'react';

interface CPPulseLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  className?: string;
}

export const CPPulseLogo: React.FC<CPPulseLogoProps> = ({
  size = 'md',
  showText = false,
  className = ''
}) => {
  const sizeMap = {
    sm: { box: 'w-7 h-7', svg: 'w-7 h-7', text: 'text-sm font-bold' },
    md: { box: 'w-9 h-9', svg: 'w-9 h-9', text: 'text-base font-bold' },
    lg: { box: 'w-12 h-12', svg: 'w-12 h-12', text: 'text-xl font-bold' },
    xl: { box: 'w-16 h-16', svg: 'w-16 h-16', text: 'text-2xl font-extrabold' }
  };

  const currentSize = sizeMap[size];

  return (
    <span className={`inline-flex shrink-0 items-center gap-2.5 ${className}`}>
      <img
        src="/icon.svg"
        alt=""
        aria-hidden="true"
        className={`rounded-xl shadow-sm ${currentSize.box} ${currentSize.svg}`}
      />
      {showText && (
        <span className={`tracking-tight theme-text-primary ${currentSize.text}`}>
          CP Pulse
        </span>
      )}
    </span>
  );
};
