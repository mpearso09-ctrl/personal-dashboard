// Only dates and counts leave the local parser. Ignore model, system and tool messages.
type Message = {
  id?: string
  author?: { role?: string }
  create_time?: number
  metadata?: { is_visually_hidden_from_conversation?: boolean; is_user_system_message?: boolean }
  content?: { content_type?: string }
}
type NodeEntry = { message?: Message }
const localDay = new Intl.DateTimeFormat('sv-SE', {timeZone: 'America/Halifax'})

export function exportedCounts(files: unknown[]) {
  const days = new Map<string, number>()
  const seen = new Set<string>()
  let skipped = 0
  for (const file of files) {
    if (!Array.isArray(file)) throw new Error('Choose conversations JSON from a ChatGPT export.')
    for (const chat of file) {
      if (!chat?.mapping || typeof chat.mapping !== 'object') throw new Error('Missing message mapping.')
      for (const [key, node] of Object.entries(chat.mapping as Record<string, NodeEntry>)) {
        const m = node?.message
        if (m?.author?.role !== 'user' || m.metadata?.is_visually_hidden_from_conversation ||
            m.metadata?.is_user_system_message || m.content?.content_type === 'user_editable_context') continue
        const id = m.id || key
        if (!id || seen.has(id)) continue
        if (typeof m.create_time !== 'number' || !Number.isFinite(m.create_time) ||
            m.create_time < 1609459200 || m.create_time > Date.now()/1000 + 86400) { skipped++; continue }
        seen.add(id)
        const day = localDay.format(new Date(m.create_time*1000))
        days.set(day, (days.get(day) || 0) + 1)
      }
    }
  }
  return { days, skipped }
}

export function countOnly(row: {source: string; external_id: string}) {
  return row.source === 'openai' && row.external_id?.startsWith('chatgpt-counts-v1:')
}

export function countRow(userId: string, day: string, count: number) {
  if (!Number.isSafeInteger(count) || count < 1 || count > 5000) throw new Error('Unsupported daily count')
  return {
    user_id: userId, source:'openai', external_id:'chatgpt-counts-v1:'+day,
    activity_date:day, summary:'ChatGPT daily message count (all domains)',
    kind:'ai_assisted', category:'uncategorized', domain:'personal', completed:false,
    mike_minutes:0, estimated_manual_minutes:null, prompt_count:count, review_status:'reviewed'
  }
}
