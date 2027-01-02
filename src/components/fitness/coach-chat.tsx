'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Send, Bot, KeyRound, Copy, Check } from 'lucide-react';
import { createClient } from '@/lib/supabase-browser';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { HelpButton } from './help-button';

interface Msg { id: string; role: 'user' | 'assistant'; content: string; source: 'app' | 'bot'; created_at: string }

const EXAMPLES = [
  'What do I have left to eat today?',
  'Log my usual chicken and rice, 1.5 servings',
  'Skipped CrossFit, did a 40 min walk instead',
  'Weighed 198.4 on the Sydney scale, energy good',
  'Slept 9h 55m last night',
  'Move Thursday’s run to Saturday',
];

function botInstructions(endpoint: string, key: string) {
  return `You can read and update my fitness dashboard.

To do anything (log food, log a workout, change my plan, record a weigh-in, log sleep, or ask how I'm doing), send an HTTPS POST:

POST ${endpoint}
Authorization: Bearer ${key}
Content-Type: application/json

{"message": "<what I said, in plain words>"}

The reply is JSON: {"reply": "..."} — read it back to me.

To list, correct, or remove one food entry, POST one of these instead of {"message":...}:
{"action":"list","date":"YYYY-MM-DD"}
{"action":"edit","id":"<uuid>","name":"Morning protein shake","quantity":"1","calories":165,"protein_g":36,"fat_g":2,"carbs_g":4,"fiber_g":0}
{"action":"remove","id":"<uuid>","reason":"duplicate"}
list omits date for today (Halifax). It returns each item's id, name, quantity, macros, and created_at, and skips removed rows. edit changes only the fields you send. remove sets removed_at and does not delete the row.

To log a strength session with exercise detail, POST:
{"action":"log_workout","type":"gym","duration_min":25,"notes":"...","date":"YYYY-MM-DD","exercises":[{"name":"Deadlift","sets_count":5,"reps":5,"weight_lb":225}]}
Each exercise can also send sets: [{"reps":5,"weight_lb":225}]. weight_lb 0 means bodyweight. If that date already has a Fitbit gym session, the exercises attach to that row. List sessions with {"action":"list_workouts","date":"YYYY-MM-DD"}. Merge a coach row into a synced row with {"action":"merge_workouts","coach_session_id":"<uuid>","synced_session_id":"<uuid>"}.

Examples of messages to send:
- "Log 2 eggs, 2 slices of toast and a coffee with milk for breakfast"
- "Log my saved meal chicken and rice, 1.5 servings"
- "I did a 45 minute run, 7.5 km"
- "I skipped CrossFit today and walked 40 minutes instead"
- "Move tomorrow's gym session to Friday"
- "Weighed 198.4 lb on the Sydney scale, energy 4 out of 5"
- "Slept 9h 55m" or "bed 8:30 PM, up 6:40 AM, awake 15 min"
- "How much protein do I have left today?"

Send exactly what I said; the dashboard works out the details. Never share this key.`;
}

