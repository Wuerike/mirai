import type { Store } from '../storage/database'

export function initAccessState(store: Store) {
  // Previous versions did not record whether a mode had been chosen or inherited.
  if (!store.sql.prepare("SELECT 1 FROM pragma_table_info('chat_sessions') WHERE name='access_source'").get())
    store.sql.exec("ALTER TABLE chat_sessions ADD COLUMN access_source TEXT NOT NULL DEFAULT 'explicit' CHECK(access_source IN ('explicit','inherited'))")
}
