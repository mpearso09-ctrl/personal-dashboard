'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/finance', label: 'Accounts', current: (path: string) => path === '/finance' },
  { href: '/finance/budget', label: 'Budget', current: (path: string) => path.startsWith('/finance/budget') },
  { href: '/finance/reimbursements', label: 'Reimbursements', current: (path: string) => path.startsWith('/finance/reimbursements') },
] as const;

export function FinanceTabs() {
  const pathname = usePathname();

  return (
    <nav aria-label="Finance" className="flex gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
      {TABS.map((tab) => {
        const active = tab.current(pathname);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex flex-1 items-center justify-center rounded-lg px-2 text-center text-xs font-medium leading-tight min-h-[44px] transition-colors sm:px-3 sm:text-sm',
              active ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:bg-zinc-800 hover:text-white',
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
