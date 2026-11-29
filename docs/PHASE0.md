# Phase 0 spike — findings

Status: code complete, verified on one dev PC (DESKTOP-PQAP3AB). Physical printing NOT yet verified (needs a human at the printer).

## How to run
- `npm run dev` — spike window with test buttons.
- `npm run selftest` — headless checks inside Electron (no printing, no network).
- `npm test` — unit tests (ESC/POS, Code128, TSPL, licensing, fingerprint).
- `npm run spike:db` — DB reader against synthetic WPF-schema DBs (Electron-as-Node).
- `npm run spike:fingerprint` — runs the ORIGINAL C# algorithm (spike/DeviceFingerprint, linked to the WPF source) and the Node port side by side; exit 1 on mismatch. Needs the .NET SDK.
- `node scripts/license-status.mjs [--online]` — license status; `--online` makes one read-only validate call.

## Results
| Item | Result |
|---|---|
| Skeleton | Electron+Vite+React+TS+Tailwind v4; dev, build and `electron-builder --dir` all run. Packaged exe passes selftest (koffi + better-sqlite3 via asarUnpack). NSIS installer not built: winCodeSign extraction needs symlink privilege (admin / Developer Mode). |
| winspool via koffi | Open/close probe OK on all 4 printers; missing printer returns Win32 1801. Note `koffi.errno()` is CRT errno, so GetLastError is read from kernel32. **Receipt, drawer kick and labels not sent to hardware yet.** |
| Printer list | OK (default printer via GetDefaultPrinterW; Electron 42 dropped `isDefault`). |
| Label HTML | Renders 1 page, 40x30 mm, no trailing blank page; Code128 decodes as EZP000001 (zxing). Quality on the XP-365B must be judged by eye. TSPL path is implemented as fallback. |
| DB | Reads a COPY. Live DBs here have 1 product / 0 sales, so last-5-sales is verified on synthetic DBs only (incl. Sales without PaymentMethod). |
| Fingerprint | Node `94D1A3C365446781` == C# `94D1A3C365446781`; raw adapter tables identical. Only ONE qualifying adapter on this PC, so ordering is covered by unit tests only. |
| License | Reads license.dat / license-cache.dat; status Valid. Read-only validate returned `valid`, plan Standard, using the Node device ID, so the server accepts it as the bound device. No ProgramData file changed. |

## Fingerprint risks (adapter ordering)
The ID is the hash of ONE MAC: first adapter by name among Up, non-loopback, non-tunnel, with a MAC.
- If Node picks a different adapter than the WPF app did at activation, the server answers `device_mismatch` and the client is locked out on the next online validation.
- Name ordering is culture-sensitive in .NET; Node uses `Intl.Collator`. They agree for ordinary names, but NLS vs ICU can differ on punctuation/case. `orderingAmbiguous` flags machines where culture and ordinal ordering disagree.
- Virtual adapters decide the winner on many PCs: `vEthernet (...)` (Hyper-V/WSL) sorts before `Wi-Fi`; VPN TAP/WireGuard adapters, USB/dock Ethernet (`Ethernet` < `Wi-Fi`) and `Bluetooth Network Connection` also qualify. Virtual MACs can change across reboots.
- This fragility already exists in WPF (plugging in a dongle or starting a VPN changes the ID). The port must reproduce it, not fix it, until a migration path exists.
- Reading adapters via GetAdaptersAddresses (not `os.networkInterfaces()`) is what makes the data identical: Node's API hides status/type and drops Up adapters without an IP.

Recommended before Phase 1 ends:
1. Bridge WPF release writes its own computed ID to a file (e.g. `%ProgramData%\EZPos\device-id.dat`); Electron reads it first and only computes natively on fresh installs. Removes ordering risk for existing clients.
2. Run `npm run spike:fingerprint` on a Wi-Fi+Ethernet laptop and a VPN/Hyper-V machine.
3. Longer term: server-side support for a second, stabler identifier.

## Other findings
- The WPF app uses `LicenseService` only; `TrialLicenseService` is not wired in App.xaml.cs. It is ported read-only for compatibility.
- First validate call timed out (cold Render backend) and reported offline; the retry succeeded. The port includes the /health wake-up like WPF.
- This PC's grace cache (last validated 2026-11-21T19:02Z) lapses 2026-11-28T19:02Z if WPF cannot reach the server.
- better-sqlite3 is built for Electron's ABI, so it cannot load in plain Node/vitest; DB tests run through `ELECTRON_RUN_AS_NODE`.
- koffi ships all platform binaries; prune non-win32 in the installer (Phase 1).
- Scan-to-cart latency and cold-start time on the lowest-spec PC are not measured yet.

## Manual checklist for the person at the printer
1. Pick the receipt printer, press "Print sample receipt", then "Kick cash drawer".
2. Pick Xprinter XP-365B, press "Print 1 label (HTML)". Check size, no blank label, barcode scans.
3. If size/quality is wrong, press "Print 1 label (TSPL)" and compare.
