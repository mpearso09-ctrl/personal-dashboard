'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

import { createClient } from '@/lib/supabase-browser';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrencyDecimal, formatDate, cn } from '@/lib/utils';
import { isActiveStatus } from '@/lib/budget';
import type { Reimbursement } from '@/lib/types';

import { Receipt } from 'lucide-react';

export function ReimbursementsTab({
  householdId,
}: {
  householdId: string;
}) {
  const [reimbursements, setReimbursements] = useState<Reimbursement[]>([]);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    void supabase
      .from('reimbursements')
      .select('*')
      .eq('household_id', householdId)
      .order('date', { ascending: false })
      .then(({ data }) => {
        if (!cancelled && data) setReimbursements(data);
      });
    return () => {
      cancelled = true;
    };
  }, [householdId]);

  const visible = reimbursements.filter((row) => isActiveStatus(row.status));
  const totalOutstanding = visible
    .filter((r) => !r.paid)
    .reduce((s, r) => s + r.amount, 0);

  return (
    <div className="space-y-6">
      <p className="rounded-lg border border-amber-600/40 bg-amber-950/40 px-3 py-2 text-sm text-amber-100">
        Reimbursements are edited on the{' '}
        <Link href="/finance/reimbursements" className="underline font-medium">Reimbursements tab</Link>
        . This list is read-only.
      </p>
      {/* Outstanding total */}
      <Card className="border-amber-600/30">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm text-zinc-400">Total Outstanding</div>
            <div className="text-3xl font-bold text-amber-400">
              {formatCurrencyDecimal(totalOutstanding)}
            </div>
          </div>
          <Receipt className="w-10 h-10 text-amber-400/30" />
        </div>
      </Card>

      {/* List */}
      <Card>
        <CardHeader>
          <CardTitle>All Reimbursements</CardTitle>
        </CardHeader>
        <div className="space-y-2">
          {visible.map((r) => (
            <div
              key={r.id}
              className={cn(
                'flex items-center justify-between p-3 rounded-lg',
                r.paid ? 'bg-zinc-800/50' : 'bg-zinc-800'
              )}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      'text-sm font-medium',
                      r.paid ? 'text-zinc-500 line-through' : 'text-white'
                    )}
                  >
                    {r.reason}
                  </span>
                  {r.paid && (
                    <span className="text-xs bg-emerald-600/20 text-emerald-400 px-2 py-0.5 rounded-full">
                      Paid
                    </span>
                  )}
                  {r.paid_source === 'accountant' && (
                    <span className="text-xs text-blue-400">auto-matched</span>
                  )}
                </div>
                <div className="text-xs text-zinc-500 mt-0.5">
                  {formatDate(r.date)}
                  {r.reimbursed_by === 'protocase' && ' · Protocase'}
                  {r.reimbursed_by === 'frameworks' && ' · Frameworks'}
                  {r.reimbursed_by === 'mmp' && ' · MMP'}
                  {r.notes && <> &middot; {r.notes}</>}
                  {r.linked_transaction_id && ' · Linked charge'}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={cn(
                    'text-sm font-semibold',
                    r.paid ? 'text-zinc-500' : 'text-amber-400'
                  )}
                >
                  {formatCurrencyDecimal(r.amount)}
                </span>
              </div>
            </div>
          ))}
          {visible.length === 0 && (
            <div className="text-center text-zinc-500 py-8">No reimbursements yet.</div>
          )}
        </div>
      </Card>
    </div>
  );
}
