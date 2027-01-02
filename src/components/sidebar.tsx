'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase-browser';
import { useTheme } from './theme-provider';
import { useAuth } from './auth-provider';
import {
  LayoutDashboard,
  Dumbbell,
  Wallet,
  Settings,
  LogOut,
  Sun,
  Moon,
  Menu,
  X,
  Brain,
  ListTodo,
  Lightbulb,
} from 'lucide-react';
import { isInsightsOwner } from '@/lib/insights/access';
import { useState } from 'react';
import { cn } from '@/lib/utils';

function isItemActive(pathname: string, href: string): boolean {
  if (href === '/finance') return pathname === '/finance' || pathname.startsWith('/finance/');
  return pathname.startsWith(href);
}

const navItems = [
  { href: '/command', label: 'Command centre', icon: Brain, ownerOnly: true },
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/brain', label: 'Brain', icon: Brain },
  { href: '/tasks', label: 'Tasks', icon: ListTodo },
  { href: '/fitness', label: 'Fitness', icon: Dumbbell },
  { href: '/finance', label: 'Finance', icon: Wallet },
  { href: '/insights', label: 'Insights', icon: Lightbulb, ownerOnly: true },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const supabase = createClient();

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  }

  const firstName = user?.email?.split('@')[0] ?? 'User';
  const visibleNav = navItems.filter((item) => !item.ownerOnly || isInsightsOwner(user?.id));

  return (
    <>
      {/* Mobile top bar */}
      <div className="lg:hidden fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-4 py-3 bg-zinc-900/95 backdrop-blur border-b border-zinc-800">
        <span className="text-lg font-bold text-white">Dashboard</span>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-2 text-zinc-400 hover:text-white"
        >
          {mobileOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/50"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed top-0 left-0 z-50 h-full w-64 bg-zinc-900 border-r border-zinc-800 flex flex-col transition-transform lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="px-6 py-6">
          <h1 className="text-xl font-bold text-white">Personal Dashboard</h1>
          <p className="text-sm text-zinc-400 mt-1 capitalize">{firstName}</p>
        </div>

        <nav className="flex-1 px-3 space-y-1">
          {visibleNav.map((item) => {
            const active = isItemActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                  active
                    ? 'bg-blue-600/20 text-blue-400'
                    : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
                )}
              >
                <item.icon size={20} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="px-3 pb-6 space-y-1">
          <button
            onClick={toggleTheme}
            className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-zinc-400 hover:text-white hover:bg-zinc-800 w-full"
          >
            {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
            {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          </button>
          <button
            onClick={handleSignOut}
            className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-zinc-400 hover:text-red-400 hover:bg-zinc-800 w-full"
          >
            <LogOut size={20} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile bottom tabs */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-zinc-900/95 backdrop-blur border-t border-zinc-800">
        <div className="flex justify-between overflow-x-auto py-2 px-1" style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
          {visibleNav.map((item) => {
            const active = isItemActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex flex-col items-center gap-1 px-1 py-1 text-[10px] min-w-[3.1rem]',
                  active ? 'text-blue-400' : 'text-zinc-500'
                )}
              >
                <item.icon size={20} />
                {item.label}
              </Link>
            );
          })}
        </div>
      </div>
    </>
  );
}
