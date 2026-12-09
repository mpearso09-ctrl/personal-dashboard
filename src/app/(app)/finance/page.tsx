import { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { AccountsScreen } from './accounts-screen';

export default function FinanceAccountsPage() {
  return (
    <Suspense
      fallback={(
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
        </div>
      )}
    >
      <AccountsScreen />
    </Suspense>
  );
}
