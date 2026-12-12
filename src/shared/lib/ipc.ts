import type { Result } from '../types/api'

/** Turns an IPC Result into a value or a thrown Error, which is what react-query expects. */
export async function unwrap<T>(call: Promise<Result<T>>): Promise<T> {
  const r = await call
  if (!r.ok) throw new Error(r.error)
  return r.data
}
