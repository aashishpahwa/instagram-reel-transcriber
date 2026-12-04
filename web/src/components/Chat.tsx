import { useCallback, useEffect, useRef, useState } from 'react'
import { Lightbulb, MessageSquareText, PenLine, Search, Sparkles } from 'lucide-react'
import { api, streamTurn, type AgentEvent, type MessageRow, type Thread } from '../api'
import Composer, { type Attachment } from './Composer'
import Markdown from './Markdown'
import ScriptCard, { parseScript } from './ScriptCard'
import { artifactFromTool, type Artifact } from '../artifacts'

interface ToolChip { id: string; name: string; summary?: string; ms?: number; done: boolean; artifactId?: string }
export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  tools: ToolChip[]
  interim: string[]       // the model's thinking-aloud before tool rounds
  streaming?: boolean
  error?: string
  status?: string
}

const TOOL_LABEL: Record<string, string> = {
  get_project_overview: 'Read the library overview', search_reels: 'Searched reels', get_reel: 'Opened a reel',
  compare_reels: 'Compared reels', similar_reels: 'Found similar reels', lever_stats: 'Read lever stats',
  contrast_pairs: 'Read contrast pairs', get_formulas: 'Read formulas', own_baseline: 'Read your baseline',
  algorithm_brief: 'Read the algorithm brief', tag_text: 'Checked the draft', analyze_url: 'Analysed the link',
  ingest_reel: 'Saved the reel', web_research: 'Searched the web', web_search: 'Searched the web',
  save_note: 'Saved a note', list_notes: 'Read notes', save_draft: 'Saved the script', list_drafts: 'Read saved scripts',
  get_draft: 'Opened a saved script', delete_note: 'Deleted a note', delete_draft: 'Deleted a script',
}

/** Six "Read lever stats" chips become one "Read lever stats ×6". */
function groupChips(tools: ToolChip[]) {
  const out: { key: string; name: string; count: number; live: boolean; summaries: string[] }[] = []
  for (const t of tools) {
    const last = out[out.length - 1]
    if (last && last.name === t.name) {
      last.count += 1
      last.live = last.live || !t.done
      if (t.summary) last.summaries.push(t.summary)
    } else {
      out.push({ key: t.id, name: t.name, count: 1, live: !t.done, summaries: t.summary ? [t.summary] : [] })
    }
  }
  return out
}

function rowsToMessages(rows: MessageRow[]): ChatMessage[] {
  const out: ChatMessage[] = []
  let pendingTools: ToolChip[] = []
  let pendingInterim: string[] = []
  for (const r of rows) {
    if (r.role === 'user') {
      out.push({ id: String(r.id), role: 'user', text: r.content || '', tools: [], interim: [] })
    } else if (r.role === 'assistant') {
      if (r.tool_calls && r.tool_calls.length) {
        if (r.content) pendingInterim.push(r.content)
        pendingTools.push(...r.tool_calls.map(c => ({ id: c.id, name: c.name, done: true })))
      } else {
        out.push({ id: String(r.id), role: 'assistant', text: r.content || '', tools: pendingTools, interim: pendingInterim })
        pendingTools = []
        pendingInterim = []
      }
    }
  }
  if (pendingTools.length || pendingInterim.length) {
    out.push({ id: 'dangling', role: 'assistant', text: '', tools: pendingTools, interim: pendingInterim, error: 'This turn was interrupted.' })
  }
  return out
}

const STARTERS: { icon: React.ReactNode; title: string; prompt: string; sub: string }[] = [
  { icon: <Search size={16} />, title: 'Why did my last reel under-reach?', prompt: 'Why did my latest reel under-reach? Numbers first, then what to change.', sub: 'Diagnosis against your own baseline' },
  { icon: <Sparkles size={16} />, title: 'What’s working on my account?', prompt: 'What works on my account and what doesn’t? Cite the reels.', sub: 'Levers with lift and n' },
  { icon: <PenLine size={16} />, title: 'Draft a reel in my voice', prompt: 'Draft a 40-second reel in my voice about ', sub: 'Built from formulas that win here' },
  { icon: <Lightbulb size={16} />, title: 'Paste a reel I liked', prompt: 'Why did this reel work, and how would I do my version? ', sub: 'Any Instagram link, saved or not' },
  { icon: <MessageSquareText size={16} />, title: 'Critique my script', prompt: 'Critique this script against the library:\n\n', sub: 'Shape, levers, predicted lift' },
]

