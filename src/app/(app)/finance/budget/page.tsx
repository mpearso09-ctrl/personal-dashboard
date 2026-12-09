import { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { BudgetScreen } from '@/app/(app)/budget/budget-screen';

export default function FinanceBudgetPage() {
  return (
    <Suspense
      fallback={(
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
        </div>
      )}
    >
      <BudgetScreen />
    </Suspense>
  );
}
