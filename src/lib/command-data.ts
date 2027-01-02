import { createClient } from './supabase-browser';
import { aggregateDay, dailyKpis, estimatesMap } from './insights/aggregate';
import { months, shift, type Workout } from './command';
export async function snapshot(uid: string, db = createClient()) {
  const today = new Date().toLocaleDateString('sv-SE', {
    timeZone: 'America/Halifax',
  });
  const dates = months(today),
    first = dates[0] + '-01',
    until = today.slice(0, 8) + '01';
  const errors: string[] = [];
  const [
    work,
    tasks,
    brain,
    activity,
    estimate,
    fitness,
    sync,
    reviews,
    category,
    assets,
    values,
    briefs,
    bots,
    bank,
    btwb,
    vault,
  ] = await Promise.all([
    db
      .from('training_sessions')
      .select('id,type,date,duration_min,exercises')
      .eq('user_id', uid)
      .is('removed_at', null)
      .gte('date', shift(today, -30))
      .lte('date', today)
      .order('date', { ascending: false }),
    db
      .from('tasks')
      .select('id,title,due_date')
      .eq('user_id', uid)
      .eq('status', 'open')
      .order('due_date'),
    db
      .from('brain_items')
      .select('title,project,source,updated_at,kind,due_by')
      .eq('user_id', uid)
      .eq('active', true)
      .eq('done', false)
      .order('updated_at', { ascending: false })
      .limit(300),
    db
      .from('insights_activities')
      .select('*')
      .eq('user_id', uid)
      .is('removed_at', null)
      .gte('activity_date', shift(today, -29))
      .lte('activity_date', today)
      .order('updated_at', { ascending: false }),
    db.from('insights_task_estimates').select('*').eq('user_id', uid),
    db
      .from('fitness_daily')
      .select('date,steps,sleep_hours,protein_g,calories_consumed')
      .eq('user_id', uid)
      .lte('date', today)
      .order('date', { ascending: false })
      .limit(8),
    db
      .from('fitness_sync_state')
      .select('connected,last_synced_at,last_sync_error')
      .eq('user_id', uid)
      .maybeSingle(),
    db
      .from('command_reviews')
      .select('id,title,reason,state,created_at')
      .eq('user_id', uid)
      .order('created_at', { ascending: false }),
    db
      .from('budget_categories')
      .select('id')
      .eq('user_id', uid)
      .ilike('name', 'groceries')
      .eq('scope', 'personal'),
    db
      .from('net_worth_items')
      .select('id,type')
      .eq('user_id', uid)
      .eq('status', 'active'),
    db
      .from('net_worth_entries')
      .select('item_id,month,value,is_estimate')
      .eq('user_id', uid)
      .eq('status', 'active')
      .order('month', { ascending: false }),
    db
      .from('brain_briefings')
      .select('briefing_date,headline,created_at')
      .eq('user_id', uid)
      .order('briefing_date', { ascending: false })
      .limit(1),
    db
      .from('bot_time_saved')
      .select('minutes_saved,bot,count')
      .eq('user_id', uid)
      .is('removed_at', null)
      .gte('activity_date', shift(today, -29))
      .lte('activity_date', today),
    db
      .from('transactions')
      .select('txn_date')
      .eq('user_id', uid)
      .eq('status', 'active')
      .lte('txn_date', today)
      .order('txn_date', { ascending: false })
      .limit(1),
    db
      .from('training_sessions')
      .select('date')
      .eq('user_id', uid)
      .is('removed_at', null)
      .or('source.eq.btwb,source_id.like.btwb*')
      .lte('date', today)
      .order('date', { ascending: false })
      .limit(1),
    db
      .from('brain_items')
      .select('updated_at')
      .eq('user_id', uid)
      .ilike('source', '%obsidian%')
      .order('updated_at', { ascending: false })
      .limit(1),
  ]);
  for (const [name, r] of Object.entries({
    work,
    tasks,
    brain,
    activity,
    estimate,
    fitness,
    sync,
    reviews,
    category,
    assets,
    values,
    briefs,
    bots,
    bank,
    btwb,
    vault,
  })) {
    if (r.error || (Array.isArray(r.data) && r.data.length >= 1000))
      errors.push(name);
  }
  const tx = category.data?.length
    ? await db
        .from('transactions')
        .select('txn_date,amount,currency')
        .eq('user_id', uid)
        .eq('status', 'active')
        .eq('is_transfer', false)
        .in(
          'category_id',
          category.data.map((x) => x.id),
        )
        .gte('txn_date', first)
        .lt('txn_date', until)
    : null;
  if (!tx || tx.error || tx.data?.length === 1000) errors.push('groceries');
  const groceries = dates.map((d) => {
    const a = tx?.data?.filter(
      (x) => x.txn_date.startsWith(d) && x.currency === 'CAD',
    );
    return {
      d,
      sum:
        a?.length && !errors.includes('groceries')
          ? a.reduce((s, v) => s + Number(v.amount), 0)
          : null,
      count: a?.length ?? 0,
    };
  });
  const map = estimatesMap(estimate.data || []),
    rows = activity.data || [];
  const days = Array.from({ length: 30 }, (_, i) =>
    dailyKpis(shift(today, i - 29), rows, map),
  );
  const hours = days.reduce(
    (a, _, i) => {
      const metrics = aggregateDay(shift(today, i - 29), rows, null, map);
      return {
        ai: a.ai + metrics.aiWorkMinutes,
        human:
          a.human + Math.max(0, metrics.byDomain.work - metrics.aiWorkMinutes),
      };
    },
    { ai: 0, human: 0 },
  );
  const totals = days.reduce(
    (s, x) => ({
      saved: s.saved + x.savedMinutes,
      prompts: s.prompts + (x.prompts ?? 0),
      tasks: s.tasks + x.completed,
      minutes: s.minutes + x.involvementMinutes,
    }),
    { saved: 0, prompts: 0, tasks: 0, minutes: 0 },
  );
  const items = assets.data || [],
    all = values.data || [];
  const netHistory = [...new Set<string>(all.map((x) => x.month))]
    .filter((m) => m <= today)
    .map((month) => {
      const points = items.map((x) =>
        all.find((v) => v.month === month && v.item_id === x.id),
      );
      return {
        month,
        count: points.filter(Boolean).length,
        estimated: points.some((v) => v?.is_estimate),
        value: items.reduce(
          (s, x, i) =>
            s +
            (x.type === 'liability' ? -1 : 1) *
              Math.abs(Number(points[i]?.value || 0)),
          0,
        ),
      };
    });
  const net = netHistory.find((x) => items.length && x.count === items.length);
  const feeds = [
    ...['grok', 'claude', 'openai', 'calendar', 'nextcloud'].map((k, i) => ({
      name: ['Grok', 'Claude', 'ChatGPT', 'Calendar', 'Nextcloud'][i],
      date: rows
        .filter((x) => x.source === k)
        .map((x) => x.activity_date)
        .sort()
        .at(-1),
      error: errors.includes('activity'),
    })),
    {
      name: 'Google Health',
      date: sync.data?.last_synced_at
        ? new Date(sync.data.last_synced_at).toLocaleDateString('sv-SE', {
            timeZone: 'America/Halifax',
          })
        : undefined,
      error:
        !!sync.data?.last_sync_error ||
        sync.data?.connected === false ||
        !!sync.error,
    },
    {
      name: 'Brain',
      date: briefs.data?.[0]?.briefing_date,
      error: !!briefs.error,
    },
    {
      name: 'Obsidian',
      date: vault.data?.[0]?.updated_at
        ? new Date(vault.data[0].updated_at).toLocaleDateString('sv-SE', {
            timeZone: 'America/Halifax',
          })
        : undefined,
      error: !!vault.error,
    },
    {
      name: 'Bank activity',
      date: bank.data?.[0]?.txn_date,
      error: !!bank.error,
    },
    {
      name: 'Beyond the Whiteboard',
      date: btwb.data?.[0]?.date,
      error: !!btwb.error,
    },
  ].map((x) => ({
    ...x,
    status: x.error
      ? 'Check'
      : !x.date
        ? 'No evidence'
        : x.date < shift(today, -1)
          ? 'Older'
          : 'Recent',
  }));
  return {
    today,
    hours,
    errors,
    feeds,
    net,
    netHistory,
    assetCount: items.length,
    groceries,
    days,
    totals,
    hasPrompts: days.some((x) => x.prompts !== null),
    botStats: Array.from(
      new Set<string>(bots.data?.map((b) => b.bot) || []),
    ).map((name) => ({
      name,
      minutes: bots
        .data!.filter((b) => b.bot === name)
        .reduce((n, b) => n + Number(b.minutes_saved), 0),
    })),
    botMinutes: bots.data?.reduce((a, b) => a + Number(b.minutes_saved), 0),
    tasks: tasks.data || [],
    brain: brain.data || [],
    headline: briefs.data?.[0],
    work: (work.data || []) as Workout[],
    fitness: fitness.data || [],
    reviews: reviews.data || [],
  };
}
