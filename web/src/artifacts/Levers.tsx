import { useMemo, useState } from 'react'
import { Lift } from './index'

export default function Levers({ data, onOpenReel }: { data: any; onOpenReel: (id: string) => void }) {
  const levers: any[] = data.levers || []
  const dims = useMemo(() => Array.from(new Set(levers.map(l => l.dimension))).sort(), [levers])
  const [dim, setDim] = useState<string>('all')
  const [sort, setSort] = useState<'lift' | 'n' | 'breakout'>('lift')
  const rows = useMemo(() => {
    const f = dim === 'all' ? levers : levers.filter(l => l.dimension === dim)
    return [...f].sort((a, b) => sort === 'n' ? (b.n || 0) - (a.n || 0) : sort === 'breakout' ? (b.breakout_rate || 0) - (a.breakout_rate || 0) : (b.lift || 0) - (a.lift || 0))
  }, [levers, dim, sort])
  const base = data.baseline || {}
  return (
    <div>
      {base.n != null && (
        <div className="card">
          <h3>Library baseline · {base.n_carded ?? base.n} carded reels</h3>
          <div className="kv">
            <div className="tile"><b>{base.median_reach != null ? Number(base.median_reach).toFixed(2) + '×' : '–'}</b><span>median reach</span></div>
            <div className="tile"><b>{base.median_sends_1k != null ? Number(base.median_sends_1k).toFixed(1) : '–'}</b><span>sends /1k</span></div>
            <div className="tile"><b>{base.median_er != null ? Number(base.median_er).toFixed(2) + '%' : '–'}</b><span>engagement</span></div>
            <div className="tile"><b>{base.breakout_rate != null ? Math.round(base.breakout_rate * 100) + '%' : '–'}</b><span>breakout rate</span></div>
          </div>
        </div>
      )}
      <div className="row" style={{ marginBottom: 8, gap: 6, flexWrap: 'wrap' }}>
        <select value={dim} onChange={e => setDim(e.target.value)} style={{ background: 'var(--ink-3)', border: '1px solid var(--line-2)', borderRadius: 8, padding: '5px 8px' }}>
          <option value="all">All dimensions</option>
          {dims.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <span className="toggle">
          <button className={sort === 'lift' ? 'on' : ''} onClick={() => setSort('lift')}>lift</button>
          <button className={sort === 'n' ? 'on' : ''} onClick={() => setSort('n')}>n</button>
          <button className={sort === 'breakout' ? 'on' : ''} onClick={() => setSort('breakout')}>breakout</button>
        </span>
      </div>
      <div className="card" style={{ padding: 6, overflowX: 'auto' }}>
        <table className="data">
          <thead><tr><th>Lever</th><th>n</th><th>Lift</th><th>Sends</th><th>Break</th><th>Conf.</th><th>Examples</th></tr></thead>
          <tbody>
            {rows.map((l, i) => (
              <tr key={i}>
                <td><span className="muted">{l.dimension_label || l.dimension}=</span><b>{String(l.value)}</b></td>
                <td className="num">{l.n}</td>
                <td className="num"><Lift v={l.lift} /></td>
                <td className="num"><Lift v={l.lift_sends} /></td>
                <td className="num">{l.breakout_rate != null ? Math.round(l.breakout_rate * 100) + '%' : '–'}</td>
                <td>{l.confidence}</td>
                <td>{(l.examples || []).slice(0, 3).map((id: string) => <button key={id} className="reel-link" style={{ marginRight: 4 }} onClick={() => onOpenReel(id)}>{id.split('_').pop()?.slice(0, 6)}</button>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
