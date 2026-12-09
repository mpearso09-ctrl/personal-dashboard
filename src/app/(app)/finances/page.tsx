'use client';

import { Suspense, useState, useEffect } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FINANCE_TABS, isFinanceTab, type FinanceTab } from './tabs';
import { createClient } from '@/lib/supabase-browser';
import { syncCashInvestments } from '@/lib/net-worth-sync';
import { useAuth } from '@/components/auth-provider';
import { useHousehold } from '@/components/household-provider';
import { cn } from '@/lib/utils';
import {
  DollarSign,
  TrendingUp,
  Receipt,
  Landmark,
  Loader2,
  LayoutDashboard,
  Wallet,
} from 'lucide-react';
import FinanceOverview from '@/components/finance-overview';
import { ReportsTab } from './reports-tab';
import { IncomeTab } from './income-tab';
import { BudgetTab } from './budget-tab';
import { CashFlowTab } from './cash-flow-tab';
import { ReimbursementsTab } from './reimbursements-tab';
import { NetWorthTab } from './net-worth-tab';

type Tab = FinanceTab;

const TAB_ICONS: Record<Tab, React.ReactNode> = {
  Overview: <LayoutDashboard className="w-4 h-4" />,
  Income: <Wallet className="w-4 h-4" />,
  Budget: <DollarSign className="w-4 h-4" />,
  'Cash Flow': <TrendingUp className="w-4 h-4" />,
  Reimbursements: <Receipt className="w-4 h-4" />,
  'Net Worth': <Landmark className="w-4 h-4" />,
  Reports: <Receipt className="w-4 h-4" />,
};

function TabFromQuery({ onTab }: { onTab: (tab: Tab) => void }) {
  const params = useSearchParams();
  const tab = params.get('tab');
  useEffect(() => {
    if (isFinanceTab(tab)) onTab(tab);
  }, [tab, onTab]);
  return null;
}

export default function FinancesPage() {
  const { user, loading: authLoading } = useAuth();
  const { householdId, canEditFinances } = useHousehold();
  const [activeTab, setActiveTab] = useState<Tab>('Overview');

  // Keep Net Worth "Cash + Investments" current from the daily balances every time Finances opens.
  useEffect(() => {
    if (user && householdId && canEditFinances) syncCashInvestments(createClient(), householdId, user.id);
  }, [user, householdId, canEditFinances]);

  if (authLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="text-center text-zinc-400 py-20">Please sign in to view finances.</div>
    );
  }

  if (!householdId) {
    return (
      <div className="flex items-center justify-center h-64 gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
        <span className="text-zinc-400">Setting up household...</span>
      </div>
    );
  }

  return (
    <div>
      <Suspense fallback={null}>
        <TabFromQuery onTab={setActiveTab} />
      </Suspense>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
        <h1 className="text-2xl font-bold text-white">Finances</h1>
        <Link href="/finance/budget" className="inline-flex items-center text-sm font-medium text-blue-400 underline min-h-[44px]">
          Back to Budget
        </Link>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 bg-zinc-900 border border-zinc-800 rounded-xl p-1 mb-6 overflow-x-auto">
        {FINANCE_TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={cn(
              'flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors min-h-[44px]',
              activeTab === tab
                ? 'bg-blue-600 text-white'
                : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
            )}
          >
            {TAB_ICONS[tab]}
            {tab}
          </button>
        ))}
      </div>

      {/* Tab panels */}
      {activeTab === 'Overview' && (
        <FinanceOverview householdId={householdId} />
      )}
      {activeTab === 'Income' && (
        <IncomeTab householdId={householdId} canEdit={canEditFinances} />
      )}
      {activeTab === 'Budget' && (
        <BudgetTab userId={user.id} householdId={householdId} canEdit={canEditFinances} />
      )}
      {activeTab === 'Cash Flow' && (
        <CashFlowTab userId={user.id} householdId={householdId} canEdit={canEditFinances} />
      )}
      {activeTab === 'Reimbursements' && (
        <ReimbursementsTab householdId={householdId} />
      )}
      {activeTab === 'Net Worth' && (
        <NetWorthTab userId={user.id} householdId={householdId} canEdit={canEditFinances} />
      )}
      {activeTab === 'Reports' && (
        <ReportsTab userId={user.id} householdId={householdId} canEdit={canEditFinances} />
      )}
    </div>
  );
}
