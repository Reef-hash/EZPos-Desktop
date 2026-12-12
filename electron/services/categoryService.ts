// Categories (port of WPF CategoryRepository). Products carry both the category name (read by WPF) and
// CategoryId; every write here keeps the two in step.
import type Database from 'better-sqlite3'
import type { Category } from '../../src/shared/types/api'

export const DEFAULT_CATEGORY = 'General'

export function listCategories(db: Database.Database): Category[] {
  return db
    .prepare(
      `SELECT c.Name AS name, COUNT(p.Id) AS productCount
       FROM Categories c LEFT JOIN Products p ON p.Category = c.Name
       GROUP BY c.Id ORDER BY c.Name COLLATE NOCASE`,
    )
    .all() as Category[]
}

/** Id of an existing category, matched ignoring case, with its stored spelling. */
export function findCategory(db: Database.Database, name: string): { id: number; name: string } | undefined {
  return db.prepare('SELECT Id AS id, Name AS name FROM Categories WHERE Name = ? COLLATE NOCASE').get(name.trim()) as
    | { id: number; name: string }
    | undefined
}

/** Returns the category for `name`, creating it if needed. */
export function ensureCategory(db: Database.Database, name: string): { id: number; name: string } {
  const trimmed = name.trim() || DEFAULT_CATEGORY
  const existing = findCategory(db, trimmed)
  if (existing) return existing
  const r = db.prepare('INSERT INTO Categories (Name) VALUES (?)').run(trimmed)
  return { id: Number(r.lastInsertRowid), name: trimmed }
}

export function addCategory(db: Database.Database, name: string): void {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Enter a category name')
  if (findCategory(db, trimmed)) throw new Error(`'${trimmed}' already exists`)
  ensureCategory(db, trimmed)
}

export function renameCategory(db: Database.Database, oldName: string, newName: string): void {
  const trimmed = newName.trim()
  if (!trimmed) throw new Error('Enter a category name')
  db.transaction(() => {
    const current = findCategory(db, oldName)
    if (!current) throw new Error(`Category '${oldName}' no longer exists`)
    // 'General' is where products go when their category is deleted, so it has to keep its name.
    if (current.name === DEFAULT_CATEGORY) throw new Error(`'${DEFAULT_CATEGORY}' cannot be renamed`)
    const clash = findCategory(db, trimmed)
    if (clash && clash.id !== current.id) throw new Error(`'${clash.name}' already exists`)
    db.prepare('UPDATE Categories SET Name = ? WHERE Id = ?').run(trimmed, current.id)
    db.prepare('UPDATE Products SET Category = ?, CategoryId = ? WHERE Category = ?').run(trimmed, current.id, current.name)
  })()
}

export function deleteCategory(db: Database.Database, name: string): void {
  db.transaction(() => {
    const current = findCategory(db, name)
    if (!current) throw new Error(`Category '${name}' no longer exists`)
    if (current.name === DEFAULT_CATEGORY) throw new Error(`'${DEFAULT_CATEGORY}' cannot be deleted`)
    const fallback = ensureCategory(db, DEFAULT_CATEGORY)
    db.prepare('UPDATE Products SET Category = ?, CategoryId = ? WHERE Category = ? OR CategoryId = ?').run(
      fallback.name,
      fallback.id,
      current.name,
      current.id,
    )
    db.prepare('DELETE FROM Categories WHERE Id = ?').run(current.id)
  })()
}
