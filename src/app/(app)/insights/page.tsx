import { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { InsightsScreen } from './insights-screen';

export default function InsightsPage() {
  return (
    <Suspense
      fallback={(
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
        </div>
      )}
    >
      <InsightsScreen />
    </Suspense>
  );
}
