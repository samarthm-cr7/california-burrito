import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { emptyFilters, encode, parse } from '../lib/filters'
import { decode, ordersOfDay, query, toCsv } from './query'
import type { Meta } from './types'

const dir = new URL('../../public/data/', import.meta.url)
const built = existsSync(new URL('meta.json', dir))

const sum = (a: number[]) => a.reduce((s, v) => s + v, 0)

describe.skipIf(!built)('query engine on the built snapshot', () => {
  const meta: Meta = built ? JSON.parse(readFileSync(new URL('meta.json', dir), 'utf-8')) : null!
  const raw = built ? readFileSync(new URL('sales.bin', dir)) : null!
  const cols = built ? decode(meta, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)) : null!
  const all = built ? emptyFilters(meta) : null!

  it('reconciles with the control totals taken from the workbook', () => {
    const r = query(meta, cols, all)
    expect(r.totals.revenue).toBe(meta.control.revenue)
    expect(r.totals.units).toBe(meta.control.units)
    expect(r.totals.lines).toBe(meta.rows)
    expect(r.totals.orders).toBe(meta.orders)
  })

  it('keeps every breakdown equal to the headline', () => {
    const r = query(meta, cols, all)
    for (const s of [r.daily, r.outlets, r.types, r.pays, r.groups, r.items, r.hours, r.heat]) {
      expect(sum(s.revenue)).toBe(r.totals.revenue)
    }
    expect(sum(r.outletWeekly)).toBe(r.totals.revenue)
    expect(sum(r.ticketHist)).toBe(r.totals.orders)
    expect(sum(r.masks)).toBe(r.totals.orders)
  })

  it('cross-filters: a chart ignores its own dimension only', () => {
    const r = query(meta, cols, { ...all, outlets: [0], types: [2] })
    expect(r.outlets.revenue.filter((v) => v > 0)).toHaveLength(meta.outlets.length)
    expect(r.outlets.revenue[0]).toBe(r.totals.revenue)
    expect(r.types.revenue[2]).toBe(r.totals.revenue)
  })

  it('splits cleanly across outlets', () => {
    const parts = meta.outlets.map((_, i) => query(meta, cols, { ...all, outlets: [i] }).totals.revenue)
    expect(sum(parts)).toBe(meta.control.revenue)
  })

  it('exports exactly the filtered rows', () => {
    const f = { ...all, from: 10, to: 12, groups: [1] }
    expect(toCsv(meta, cols, f).rows).toBe(query(meta, cols, f).totals.lines)
  })

  it('replays a day that adds up to the daily total', () => {
    const f = { ...all, types: [2] }
    const orders = ordersOfDay(meta, cols, f, 100)
    expect(sum(orders.map((o) => o.total))).toBe(query(meta, cols, f).daily.revenue[100])
    expect(orders.every((o, i) => i === 0 || orders[i - 1].sec <= o.sec)).toBe(true)
  })

  it('round-trips filters through the URL', () => {
    const f = { ...all, from: 3, to: 90, outlets: [1, 4], hours: [12, 13] }
    expect(parse('?' + encode(f), meta)).toEqual(f)
  })
})
