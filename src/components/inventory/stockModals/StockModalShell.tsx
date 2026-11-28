'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface StockModalShellProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: number;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function StockModalShell({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 860,
  footer,
  children,
}: StockModalShellProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(22, 38, 96, 0.45)',
        backdropFilter: 'blur(2px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        fontFamily: 'Outfit, system-ui, sans-serif',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: `${maxWidth}px`,
          maxHeight: '90vh',
          background: '#FFFFFF',
          border: '1px solid #E9E1D5',
          borderRadius: '18px',
          boxShadow: '0 24px 64px rgba(22, 38, 96, 0.24)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          color: '#162660',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '18px 22px 14px',
            borderBottom: '1px solid #E9E1D5',
            background: '#FAF6F0',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <h2
              style={{
                margin: 0,
                fontSize: '20px',
                fontWeight: 700,
                lineHeight: 1.25,
                color: '#162660',
              }}
            >
              {title}
            </h2>
            {subtitle ? (
              <p
                style={{
                  margin: '4px 0 0',
                  fontSize: '13.5px',
                  color: '#5B6585',
                  lineHeight: 1.4,
                }}
              >
                {subtitle}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            style={{
              width: '36px',
              height: '36px',
              flexShrink: 0,
              borderRadius: '10px',
              border: '1px solid #D9CFC0',
              background: '#FFFFFF',
              color: '#162660',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={18} />
          </button>
        </div>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '18px 22px',
          }}
        >
          {children}
        </div>

        {footer ? (
          <div
            style={{
              padding: '14px 22px',
              borderTop: '1px solid #E9E1D5',
              background: '#FAF6F0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '10px',
              flexWrap: 'wrap',
            }}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export const modalInputStyle: React.CSSProperties = {
  width: '100%',
  height: '42px',
  padding: '0 12px',
  borderRadius: '10px',
  border: '1px solid #D9CFC0',
  background: '#FFFFFF',
  color: '#162660',
  fontSize: '14px',
  fontFamily: 'Outfit, system-ui, sans-serif',
  boxSizing: 'border-box',
};

export const modalLabelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '12.5px',
  fontWeight: 600,
  color: '#454F70',
  marginBottom: '5px',
};

export const primaryBtnStyle: React.CSSProperties = {
  height: '42px',
  padding: '0 18px',
  borderRadius: '11px',
  border: 'none',
  background: '#162660',
  color: '#FFFFFF',
  fontSize: '14px',
  fontWeight: 700,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '6px',
};

export const secondaryBtnStyle: React.CSSProperties = {
  height: '42px',
  padding: '0 16px',
  borderRadius: '11px',
  border: '1px solid #D9CFC0',
  background: '#FFFFFF',
  color: '#162660',
  fontSize: '14px',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '6px',
};

export const dangerBtnStyle: React.CSSProperties = {
  height: '42px',
  padding: '0 16px',
  borderRadius: '11px',
  border: '1px solid #F4B9B4',
  background: '#FDF0EF',
  color: '#B42318',
  fontSize: '14px',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '6px',
};
