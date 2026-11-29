# EZPos Desktop

Electron + React 19 + TypeScript + Tailwind v4 rewrite of the WPF EZPos app. Plan: `EZPos-System/docs/planning/electron-rewrite.md`. Currently Phase 0 (spike); see [docs/PHASE0.md](docs/PHASE0.md).

Conventions follow EZOffice (`../EZOffice/CLAUDE.md`): strict TypeScript, renderer never touches DB or hardware, thin IPC handlers validated with zod, business logic in `electron/services`, additive migrations only.

Data stays in `%ProgramData%\EZPos\`. The spike only reads it.
