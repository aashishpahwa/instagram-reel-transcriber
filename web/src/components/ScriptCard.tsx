import { useState } from 'react'
import { Check, Copy, Save } from 'lucide-react'
import { api } from '../api'
import Markdown from './Markdown'

// The agent writes scripts in a fixed heading format (agent/prompts.py). This
// parses that format out of an answer so it renders as a card with Copy and
// Save, instead of a wall of "Hook: ... Beats: ...".
const HEADINGS = ['Formulas', 'Hook', 'Promise', 'Beats', 'CTA', 'On-screen text', 'Caption', 'Levers', 'Why',
  'Expected signals', 'Duration target', 'Sources'] as const
type Heading = typeof HEADINGS[number]

export interface ParsedScript {
  before: string
  after: string
  sections: Partial<Record<Heading, string>>
  title: string
}

const HEAD_RE = new RegExp(`^\\s{0,3}(?:\\*\\*|###?\\s*)?(${HEADINGS.map(h => h.replace(/[-\\s]/g, m => m === ' ' ? '[ -]' : '\\-')).join('|')})(?:\\*\\*)?\\s*:\\s*(?:\\*\\*)?\\s*(.*)$`, 'i')

export function parseScript(text: string): ParsedScript | null {
  const lines = text.split('\n')
  const found: { idx: number; h: Heading; rest: string }[] = []
  lines.forEach((line, idx) => {
    const m = line.match(HEAD_RE)
    if (m) {
      const h = HEADINGS.find(x => x.toLowerCase() === m[1].toLowerCase().replace('-', '-')) ||
        HEADINGS.find(x => x.toLowerCase().replace(/[- ]/g, '') === m[1].toLowerCase().replace(/[- ]/g, ''))
      if (h) found.push({ idx, h, rest: m[2] || '' })
    }
  })
  const hasHook = found.some(f => f.h === 'Hook')
  const hasBeats = found.some(f => f.h === 'Beats')
  if (!hasHook || !hasBeats) return null
  const first = found[0].idx
  const sections: Partial<Record<Heading, string>> = {}
  let last = -1
  found.forEach((f, i) => {
    const end = i + 1 < found.length ? found[i + 1].idx : lines.length
    const body = [f.rest, ...lines.slice(f.idx + 1, end)].join('\n').trim()
    if (!(f.h in sections)) sections[f.h] = body
    else sections[f.h] = (sections[f.h] + '\n' + body).trim()
    last = end
  })
  // Anything after the last recognised section that isn't part of it stays as "after".
  const before = lines.slice(0, first).join('\n').trim()
  const after = last < lines.length ? lines.slice(last).join('\n').trim() : ''
  const hook = (sections.Hook || '').split('\n')[0].replace(/^["“]|["”]$/g, '')
  return { before, after, sections, title: hook.slice(0, 80) || 'Script' }
}

function listItems(body?: string) {
  if (!body) return []
  return body.split('\n').map(l => l.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim()).filter(Boolean)
}

export function scriptToText(p: ParsedScript) {
  return HEADINGS.filter(h => p.sections[h]).map(h => `${h}:\n${p.sections[h]}`).join('\n\n')
}

export default function ScriptCard({ parsed, onOpenReel, onOpenFormula, onSaved }: {
  parsed: ParsedScript
  onOpenReel?: (id: string) => void
  onOpenFormula?: (id: number) => void
  onSaved?: (draft: any) => void
}) {
  const [copied, setCopied] = useState(false)
  const [saved, setSaved] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const s = parsed.sections
  const beats = listItems(s.Beats)
  const onScreen = listItems(s['On-screen text'])

  async function copy() {
    await navigator.clipboard.writeText(scriptToText(parsed))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  async function save() {
    setSaving(true)
    try {
      const script = {
        hook: s.Hook || '', promise: s.Promise || '', beats, cta: s.CTA || '', on_screen_text: onScreen,
        caption: s.Caption || '', levers: s.Levers || '', why: s.Why || '', expected_signals: s['Expected signals'] || '',
        duration_target: s['Duration target'] || '', formulas: s.Formulas || '', sources: s.Sources || '',
        full: scriptToText(parsed),
      }
      const draft = await api('/api/agent/drafts', { method: 'POST', body: { title: parsed.title, script } })
      setSaved(draft.id)
      onSaved?.(draft)
    } catch (e: any) {
      alert(e?.message || 'Could not save')
    } finally { setSaving(false) }
  }

  return (
    <div className="script">
      <header>
        <b>Script · {s['Duration target'] ? s['Duration target'].split('\n')[0] : parsed.title}</b>
        <button className="ghost" onClick={copy}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? 'Copied' : 'Copy'}</button>
        <button className="ghost primary" onClick={save} disabled={saving || saved != null}>
          <Save size={13} />{saved != null ? 'Saved' : saving ? 'Saving…' : 'Save script'}
        </button>
      </header>
      {s.Hook && <section><b>Hook</b><div className="hook">{s.Hook}</div></section>}
      {s.Promise && <section><b>Promise</b><div>{s.Promise}</div></section>}
      {beats.length > 0 && (
        <section><b>Beats</b>
          <ol>{beats.map((b, i) => {
            const [said, shown] = b.split(/\s*\|\s*Shown:\s*/i)
            return <li key={i}>{said.replace(/^Said:\s*/i, '')}{shown && <div className="beat-shown">On screen: {shown}</div>}</li>
          })}</ol>
        </section>
      )}
      {s.CTA && <section><b>CTA</b><div>{s.CTA}</div></section>}
      {onScreen.length > 0 && <section><b>On-screen text</b><ol>{onScreen.map((t, i) => <li key={i}>{t}</li>)}</ol></section>}
      {s.Caption && <section><b>Caption</b><div style={{ whiteSpace: 'pre-wrap' }}>{s.Caption}</div></section>}
      {s.Formulas && <section><b>Built from</b><Markdown text={s.Formulas} onOpenReel={onOpenReel} onOpenFormula={onOpenFormula} /></section>}
      {s.Why && <section><b>Why this should work</b><Markdown text={s.Why} onOpenReel={onOpenReel} onOpenFormula={onOpenFormula} /></section>}
      {(s.Levers || s['Expected signals']) && (
        <section>
          {s.Levers && <><b>Levers</b><div className="tags">{s.Levers.split(/,\s*/).filter(Boolean).map((l, i) => <span className="tag" key={i}>{l.trim()}</span>)}</div></>}
          {s['Expected signals'] && <><b style={{ marginTop: 8 }}>Expected signals</b><div>{s['Expected signals']}</div></>}
        </section>
      )}
      {s.Sources && <section><b>Sources</b><Markdown text={s.Sources} /></section>}
    </div>
  )
}