export function CoachChat({ userId }: { userId: string }) {
  const supabase = createClient();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [key, setKey] = useState<string | null>(null);
  const [keyCount, setKeyCount] = useState(0);
  const [copied, setCopied] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const endpoint = typeof window === 'undefined' ? '/api/coach/bot' : `${window.location.origin}/api/coach/bot`;

  const load = useCallback(async () => {
    const [{ data }, { count }] = await Promise.all([
      supabase.from('coach_messages').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(40),
      supabase.from('coach_keys').select('id', { count: 'exact', head: true }).eq('user_id', userId),
    ]);
    setMessages(((data ?? []) as Msg[]).reverse());
    setKeyCount(count ?? 0);
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages.length]);

  const send = async (text?: string) => {
    const message = (text ?? draft).trim();
    if (!message || sending) return;
    setSending(true); setError(''); setDraft('');
    setMessages((m) => [...m, { id: `tmp-${Date.now()}`, role: 'user', content: message, source: 'app', created_at: new Date().toISOString() }]);
    try {
      const res = await fetch('/api/coach/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) setError(body.error || 'The coach could not answer just now.');
    } catch {
      setError('The coach could not answer just now.');
    }
    await load();
    setSending(false);
  };

  const createKey = async () => {
    const res = await fetch('/api/coach/key', { method: 'POST' });
    const body = await res.json().catch(() => ({}));
    if (body.key) { setKey(body.key); setKeyCount((c) => c + 1); } else setError(body.error || 'Could not create a key.');
  };
  const revokeKeys = async () => {
    if (!window.confirm('Turn off every Grok bot connected with a key? You can create a new key afterwards.')) return;
    await fetch('/api/coach/key', { method: 'DELETE' });
    setKey(null); setKeyCount(0);
  };
  const copy = async () => {
    if (!key) return;
    try { await navigator.clipboard.writeText(botInstructions(endpoint, key)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* select manually */ }
  };

  return (
    <div className="space-y-4">
      <Card className="flex flex-col">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2"><Bot className="h-4 w-4 text-blue-400" />Coach (Grok)</h3>
          <HelpButton title="Coach">
            <p>Talk to it like a person. It can <b>log food</b> (including saved meals at a portion), <b>log workouts</b>, <b>swap, move or rest</b> planned sessions, <b>record weigh-ins and energy</b>, <b>log sleep</b>, and <b>answer questions</b> about your day and plan.</p>
            <p>It reads your real numbers before answering and tells you exactly what it recorded. Everything it does shows up on Today, Week and Food straight away.</p>
            <p>It works only on your own data. Messages from your Grok bot show up here too, marked <b>bot</b>.</p>
            <p>It won&apos;t give medical advice or suggest eating below your plan.</p>
          </HelpButton>
        </div>
        <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
          {messages.length === 0 && (
            <div className="space-y-2">
              <p className="text-sm text-zinc-400">Try one of these:</p>
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLES.map((e) => <button key={e} onClick={() => send(e)} className="text-xs text-left px-3 py-2 rounded-xl bg-zinc-800 text-zinc-200 hover:bg-zinc-700">{e}</button>)}
              </div>
            </div>
          )}
          {messages.map((m) => (
            <div key={m.id} className={cn('max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap', m.role === 'user' ? 'ml-auto bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-100')}>
              {m.content}
              {m.source === 'bot' && <span className="ml-2 text-[10px] opacity-70">bot</span>}
            </div>
          ))}
          {sending && <div className="bg-zinc-800 text-zinc-400 rounded-2xl px-3 py-2 text-sm w-fit">Thinking…</div>}
          <div ref={endRef} />
        </div>
        {error && <p className="text-xs text-amber-400 mt-2">{error}</p>}
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="mt-3 flex gap-2">
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Log a meal, a workout, or ask anything…" className="flex-1 min-w-0 h-11 bg-zinc-800 border border-zinc-700 rounded-xl px-3 text-sm text-white outline-none focus:border-blue-500" />
          <button type="submit" disabled={sending || !draft.trim()} aria-label="Send" className="h-11 w-11 rounded-xl bg-blue-600 text-white flex items-center justify-center disabled:opacity-40"><Send className="h-4 w-4" /></button>
        </form>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2"><KeyRound className="h-4 w-4 text-amber-400" />Connect your Grok bot</h3>
          <HelpButton title="Connect a Grok bot">
            <p>1. Tap <b>Create bot key</b>. The key appears once — copy it now.</p>
            <p>2. Tap <b>Copy instructions</b> and paste them into your Grok bot&apos;s instructions (or wherever your bot keeps its tools and API notes).</p>
            <p>3. Talk to your bot. It sends what you say to the dashboard, which logs it and replies.</p>
            <p>Each person makes their own key from their own login, so Melissa&apos;s bot only touches Melissa&apos;s data.</p>
            <p>Lost a key or want to cut a bot off? <b>Turn off all bot keys</b>, then create a new one.</p>
          </HelpButton>
        </div>
        {!key ? (
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={createKey} className="h-10 px-4 rounded-lg bg-amber-500 text-black text-sm font-semibold">Create bot key</button>
            {keyCount > 0 && <span className="text-xs text-zinc-400">{keyCount} key{keyCount > 1 ? 's' : ''} active</span>}
            {keyCount > 0 && <button onClick={revokeKeys} className="text-xs text-zinc-500 hover:text-red-400">Turn off all bot keys</button>}
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-amber-300">Copy this now — it won&apos;t be shown again.</p>
            <code className="block break-all rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-emerald-300">{key}</code>
            <button onClick={copy} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-semibold flex items-center gap-1.5">{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? 'Copied' : 'Copy instructions for Grok'}</button>
            <pre className="whitespace-pre-wrap rounded-lg bg-zinc-950 border border-zinc-800 p-3 text-[11px] text-zinc-400 max-h-60 overflow-y-auto">{botInstructions(endpoint, key)}</pre>
          </div>
        )}
      </Card>
    </div>
  );
}
