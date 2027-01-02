import { redirect } from 'next/navigation';

// Training now lives on the Fitness hub's Week tab.
export default function TrainingRedirect() {
  redirect('/fitness?tab=training');
}
