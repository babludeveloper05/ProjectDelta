// Database-backed content loader.
// Delegates directly to the browser-local SQLite database (src/db/sqlite.ts)
// rather than reading static mock arrays at runtime.

import { loadDatabaseSnapshot, initSqliteDatabase, loadContentFromDb } from '@/db/sqlite'
import type { ContentPayload } from '../../state/store'

export { loadDatabaseSnapshot }

/** Load the full content catalog payload directly from SQLite. */
export async function loadContentPayload(): Promise<ContentPayload> {
  const { db } = await initSqliteDatabase()
  return loadContentFromDb(db)
}
