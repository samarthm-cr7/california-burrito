import { useEffect, useRef, useState } from 'react'
import FilterRail from './components/FilterRail'
import Receipt from './components/Receipt'
import Timeline from './components/Timeline'
import { engine } from './engine/client'
import type { Filters, Meta, Result } from './engine/types'
import { encode, parse } from './lib/filters'
import { compact, num } from './lib/format'
import Bills from './views/Bills'
import Counters from './views/Counters'
import Findings from './views/Findings'
import MenuView from './views/MenuView'
import Overview from './views/Overview'
import Rush from './views/Rush'

const VIEWS = [
  ['overview', 'The pass'],
  ['counters', 'Counters'],
  ['menu', 'Menu'],
  ['rush', 'Rush hours'],
  ['bills', 'Bills'],
  ['findings', 'Signal or noise'],
] as const
type View = (typeof VIEWS)[number][0]

const readView = (): View => {
  const v = new URLSearchParams(location.search).get('view')
  return VIEWS.some(([id]) => id === v) ? (v as View) : 'overview'
}

export default function App() {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [filters, setFilters] = useState<Filters | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [view, setView] = useState<View>(readView)
  const [error, setError] = useState('')
  const latest = useRef(0)

  useEffect(() => {
    engine.load().then(
      (m) => {
        setMeta(m)
        setFilters(parse(location.search, m))
      },
      (e) => setError(String(e)),
    )
  }, [])

  useEffect(() => {
    if (!filters || !meta) return
    const ticket = ++latest.current
    engine.query(filters).then((r) => ticket === latest.current && setResult(r), (e) => setError(String(e)))
    const q = encode(filters)
    if (filters.from === 0) q.delete('from')
    if (filters.to === meta.days - 1) q.delete('to')
    if (view !== 'overview') q.set('view', view)
    const s = q.toString()
    history.replaceState(null, '', s ? `?${s}` : location.pathname)
  }, [filters, view, meta])

  if (error) {
    return (
      <div className="boot" role="alert">
        <strong>86’d</strong>
        <p>The data could not be loaded. {error}</p>
        <button className="btn" onClick={() => location.reload()}>Try again</button>
      </div>
    )
  }
  if (!meta || !filters || !result) {
    return (
      <div className="boot" role="status">
        <strong>Firing…</strong>
        <p>Loading 300,000 line items</p>
      </div>
    )
  }

  const go = (v: View) => {
    setView(v)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const props = { meta, filters, result, onChange: setFilters }

  return (
    <>
      <header className="mast">
        <div className="wrap">
          <div className="mast-top">
            <div className="wordmark">
              <h1>The Pass</h1>
              <p>Sales analytics for {meta.brand}. Everything that left the kitchen, in one place.</p>
            </div>
            <dl className="mast-stats">
              <div><dt>Records</dt><dd>{num(meta.rows)}</dd></div>
              <div><dt>Bills</dt><dd>{num(meta.orders)}</dd></div>
              <div><dt>Counters</dt><dd>{meta.outlets.length}</dd></div>
              <div><dt>Year’s sales</dt><dd>₹{compact(meta.control.revenue)}</dd></div>
            </dl>
          </div>
          <nav className="tabs" aria-label="Sections">
            {VIEWS.map(([id, label]) => (
              <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => go(id)}>{label}</button>
            ))}
          </nav>
        </div>
      </header>

      <FilterRail meta={meta} filters={filters} onChange={setFilters} />
      <Timeline {...props} />

      <div className="wrap floor">
        <Receipt meta={meta} filters={filters} result={result} />
        <main className="stage">
          {result.totals.orders === 0 && view !== 'bills' ? (
            <div className="notice">Nothing was sold for that combination. Void a filter or widen the dates.</div>
          ) : view === 'overview' ? (
            <Overview {...props} />
          ) : view === 'counters' ? (
            <Counters {...props} />
          ) : view === 'menu' ? (
            <MenuView {...props} />
          ) : view === 'rush' ? (
            <Rush {...props} />
          ) : view === 'bills' ? (
            <Bills {...props} />
          ) : (
            <Findings {...props} go={go} />
          )}
        </main>
      </div>

      <footer>
        <div className="wrap">
          {num(meta.rows)} rows · workbook {(meta.quality.sourceBytes / 1e6).toFixed(1)} MB → snapshot {(meta.quality.snapshotBytes / 1e6).toFixed(1)} MB before compression · last recompute {result.ms.toFixed(1)} ms ·{' '}
          <a href="https://github.com/samarthm-cr7/california-burrito">Source and design notes</a>
        </div>
      </footer>
    </>
  )
}
