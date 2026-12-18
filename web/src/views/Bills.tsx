import { useEffect, useState } from 'react'
import { encode } from '../lib/filters'
import { dateLabel, num, rupees } from '../lib/format'
import { pressable, Section } from '../lib/ui'
import type { ViewProps } from './types'

interface Ticket {
  bill: number
  date: string
  time: string
  outlet: string
  type: string
  payment: string
  units: number
  total: number
}
interface Page { total: number; pageSize: number; rows: Ticket[]; ms: number }
interface Detail extends Ticket { lines: { item: string; category: string; price: number; qty: number }[] }

type Sort = 'recent' | 'largest' | 'oldest'

function useApi<T>(path: string | null) {
  const [state, setState] = useState<{ data: T | null; error: boolean; loading: boolean }>({ data: null, error: false, loading: true })
  useEffect(() => {
    if (!path) return
    const ctrl = new AbortController()
    setState((s) => ({ ...s, loading: true, error: false }))
    const timer = setTimeout(() => {
      fetch(import.meta.env.BASE_URL + path, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((data: T) => setState({ data, error: false, loading: false }))
        .catch((e) => {
          if (e.name !== 'AbortError') setState({ data: null, error: true, loading: false })
        })
    }, 180) // debounce typing and timeline dragging
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [path])
  return state
}

const shortDate = (iso: string) => dateLabel(iso, 0)

export default function Bills({ filters }: ViewProps) {
  const [sort, setSort] = useState<Sort>('largest')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [picked, setPicked] = useState<number | null>(null)

  const filterString = encode(filters).toString()
  useEffect(() => {
    setPage(1)
    setPicked(null)
  }, [filterString, sort, q])

  const params = new URLSearchParams(filterString)
  params.set('sort', sort)
  params.set('page', String(page))
  if (q) params.set('q', q)
  const list = useApi<Page>(`api/tickets?${params}`)
  const current = picked ?? list.data?.rows[0]?.bill ?? null
  const detail = useApi<Detail>(current ? `api/tickets/${current}` : null)
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1

  return (
    <Section
      title="Bill finder"
      note="Every underlying bill, queried live from the SQL database with the page’s filters. A category or dish filter lists bills that contain it; totals are for the whole bill."
      aside={
        <div className="seg" role="group" aria-label="Sort bills">
          {(['largest', 'recent', 'oldest'] as Sort[]).map((s) => (
            <button key={s} aria-pressed={sort === s} onClick={() => setSort(s)}>{s[0].toUpperCase() + s.slice(1)}</button>
          ))}
        </div>
      }
    >
      <div className="controls">
        <label className="sr" htmlFor="billq">Bill number</label>
        <input id="billq" className="search" inputMode="numeric" placeholder="Search bill number, e.g. 7012" value={q}
          onChange={(e) => setQ(e.target.value.replace(/\D/g, '').slice(0, 9))} />
        <span role="status">
          {list.data ? `${num(list.data.total)} bills · SQL ${list.data.ms} ms` : list.loading ? 'Querying…' : ''}
        </span>
      </div>

      {list.error ? (
        <div className="notice" role="alert">
          The bill database did not answer. The rest of the dashboard runs in your browser and still works.
          Locally, start the API with <code>python api/local.py</code>.
        </div>
      ) : (
        <div className="bills">
          <div>
            <div className="table-scroll" style={{ opacity: list.loading ? 0.55 : 1 }}>
              <table>
                <thead>
                  <tr><th>Bill</th><th>When</th><th>Counter</th><th>Type</th><th className="r">Items</th><th className="r">Total</th></tr>
                </thead>
                <tbody>
                  {list.data?.rows.map((t) => (
                    <tr key={t.bill} className={'pick' + (current === t.bill ? ' sel' : '')}
                      {...pressable(() => setPicked(t.bill), `Open bill ${t.bill}`)} role="row">
                      <td>#{t.bill}</td>
                      <td>{shortDate(t.date)} {t.time}</td>
                      <td>{t.outlet}</td>
                      <td>{t.type}</td>
                      <td className="r">{t.units}</td>
                      <td className="r"><strong>{rupees(t.total)}</strong></td>
                    </tr>
                  ))}
                  {list.data?.rows.length === 0 && (
                    <tr><td colSpan={6}>No bills match. Loosen a filter or clear the search.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Previous</button>
              <span>Page {num(page)} of {num(pages)}</span>
              <button className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next →</button>
            </div>
          </div>

          <div className="bill-slot">
            {detail.data && current && (
              <div className="receipt printing" key={detail.data.bill}>
                <h2>#{detail.data.bill}</h2>
                <p className="sub">{detail.data.outlet}<br />{shortDate(detail.data.date)} at {detail.data.time}</p>
                <hr />
                {detail.data.lines.map((l) => (
                  <div key={l.item}>
                    <div>{l.item}</div>
                    <div className="row"><span>{l.qty} × ₹{l.price}</span><span>{rupees(l.qty * l.price)}</span></div>
                  </div>
                ))}
                <hr />
                <div className="row"><strong>TOTAL</strong><strong>{rupees(detail.data.total)}</strong></div>
                <hr />
                <p className="sub">{detail.data.type} · {detail.data.payment}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </Section>
  )
}
