import { useEffect, useMemo, useRef, useState } from 'react'
import { engine } from '../engine/client'
import { startDow } from '../engine/query'
import type { ReplayOrder } from '../engine/types'
import { clock, dateLabel, dateOf, money, num, rupees } from '../lib/format'
import { Section } from '../lib/ui'
import type { ViewProps } from './types'

const OPEN = 11 * 3600
const CLOSE = 24 * 3600
/** simulated seconds per real second */
const SPEEDS: [string, number][] = [['Unhurried', 300], ['Busy', 900], ['Flat out', 2400]]

export default function Replay({ meta, filters, result }: ViewProps) {
  const busiest = useMemo(() => {
    let best = filters.from
    for (let d = filters.from; d <= filters.to; d++) if (result.daily.revenue[d] > result.daily.revenue[best]) best = d
    return best
  }, [result, filters.from, filters.to])

  const [day, setDay] = useState<number | null>(null)
  const shown = day ?? busiest
  const [orders, setOrders] = useState<ReplayOrder[]>([])
  const [now, setNow] = useState(OPEN)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(900)
  const frame = useRef(0)

  useEffect(() => {
    let live = true
    engine.day(shown, filters).then((list) => live && setOrders(list))
    setNow(OPEN)
    return () => { live = false }
  }, [shown, filters])

  useEffect(() => {
    if (!playing) return
    let previous = performance.now()
    const tick = (t: number) => {
      const dt = Math.min(0.1, (t - previous) / 1000)
      previous = t
      setNow((n) => Math.min(CLOSE, n + dt * speed))
      frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [playing, speed])

  useEffect(() => {
    if (now >= CLOSE) setPlaying(false)
  }, [now])

  const served = orders.filter((o) => o.sec <= now)
  const till = served.reduce((s, o) => s + o.total, 0)
  const dayTotal = orders.reduce((s, o) => s + o.total, 0)

  // what an average day in the selection would have taken by this time
  const days = filters.to - filters.from + 1
  const dow0 = startDow(meta.start)
  let matching = 0
  for (let d = filters.from; d <= filters.to; d++) {
    if (!filters.dows.length || filters.dows.includes((d + dow0) % 7)) matching++
  }
  const typical = result.hours.revenue.reduce((s, v, h) => {
    // the hourly series ignores the hour filter (so charts can show every hour); apply it here
    if (filters.hours.length && !filters.hours.includes(h)) return s
    const share = Math.max(0, Math.min(1, (now - h * 3600) / 3600))
    return s + (v / Math.max(1, matching)) * share
  }, 0)
  const ahead = till - typical

  const counters = meta.outlets.map((name, i) => {
    const mine = served.filter((o) => o.outlet === i)
    return { name, i, total: mine.reduce((s, o) => s + o.total, 0), bills: mine.length, recent: mine.slice(-3).reverse() }
  }).filter((c) => !filters.outlets.length || filters.outlets.includes(c.i))
  const top = Math.max(1, ...counters.map((c) => c.total))
  const iso = (d: number) => dateOf(meta.start, d).toISOString().slice(0, 10)

  const stage = useRef<HTMLDivElement>(null)
  const start = () => {
    if (now >= CLOSE) setNow(OPEN)
    setPlaying(true)
    stage.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <Section
      title="Live replay"
      note="A real day from the data, played back order by order. Your filters apply, so you can watch only delivery, only dinner, or only one counter."
    >
      <div className="controls">
        <label>
          Day{' '}
          <input type="date" className="search" style={{ minWidth: 0 }} min={iso(0)} max={iso(meta.days - 1)} value={iso(shown)}
            onChange={(e) => {
              const d = Math.round((Date.parse(e.target.value) - Date.parse(meta.start)) / 86400000)
              if (d >= 0 && d < meta.days) setDay(d)
            }} />
        </label>
        <button className="btn" onClick={() => setDay(null)}>Busiest day</button>
        <button className="btn" onClick={() => setDay(filters.from + Math.floor(Math.random() * days))}>Surprise me</button>
        <div className="seg" role="group" aria-label="Playback speed">
          {SPEEDS.map(([label, v]) => <button key={v} aria-pressed={speed === v} onClick={() => setSpeed(v)}>{label}</button>)}
        </div>
      </div>

      <div className="marquee" ref={stage}>
        <button className="play" onClick={() => (playing ? setPlaying(false) : start())} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? '❚❚' : '▶'}
        </button>
        <div>
          <span>{dateLabel(meta.start, shown)}</span>
          <b>{clock(Math.min(now, CLOSE - 60))}</b>
        </div>
        <div>
          <span>In the till</span>
          <b>{rupees(till)}</b>
        </div>
        <div>
          <span>Bills served</span>
          <b>{num(served.length)}</b>
        </div>
        <div>
          <span>vs typical day</span>
          <b className={ahead >= 0 ? 'good' : 'bad'}>{now <= OPEN ? '–' : `${ahead >= 0 ? '+' : '−'}${money(Math.abs(ahead))}`}</b>
        </div>
      </div>
      <input type="range" className="scrubber" aria-label="Time of day" min={OPEN} max={CLOSE} step={60} value={now}
        onChange={(e) => { setPlaying(false); setNow(Number(e.target.value)) }} />
      <p className="caption">Day closes at {rupees(dayTotal)} from {num(orders.length)} bills.</p>

      <div className="stations">
        {counters.map((c) => (
          <div className="bay" key={c.name}>
            <h3>{c.name}</h3>
            <div className="bay-total"><b>{money(c.total)}</b><span>{c.bills} bills</span></div>
            <div className="bay-bar"><i style={{ width: `${(c.total / top) * 100}%` }} /></div>
            <ul>
              {c.recent.map((o) => (
                <li key={o.bill}>
                  <div><strong>#{o.bill}</strong><span>{clock(o.sec)}</span></div>
                  <p>{o.items.map(([id, q]) => `${q}× ${meta.items[id].name}`).join(', ')}</p>
                  <div><span>{meta.types[o.type]}</span><strong>{rupees(o.total)}</strong></div>
                </li>
              ))}
              {!c.recent.length && <li className="waiting">Waiting for the first order</li>}
            </ul>
          </div>
        ))}
      </div>
    </Section>
  )
}
