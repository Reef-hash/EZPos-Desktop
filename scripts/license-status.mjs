// Prints the license status the WPF app would show.
//   node scripts/license-status.mjs            files only, no network
//   node scripts/license-status.mjs --online   plus ONE read-only POST to .../licensing/validate
// Never activates, never writes license.dat / license-cache.dat / trial.dat.
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { build } from 'vite'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'node_modules', '.tmp', 'lic-spike')
await build({
  root,
  logLevel: 'error',
  configFile: false,
  build: { ssr: path.join(root, 'electron/licensing/report.ts'), outDir, emptyOutDir: true, rollupOptions: { output: { format: 'esm', entryFileNames: 'report.mjs' } } },
  ssr: { external: ['koffi'] },
})
const mod = await import(`file:///${path.join(outDir, 'report.mjs').replace(/\\/g, '/')}`)
const report = process.argv.includes('--online') ? await mod.revalidateReadOnly() : mod.buildOfflineReport()
console.log(JSON.stringify(report, null, 2))
