import { useEffect, useRef } from 'react'
import { ArrowUp, Link2, Square, X } from 'lucide-react'
import { extractReelUrls } from '../api'

export interface Attachment { url: string }

export default function Composer({ value, onChange, attachments, onAttachments, saveToLibrary, onSaveToLibrary, streaming, disabled, onSend, onStop, placeholder }: {
  value: string
  onChange: (v: string) => void
  attachments: Attachment[]
  onAttachments: (a: Attachment[]) => void
  saveToLibrary: boolean
  onSaveToLibrary: (v: boolean) => void
  streaming: boolean
  disabled?: boolean
  onSend: () => void
  onStop: () => void
  placeholder?: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 220) + 'px'
  }, [value])

  function onPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const text = e.clipboardData.getData('text')
    const urls = extractReelUrls(text)
    if (!urls.length) return
    // A pasted link becomes an attachment chip; the words around it stay in the box.
    e.preventDefault()
    const rest = text.replace(/https?:\/\/\S+/g, '').replace(/\s{2,}/g, ' ').trim()
    const merged = [...attachments]
    urls.forEach(u => { if (!merged.some(a => a.url === u)) merged.push({ url: u }) })
    onAttachments(merged)
    if (rest) onChange((value ? value + ' ' : '') + rest)
  }

  function onKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (!streaming && !disabled) onSend()
    }
  }

  const canSend = !disabled && (value.trim().length > 0 || attachments.length > 0)

  return (
    <div className="composer-wrap">
      <div className="composer">
        {attachments.length > 0 && (
          <div className="chips" style={{ marginBottom: 6 }}>
            {attachments.map(a => (
              <span className="attach" key={a.url}>
                <Link2 size={13} /><span>{a.url.replace(/^https?:\/\/(www\.)?instagram\.com\//, '')}</span>
                <button onClick={() => onAttachments(attachments.filter(x => x.url !== a.url))} title="Remove"><X size={13} /></button>
              </span>
            ))}
            <span className="toggle">
              <button className={!saveToLibrary ? 'on' : ''} onClick={() => onSaveToLibrary(false)} title="Analyse now; nothing is saved">Analyse</button>
              <button className={saveToLibrary ? 'on' : ''} onClick={() => onSaveToLibrary(true)} title="Download and keep in your library">Save to library</button>
            </span>
          </div>
        )}
        <textarea
          ref={ref}
          rows={1}
          value={value}
          placeholder={placeholder || 'Ask anything, or paste a reel link…'}
          onChange={e => onChange(e.target.value)}
          onPaste={onPaste}
          onKeyDown={onKey}
          disabled={disabled}
        />
        <div className="composer-row">
          <span className="grow small muted">{streaming ? 'Working…' : 'Enter to send · Shift+Enter for a new line · paste a reel link to attach it'}</span>
          {streaming
            ? <button className="send stop" onClick={onStop} title="Stop"><Square size={14} /></button>
            : <button className="send" onClick={onSend} disabled={!canSend} title="Send"><ArrowUp size={16} /></button>}
        </div>
      </div>
    </div>
  )
}
