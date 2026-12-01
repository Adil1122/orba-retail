'use client';

import React from 'react';
import Link from 'next/link';
import { ZyroLogo } from '@/components/ui/Icons';
import { Navigation, type NavGroup } from './Navigation';

export const DEFAULT_NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspaces',
    items: [
      { href: '/owner', label: 'Owner Home', icon: 'home', disabled: true },
      { href: '/cashier', label: 'Cashier Home', icon: 'bag', disabled: true },
      { href: '/stock', label: 'Stockkeeper Home', icon: 'box', disabled: true },
      { href: '/sell', label: 'Sell (POS)', icon: 'grid' },
    ],
  },
  {
    label: 'Core Operations',
    items: [
      { href: '/inventory', label: 'Stock', icon: 'box' },
      { href: '/bills', label: 'Bill Book', icon: 'receipt' },
      { href: '/labels', label: 'Labels', icon: 'barcode' },
      { href: '/printers', label: 'Printers', icon: 'printer' },
      { href: '/customers', label: 'Khata & Customers', icon: 'users', disabled: true },
      { href: '/orders', label: 'Orders', icon: 'truck', disabled: true },
      { href: '/purchasing', label: 'Suppliers & POs', icon: 'truck', disabled: true },
      { href: '/cash', label: 'Cash & Bank', icon: 'cash', disabled: true },
      { href: '/expenses', label: 'Expenses', icon: 'receipt', disabled: true },
      { href: '/reports', label: 'Reports', icon: 'chart', disabled: true },
      { href: '/staff', label: 'Staff & Pay', icon: 'users', disabled: true },
    ],
  },
  {
    label: 'Integrations & System',
    items: [
      { href: '/chats', label: 'WhatsApp Chats', icon: 'chat', disabled: true },
      { href: '/couriers', label: 'Couriers', icon: 'truck', disabled: true },
      { href: '/settings', label: 'Settings', icon: 'gear', disabled: true },
    ],
  },
];

export interface SidebarProps {
  groups?: NavGroup[];
  onNavigate?: () => void;
  className?: string;
}

export function Sidebar({ groups = DEFAULT_NAV_GROUPS, onNavigate, className = '' }: SidebarProps) {
  return (
    <aside
      className={[
        'w-[260px] shrink-0 bg-white border-r border-[#E9E1D5] flex flex-col h-full',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="h-16 px-4 border-b border-[#F6F0E7] flex items-center justify-between shrink-0">
        <Link href="/sell" className="no-underline text-[#162660]">
          <ZyroLogo size={32} />
        </Link>
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        <Navigation groups={groups} onNavigate={onNavigate} />
      </div>
    </aside>
  );
}
