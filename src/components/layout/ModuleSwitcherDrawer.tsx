'use client';

import React from 'react';
import Link from 'next/link';
import { usePosApp } from '@/context/PosAppContext';
import { Drawer } from '@/components/ui/Drawer';
import { APP_LANGS } from '@/lib/tokens';
import { isActiveAppPath } from '@/lib/activeModules';

const CORE_ROUTES = [
  { href: '/sell', label: 'Sell (POS Register)', active: true },
  { href: '/inventory', label: 'Stock & Inventory', active: true },
  { href: '/bills', label: 'Bill Book', active: true },
  { href: '/labels', label: 'Labels', active: true },
  { href: '/printers', label: 'Printers', active: true },
];

const UPCOMING_ROUTES = [
  { href: '/owner', label: 'Home Dashboard' },
  { href: '/customers', label: 'Khata & Customers' },
  { href: '/orders', label: 'Orders' },
  { href: '/cash', label: 'Cash & Bank' },
  { href: '/chats', label: 'WhatsApp Chats' },
  { href: '/purchasing', label: 'Suppliers' },
  { href: '/couriers', label: 'Couriers' },
  { href: '/expenses', label: 'Expenses' },
  { href: '/staff', label: 'Staff & Pay' },
  { href: '/reports', label: 'Reports' },
  { href: '/settings', label: 'Settings' },
];

export interface ModuleSwitcherDrawerProps {
  currentTitle?: string;
  currentModule?: string;
}

export function ModuleSwitcherDrawer({ currentTitle, currentModule }: ModuleSwitcherDrawerProps) {
  const { drawerOpen, setDrawerOpen, lang, setLang, viewport } = usePosApp();

  return (
    <Drawer
      open={drawerOpen}
      onClose={() => setDrawerOpen(false)}
      title="ZYRO Retail POS"
      subtitle={`${currentTitle || currentModule || 'Workspace'} · ${viewport.width} × ${viewport.height}`}
      side="right"
      width={360}
    >
      <div className="flex flex-col gap-5">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B6585] mb-2">
            Language
          </div>
          <div className="flex flex-wrap gap-1.5">
            {APP_LANGS.map((l) => {
              const active = lang === l.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLang(l.id)}
                  className={[
                    'h-9 px-3.5 rounded-full text-[13px] font-semibold border transition-colors',
                    active
                      ? 'bg-[#162660] border-[#162660] text-white'
                      : 'bg-white border-[#D9CFC0] text-[#162660] hover:bg-[#F8F2E9]',
                  ].join(' ')}
                >
                  {l.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B6585] mb-2">
            Active Modules
          </div>
          <div className="flex flex-col gap-1">
            {CORE_ROUTES.filter((r) => isActiveAppPath(r.href)).map((r) => (
              <Link
                key={r.href}
                href={r.href}
                onClick={() => setDrawerOpen(false)}
                className="no-underline px-3 py-2.5 rounded-[10px] flex items-center justify-between gap-2 text-[#162660] hover:bg-[#F8F2E9] font-semibold text-[14px]"
              >
                <span>{r.label}</span>
                <span className="text-[11px] mono text-[#2E46A0]">{r.href}</span>
              </Link>
            ))}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B6585] mb-2">
            Coming Soon
          </div>
          <div className="flex flex-col gap-1">
            {UPCOMING_ROUTES.map((r) => (
              <div
                key={r.href}
                aria-disabled="true"
                className="px-3 py-2 rounded-[10px] flex items-center justify-between gap-2 text-[#8C95A8] opacity-65 cursor-not-allowed select-none text-[14px]"
              >
                <span>{r.label}</span>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#F3EDE3] text-[#7A8299]">
                  Soon
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Drawer>
  );
}
