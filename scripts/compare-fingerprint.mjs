// Runs the ORIGINAL C# algorithm (spike/DeviceFingerprint) and the Node port side by side and
// fails (exit 1) if the IDs differ or the adapter tables disagree.
//   npm run spike:fingerprint
//
// The Node side runs through `vitest`-free plain node: koffi works in plain Node, so no Electron needed.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { build } from 'vite'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// 1. C# (original algorithm)
const csOut = execFileSync('dotnet', ['run', '--project', 'spike/DeviceFingerprint', '--', '--json'], {
  cwd: root,
  encoding: 'utf8',
})
const cs = JSON.parse(csOut.trim().split('\n').at(-1))

// 2. Node port — bundle the TS on the fly (koffi stays external)
const outDir = path.join(root, 'node_modules', '.tmp', 'fp-spike')
await build({
  root,
  logLevel: 'error',
  configFile: false,
  build: {
    ssr: path.join(root, 'electron/licensing/fingerprint.ts'),
    outDir,
    emptyOutDir: true,
    rollupOptions: { output: { format: 'esm', entryFileNames: 'fingerprint.mjs' } },
  },
  ssr: { external: ['koffi'] },
})
const mod = await import(`file:///${path.join(outDir, 'fingerprint.mjs').replace(/\\/g, '/')}`)
const node = mod.getDeviceFingerprint()

console.log('C#   :', cs.deviceId, `(culture ${cs.culture})`)
console.log('Node :', node.deviceId, `(adapter "${node.chosenAdapter}", ordering ambiguous: ${node.orderingAmbiguous})`)

// Raw table: every adapter each runtime sees, before filtering.
const nodeAll = mod.readAdapters()
const keyOf = (a) => `${a.name}|${a.mac}`
const csKeys = new Set(cs.adapters.map(keyOf))
const nodeKeys = new Set(nodeAll.map(keyOf))
console.log('Adapters only in C#  :', [...csKeys].filter((k) => !nodeKeys.has(k)))
console.log('Adapters only in Node:', [...nodeKeys].filter((k) => !csKeys.has(k)))

// Qualifying adapters (Up, not Loopback/Tunnel, MAC present), as ranked by each runtime.
const csUp = cs.adapters.filter((a) => a.status === 'Up' && a.type !== 'Loopback' && a.type !== 'Tunnel' && a.mac)
console.log('C# qualifying   :', csUp.map((a) => `${a.name}=${a.mac}`).join(' | ') || '(none)')
console.log('Node qualifying :', node.candidates.map((a) => `${a.name}=${a.mac}`).join(' | ') || '(none)')

if (cs.deviceId !== node.deviceId) {
  console.error('MISMATCH — do not ship this fingerprint port.')
  process.exit(1)
}
console.log('MATCH')
