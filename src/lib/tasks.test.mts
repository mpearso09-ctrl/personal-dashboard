import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatTaskDueDate,
  isTaskOverdue,
  parseTask,
  safeHttpUrl,
  splitTasks,
  type Task,
} from './tasks.ts';

function task(partial: Partial<Task> & Pick<Task, 'id' | 'status'>): Task {
  return {
    user_id: 'user',
    household_id: 'house',
    title: partial.id,
    notes: null,
    due_date: null,
    calendar_event_url: null,
    source: 'Mike',
    created_at: '2026-12-01T12:00:00.000Z',
    updated_at: '2026-12-01T12:00:00.000Z',
    done_at: null,
    ...partial,
  };
}

test('open tasks sort by due date, undated last, then created_at', () => {
  const { open, done } = splitTasks([
    task({ id: 'undated-new', status: 'open', created_at: '2026-12-03T12:00:00.000Z' }),
    task({ id: 'later', status: 'open', due_date: '2026-12-20', created_at: '2026-12-01T12:00:00.000Z' }),
    task({ id: 'same-new', status: 'open', due_date: '2026-12-10', created_at: '2026-12-02T12:00:00.000Z' }),
    task({ id: 'same-old', status: 'open', due_date: '2026-12-10', created_at: '2026-12-01T08:00:00.000Z' }),
    task({ id: 'undated-old', status: 'open', created_at: '2026-11-01T12:00:00.000Z' }),
    task({ id: 'soon', status: 'open', due_date: '2026-12-08', created_at: '2026-12-07T12:00:00.000Z' }),
    task({ id: 'finished', status: 'done', done_at: '2026-12-07T15:00:00.000Z' }),
  ]);
  assert.deepEqual(open.map((row) => row.id), [
    'soon',
    'same-old',
    'same-new',
    'later',
    'undated-old',
    'undated-new',
  ]);
  assert.deepEqual(done.map((row) => row.id), ['finished']);
});

test('done tasks are newest first and stop at 20 until show more', () => {
  const rows = Array.from({ length: 23 }, (_, index) => {
    const day = String(index + 1).padStart(2, '0');
    return task({
      id: `day-${day}`,
      status: 'done',
      done_at: `2026-11-${day}T15:00:00.000Z`,
    });
  });
  rows.push(task({ id: 'missing-done', status: 'done', done_at: null, created_at: '2026-12-31T00:00:00.000Z' }));
  const preview = splitTasks(rows);
  assert.equal(preview.doneCount, 24);
  assert.equal(preview.hiddenDone, 4);
  assert.equal(preview.done[0].id, 'day-23');
  assert.equal(preview.done.at(-1)?.id, 'day-04');
  const all = splitTasks(rows, { showAllDone: true });
  assert.equal(all.hiddenDone, 0);
  assert.equal(all.done.at(-1)?.id, 'missing-done');
});

test('archived tasks stay hidden', () => {
  const { open, done, doneCount } = splitTasks([
    task({ id: 'gone', status: 'archived' }),
    task({ id: 'open', status: 'open' }),
  ]);
  assert.deepEqual(open.map((row) => row.id), ['open']);
  assert.equal(done.length, 0);
  assert.equal(doneCount, 0);
});

test('only an open task due before today is overdue', () => {
  const today = '2026-12-07';
  assert.equal(isTaskOverdue(task({ id: 'a', status: 'open', due_date: '2026-12-06' }), today), true);
  assert.equal(isTaskOverdue(task({ id: 'b', status: 'open', due_date: '2026-12-07' }), today), false);
  assert.equal(isTaskOverdue(task({ id: 'c', status: 'open', due_date: '2026-12-08' }), today), false);
  assert.equal(isTaskOverdue(task({ id: 'd', status: 'open' }), today), false);
  assert.equal(isTaskOverdue(task({ id: 'e', status: 'done', due_date: '2026-12-01' }), today), false);
});

test('due dates stay on the Halifax civil date across daylight time', () => {
  assert.equal(formatTaskDueDate('2026-07-15'), 'Jul 15, 2026');
  assert.equal(formatTaskDueDate('2026-11-01'), 'Nov 1, 2026');
  assert.equal(formatTaskDueDate('2026-12-07'), 'Dec 7, 2026');
  assert.equal(formatTaskDueDate('not-a-date'), 'not-a-date');
});

test('calendar links are http(s) only', () => {
  assert.equal(safeHttpUrl('https://calendar.google.com/calendar/event?eid=abc'), 'https://calendar.google.com/calendar/event?eid=abc');
  assert.equal(safeHttpUrl('http://example.com/event'), 'http://example.com/event');
  assert.equal(safeHttpUrl(' javascript:alert(1) '), null);
  assert.equal(safeHttpUrl('notes'), null);
  assert.equal(safeHttpUrl(null), null);
});

test('parseTask keeps a real row and drops a bad one', () => {
  const parsed = parseTask({
    id: '1',
    title: '  Call the bank  ',
    notes: '  ',
    due_date: '2026-12-09',
    calendar_event_url: ' https://calendar.google.com/event ',
    status: 'open',
    source: 'Derek',
    created_at: '2026-12-01T12:00:00.000Z',
    updated_at: '2026-12-01T12:00:00.000Z',
    done_at: null,
  });
  assert.equal(parsed?.title, 'Call the bank');
  assert.equal(parsed?.notes, null);
  assert.equal(parsed?.source, 'Derek');
  assert.equal(parsed?.calendar_event_url, 'https://calendar.google.com/event');
  assert.equal(parseTask({ id: '2', title: 'Nope', status: 'deleted' }), null);
  assert.equal(parseTask(null), null);
});
