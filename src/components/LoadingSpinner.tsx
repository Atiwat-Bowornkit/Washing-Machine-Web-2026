'use client';

import React from 'react';

interface LoadingSpinnerProps {
  label?: string;
  fullScreen?: boolean;
  size?: 'sm' | 'lg';
  light?: boolean;
}

export default function LoadingSpinner({
  label = 'กำลังโหลด...',
  fullScreen = false,
  size = 'lg',
  light = false,
}: LoadingSpinnerProps) {
  const spinnerClass = [
    'app-spinner',
    size === 'sm' ? 'app-spinner-sm' : 'app-spinner-lg',
    light ? 'app-spinner-light' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (fullScreen) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          height: '100vh',
          width: '100%',
          backgroundColor: '#f8fafc',
          gap: '14px',
        }}
      >
        <span className={spinnerClass} aria-hidden="true" />
        {label && (
          <span style={{ fontSize: '15px', color: '#64748b', fontWeight: 500 }}>
            {label}
          </span>
        )}
      </div>
    );
  }

  return (
    <span
      style={{
        display: 'inline-flex',
        flexDirection: size === 'lg' ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: size === 'lg' ? '12px' : '8px',
      }}
    >
      <span className={spinnerClass} aria-hidden="true" />
      {label && <span>{label}</span>}
    </span>
  );
}
