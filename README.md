# EZPos Desktop

Electron + React 19 + TypeScript + Tailwind v4 rewrite of the WPF EZPos app. Plan: `EZPos-System/docs/planning/electron-rewrite.md`. It holds the parity checklist and phase status.

## Status (2026-12-13)
- Phase 0 (spike): code complete; printing, drawer, label and multi-PC fingerprint checks still open, see [docs/PHASE0.md](docs/PHASE0.md).
- Phase 1 (foundation): app shell, shared components and database migrations done; licensing activation, updater and installer not done.
- Phase 2 (modules): Products and Categories built; the rest are placeholders.

## Development
- `npm run dev` uses `data/EZPos.dev.db`, never the live database. Set `EZPOS_DB_PATH` to point at a copy of another one.
- `npm test`, `npm run typecheck`, `npm run selftest`.
- On Windows, run `npm test` from a path with an uppercase drive letter (`C:\`); with `c:\` Vitest fails to load the test files.

Conventions follow EZOffice (`../EZOffice/CLAUDE.md`): strict TypeScript, renderer never touches DB or hardware, thin IPC handlers validated with zod, business logic in `electron/services`, additive migrations only.

Data stays in `%ProgramData%\EZPos\`. A packaged or built app migrates `EZPos.db` there on start (after a backup) and writes to it; the licence files are only read.