export default function Chat({ threadId, ensureThread, onThreadTitled, onArtifact, onOpenReel, onOpenFormula, me, platform, pendingPrompt, onPendingConsumed }: {
  threadId: number | null
  ensureThread: () => Promise<number>
  onThreadTitled: (t: Partial<Thread> & { id: number }) => void
  onArtifact: (a: Artifact, focus: boolean) => void
  onOpenReel: (id: string) => void
  onOpenFormula: (id: number) => void
  me: { connected: boolean; username?: string }
  platform: { has_ai: boolean }
  pendingPrompt: string | null
  onPendingConsumed: () => void
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [loading, setLoading] = useState(false)
  const [draft, setDraft] = useState('')
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [saveToLibrary, setSaveToLibrary] = useState(false)
  const [streaming, setStreaming] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickRef = useRef(true)
  const ownThreadRef = useRef<number | null>(null)   // a thread this component just created mid-send

  // Load the thread's history when it changes - unless the change is the thread
  // we created ourselves a moment ago, whose messages are already on screen.
  useEffect(() => {
    if (threadId != null && ownThreadRef.current === threadId) return
    let cancelled = false
    setMessages([])
    if (threadId == null) return
    setLoading(true)
    api<{ thread: Thread; messages: MessageRow[] }>(`/api/agent/threads/${threadId}`)
      .then(d => { if (!cancelled) setMessages(rowsToMessages(d.messages)) })
      .catch(() => { /* a deleted thread: leave empty */ })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [threadId])

  // Starter chips / artifact buttons hand us a prompt.
  useEffect(() => {
    if (pendingPrompt == null) return
    if (/[\s:]$/.test(pendingPrompt)) {
      setDraft(pendingPrompt)
      onPendingConsumed()
    } else {
      onPendingConsumed()
      void send(pendingPrompt)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt])

  useEffect(() => {
    const el = scrollRef.current
    if (el && stickRef.current) el.scrollTop = el.scrollHeight
  })

  function onScroll() {
    const el = scrollRef.current
    if (!el) return
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }

  const patchLast = useCallback((fn: (m: ChatMessage) => ChatMessage) => {
    setMessages(ms => {
      if (!ms.length) return ms
      const copy = ms.slice()
      copy[copy.length - 1] = fn(copy[copy.length - 1])
      return copy
    })
  }, [])

  async function send(textOverride?: string) {
    const text = (textOverride ?? draft).trim()
    const urls = attachments.map(a => a.url)
    if (!text && !urls.length) return
    const fullText = urls.length && !urls.every(u => text.includes(u))
      ? `${text || (saveToLibrary ? 'Save this reel to my library and tell me about it.' : 'Why did this reel perform the way it did?')}\n\n${urls.join('\n')}`
      : text
    const context: Record<string, unknown> = {}
    if (urls.length) { context.urls = urls; context.save_to_library = saveToLibrary }
    setDraft('')
    setAttachments([])
    setStreaming(true)
    stickRef.current = true
    const userMsg: ChatMessage = { id: 'u' + Date.now(), role: 'user', text: fullText, tools: [], interim: [] }
    const botMsg: ChatMessage = { id: 'a' + Date.now(), role: 'assistant', text: '', tools: [], interim: [], streaming: true, status: 'Thinking…' }
    setMessages(ms => [...ms, userMsg, botMsg])
    let tid: number
    try {
      if (threadId != null) tid = threadId
      else {
        tid = await ensureThread()
        ownThreadRef.current = tid
      }
    } catch (e: any) {
      patchLast(m => ({ ...m, streaming: false, error: e?.message || 'Could not start a conversation' }))
      setStreaming(false)
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    let live = ''
    let firstFocus = true
    const onEvent = (e: AgentEvent) => {
      switch (e.type) {
        case 'status':
          patchLast(m => ({ ...m, status: e.text }))
          break
        case 'delta':
          live += e.text
          patchLast(m => ({ ...m, text: live, status: undefined }))
          break
        case 'tool_call':
          // Text written before a tool call was the model thinking aloud.
          patchLast(m => ({
            ...m,
            interim: live.trim() ? [...m.interim, live.trim()] : m.interim,
            text: '',
            status: undefined,
            tools: m.tools.some(t => t.id === e.id) ? m.tools : [...m.tools, { id: e.id, name: e.name, done: false }],
          }))
          live = ''
          break
        case 'tool_result': {
          const art = e.result !== undefined ? artifactFromTool(e.name, e.args, e.result) : null
          if (art) {
            onArtifact(art, firstFocus)
            firstFocus = false
          }
          patchLast(m => ({ ...m, tools: m.tools.map(t => t.id === e.id ? { ...t, done: true, summary: e.summary, ms: e.ms, artifactId: art?.id } : t) }))
          break
        }
        case 'message':
          live = e.text
          patchLast(m => ({ ...m, text: e.text, status: undefined }))
          break
        case 'error':
          patchLast(m => ({ ...m, error: e.text, status: undefined }))
          break
        case 'end':
          patchLast(m => ({ ...m, streaming: false, status: undefined, text: m.text || live }))
          break
      }
    }
    try {
      await streamTurn(tid, fullText, Object.keys(context).length ? context : null, onEvent, controller.signal)
    } catch (e: any) {
      if (e?.name !== 'AbortError') patchLast(m => ({ ...m, error: e?.message || String(e), streaming: false }))
      else patchLast(m => ({ ...m, streaming: false, status: undefined }))
    } finally {
      setStreaming(false)
      abortRef.current = null
      if (threadId == null) onThreadTitled({ id: tid, title: fullText.slice(0, 80) })
      else onThreadTitled({ id: tid })
    }
  }

  function stop() {
    abortRef.current?.abort()
  }

  const empty = messages.length === 0 && !loading

  return (
    <>
      <div className="scroll" ref={scrollRef} onScroll={onScroll}>
        {empty ? (
          <div className="empty" style={{ minHeight: '100%' }}>
            <div>
              <h2>{me.connected ? `What are we making, @${me.username}?` : 'What are we making?'}</h2>
              <p style={{ marginTop: 8 }}>
                {me.connected
                  ? 'I know your account, your numbers and what travels past your followers. Ask why something worked, paste a reel you liked, or ask for a script.'
                  : 'Paste reels you like and I’ll analyse them. Connect your Instagram from the sidebar to get answers about your own account.'}
              </p>
            </div>
            <div className="starters">
              {STARTERS.map(s => (
                <button key={s.title} className="starter" onClick={() => { if (/[\s:]$/.test(s.prompt)) setDraft(s.prompt); else void send(s.prompt) }}>
                  {s.icon}<div><b>{s.title}</b><span>{s.sub}</span></div>
                </button>
              ))}
            </div>
            {!platform.has_ai && <p className="error">No AI key is configured on this server. Set PLATFORM_API_KEY.</p>}
          </div>
        ) : (
          <div className="thread">
            {loading && <div className="status-line"><span className="spinner" /> Loading…</div>}
            {messages.map(m => <MessageView key={m.id} m={m} onOpenReel={onOpenReel} onOpenFormula={onOpenFormula} />)}
          </div>
        )}
      </div>
      <Composer
        value={draft} onChange={setDraft}
        attachments={attachments} onAttachments={setAttachments}
        saveToLibrary={saveToLibrary} onSaveToLibrary={setSaveToLibrary}
        streaming={streaming} disabled={!platform.has_ai}
        onSend={() => void send()} onStop={stop}
      />
    </>
  )
}

function MessageView({ m, onOpenReel, onOpenFormula }: { m: ChatMessage; onOpenReel: (id: string) => void; onOpenFormula: (id: number) => void }) {
  if (m.role === 'user') return <div className="msg user"><div className="bubble">{m.text}</div></div>
  const parsed = m.text && !m.streaming ? parseScript(m.text) : null
  return (
    <div className="msg assistant">
      {m.interim.map((t, i) => <div className="interim" key={i}>{t}</div>)}
      {m.tools.length > 0 && (
        <div className="chips">
          {groupChips(m.tools).map(g => (
            <span key={g.key} className={'chip' + (g.live ? ' live' : '')} title={g.summaries.join('\n')}>
              <span className="dot" />{TOOL_LABEL[g.name] || g.name}{g.count > 1 ? ` ×${g.count}` : g.summaries[0] && g.summaries[0] !== 'done' ? ` · ${g.summaries[0]}` : ''}
            </span>
          ))}
        </div>
      )}
      {m.status && m.streaming && !m.text && <div className="status-line"><span className="spinner" />{m.status}</div>}
      {m.text && (
        <div className="body">
          {parsed ? (
            <>
              {parsed.before && <Markdown text={parsed.before} onOpenReel={onOpenReel} onOpenFormula={onOpenFormula} />}
              <ScriptCard parsed={parsed} onOpenReel={onOpenReel} onOpenFormula={onOpenFormula} />
              {parsed.after && <Markdown text={parsed.after} onOpenReel={onOpenReel} onOpenFormula={onOpenFormula} />}
            </>
          ) : (
            <Markdown text={m.text} onOpenReel={onOpenReel} onOpenFormula={onOpenFormula} />
          )}
        </div>
      )}
      {m.error && <div className="error">{m.error}</div>}
    </div>
  )
}
