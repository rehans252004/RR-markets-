import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { runMigrations } from './migrations';

let dbInstance: Database.Database | null = null;

export function getDb(customPath?: string): Database.Database {
  if (dbInstance && !customPath) return dbInstance;

  const dbPath =
    customPath || path.resolve(process.cwd(), 'data', 'rr_markets.db');

  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  runMigrations(db);

  // Ensure default app settings exist
  const kycSetting = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get('kyc_required') as { value: string } | undefined;
  if (!kycSetting) {
    db.prepare(
      'INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)'
    ).run('kyc_required', 'false', new Date().toISOString());
  }

  if (!customPath) {
    dbInstance = db;
  }
  return db;
}

export function resetDbInstanceForTests(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
