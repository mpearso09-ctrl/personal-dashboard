import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase-server';
import { isInsightsOwner } from '@/lib/insights/access';

export const dynamic = 'force-dynamic';

export default async function InsightsLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  if (!isInsightsOwner(user.id)) redirect('/dashboard');
  return children;
}
