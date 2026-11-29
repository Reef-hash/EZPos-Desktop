// Raw printing through the Windows spooler (winspool.drv).
// Port of EZPos-System/src/Utilities/Helpers/RawPrinterHelper.cs — same call
// sequence (OpenPrinter -> StartDocPrinter(RAW) -> StartPagePrinter -> WritePrinter
// -> EndPagePrinter -> EndDocPrinter -> ClosePrinter), but through koffi instead of P/Invoke.
import koffi from 'koffi'

const winspool = koffi.load('winspool.drv')
const kernel32 = koffi.load('kernel32.dll')
// koffi.errno() is the C runtime errno, not Win32's last-error, so read GetLastError directly.
// Call it immediately after the failing call, before any other native call can overwrite it.
const GetLastError = kernel32.func('uint32_t GetLastError()')

// Registers the named type used by the prototype strings below.
koffi.pointer('HANDLE', koffi.opaque())

koffi.struct('DOC_INFO_1W', {
  pDocName: 'str16',
  pOutputFile: 'str16',
  pDatatype: 'str16',
})

const OpenPrinterW = winspool.func('bool OpenPrinterW(str16 pPrinterName, _Out_ HANDLE *phPrinter, void *pDefault)')
const ClosePrinter = winspool.func('bool ClosePrinter(HANDLE hPrinter)')
const StartDocPrinterW = winspool.func('uint32_t StartDocPrinterW(HANDLE hPrinter, uint32_t level, DOC_INFO_1W *pDocInfo)')
const EndDocPrinter = winspool.func('bool EndDocPrinter(HANDLE hPrinter)')
const StartPagePrinter = winspool.func('bool StartPagePrinter(HANDLE hPrinter)')
const EndPagePrinter = winspool.func('bool EndPagePrinter(HANDLE hPrinter)')
const GetDefaultPrinterW = winspool.func('bool GetDefaultPrinterW(_Out_ uint16_t *pszBuffer, _Inout_ uint32_t *pcchBuffer)')
const WritePrinter = winspool.func('bool WritePrinter(HANDLE hPrinter, const void *pBuf, uint32_t cbBuf, _Out_ uint32_t *pcWritten)')

export class WinspoolError extends Error {
  constructor(
    readonly step: string,
    readonly win32Error: number,
    message: string,
  ) {
    super(message)
    this.name = 'WinspoolError'
  }
}

function fail(step: string, printerName: string): never {
  const code = GetLastError()
  throw new WinspoolError(step, code, `${step} failed for printer '${printerName}'. Win32 error: ${code}`)
}

export interface RawSendResult {
  bytesRequested: number
  bytesWritten: number
}

/**
 * Sends `data` to `printerName` as a RAW-type job. Throws WinspoolError on any failure
 * (the WPF app throws InvalidOperationException; we keep the same fail-loud behaviour so
 * the UI can never report success for a job that did not reach the spooler).
 */
export function sendRawBytes(printerName: string, data: Uint8Array, docName = 'EZPos Raw Job'): RawSendResult {
  if (!printerName.trim()) {
    throw new WinspoolError('validate', 0, 'Printer name must not be empty.')
  }

  const hOut: unknown[] = [null]
  if (!OpenPrinterW(printerName, hOut, null)) fail('OpenPrinter', printerName)
  const hPrinter = hOut[0]

  try {
    const docInfo = { pDocName: docName, pOutputFile: null, pDatatype: 'RAW' }
    if (StartDocPrinterW(hPrinter, 1, docInfo) === 0) fail('StartDocPrinter', printerName)

    // From here on a job exists in the spooler, so EndDocPrinter must always run.
    try {
      if (!StartPagePrinter(hPrinter)) fail('StartPagePrinter', printerName)
      try {
        const written = [0]
        if (!WritePrinter(hPrinter, Buffer.from(data), data.length, written)) fail('WritePrinter', printerName)
        return { bytesRequested: data.length, bytesWritten: written[0]! }
      } finally {
        EndPagePrinter(hPrinter)
      }
    } finally {
      EndDocPrinter(hPrinter)
    }
  } finally {
    ClosePrinter(hPrinter)
  }
}

/** Opens and closes the printer without creating a job. Safe way to prove the binding works. */
export function probePrinter(printerName: string): { ok: boolean; win32Error: number } {
  const hOut: unknown[] = [null]
  if (!OpenPrinterW(printerName, hOut, null)) return { ok: false, win32Error: GetLastError() }
  ClosePrinter(hOut[0])
  return { ok: true, win32Error: 0 }
}

/** Windows default printer name, or null if none is set. */
export function getDefaultPrinterName(): string | null {
  const size = [0]
  GetDefaultPrinterW(null, size) // sizing call: fails with ERROR_INSUFFICIENT_BUFFER and fills size (in WCHARs, incl. NUL)
  if (size[0] === 0) return null
  const buf = new Uint16Array(size[0]!)
  if (!GetDefaultPrinterW(buf, size)) return null
  return String.fromCharCode(...buf.subarray(0, size[0]! - 1))
}
