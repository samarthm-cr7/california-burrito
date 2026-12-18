import { decode, ordersOfDay, query, toCsv } from './query'
import type { Columns, Filters, Meta } from './types'

export type Request =
  | { id: number; kind: 'load'; base: string }
  | { id: number; kind: 'query'; filters: Filters }
  | { id: number; kind: 'csv'; filters: Filters }
  | { id: number; kind: 'day'; day: number; filters: Filters }

let meta: Meta
let cols: Columns

self.onmessage = async (e: MessageEvent<Request>) => {
  const msg = e.data
  try {
    if (msg.kind === 'load') {
      const [m, bin] = await Promise.all([
        fetch(msg.base + 'data/meta.json').then(ok).then((r) => r.json()),
        fetch(msg.base + 'data/sales.bin.gz').then(ok).then(inflate),
      ])
      meta = m
      cols = decode(meta, bin)
      reply(msg.id, meta)
    } else if (msg.kind === 'query') {
      reply(msg.id, query(meta, cols, msg.filters))
    } else if (msg.kind === 'day') {
      reply(msg.id, ordersOfDay(meta, cols, msg.filters, msg.day))
    } else {
      reply(msg.id, toCsv(meta, cols, msg.filters))
    }
  } catch (err) {
    self.postMessage({ id: msg.id, error: String(err) })
  }
}

/** Unzips the snapshot, unless the host already did so through Content-Encoding. */
async function inflate(r: Response): Promise<ArrayBuffer> {
  const raw = await r.arrayBuffer()
  const head = new Uint8Array(raw, 0, 2)
  if (head[0] !== 0x1f || head[1] !== 0x8b) return raw
  return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

function ok(r: Response) {
  if (!r.ok) throw new Error(`${r.url} returned ${r.status}`)
  return r
}

function reply(id: number, data: unknown) {
  self.postMessage({ id, data })
}
