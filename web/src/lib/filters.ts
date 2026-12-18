import type { Filters, Meta } from '../engine/types'

export type ListKey = 'outlets' | 'groups' | 'items' | 'types' | 'pays' | 'dows' | 'hours'

const KEYS: [ListKey, string][] = [
  ['outlets', 'o'], ['groups', 'g'], ['items', 'i'], ['types', 'y'],
  ['pays', 'p'], ['dows', 'd'], ['hours', 'h'],
]

export const emptyFilters = (meta: Meta): Filters => ({
  from: 0, to: meta.days - 1,
  outlets: [], groups: [], items: [], types: [], pays: [], dows: [], hours: [],
})

/** The same encoding drives the shareable URL and the API query string. */
export function encode(f: Filters): URLSearchParams {
  const q = new URLSearchParams({ from: String(f.from), to: String(f.to) })
  for (const [key, short] of KEYS) if (f[key].length) q.set(short, f[key].join('.'))
  return q
}

export function parse(search: string, meta: Meta): Filters {
  const q = new URLSearchParams(search)
  const f = emptyFilters(meta)
  const clamp = (v: string | null, fallback: number) => {
    const n = v === null ? NaN : Number(v)
    return Number.isInteger(n) ? Math.min(meta.days - 1, Math.max(0, n)) : fallback
  }
  f.from = clamp(q.get('from'), 0)
  f.to = Math.max(f.from, clamp(q.get('to'), meta.days - 1))
  const sizes: Record<ListKey, number> = {
    outlets: meta.outlets.length, groups: meta.groups.length, items: meta.items.length,
    types: meta.types.length, pays: meta.pays.length, dows: 7, hours: 24,
  }
  for (const [key, short] of KEYS) {
    f[key] = (q.get(short)?.split('.') ?? [])
      .map(Number)
      .filter((n) => Number.isInteger(n) && n >= 0 && n < sizes[key])
  }
  return f
}

export function toggle(f: Filters, key: ListKey, value: number): Filters {
  const has = f[key].includes(value)
  return { ...f, [key]: has ? f[key].filter((v) => v !== value) : [...f[key], value].sort((a, b) => a - b) }
}

export const activeCount = (f: Filters, meta: Meta) =>
  KEYS.filter(([k]) => f[k].length).length + (f.from > 0 || f.to < meta.days - 1 ? 1 : 0)
