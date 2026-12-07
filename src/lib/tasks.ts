import { APP_TIME_ZONE } from './utils.ts';

export const TASK_STATUSES = ['open', 'done', 'archived'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** Columns the Tasks page reads. user_id and household_id are filled by a trigger when omitted. */
export const TASK_COLUMNS =
  'id, user_id, household_id, title, notes, due_date, calendar_event_url, status, source, created_at, updated_at, done_at';

export const DONE_TASK_LIMIT = 20;
export const TASK_SOURCE_MIKE = 'Mike';

export interface Task {
  id: string;
  user_id: string;
  household_id: string;
  title: string;
  notes: string | null;
  due_date: string | null;
  calendar_event_url: string | null;
  status: TaskStatus;
  source: string;
  created_at: string;
  updated_at: string;
  done_at: string | null;
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

function textOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function parseTask(row: unknown): Task | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  if (typeof record.id !== 'string' || !record.id) return null;
  const title = textOrNull(record.title);
  if (!title) return null;
  if (record.status !== 'open' && record.status !== 'done' && record.status !== 'archived') return null;
  const due = typeof record.due_date === 'string' && YMD.test(record.due_date) ? record.due_date : null;
  return {
    id: record.id,
    user_id: typeof record.user_id === 'string' ? record.user_id : '',
    household_id: typeof record.household_id === 'string' ? record.household_id : '',
    title,
    notes: textOrNull(record.notes),
    due_date: due,
    calendar_event_url: textOrNull(record.calendar_event_url),
    status: record.status,
    source: textOrNull(record.source) ?? TASK_SOURCE_MIKE,
    created_at: typeof record.created_at === 'string' ? record.created_at : '',
    updated_at: typeof record.updated_at === 'string' ? record.updated_at : '',
    done_at: typeof record.done_at === 'string' ? record.done_at : null,
  };
}

/** Open tasks with a due date before today in America/Halifax. Due today stays open, not overdue. */
export function isTaskOverdue(task: Pick<Task, 'status' | 'due_date'>, today: string): boolean {
  return task.status === 'open' && !!task.due_date && task.due_date < today;
}

/**
 * Format a YYYY-MM-DD due date in America/Halifax.
 * Noon-adjacent UTC keeps the civil date on both sides of Atlantic daylight time.
 */
export function formatTaskDueDate(ymd: string, timeZone = APP_TIME_ZONE): string {
  if (!YMD.test(ymd)) return ymd;
  const [year, month, day] = ymd.split('-').map(Number);
  const instant = new Date(Date.UTC(year, month - 1, day, 16, 0, 0));
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(instant);
}

/** Only http(s) links are safe to open from a task row. */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Open tasks: due date ascending, undated last, then created_at ascending.
 * Done tasks: done_at descending, missing done_at last.
 * Archived tasks are left out.
 */
export function splitTasks(
  tasks: readonly Task[],
  options: { showAllDone?: boolean; doneLimit?: number } = {},
): { open: Task[]; done: Task[]; doneCount: number; hiddenDone: number } {
  const limit = options.doneLimit ?? DONE_TASK_LIMIT;
  const open: Task[] = [];
  const doneAll: Task[] = [];
  for (const task of tasks) {
    if (task.status === 'open') open.push(task);
    else if (task.status === 'done') doneAll.push(task);
  }
  open.sort(compareOpen);
  doneAll.sort(compareDone);
  if (options.showAllDone || doneAll.length <= limit) {
    return { open, done: doneAll, doneCount: doneAll.length, hiddenDone: 0 };
  }
  return {
    open,
    done: doneAll.slice(0, limit),
    doneCount: doneAll.length,
    hiddenDone: doneAll.length - limit,
  };
}

function compareOpen(a: Task, b: Task): number {
  if (a.due_date && b.due_date && a.due_date !== b.due_date) {
    return a.due_date < b.due_date ? -1 : 1;
  }
  if (a.due_date && !b.due_date) return -1;
  if (!a.due_date && b.due_date) return 1;
  return a.created_at.localeCompare(b.created_at);
}

function compareDone(a: Task, b: Task): number {
  if (a.done_at && b.done_at && a.done_at !== b.done_at) {
    return a.done_at < b.done_at ? 1 : -1;
  }
  if (a.done_at && !b.done_at) return -1;
  if (!a.done_at && b.done_at) return 1;
  return b.created_at.localeCompare(a.created_at);
}
