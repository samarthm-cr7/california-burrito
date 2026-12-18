import { arc } from 'd3-shape'
import { useState } from 'react'
import { OPEN_HOURS } from '../components/FilterRail'
import { startDow } from '../engine/query'
import { toggle } from '../lib/filters'
import { DOW, hourLabel, num, pct } from '../lib/format'
import { pressable, Section, useWidth } from '../lib/ui'
import type { ViewProps } from './types'

function Clock({ filters, result, onChange }: ViewProps) {
  const counts = OPEN_HOURS.map((h) => result.hours.orders[h])
  const top = Math.max(1, ...counts)
  const total = counts.reduce((s, v) => s + v, 0) || 1
  const [hover, setHover] = useState<number | null>(null)
  const peak = OPEN_HOURS[counts.indexOf(Math.max(...counts))]
  const focus = hover ?? peak
  const slice = (Math.PI * 2) / 24
  const wedge = arc<{ a: number; r: number }>()
    .innerRadius(78)
    .outerRadius((d) => d.r)
    .startAngle((d) => d.a + 0.02)
    .endAngle((d) => d.a + slice - 0.02)

  return (
    <Section title="Service clock" note="A 24-hour dial with midnight at the top. Longer wedge, busier hour. The kitchen is shut where the dial is blank.">
      <svg viewBox="-218 -204 436 408" style={{ display: 'block', width: '100%', maxWidth: 440, margin: '0 auto' }} role="group" aria-label="Bills by hour of day">
        <circle r={180} fill="none" stroke="var(--hair)" />
        <circle r={74} fill="var(--sheet)" stroke="var(--ink)" strokeWidth={3} />
        {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => (
          <text key={h} className="axis" textAnchor="middle" x={Math.sin(h * slice) * 192} y={-Math.cos(h * slice) * 192 + 4}>
            {h === 0 ? '12am' : hourLabel(h)}
          </text>
        ))}
        {OPEN_HOURS.map((h, i) => {
          const rush = (h >= 12 && h <= 13) || (h >= 19 && h <= 21)
          return (
            <path key={h} className={'hit' + (filters.hours.length && !filters.hours.includes(h) ? ' dim' : '')}
              d={wedge({ a: h * slice, r: 82 + (counts[i] / top) * 96 }) ?? ''}
              fill={rush ? 'var(--chili)' : 'var(--ink)'}
              onPointerEnter={() => setHover(h)} onPointerLeave={() => setHover(null)}
              {...pressable(() => onChange(toggle(filters, 'hours', h)), `${hourLabel(h)}: ${num(counts[i])} bills`, filters.hours.includes(h))} />
          )
        })}
        <text textAnchor="middle" y={-12} style={{ font: '900 40px var(--display)', fill: 'var(--ink)' }}>{hourLabel(focus)}</text>
        <text textAnchor="middle" y={14} className="axis">{num(result.hours.orders[focus])} bills</text>
        <text textAnchor="middle" y={32} className="axis">{pct(result.hours.orders[focus] / total)} of day</text>
      </svg>
    </Section>
  )
}

function Heatmap({ filters, result, onChange }: ViewProps) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const top = Math.max(1, ...result.heat.orders)
  const L = 36
  const cw = Math.max(0, (width - L) / OPEN_HOURS.length)
  const ch = 34
  const on = (d: number, h: number) =>
    (!filters.dows.length || filters.dows.includes(d)) && (!filters.hours.length || filters.hours.includes(h))

  return (
    <Section title="Week at a glance" note="Darker means more bills. Tap a square to isolate that weekday and hour; tap it again to release.">
      <div ref={ref}>
        {width > 0 && (
          <svg className="chart" height={7 * ch + 22} role="group" aria-label="Bills by weekday and hour">
            {OPEN_HOURS.map((h, i) => (
              <text key={h} className="axis" x={L + i * cw + cw / 2} y={11} textAnchor="middle">{width > 420 ? hourLabel(h) : h}</text>
            ))}
            {DOW.map((day, d) => (
              <g key={day}>
                <text className="axis" x={0} y={20 + d * ch + ch / 2 + 3}>{day}</text>
                {OPEN_HOURS.map((h, i) => {
                  const v = result.heat.orders[d * 24 + h]
                  const only = filters.dows.length === 1 && filters.hours.length === 1 && filters.dows[0] === d && filters.hours[0] === h
                  return (
                    <rect key={h} className="hit" x={L + i * cw} y={20 + d * ch} width={Math.max(1, cw - 3)} height={ch - 3}
                      fill="var(--chili)" fillOpacity={(on(d, h) ? 0.05 + 0.95 * Math.pow(v / top, 1.4) : 0.06)}
                      stroke={only ? 'var(--ink)' : 'none'} strokeWidth={3}
                      {...pressable(() => onChange(only ? { ...filters, dows: [], hours: [] } : { ...filters, dows: [d], hours: [h] }), `${day} ${hourLabel(h)}: ${num(v)} bills`)}>
                      <title>{`${day} ${hourLabel(h)}: ${num(v)} bills`}</title>
                    </rect>
                  )
                })}
              </g>
            ))}
          </svg>
        )}
      </div>
    </Section>
  )
}

/** Turns the demand curve into a staffing suggestion for a single counter. */
function Planner({ meta, filters, result }: ViewProps) {
  const [dow, setDow] = useState(4)
  const [capacity, setCapacity] = useState(3)

  const dow0 = startDow(meta.start)
  let daysOfKind = 0
  for (let d = filters.from; d <= filters.to; d++) if ((d + dow0) % 7 === dow) daysOfKind++
  const counters = filters.outlets.length || meta.outlets.length
  const perHour = OPEN_HOURS.map((h) => (daysOfKind ? result.heat.orders[dow * 24 + h] / daysOfKind / counters : 0))
  const staff = perHour.map((v) => Math.max(1, Math.ceil(v / capacity)))
  const hours = staff.reduce((s, v) => s + v, 0)

  return (
    <Section
      title="Shift planner"
      note="Average bills per hour at one counter on the chosen weekday, divided by how many bills one person can handle. Averages hide spikes, so read it as a floor."
    >
      <div className="controls">
        <div className="seg" role="group" aria-label="Weekday">
          {DOW.map((d, i) => (
            <button key={d} aria-pressed={dow === i} onClick={() => setDow(i)}>{d}</button>
          ))}
        </div>
        <label>
          One person handles <input type="range" min={1} max={12} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} />{' '}
          <strong>{capacity} bills/hour</strong>
        </label>
        <span>= {hours} staff-hours per counter</span>
      </div>
      <div className="planner">
        {OPEN_HOURS.map((h, i) => (
          <div key={h}>
            <div className="people" aria-hidden="true">
              {Array.from({ length: Math.min(12, staff[i]) }, (_, k) => <i key={k} />)}
            </div>
            <b>{daysOfKind ? staff[i] : '–'}</b>
            <span>{hourLabel(h)}<br />{perHour[i].toFixed(1)}</span>
          </div>
        ))}
      </div>
    </Section>
  )
}

export default function Rush(props: ViewProps) {
  return (
    <>
      <div className="split">
        <Clock {...props} />
        <Heatmap {...props} />
      </div>
      <Planner {...props} />
    </>
  )
}
