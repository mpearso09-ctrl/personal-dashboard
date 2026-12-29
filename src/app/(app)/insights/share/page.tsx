import { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { InsightsShareScreen } from './share-screen';

export default function InsightsSharePage() {
  return (
    <Suspense
      fallback={(
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 animate-spin text-zinc-400" />
        </div>
      )}
    >
      <InsightsShareScreen />
    </Suspense>
  );
}
