import { app, ipcMain } from 'electron'
import type { AppStatus, Result } from '../../src/shared/types/api'
import type { DbInit } from '../db/connection'

/** Status of this start: version and what the database migration did. */
export function registerAppHandlers(init: DbInit): void {
  ipcMain.handle('app:status', (): Result<AppStatus> => ({
    ok: true,
    data: {
      version: app.getVersion(),
      schemaVersion: init.migration.toVersion,
      dbPath: init.path,
      migrationsApplied: init.migration.applied,
      backupPath: init.migration.backupPath,
    },
  }))
}
