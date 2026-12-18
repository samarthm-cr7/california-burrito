import { describe, expect, it } from 'vitest'
import type { Meta } from '../engine/types'
import { parseCommand } from './command'
import { emptyFilters } from './filters'

const meta = {
  start: '2025-06-17',
  days: 365,
  outlets: ['HSR Layout', 'Indiranagar', 'JP Nagar', 'Koramangala', 'MG Road', 'Whitefield'],
  types: ['Dine-In', 'Takeaway', 'Delivery'],
  pays: ['Cash/Card/Coupon', 'ZomatoPay', 'SwiggyPay', 'Dineout'],
  groups: ['Burgers', 'Combos', 'Drinks'],
  items: [{ name: 'Burger + Fries + Coke Combo', g: 1, price: 249 }, { name: 'Coke', g: 2, price: 59 }],
} as Meta

const run = (text: string) => parseCommand(meta, text, emptyFilters(meta))

describe('command bar parser', () => {
  it('combines outlet, order type and a relative range', () => {
    const { filters } = run('delivery koramangala last 30 days')
    expect(filters.types).toEqual([2])
    expect(filters.outlets).toEqual([3])
    expect([filters.from, filters.to]).toEqual([335, 364])
  })

  it('understands categories, weekends and clock times', () => {
    const { filters } = run('drinks on weekends at 8pm')
    expect(filters.groups).toEqual([2])
    expect(filters.dows).toEqual([5, 6])
    expect(filters.hours).toEqual([20])
  })

  it('prefers a full dish name over the words inside it', () => {
    const { filters } = run('burger + fries + coke combo')
    expect(filters.items).toEqual([0])
    expect(filters.groups).toEqual([])
  })

  it('picks the most recent June when no year is given', () => {
    expect(run('june').filters.to).toBe(364)
    expect(run('june').filters.from).toBeGreaterThan(300)
    expect(run('june 2025').filters.from).toBe(0)
  })

  it('opens screens, resets, and admits when it understands nothing', () => {
    expect(run('replay hsr').view).toBe('replay')
    expect(run('reset').filters).toEqual(emptyFilters(meta))
    expect(run('asdf qwerty').understood).toEqual([])
  })
})
