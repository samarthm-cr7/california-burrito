export interface Meta {
  start: string
  days: number
  billBase: number
  rows: number
  orders: number
  brand: string
  outlets: string[]
  types: string[]
  pays: string[]
  groups: string[]
  items: { name: string; g: number; price: number }[]
  columns: { name: string; offset: number; length: number; bytes: number }[]
  quality: {
    freeLines: number
    freeItems: string[]
    zeroOrders: number
    duplicateRows: number
    sourceBytes: number
    snapshotBytes: number
  }
  control: { revenue: number; units: number }
}

export interface Columns {
  sec: Uint32Array
  day: Uint16Array
  outlet: Uint8Array
  type: Uint8Array
  pay: Uint8Array
  nlines: Uint8Array
  item: Uint8Array
  qty: Uint8Array
}

/** Empty array means "no restriction" for that dimension. */
export interface Filters {
  from: number
  to: number
  outlets: number[]
  groups: number[]
  items: number[]
  types: number[]
  pays: number[]
  dows: number[]
  hours: number[]
}

export interface Totals {
  revenue: number
  orders: number
  units: number
  lines: number
}

export interface Series {
  revenue: number[]
  orders: number[]
  units: number[]
}

export interface ReplayOrder {
  bill: number
  sec: number
  outlet: number
  type: number
  total: number
  /** [item index, quantity] */
  items: [number, number][]
}

export interface Result {
  totals: Totals
  previous: Totals | null
  /** Every day in the data set, honouring all filters except the date range. */
  daily: Series
  outlets: Series
  types: Series
  pays: Series
  groups: Series
  items: Series
  dows: Series
  hours: Series
  /** dow * 24 + hour */
  heat: Series
  /** outlet * weeks + week, honouring all filters except outlet */
  outletWeekly: number[]
  weeks: number
  /** bill value histogram, ₹100 buckets, last bucket is open ended */
  ticketHist: number[]
  /** count of orders per category bitmask */
  masks: number[]
  /** outlet * types.length + type */
  outletType: number[]
  ms: number
}
