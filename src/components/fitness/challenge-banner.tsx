'use client';

import { Flame, Target, Award, Pencil } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ChallengeState } from './use-challenge';
import { HelpButton } from './help-button';

function Ring({ done, total }: { done: number; total: number }) {
  const r = 20, c = 2 * Math.PI * r, pct = total ? Math.min(1, done / total) : 0;
  return (
    <svg width="54" height="54" viewBox="0 0 54 54" className="shrink-0">
      <circle cx="27" cy="27" r={r} stroke="#27272a" strokeWidth="6" fill="none" />
      <circle cx="27" cy="27" r={r} stroke={pct === 1 ? '#10b981' : '#3b82f6'} strokeWidth="6" fill="none"
        strokeDasharray={c} strokeDashoffset={c * (1 - pct)} strokeLinecap="round" transform="rotate(-90 27 27)" className="transition-all duration-700" />
      <text x="27" y="31" textAnchor="middle" className="fill-white text-[12px] font-semibold">{done}/{total}</text>
    </svg>
  );
}

export function ChallengeBanner({ state, canEdit, onStart, onEdit }: { state: ChallengeState; canEdit: boolean; onStart: () => void; onEdit: () => void }) {
  const { challenge, stats, loading } = state;
  if (loading) return <div className="h-24 rounded-2xl bg-zinc-900 border border-zinc-800 animate-pulse" />;

  if (!challenge || !stats) {
    return (
      <div className="rounded-2xl border border-blue-600/40 bg-gradient-to-br from-blue-600/20 to-zinc-900 p-4 flex items-center gap-4">
        <Target className="h-8 w-8 text-blue-400 shrink-0" />
        <div className="flex-1">
          <div className="text-white font-semibold">Mexico · March 17</div>
          <div className="text-sm text-zinc-400">{canEdit ? 'Set a goal, get a plan, and track every day toward it.' : 'No challenge started yet.'}</div>
        </div>
        {canEdit && <button onClick={onStart} className="h-11 px-4 rounded-xl bg-blue-600 text-white text-sm font-semibold">Start</button>}
      </div>
    );
  }

  const endLabel = new Date(challenge.end_date + 'T12:00:00').toLocaleDateString('en-CA', { month: 'long', day: 'numeric' });
  const t = stats.plan?.targets;

  return (
    <div className="rounded-2xl border border-blue-600/40 bg-gradient-to-br from-blue-600/20 via-zinc-900 to-zinc-900 p-4 space-y-3">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-white truncate">{challenge.title} / {endLabel}</h2>
            <HelpButton title="Your challenge">
              <p><b>Week N of N</b> counts Monday-to-Sunday weeks from your start date. The countdown is days left to the end date.</p>
              <p><b>Streak</b> is days in a row on plan. A day counts when every planned session that day is done, swapped for something else, or turned into a rest day. Days with nothing planned are rest days and count — rest never breaks a streak.</p>
              <p><b>Ring</b> is planned sessions done this week out of planned.</p>
              <p><b>Badges</b>: first session, 10/25/50/100 sessions, 7/14/30/60-day streaks, perfect weeks, and personal records.</p>
              <p>Tap the pencil to change goals or targets. Changes apply from the date you pick; past weeks keep their numbers.</p>
            </HelpButton>
            {canEdit && <button onClick={onEdit} aria-label="Edit challenge" className="h-7 w-7 rounded-lg text-zinc-400 hover:text-white flex items-center justify-center"><Pencil className="h-4 w-4" /></button>}
          </div>
          <div className="text-sm text-blue-200">Week {stats.week} of {stats.weeks} · {stats.daysLeft} days to go</div>
          {t && <div className="text-xs text-zinc-400 mt-1 tabular-nums">{t.calories.toLocaleString()} kcal · P {t.protein}g · C {t.carbs}g · F {t.fat}g · Fiber {t.fiber}g</div>}
        </div>
        <div className="flex items-center gap-3">
          <div className="text-center">
            <div className="flex items-center gap-1 justify-center">
              <Flame className={cn('h-6 w-6', stats.streak.current > 0 ? 'text-orange-400' : 'text-zinc-600')} />
              <span className="text-2xl font-bold text-white tabular-nums">{stats.streak.current}</span>
            </div>
            <div className="text-[10px] text-zinc-500">day streak · best {stats.streak.best}</div>
          </div>
          <div className="text-center">
            <Ring done={stats.ring.done} total={stats.ring.total} />
            <div className="text-[10px] text-zinc-500">this week</div>
          </div>
        </div>
      </div>
      <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
        <div className="h-full bg-gradient-to-r from-blue-500 to-emerald-400" style={{ width: `${Math.min(100, (stats.week / stats.weeks) * 100)}%` }} />
      </div>
      {stats.badges.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-0.5">
          {stats.badges.map((b) => (
            <span key={b.key} title={b.detail} className="shrink-0 inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 text-[11px] font-medium text-amber-300">
              <Award className="h-3.5 w-3.5" />{b.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
