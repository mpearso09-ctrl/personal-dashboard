'use client';
// Household task list on public.tasks.
// The checkbox flips status between open and done. Archive sets status to
// 'archived' — rows are never deleted. A database trigger fills done_at,
// and fills user_id / household_id when an insert leaves them empty.

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { createClient } from '@/lib/supabase-browser';
import { useAuth } from '@/components/auth-provider';
import { formatYmd, APP_TIME_ZONE, cn } from '@/lib/utils';
import {
  DONE_TASK_LIMIT,
  TASK_COLUMNS,
  TASK_SOURCE_MIKE,
  formatTaskDueDate,
  isTaskOverdue,
  parseTask,
  safeHttpUrl,
  splitTasks,
  type Task,
} from '@/lib/tasks';

function tempId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `pending:${crypto.randomUUID()}`;
  }
  return `pending:${Date.now()}`;
}

export default function TasksPage() {
  const supabase = useMemo(() => createClient(), []);
  const { user, loading: authLoading } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const busyRef = useRef<string | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [showAllDone, setShowAllDone] = useState(false);
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    supabase
      .from('tasks')
      .select(TASK_COLUMNS)
      .in('status', ['open', 'done'])
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setLoadError('Could not load tasks.');
          setTasks([]);
        } else {
          setLoadError('');
          setTasks((data ?? []).flatMap((row) => {
            const task = parseTask(row);
            return task ? [task] : [];
          }));
        }
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, supabase]);

  const today = formatYmd(new Date(), APP_TIME_ZONE);
  const { open, done, doneCount, hiddenDone } = splitTasks(tasks, { showAllDone });

  function claim(id: string): boolean {
    if (busyRef.current) return false;
    busyRef.current = id;
    setBusyId(id);
    return true;
  }

  function release() {
    busyRef.current = null;
    setBusyId(null);
  }

  async function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextTitle = title.trim();
    if (!nextTitle || saving) return;
    const nextNotes = notes.trim();
    const nextDue = /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : null;
    const pending: Task = {
      id: tempId(),
      user_id: '',
      household_id: '',
      title: nextTitle,
      notes: nextNotes || null,
      due_date: nextDue,
      calendar_event_url: null,
      status: 'open',
      source: TASK_SOURCE_MIKE,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      done_at: null,
    };
    setSaving(true);
    setFormError('');
    setTasks((current) => [pending, ...current]);
    const { data, error } = await supabase
      .from('tasks')
      .insert({
        title: nextTitle,
        notes: nextNotes || null,
        due_date: nextDue,
        source: TASK_SOURCE_MIKE,
        status: 'open',
      })
      .select(TASK_COLUMNS)
      .maybeSingle();
    const saved = data ? parseTask(data) : null;
    if (error || !saved) {
      setTasks((current) => current.filter((task) => task.id !== pending.id));
      setFormError('Could not add that task. Try again.');
      setSaving(false);
      return;
    }
    setTasks((current) => current.map((task) => (task.id === pending.id ? saved : task)));
    setTitle('');
    setNotes('');
    setDueDate('');
    setSaving(false);
  }

  async function toggleTask(id: string) {
    const current = tasksRef.current.find((task) => task.id === id);
    if (!current || current.id.startsWith('pending:') || !claim(id)) return;
    if (current.status !== 'open' && current.status !== 'done') {
      release();
      return;
    }
    const nextStatus = current.status === 'open' ? 'done' : 'open';
    const optimistic: Task = {
      ...current,
      status: nextStatus,
      done_at: nextStatus === 'done' ? new Date().toISOString() : null,
    };
    setFormError('');
    setConfirmArchiveId(null);
    setTasks((rows) => rows.map((task) => (task.id === id ? optimistic : task)));
    try {
      const { data, error } = await supabase
        .from('tasks')
        .update({ status: nextStatus })
        .eq('id', id)
        .select(TASK_COLUMNS)
        .maybeSingle();
      const saved = data ? parseTask(data) : null;
      if (error || !saved) {
        setTasks((rows) => rows.map((task) => (task.id === id ? current : task)));
        setFormError('Could not update that task. Try again.');
      } else {
        setTasks((rows) => rows.map((task) => (task.id === id ? saved : task)));
      }
    } catch {
      setTasks((rows) => rows.map((task) => (task.id === id ? current : task)));
      setFormError('Could not update that task. Try again.');
    } finally {
      release();
    }
  }

  async function archiveTask(id: string) {
    const current = tasksRef.current.find((task) => task.id === id);
    if (!current || current.id.startsWith('pending:') || !claim(id)) return;
    setFormError('');
    setConfirmArchiveId(null);
    setTasks((rows) => rows.filter((task) => task.id !== id));
    try {
      const { data, error } = await supabase
        .from('tasks')
        .update({ status: 'archived' })
        .eq('id', id)
        .select('id');
      if (error || !data?.length) {
        setTasks((rows) => (rows.some((task) => task.id === id) ? rows : [...rows, current]));
        setFormError('Could not archive that task. Try again.');
      }
    } catch {
      setTasks((rows) => (rows.some((task) => task.id === id) ? rows : [...rows, current]));
      setFormError('Could not archive that task. Try again.');
    } finally {
      release();
    }
  }

  if (authLoading || (user && loading)) {
    return <p className="py-8 text-base text-zinc-400">Loading tasks…</p>;
  }

  if (!user) {
    return <p className="py-8 text-base text-zinc-400">Sign in to see tasks.</p>;
  }

  return (
    <div className="mx-auto max-w-xl space-y-8 pb-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-white">Tasks</h1>
        <p className="mt-1 text-sm text-zinc-400">
          {open.length === 1 ? '1 open' : `${open.length} open`}
        </p>
      </header>

      <form onSubmit={addTask} className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Add a task</h2>
        <label className="block">
          <span className="sr-only">Task title</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="What needs doing?"
            required
            disabled={saving}
            className="min-h-12 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-base text-white placeholder:text-zinc-500 disabled:opacity-60"
          />
        </label>
        <label className="block">
          <span className="sr-only">Notes, optional</span>
          <input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Notes (optional)"
            disabled={saving}
            className="min-h-12 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-base text-white placeholder:text-zinc-500 disabled:opacity-60"
          />
        </label>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block sm:flex-1">
            <span className="text-sm text-zinc-400">Due date (optional)</span>
            <input
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              disabled={saving}
              className="mt-1 min-h-12 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-base text-white [color-scheme:dark] disabled:opacity-60"
            />
          </label>
          <button
            type="submit"
            disabled={saving || !title.trim()}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-base font-semibold text-white disabled:opacity-50"
          >
            <Plus size={18} aria-hidden />
            {saving ? 'Adding…' : 'Add'}
          </button>
        </div>
      </form>

      {loadError ? <p className="text-sm text-red-300">{loadError}</p> : null}
      {formError ? (
        <p role="alert" className="text-sm text-red-300">
          {formError}
        </p>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Open</h2>
        {open.length === 0 ? (
          <p className="rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-5 text-base text-zinc-400">
            Nothing open.
          </p>
        ) : (
          <ul className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
            {open.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                today={today}
                busy={busyId !== null}
                confirming={confirmArchiveId === task.id}
                onToggle={() => toggleTask(task.id)}
                onAskArchive={() => setConfirmArchiveId(task.id)}
                onCancelArchive={() => setConfirmArchiveId(null)}
                onArchive={() => archiveTask(task.id)}
              />
            ))}
          </ul>
        )}
      </section>

      {doneCount > 0 ? (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Done</h2>
          <ul className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
            {done.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                today={today}
                busy={busyId !== null}
                confirming={confirmArchiveId === task.id}
                onToggle={() => toggleTask(task.id)}
                onAskArchive={() => setConfirmArchiveId(task.id)}
                onCancelArchive={() => setConfirmArchiveId(null)}
                onArchive={() => archiveTask(task.id)}
              />
            ))}
          </ul>
          {hiddenDone > 0 ? (
            <button
              type="button"
              onClick={() => setShowAllDone(true)}
              className="min-h-12 w-full rounded-xl border border-zinc-700 text-base font-semibold text-white"
            >
              Show {hiddenDone} more
            </button>
          ) : null}
          {showAllDone && doneCount > DONE_TASK_LIMIT ? (
            <button
              type="button"
              onClick={() => setShowAllDone(false)}
              className="min-h-12 w-full rounded-xl border border-zinc-700 text-base font-semibold text-white"
            >
              Show less
            </button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function TaskRow({
  task,
  today,
  busy,
  confirming,
  onToggle,
  onAskArchive,
  onCancelArchive,
  onArchive,
}: {
  task: Task;
  today: string;
  busy: boolean;
  confirming: boolean;
  onToggle: () => void;
  onAskArchive: () => void;
  onCancelArchive: () => void;
  onArchive: () => void;
}) {
  const done = task.status === 'done';
  const overdue = isTaskOverdue(task, today);
  const calendarUrl = safeHttpUrl(task.calendar_event_url);
  const pending = task.id.startsWith('pending:');

  return (
    <li className={cn('border-t border-zinc-800 px-3 py-3 first:border-t-0', overdue && 'bg-red-500/10')}>
      <div className="flex items-start gap-1">
        <label className="flex min-h-11 min-w-11 shrink-0 items-center justify-center">
          <input
            type="checkbox"
            checked={done}
            disabled={busy || pending}
            onChange={onToggle}
            aria-label={done ? `Mark ${task.title} not done` : `Mark ${task.title} done`}
            className="size-6 accent-blue-500 disabled:opacity-60"
          />
        </label>
        <div className="min-w-0 flex-1 py-2">
          <div className="flex items-start gap-2">
            <p
              className={cn(
                'min-w-0 flex-1 break-words text-base font-semibold leading-snug',
                done ? 'text-zinc-500 line-through' : 'text-white',
              )}
            >
              {task.title}
            </p>
            <span className="ml-auto shrink-0 rounded-full bg-zinc-800 px-2 py-0.5 text-xs font-medium text-zinc-300">
              {task.source}
            </span>
          </div>
          {task.notes ? <p className="mt-1 break-words text-sm leading-relaxed text-zinc-400">{task.notes}</p> : null}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {task.due_date ? (
              <span className={overdue ? 'font-semibold text-red-400' : 'text-zinc-400'}>
                {overdue ? `Overdue · ${formatTaskDueDate(task.due_date)}` : `Due ${formatTaskDueDate(task.due_date)}`}
              </span>
            ) : null}
            {calendarUrl ? (
              <a
                href={calendarUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center font-medium text-blue-400"
              >
                Calendar event
              </a>
            ) : null}
            {confirming ? (
              <span className="inline-flex items-center gap-2">
                <span className="text-zinc-300">Archive this?</span>
                <button
                  type="button"
                  onClick={onArchive}
                  disabled={busy}
                  className="inline-flex min-h-11 items-center font-semibold text-amber-300 disabled:opacity-60"
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={onCancelArchive}
                  className="inline-flex min-h-11 items-center text-zinc-300"
                >
                  Cancel
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={onAskArchive}
                disabled={busy || pending}
                className="inline-flex min-h-11 items-center text-zinc-400 disabled:opacity-60"
              >
                Archive
              </button>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}
