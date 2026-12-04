import { ExternalLink } from 'lucide-react'
import { fmt } from './index'

/** A diagnosis point: the card prompt writes {lever, point, quote}; older cards are plain strings. */
function Point({ x }: { x: any }) {
  if (typeof x === 'string') return <>{x}</>
  if (!x || typeof x !== 'object') return null
  const text = x.point || x.text || x.claim || ''
  return (
    <>
      {x.lever && <span className="tag" style={{ marginRight: 6 }}>{String(x.lever)}</span>}
      {text}
      {x.signal && <span className="muted small"> → {String(x.signal)}</span>}
      {x.quote && <div className="muted small" style={{ fontStyle: 'italic', marginTop: 2 }}>“{String(x.quote)}”</div>}
    </>
  )
}

export default function ReelCard({ card, onAsk, onOpenReel }: { card: any; onAsk: (t: string) => void; onOpenReel?: (id: string) => void }) {
  const tags = card.tags || {}
  const bd = card.breakdown || {}
  const diag = card.diagnosis || {}
  const visual = card.visual
  const id: string = card.id
  const videoSrc = card.video_file ? `/media/${card.video_file}` : card.scratch && card.media?.video ? card.media.video : null
  const tagEntries = Object.entries(tags).filter(([k, v]) => v != null && v !== '' && !['taxonomy_v', 'scores', 'numbers', 'other_notes', 'jev', 'topic.keywords'].includes(k))

  return (
    <div>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <div>
            <h3 style={{ margin: 0 }}>@{card.creator || '?'} {card.source === 'own' && <span className="tag">your reel</span>}</h3>
            <div className="small muted">{card.followers ? `${fmt(card.followers)} followers · ` : ''}{card.duration_sec ? `${Math.round(card.duration_sec)}s · ` : ''}{card.posted_dow ? `${card.posted_dow} ` : ''}{card.scratch ? ' · not saved' : ''}</div>
          </div>
          {card.outcome_band && <span className={'band ' + card.outcome_band}>{card.outcome_band}</span>}
        </div>
        <div className="kv">
          <div className="tile"><b>{fmt(card.views)}</b><span>views</span></div>
          <div className="tile"><b>{card.reach_multiple != null ? Number(card.reach_multiple).toFixed(2) + '×' : '–'}</b><span>reach</span></div>
          <div className="tile"><b>{card.sends_per_1k != null ? Number(card.sends_per_1k).toFixed(1) : '–'}</b><span>sends /1k</span></div>
          <div className="tile"><b>{card.engagement_pct != null ? Number(card.engagement_pct).toFixed(2) + '%' : '–'}</b><span>engagement</span></div>
          {card.reach_pct_in_project != null && <div className="tile"><b>p{Math.round(card.reach_pct_in_project)}</b><span>in library</span></div>}
          {card.metrics?.words_per_minute != null && <div className="tile"><b>{Math.round(card.metrics.words_per_minute)}</b><span>words / min</span></div>}
        </div>
        <div className="actions" style={{ marginTop: 10, flexWrap: 'wrap' }}>
          <button className="ghost primary" onClick={() => onAsk(`Why did ${id} perform the way it did? Numbers first.`)}>Why did it work?</button>
          <button className="ghost" onClick={() => onAsk(`Write me a reel in my voice based on ${id}: same shape, my topic. Ask me for the topic if you need it.`)}>Script like this</button>
          <button className="ghost" onClick={() => onAsk(`Show me reels in the library similar to ${id} and how they did.`)}>Similar</button>
          {card.url && <a className="ghost" href={card.url} target="_blank" rel="noreferrer"><ExternalLink size={12} /> Instagram</a>}
        </div>
      </div>

      {videoSrc && <div className="card" style={{ padding: 8 }}><video className="video" src={videoSrc} controls preload="metadata" /></div>}

      {(card.one_line || diag.one_line || diag.verdict) && (
        <div className="card">
          <h3>Diagnosis</h3>
          <p style={{ margin: 0 }}>{diag.one_line || card.one_line || diag.verdict}</p>
          {Array.isArray(diag.what_drove_it) && diag.what_drove_it.length > 0 && <><h4>What drove it</h4><ul style={{ margin: 0, paddingLeft: 18 }}>{diag.what_drove_it.map((x: any, i: number) => <li key={i}><Point x={x} /></li>)}</ul></>}
          {Array.isArray(diag.what_held_it_back) && diag.what_held_it_back.length > 0 && <><h4>What held it back</h4><ul style={{ margin: 0, paddingLeft: 18 }}>{diag.what_held_it_back.map((x: any, i: number) => <li key={i}><Point x={x} /></li>)}</ul></>}
          {diag.one_change && <><h4>One change</h4><p style={{ margin: 0 }}>{diag.one_change}</p></>}
        </div>
      )}

      {(bd.hook || bd.validation) && (
        <div className="card">
          <h3>Script breakdown</h3>
          <div className="hpvc">
            {bd.hook && <div><b>Hook</b>{bd.hook}</div>}
            {bd.promise && <div><b>Promise</b>{bd.promise}</div>}
            {bd.validation && <div><b>Validation</b>{bd.validation}</div>}
            {bd.cta && <div><b>CTA</b>{bd.cta}</div>}
          </div>
        </div>
      )}

      {tagEntries.length > 0 && (
        <div className="card">
          <h3>Levers</h3>
          <div className="tags">{tagEntries.map(([k, v]) => <span className="tag" key={k}><i>{k}=</i>{Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v)}</span>)}</div>
        </div>
      )}

      {visual && (visual.scenes?.length || visual.why_it_works) && (
        <div className="card">
          <h3>On screen</h3>
          {visual.visual_opening && <p className="small" style={{ margin: '0 0 8px' }}><b>Opening:</b> {visual.visual_opening}</p>}
          {visual.scenes?.length > 0 && (
            <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
              {visual.scenes.map((s: any, i: number) => <li key={i}><b>{s.title || s.label}</b> <span className="muted">{s.start != null ? `${Math.round(s.start)}–${Math.round(s.end)}s` : ''}</span>{s.goal ? ` — ${s.goal}` : ''}</li>)}
            </ol>
          )}
          {visual.on_screen_text?.length > 0 && <><h4>Text on screen</h4><div className="tags">{visual.on_screen_text.map((t: any, i: number) => <span className="tag" key={i}>{typeof t === 'string' ? t : t.text}</span>)}</div></>}
          {visual.why_it_works && <><h4>Why it holds</h4><p className="small" style={{ margin: 0 }}>{visual.why_it_works}</p></>}
        </div>
      )}

      {card.caption && <div className="card"><h3>Caption</h3><div className="small" style={{ whiteSpace: 'pre-wrap' }}>{card.caption}</div></div>}

      {card.transcript && (
        <div className="card">
          <details>
            <summary>Transcript</summary>
            <div className="transcript" style={{ marginTop: 8 }}>{card.transcript}</div>
          </details>
        </div>
      )}

      {card.evidence_for_formulas?.length > 0 && (
        <div className="card">
          <h3>Evidence for</h3>
          <div className="tags">{card.evidence_for_formulas.map((f: any) => <span className="tag" key={f.id}>[F{f.id}] {f.name}</span>)}</div>
        </div>
      )}
    </div>
  )
}
