// IPC registration helpers: validate input -> call a service -> wrap in Result.
import { ipcMain } from 'electron'
import type { z } from 'zod'
import type { Result } from '../../src/shared/types/api'

async function toResult<T>(fn: () => T | Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() }
  } catch (err) {
    // Zod's own message is a JSON dump; show the first problem as a sentence.
    const issues = (err as { issues?: { message: string }[] }).issues
    return { ok: false, error: issues?.[0]?.message ?? (err instanceof Error ? err.message : String(err)) }
  }
}

export function handle<A extends z.ZodType, T>(channel: string, schema: A, fn: (arg: z.infer<A>) => T | Promise<T>): void {
  ipcMain.handle(channel, (_event, raw: unknown) => toResult(() => fn(schema.parse(raw))))
}

export function handleNoArg<T>(channel: string, fn: () => T | Promise<T>): void {
  ipcMain.handle(channel, () => toResult(fn))
}
