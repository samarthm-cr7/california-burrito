import { useEffect, useRef, useState } from 'react'
import type { Filters, Meta } from '../engine/types'
import { activeCount, emptyFilters, type ListKey } from '../lib/filters'
import { DOW, hourLabel } from '../lib/format'

interface Props {
  meta: Meta
  filters: Filters
  onChange: (f: Filters) => void
}

interface Option {
  value: number
  label: string
}

export const OPEN_HOURS = Array.from({ length: 13 }, (_, i) => i + 11)

export default function FilterRail({ meta, filters, onChange }: Props) {
  const [open, setOpen] = useState<ListKey | null>(null)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)) setOpen(null)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  const opts = (names: string[]): Option[] => names.map((label, value) => ({ value, label }))
  const slips: { key: ListKey; title: string; all: string; options: Option[] }[] = [
    { key: 'outlets', title: 'Counter', all: 'All outlets', options: opts(meta.outlets) },
    { key: 'groups', title: 'Category', all: 'Full menu', options: opts(meta.groups) },
    { key: 'items', title: 'Dish', all: 'Every dish', options: meta.items.map((it, value) => ({ value, label: it.name })) },
    { key: 'types', title: 'Order type', all: 'Any type', options: opts(meta.types) },
    { key: 'pays', title: 'Paid via', all: 'Any method', options: opts(meta.pays) },
    { key: 'dows', title: 'Weekday', all: 'All week', options: opts(DOW) },
    { key: 'hours', title: 'Hour', all: 'All day', options: OPEN_HOURS.map((h) => ({ value: h, label: hourLabel(h) })) },
  ]

  const set = (key: ListKey, values: number[]) => onChange({ ...filters, [key]: values.sort((a, b) => a - b) })

  return (
    <div className="rail-zone" ref={root}>
      <div className="rail" />
      <div className="wrap tickets-row" role="group" aria-label="Filters" data-tour="rail">
        {slips.map((s) => {
          const chosen = filters[s.key]
          const names = chosen.map((v) => s.options.find((o) => o.value === v)?.label ?? v)
          const text = !chosen.length ? s.all : chosen.length <= 2 ? names.join(', ') : `${chosen.length} picked`
          return (
            <div key={s.key} className={'slip' + (chosen.length ? ' on' : '')}>
              <button aria-expanded={open === s.key} aria-haspopup="true" onClick={() => setOpen(open === s.key ? null : s.key)}>
                <small>{s.title}</small>
                <strong>{text}</strong>
              </button>
              {open === s.key && (
                <div className="pop" role="group" aria-label={s.title}>
                  {s.options.map((o) => (
                    <label key={o.value}>
                      <input
                        type="checkbox"
                        checked={chosen.includes(o.value)}
                        onChange={(e) => set(s.key, e.target.checked ? [...chosen, o.value] : chosen.filter((v) => v !== o.value))}
                      />
                      {o.label}
                    </label>
                  ))}
                  <div className="pop-foot">
                    <button onClick={() => set(s.key, [])}>Clear</button>
                    <button onClick={() => setOpen(null)}>Done</button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
        {activeCount(filters, meta) > 0 && (
          <button className="rail-clear" onClick={() => onChange(emptyFilters(meta))}>
            Void all filters
          </button>
        )}
      </div>
    </div>
  )
}
