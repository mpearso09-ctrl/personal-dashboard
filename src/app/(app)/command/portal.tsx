'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  LayoutDashboard,
  Brain,
  Wallet,
  Activity,
  ChartNoAxesCombined,
  ListChecks,
  Settings,
  LogOut,
  Orbit,
  Radio,
} from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { Sidebar } from '@/components/sidebar';
import { createClient } from '@/lib/supabase-browser';
import { isInsightsOwner } from '@/lib/insights/access';
import { Workspace } from './console';
import './portal.css';
const sections = [
  ['/dashboard', 'Overview', LayoutDashboard],
  ['/brain', 'Brain', Brain],
  ['/finance', 'Finance', Wallet],
  ['/fitness', 'Fitness', Activity],
  ['/insights', 'Insights', ChartNoAxesCombined],
  ['/tasks', 'Tasks', ListChecks],
  ['/settings', 'Settings', Settings],
] as const;
function Clock() {
  const [stamp, set] = useState('');
  useEffect(() => {
    const clock = () =>
      set(
        new Date().toLocaleString('en-CA', {
          timeZone: 'America/Halifax',
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      );
    clock();
    const id = setInterval(clock, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <time>
      {stamp} <em>HALIFAX</em>
    </time>
  );
}
function Classic({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <Sidebar />
      <main className="lg:ml-64 pt-14 lg:pt-0 pb-safe-bottom lg:pb-0 min-h-screen">
        <div className="max-w-7xl mx-auto px-4 py-6 lg:py-8">{children}</div>
      </main>
    </div>
  );
}
function Board({ children, uid }: { children: ReactNode; uid: string }) {
  const path = usePathname(),
    params = useSearchParams();
  const root = '/' + path.split('/')[1];
  const section = sections.find((s) => s[0] === root);
  if (path === '/command') return <>{children}</>;
  if (!section) return <Classic>{children}</Classic>;
  const label = section[1],
    original =
      label === 'Settings' ||
      (path !== '/command' &&
        (path !== root ||
          [...params.keys()].some(
            (k) => k !== 'panel' && !k.startsWith('utm_'),
          )));
  return (
    <div className="flight">
      <aside className="rail8">
        <Link href="/dashboard" aria-label="Pearson home" className="emblem8">
          <Orbit size={34} />
        </Link>
        <nav>
          {sections.map(([url, n, Icon]) => (
            <Link
              key={url}
              aria-current={root === url ? 'page' : undefined}
              href={url}
            >
              <Icon size={21} strokeWidth={1.6} />
              {n}
            </Link>
          ))}
        </nav>
        <button
          type="button"
          onClick={async () => {
            await createClient().auth.signOut();
            location.assign('/login');
          }}
        >
          <LogOut size={17} />
          Sign out
        </button>
      </aside>
      <main>
        <header className="mast8">
          <div>
            <b>PEARSON</b>
            <span> / </span>
            {label.toUpperCase()}
          </div>
          <Clock />
          <Link href="/settings" aria-label="Account settings">
            MP
          </Link>
        </header>
        {original ? (
          <div className="native8">
            <div className="return8">
              <Link href={label === 'Settings' ? '/dashboard' : root}>
                ← {label === 'Settings' ? 'Overview' : label}
              </Link>
              <Link href="/dashboard?panel=Voice">
                <Radio size={17} /> Voice settings
              </Link>
            </div>
            {children}
          </div>
        ) : (
          <Workspace
            key={uid + path}
            uid={uid}
            scope={label}
            initial={params.get('panel') || ''}
          />
        )}
      </main>
    </div>
  );
}
export default function Portal({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="boot8">PEARSON · Checking access…</div>;
  if (!user || !isInsightsOwner(user.id)) return <Classic>{children}</Classic>;
  return (
    <Suspense fallback={<div className="boot8">PEARSON · Loading…</div>}>
      <Board uid={user.id}>{children}</Board>
    </Suspense>
  );
}
