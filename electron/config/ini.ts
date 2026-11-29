// Reader for %ProgramData%\EZPos\config.ini — flat "key=value" lines, same rules as the WPF ConfigHelper
// (first '=' splits, both sides trimmed, lines without '=' ignored). Read-only in Phase 0.
import fs from 'node:fs'
import path from 'node:path'
import { dataDir } from '../licensing/files'

export function readIni(dir = dataDir()): Map<string, string> {
  const map = new Map<string, string>()
  let text: string
  try {
    text = fs.readFileSync(path.join(dir, 'config.ini'), 'utf8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return map
    throw err
  }
  for (const line of text.split(/\r?\n/)) {
    const idx = line.indexOf('=')
    if (idx > 0 && line.trim()) map.set(line.slice(0, idx).trim(), line.slice(idx + 1).trim())
  }
  return map
}

export function getConfig(key: string, fallback: string, dir = dataDir()): string {
  return readIni(dir).get(key) ?? fallback
}
