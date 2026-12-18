import { useEffect, useState, type CSSProperties, type ReactElement } from 'react'
import { engine } from '../engine/client'
import type { Filters, Meta, Result } from '../engine/types'
import { encode } from '../lib/filters'
import { dateLabel, money, num, pct, rupees } from '../lib/format'
import { download } from '../lib/ui'

interface Props {
  meta: Meta
  filters: Filters
  result: Result
}

type Audit =
  | { state: 'idle' | 'running' }
  | { state: 'done'; ok: boolean; ms: number; revenue: number }
  | { state: 'error' }

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="row">
    <span>{k}</span>
    <span>{v}</span>
  </div>
)

function Delta({ now, before }: { now: number; before: number }) {
  const change = now / before - 1
  return (
    <span className={change >= 0 ? 'up' : 'down'}>
      {change >= 0 ? '▲' : '▼'} {pct(Math.abs(change))}
    </span>
  )
}

function Barcode({ seed }: { seed: string }) {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const bars: ReactElement[] = []
  let x = 0
  for (let i = 0; x < 196; i++) {
    h = Math.imul(h ^ (h >>> 13), 1274126177) + i
    const w = 1 + ((h >>> 8) & 3)
    bars.push(<rect key={i} x={x} width={w} height={34} />)
    x += w + 1 + ((h >>> 3) & 2)
  }
  return (
    <svg width="100%" height={34} viewBox="0 0 200 34" preserveAspectRatio="none" aria-hidden="true">
      {bars}
    </svg>
  )
}

/** The live summary of whatever is filtered, printed like a till receipt. */
export default function Receipt({ meta, filters, result }: Props) {
  const { totals: t, previous: p } = result
  const query = encode(filters).toString()
  const [audit, setAudit] = useState<Audit>({ state: 'idle' })
  const [note, setNote] = useState('')
  useEffect(() => setAudit({ state: 'idle' }), [query])

  const aov = t.orders ? t.revenue / t.orders : 0
  const narrowed = filters.groups.length > 0 || filters.items.length > 0

  async function runAudit() {
    setAudit({ state: 'running' })
    const started = performance.now()
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}api/summary?${query}`)
      if (!res.ok) throw new Error(String(res.status))
      const s = await res.json()
      setAudit({
        state: 'done',
        ok: s.revenue === t.revenue && s.orders === t.orders && s.units === t.units && s.lines === t.lines,
        ms: performance.now() - started,
        revenue: s.revenue,
      })
    } catch {
      setAudit({ state: 'error' })
    }
  }

  async function exportCsv() {
    setNote('Preparing CSV…')
    const { csv, rows } = await engine.csv(filters)
    download(`rolled-up_${rows}-rows.csv`, csv)
    setNote(`${num(rows)} rows exported`)
    setTimeout(() => setNote(''), 4000)
  }

  async function share() {
    try {
      await navigator.clipboard.writeText(location.href)
      setNote('Link to this view copied')
    } catch {
      setNote('Copy the address bar to share')
    }
    setTimeout(() => setNote(''), 4000)
  }

  const mix = (names: string[], values: number[]) =>
    names.map((n, i) => ({ n, v: values[i] })).filter((x) => x.v > 0)

  return (
    <aside className="receipt-col" data-tour="receipt" aria-label="Summary of the current selection">
      <div className="receipt-actions">
        <button className="btn primary" onClick={runAudit} disabled={audit.state === 'running'}>
          {audit.state === 'running' ? 'Asking the database…' : 'Audit these numbers with SQL'}
        </button>
        <button className="btn" onClick={exportCsv}>Export CSV</button>
        <button className="btn" onClick={share}>Copy link</button>
        <button className="btn" onClick={() => window.print()}>Print</button>
      </div>
      <p className="sub" role="status" style={{ font: '500 12px var(--mono)', textAlign: 'center' }}>{note}</p>
      <div key={query} className="receipt printing">
        <h2>{meta.brand}</h2>
        <p className="sub">
          {filters.outlets.length === 1 ? meta.outlets[filters.outlets[0]] : `${filters.outlets.length || meta.outlets.length} counters`}
          <br />
          {dateLabel(meta.start, filters.from)} – {dateLabel(meta.start, filters.to)}
        </p>
        <hr />
        <p className="sub">{narrowed ? 'SELECTED DISH SALES' : 'GROSS SALES'}</p>
        <output className="total" aria-live="polite">{money(t.revenue)}</output>
        <p className="sub">{rupees(t.revenue)}</p>
        <p className="delta">
          {p ? (<><Delta now={t.revenue} before={p.revenue} /> vs previous period</>) : 'no earlier period to compare'}
        </p>
        {audit.state === 'done' && (
          <div className={'audit ' + (audit.ok ? 'up' : 'down')} role="status">
            <span className="stamp">{audit.ok ? 'SQL verified' : 'Mismatch'}</span>
            {audit.ok && (
              <div className="confetti" aria-hidden="true">
                {Array.from({ length: 22 }, (_, i) => (
                  <i key={i} style={{
                    background: ['#f2a90c', '#d6336c', '#0e7c7b', '#5b8c2a', '#c4301a'][i % 5],
                    '--x': `${Math.cos(i * 1.7) * (50 + (i % 4) * 26)}px`,
                    '--y': `${Math.sin(i * 1.7) * (30 + (i % 3) * 22) - 20}px`,
                    '--r': `${i * 67}deg`,
                  } as CSSProperties} />
                ))}
              </div>
            )}
            <p>
              SQLite says {rupees(audit.revenue)} · {audit.ms.toFixed(0)} ms round trip
            </p>
          </div>
        )}
        {audit.state === 'error' && <div className="audit down" role="alert">The SQL API did not answer. Try again.</div>}
        <hr />
        <Row k="Bills" v={num(t.orders)} />
        <Row k="Items sold" v={num(t.units)} />
        <Row k="Line items" v={num(t.lines)} />
        <Row k={narrowed ? 'Spend/bill (selection)' : 'Average bill'} v={rupees(aov)} />
        <Row k="Items per bill" v={t.orders ? (t.units / t.orders).toFixed(2) : '0'} />
        <Row k="Sales per day" v={money(t.revenue / (filters.to - filters.from + 1))} />
        <hr />
        <h3>ORDER TYPE</h3>
        {mix(meta.types, result.types.revenue).map((x) => (
          <Row key={x.n} k={x.n} v={money(x.v)} />
        ))}
        <h3 style={{ marginTop: 8 }}>PAID VIA</h3>
        {mix(meta.pays, result.pays.revenue).map((x) => (
          <Row key={x.n} k={x.n} v={money(x.v)} />
        ))}
        <hr />
        <Barcode seed={query} />
        <p className="sub">
          {num(meta.rows)} rows re-added in {result.ms.toFixed(0)} ms
        </p>
      </div>
    </aside>
  )
}
