import { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { ReimbursementsScreen } from '../reimbursements-screen';

export default function FinanceReimbursementsPage() {
  return (
    <Suspense
      fallback={(
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
        </div>
      )}
    >
      <ReimbursementsScreen />
    </Suspense>
  );
}
