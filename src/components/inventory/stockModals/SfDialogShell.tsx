'use client';

import React, { useEffect, useRef } from 'react';

export interface SfDialogShellProps {
  open: boolean;
  id: string;
  title: string;
  eyebrow?: string;
  message?: string | null;
  isError?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Exact React implementation of reference HTML's sfDialog(id, title, body).
 * Renders a native <dialog className="sf-dialog"> so every single rule in
 * src/styles/orba-sections.css matches 100% identically across desktop & mobile.
 */
export function SfDialogShell({
  open,
  id,
  title,
  eyebrow = 'ZYRO · STOCK',
  message,
  isError = false,
  onClose,
  children,
}: SfDialogShellProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      if (!el.open) {
        try {
          el.showModal();
        } catch {
          // Fallback if already open in edge case
        }
      }
    } else if (el.open) {
      el.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      id={id}
      className="sf-dialog"
      aria-labelledby={`${id}-title`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <header>
        <div>
          <p>{eyebrow}</p>
          <h2 id={`${id}-title`}>{title}</h2>
        </div>
        <button type="button" data-sf-close="" aria-label={`Close ${title}`} onClick={onClose}>
          Close
        </button>
      </header>
      <div className="sf-body">
        {children}
        <p
          className={`sf-message${isError ? ' sf-error' : ''}`}
          role="status"
          aria-live="polite"
        >
          {message || ''}
        </p>
      </div>
    </dialog>
  );
}

export interface V21DialogShellProps {
  open: boolean;
  title?: string;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Exact React implementation of reference HTML's #orba-v21-dialog.
 * Matches all #orba-v21-dialog selectors in src/styles/orba-sections.css.
 */
export function V21DialogShell({
  open,
  title = 'Stock operations',
  onClose,
  children,
}: V21DialogShellProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      if (!el.open) {
        try {
          el.showModal();
        } catch {
          // ignore
        }
      }
    } else if (el.open) {
      el.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      id="orba-v21-dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      style={{
        width: 'min(720px, calc(100vw - 24px))',
        maxHeight: '92vh',
        border: '1px solid #D9CFC0',
        borderRadius: '20px',
        padding: 0,
        color: '#162660',
        background: '#F1E4D1',
        font: '15px Outfit, Segoe UI, system-ui, sans-serif',
        boxShadow: '0 20px 70px #16266044',
      }}
    >
      <div style={{ display: 'grid', gap: '14px', padding: '18px' }}>{children}</div>
    </dialog>
  );
}
