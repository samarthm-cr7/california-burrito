import type { Filters, Meta, ReplayOrder, Result } from './types'
import type { Request } from './worker'

type Pending = { resolve: (v: any) => void; reject: (e: Error) => void }

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
const pending = new Map<number, Pending>()
let seq = 0

worker.onmessage = (e: MessageEvent<{ id: number; data?: unknown; error?: string }>) => {
  const p = pending.get(e.data.id)
  if (!p) return
  pending.delete(e.data.id)
  if (e.data.error) p.reject(new Error(e.data.error))
  else p.resolve(e.data.data)
}

type Body = Request extends infer R ? (R extends Request ? Omit<R, 'id'> : never) : never

function call<T>(body: Body): Promise<T> {
  const id = ++seq
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject })
    worker.postMessage({ ...body, id })
  })
}

export const engine = {
  load: () => call<Meta>({ kind: 'load', base: new URL(import.meta.env.BASE_URL, location.href).href }),
  query: (filters: Filters) => call<Result>({ kind: 'query', filters }),
  day: (day: number, filters: Filters) => call<ReplayOrder[]>({ kind: 'day', day, filters }),
  csv: (filters: Filters) => call<{ csv: string; rows: number }>({ kind: 'csv', filters }),
}
