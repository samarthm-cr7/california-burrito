import { useMemo, useRef, useState, type PointerEvent } from 'react'
import type { Filters, Meta, Result } from '../engine/types'
import { dateLabel, dateOf, money, MONTHS } from '../lib/format'
import { useWidth } from '../lib/ui'

interface Props {
  meta: Meta
  filters: Filters
  result: Result
  onChange: (f: Filters) => void
}

const H = 58

/** The whole year as a skyline; drag across it to choose a date range. */
export default function Timeline({ meta, filters, result, onChange }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const anchor = useRef<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const last = meta.days - 1
  const step = width / meta.days
  const max = Math.max(1, ...result.daily.revenue)

  const months = useMemo(() => {
    const out: { day: number; label: string }[] = []
    for (let d = 0; d < meta.days; d++) {
      const date = dateOf(meta.start, d)
      if (date.getUTCDate() === 1) out.push({ day: d, label: MONTHS[date.getUTCMonth()] })
    }
    return out
  }, [meta])

  const dayAt = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    return Math.max(0, Math.min(last, Math.floor((e.clientX - box.left) / step)))
  }
  const range = (from: number, to: number) => onChange({ ...filters, from, to })
  const drag = (a: number, b: number) => range(Math.min(a, b), Math.max(a, b))

  const presets = [
    { label: 'Full year', from: 0 },
    { label: 'Last 90 days', from: last - 89 },
    { label: 'Last 30 days', from: last - 29 },
    { label: 'Last 7 days', from: last - 6 },
  ]
  const iso = (d: number) => dateOf(meta.start, d).toISOString().slice(0, 10)
  const fromIso = (v: string) => Math.max(0, Math.min(last, Math.round((Date.parse(v) - Date.parse(meta.start)) / 86400000)))

  const x0 = filters.from * step
  const x1 = (filters.to + 1) * step

  return (
    <div className="wrap timeline" data-tour="timeline">
      <div className="timeline-head">
        <h2>
          {dateLabel(meta.start, filters.from)} to {dateLabel(meta.start, filters.to)}
        </h2>
        <div className="presets">
          {presets.map((p) => (
            <button key={p.label} aria-pressed={filters.from === p.from && filters.to === last} onClick={() => range(p.from, last)}>
              {p.label}
            </button>
          ))}
          <label className="sr" htmlFor="from">From date</label>
          <input id="from" type="date" min={iso(0)} max={iso(last)} value={iso(filters.from)}
            onChange={(e) => e.target.value && range(fromIso(e.target.value), Math.max(filters.to, fromIso(e.target.value)))} />
          <label className="sr" htmlFor="to">To date</label>
          <input id="to" type="date" min={iso(0)} max={iso(last)} value={iso(filters.to)}
            onChange={(e) => e.target.value && range(Math.min(filters.from, fromIso(e.target.value)), fromIso(e.target.value))} />
        </div>
      </div>
      <div ref={ref} className="rel">
        <svg
          className="scrub" width="100%" height={H + 16} role="img"
          aria-label="Daily revenue for the year. Drag to choose a date range, or use the date fields."
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            anchor.current = dayAt(e)
          }}
          onPointerMove={(e) => {
            const d = dayAt(e)
            setHover(d)
            if (anchor.current !== null && d !== anchor.current) drag(anchor.current, d)
          }}
          onPointerUp={(e) => {
            if (anchor.current !== null) drag(anchor.current, dayAt(e))
            anchor.current = null
          }}
          onPointerCancel={() => (anchor.current = null)}
          onPointerLeave={() => setHover(null)}
        >
          {width > 0 && result.daily.revenue.map((v, d) => {
            const h = (v / max) * (H - 4)
            const inside = d >= filters.from && d <= filters.to
            return <rect key={d} x={d * step} y={H - h} width={Math.max(0.6, step - 0.7)} height={h} fill={inside ? 'var(--ink)' : 'var(--hair)'} />
          })}
          <rect x={0} y={H} width={width} height={2} fill="var(--ink)" />
          {(filters.from > 0 || filters.to < last) && [x0, x1].map((x, i) => (
            <g key={i}>
              <rect x={x - 1.5} y={0} width={3} height={H + 2} fill="var(--chili)" />
              <rect x={x - 5} y={0} width={10} height={14} fill="var(--chili)" />
            </g>
          ))}
          {months.map((m) => (
            <text key={m.day} className="axis" x={m.day * step + 2} y={H + 14}>{width > 640 ? m.label : m.label[0]}</text>
          ))}
        </svg>
        {hover !== null && (
          <div className="tip" style={{ left: Math.min(width - 70, Math.max(70, hover * step)), top: 4 }}>
            {dateLabel(meta.start, hover)} · {money(result.daily.revenue[hover])}
          </div>
        )}
      </div>
    </div>
  )
}
