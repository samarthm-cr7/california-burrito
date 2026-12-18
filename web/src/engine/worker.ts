import { decode, query, toCsv } from './query'
import type { Columns, Filters, Meta } from './types'

export type Request =
  | { id: number; kind: 'load'; base: string }
  | { id: number; kind: 'query'; filters: Filters }
  | { id: number; kind: 'csv'; filters: Filters }

let meta: Meta
let cols: Columns

self.onmessage = async (e: MessageEvent<Request>) => {
  const msg = e.data
  try {
    if (msg.kind === 'load') {
      const [m, bin] = await Promise.all([
        fetch(msg.base + 'data/meta.json').then(ok).then((r) => r.json()),
        fetch(msg.base + 'data/sales.bin').then(ok).then((r) => r.arrayBuffer()),
      ])
      meta = m
      cols = decode(meta, bin)
      reply(msg.id, meta)
    } else if (msg.kind === 'query') {
      reply(msg.id, query(meta, cols, msg.filters))
    } else {
      reply(msg.id, toCsv(meta, cols, msg.filters))
    }
  } catch (err) {
    self.postMessage({ id: msg.id, error: String(err) })
  }
}

function ok(r: Response) {
  if (!r.ok) throw new Error(`${r.url} returned ${r.status}`)
  return r
}

function reply(id: number, data: unknown) {
  self.postMessage({ id, data })
}
