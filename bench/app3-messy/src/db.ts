import { DatabaseSync, type SQLInputValue } from "node:sqlite";

export type AppDatabase = {
  exec(sql: string): Promise<void>;
  run(sql: string, ...params: SQLInputValue[]): Promise<{ lastID: number | bigint; changes: number }>;
  get(sql: string, ...params: SQLInputValue[]): Promise<Record<string, SQLInputValue> | undefined>;
  all(sql: string, ...params: SQLInputValue[]): Promise<Record<string, SQLInputValue>[]>;
  close(): Promise<void>;
};

export async function openDatabase(filename = ":memory:"): Promise<AppDatabase> {
  const database = new DatabaseSync(filename);

  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
      api_token TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      url TEXT NOT NULL,
      title TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_bookmarks_user_id ON bookmarks(user_id);
  `);

  return {
    async exec(sql: string): Promise<void> {
      database.exec(sql);
    },
    async run(sql: string, ...params: SQLInputValue[]) {
      const result = database.prepare(sql).run(...params);
      return {
        lastID: Number(result.lastInsertRowid),
        changes: Number(result.changes),
      };
    },
    async get(sql: string, ...params: SQLInputValue[]) {
      return database.prepare(sql).get(...params) as Record<string, SQLInputValue> | undefined;
    },
    async all(sql: string, ...params: SQLInputValue[]) {
      return database.prepare(sql).all(...params) as unknown as Record<string, SQLInputValue>[];
    },
    async close(): Promise<void> {
      database.close();
    },
  };
}
