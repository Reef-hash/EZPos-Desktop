// Phase 0 spike UI: one page of test buttons. Not the real UI — Phase 1 builds AppShell and modules.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { DbSnapshot, FingerprintInfo, LicenseReportView, PrinterSummary, Result } from './shared/types/api'

type Output = { title: string; body: string; failed: boolean }

const fmt = (v: unknown): string => JSON.stringify(v, null, 2)

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-surface p-4 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold text-neutral-700">{title}</h2>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </section>
  )
}

function Btn({ onClick, disabled, danger, children }: { onClick: () => void; disabled?: boolean; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`rounded-md px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40 ${danger ? 'bg-warning-600 hover:bg-warning-600/90' : 'bg-primary-600 hover:bg-primary-700'}`}
    >
      {children}
    </button>
  )
}

export function App() {
  const [printers, setPrinters] = useState<PrinterSummary[]>([])
  const [printer, setPrinter] = useState('')
  const [busy, setBusy] = useState(false)
  const [out, setOut] = useState<Output | null>(null)

  const run = useCallback(async <T,>(title: string, call: () => Promise<Result<T>>, render: (d: T) => string = fmt) => {
    setBusy(true)
    try {
      const r = await call()
      setOut(r.ok ? { title, body: render(r.data), failed: false } : { title, body: r.error, failed: true })
      return r.ok ? r.data : null
    } finally {
      setBusy(false)
    }
  }, [])

  const refreshPrinters = useCallback(async () => {
    const list = await run('Printers', () => window.api.printers.list(), (l) => l.map((p) => `${p.isDefault ? '* ' : '  '}${p.name}`).join('\n'))
    if (list) {
      setPrinters(list)
      setPrinter((cur) => cur || list.find((p) => /xp-?365b/i.test(p.name))?.name || list.find((p) => p.isDefault)?.name || list[0]?.name || '')
    }
  }, [run])

  useEffect(() => {
    void refreshPrinters()
  }, [refreshPrinters])

  const needPrinter = !printer || busy

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-4 p-6">
      <header>
        <h1 className="text-xl font-semibold text-primary-600">EZPos Desktop — Phase 0 spike</h1>
        <p className="text-sm text-neutral-500">Test buttons only. Print buttons send real jobs to the selected printer.</p>
      </header>

      <Section title="1. Printer">
        <select value={printer} onChange={(e) => setPrinter(e.target.value)} className="min-w-72 rounded-md border border-border bg-surface px-2 py-1.5 text-sm">
          {printers.length === 0 && <option value="">(no printers found)</option>}
          {printers.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name}
              {p.isDefault ? ' (default)' : ''}
            </option>
          ))}
        </select>
        <Btn onClick={() => void refreshPrinters()} disabled={busy}>Refresh list</Btn>
      </Section>

      <Section title="2. Receipt printer — raw ESC/POS via winspool + koffi">
        <Btn onClick={() => void run('Sample receipt', () => window.api.print.sampleReceipt(printer), (d) => d.detail)} disabled={needPrinter}>Print sample receipt</Btn>
        <Btn onClick={() => void run('Cash drawer', () => window.api.print.kickDrawer(printer), (d) => d.detail)} disabled={needPrinter}>Kick cash drawer</Btn>
      </Section>

      <Section title="3. Label printer (Xprinter XP-365B), 40x30 mm, Code128">
        <Btn onClick={() => void run('Label via HTML + webContents.print', () => window.api.print.labelHtml(printer), (d) => d.detail)} disabled={needPrinter}>Print 1 label (HTML)</Btn>
        <Btn onClick={() => void run('Label via raw TSPL', () => window.api.print.labelTspl(printer), (d) => d.detail)} disabled={needPrinter}>Print 1 label (TSPL)</Btn>
      </Section>

      <Section title="4. Existing database (read-only copy of %ProgramData%\EZPos\EZPos.db)">
        <Btn
          onClick={() =>
            void run<DbSnapshot>('Database', () => window.api.db.snapshot(), (d) =>
              [
                `Source : ${d.sourcePath} (${d.sizeBytes} bytes)`,
                `Copy   : ${d.copyPath}`,
                `Tables : ${d.tables.join(', ')}`,
                `Products: ${d.productCount}   Sales: ${d.saleCount}`,
                'Last 5 sales:',
                ...d.lastSales.map((s) => `  #${s.id}  ${s.dateTime}  RM ${s.totalAmount.toFixed(2)}  ${s.paymentMethod ?? '-'}`),
              ].join('\n'),
            )
          }
          disabled={busy}
        >
          Read database
        </Btn>
      </Section>

      <Section title="5. Device fingerprint (must equal the C# tool in spike/DeviceFingerprint)">
        <Btn
          onClick={() =>
            void run<FingerprintInfo>('Device fingerprint', () => window.api.device.fingerprint(), (d) =>
              [
                `Device ID: ${d.deviceId}`,
                `Adapter  : ${d.chosenAdapter ?? '(none — UNKNOWN-DEVICE)'}`,
                `Ordering ambiguous (culture vs ordinal): ${d.orderingAmbiguous}`,
                'Candidates (ranked):',
                ...d.candidates.map((a) => `  ${a.name}  ${a.mac}`),
              ].join('\n'),
            )
          }
          disabled={busy}
        >
          Compute device ID
        </Btn>
      </Section>

      <Section title="6. License compatibility (reads license.dat / license-cache.dat; never writes)">
        <Btn onClick={() => void run<LicenseReportView>('License status (files only)', () => window.api.license.report(), fmt)} disabled={busy}>Show status</Btn>
        <Btn danger onClick={() => void run<LicenseReportView>('License status + read-only API validate', () => window.api.license.revalidate(), fmt)} disabled={busy}>
          Revalidate online (validate only)
        </Btn>
      </Section>

      <pre className={`min-h-32 whitespace-pre-wrap rounded-lg border p-3 text-xs ${out?.failed ? 'border-red-300 bg-red-50 text-red-800' : 'border-border bg-surface text-neutral-800'}`}>
        {out ? `${out.failed ? 'ERROR — ' : ''}${out.title}\n\n${out.body}` : 'Output appears here.'}
      </pre>
    </main>
  )
}
