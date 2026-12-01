'use client';

import React from 'react';
import LabelsWorkspace from '@/components/pos/LabelsWorkspace';
import PrintersWorkspace from '@/components/pos/PrintersWorkspace';

export interface SetPrinterProps {
  initialTab?: 'hardware' | 'labels';
  size?: string;
  w?: number;
  h?: number;
  onToast?: (message: string) => void;
  onNavigate?: (page: string, opts?: any) => void;
  embedded?: boolean;
  [key: string]: any;
}

export default function SetPrinter({
  initialTab = 'hardware',
  onToast,
  onNavigate,
}: SetPrinterProps) {
  if (initialTab === 'labels') {
    return <LabelsWorkspace onToast={onToast} onNavigate={onNavigate} />;
  }
  return <PrintersWorkspace onToast={onToast} onNavigate={onNavigate} />;
}
