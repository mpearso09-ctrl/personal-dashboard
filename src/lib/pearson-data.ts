import { createClient } from './supabase-browser';
import { shift } from './command';
export async function readPortfolio(uid: string, today: string) {
  const db = createClient();
  const first = shift(today.slice(0, 8) + '01', -330).slice(0, 8) + '01';
  const [
    accounts,
    checks,
    labels,
    plans,
    claims,
    goals,
    history,
    closed,
    calendar,
  ] = await Promise.all([
    db
      .from('accounts')
      .select(
        'id,name,entity,currency,account_type,account_balances(date,balance)',
      )
      .eq('user_id', uid)
      .eq('status', 'active')
      .lte('account_balances.date', today)
      .order('date', { referencedTable: 'account_balances', ascending: false })
      .limit(1, { referencedTable: 'account_balances' })
      .order('sort_order'),
    db
      .from('account_review_days')
      .select('account_id')
      .eq('user_id', uid)
      .eq('reviewed_on', today),
    db
      .from('budget_categories')
      .select('id,name,kind,entity,status')
      .eq('user_id', uid),
    db
      .from('budget_months')
      .select('month,category_id,budget_amount,actual_amount,entity')
      .eq('user_id', uid)
      .eq('status', 'active')
      .gte('month', first)
      .lte('month', today),
    db
      .from('reimbursements')
      .select('id,date,amount,reason,paid,entity,reimbursed_by')
      .eq('user_id', uid)
      .eq('status', 'active')
      .order('date', { ascending: false }),
    db
      .from('fitness_goals')
      .select(
        'steps_min,protein_min,calories_max,fiber_min,goal_weight,goal_body_fat,sleep_min',
      )
      .eq('user_id', uid)
      .maybeSingle(),
    db
      .from('fitness_daily')
      .select(
        'date,weight_lbs,body_fat_pct,resting_heart_rate,steps,protein_g,carbs_g,fat_g,fiber_g,calories_consumed,drinks_wine,drinks_beer,drinks_spirits,sleep_hours',
      )
      .eq('user_id', uid)
      .gte('date', shift(today, -29))
      .lte('date', today)
      .order('date', { ascending: false }),
    db
      .from('tasks')
      .select('id,title,due_date,status')
      .eq('user_id', uid)
      .in('status', ['done', 'archived'])
      .order('updated_at', { ascending: false })
      .limit(100),
    db
      .from('insights_activities')
      .select('activity_date,started_at,summary,source')
      .eq('user_id', uid)
      .in('source', ['calendar', 'nextcloud'])
      .is('removed_at', null)
      .gte('activity_date', shift(today, -7))
      .lte('activity_date', shift(today, 7))
      .order('activity_date', { ascending: false })
      .limit(60),
  ]);
  const errors = Object.entries({
    accounts,
    checks,
    labels,
    plans,
    claims,
    goals,
    history,
    closed,
    calendar,
  })
    .filter(
      ([, v]) => v.error || (Array.isArray(v.data) && v.data.length >= 1000),
    )
    .map(([k]) => k);
  const postings = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await db
      .from('transactions')
      .select('txn_date,amount,category_id,entity,currency')
      .eq('user_id', uid)
      .eq('status', 'active')
      .eq('is_transfer', false)
      .gte('txn_date', first)
      .lte('txn_date', today)
      .order('txn_date')
      .order('id')
      .range(i, i + 999);
    if (error || !data) {
      errors.push('transactions');
      postings.length = 0;
      break;
    }
    postings.push(...data);
    if (data.length < 1000) break;
  }
  return {
    uid,
    errors,
    postings,
    accounts: accounts.data || [],
    checks: checks.data?.map((x) => String(x.account_id)) || [],
    labels: labels.data || [],
    plans: plans.data || [],
    claims: claims.data || [],
    goals: goals.data,
    history: history.data || [],
    closed: closed.data || [],
    calendar: calendar.data || [],
  };
}
