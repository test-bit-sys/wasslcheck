import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import type { ReplayRecord } from '@wasslcheck/core';
import type { CheckoutSession, WebhookDeliveryLog } from './types.js';

export interface PersistedState {
  sessions: CheckoutSession[];
  replayRecords: ReplayRecord[];
  webhookLogs: WebhookDeliveryLog[];
}

export interface CheckoutStorage {
  readonly kind: 'memory' | 'json-atomic' | 'sqlite-wal';
  load(): PersistedState | null;
  save(state: PersistedState): void;
  close(): void;
}

class AtomicJsonStorage implements CheckoutStorage {
  readonly kind = 'json-atomic' as const;

  constructor(private readonly filePath: string) {}

  load(): PersistedState | null {
    if (!existsSync(this.filePath)) return null;
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8')) as Partial<PersistedState>;
      return {
        sessions: parsed.sessions ?? [],
        replayRecords: parsed.replayRecords ?? [],
        webhookLogs: parsed.webhookLogs ?? [],
      };
    } catch {
      return null;
    }
  }

  save(state: PersistedState): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf-8');
    renameSync(tmpPath, this.filePath);
  }

  close(): void {
    // Nothing to close
  }
}

interface NodeSqliteStatement {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Array<Record<string, unknown>>;
}

interface NodeSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): NodeSqliteStatement;
  close(): void;
}

class SqliteWalStorage implements CheckoutStorage {
  readonly kind = 'sqlite-wal' as const;
  private readonly db: NodeSqliteDatabase;

  constructor(filePath: string) {
    mkdirSync(dirname(filePath), { recursive: true });
    const req = createRequire(import.meta.url);
    const sqlite = req('node:sqlite') as {
      DatabaseSync: new (path: string) => NodeSqliteDatabase;
    };
    this.db = new sqlite.DatabaseSync(filePath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        payable_amount_dzd REAL NOT NULL,
        updated_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS replay_records (
        hash TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS webhook_logs (
        id TEXT PRIMARY KEY,
        sent_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
    `);
  }

  load(): PersistedState | null {
    try {
      const sessionRows = this.db
        .prepare('SELECT payload_json FROM sessions ORDER BY updated_at DESC')
        .all();
      const replayRows = this.db.prepare('SELECT payload_json FROM replay_records').all();
      const webhookRows = this.db
        .prepare('SELECT payload_json FROM webhook_logs ORDER BY sent_at DESC LIMIT 200')
        .all();

      return {
        sessions: sessionRows.map((r) => JSON.parse(String(r.payload_json)) as CheckoutSession),
        replayRecords: replayRows.map((r) => JSON.parse(String(r.payload_json)) as ReplayRecord),
        webhookLogs: webhookRows.map((r) => JSON.parse(String(r.payload_json)) as WebhookDeliveryLog),
      };
    } catch {
      return null;
    }
  }

  save(state: PersistedState): void {
    const upsertSession = this.db.prepare(
      `INSERT INTO sessions (id, status, payable_amount_dzd, updated_at, payload_json)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         status = excluded.status,
         payable_amount_dzd = excluded.payable_amount_dzd,
         updated_at = excluded.updated_at,
         payload_json = excluded.payload_json`
    );
    const upsertReplay = this.db.prepare(
      `INSERT INTO replay_records (hash, payload_json)
       VALUES (?, ?)
       ON CONFLICT(hash) DO UPDATE SET payload_json = excluded.payload_json`
    );
    const upsertWebhook = this.db.prepare(
      `INSERT INTO webhook_logs (id, sent_at, payload_json)
       VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         sent_at = excluded.sent_at,
         payload_json = excluded.payload_json`
    );

    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const s of state.sessions) {
        upsertSession.run(s.id, s.status, s.payableAmountDzd, s.updatedAtIso, JSON.stringify(s));
      }
      for (const r of state.replayRecords) {
        upsertReplay.run(r.hash, JSON.stringify(r));
      }
      for (const w of state.webhookLogs.slice(0, 200)) {
        upsertWebhook.run(w.id, w.sentAtIso, JSON.stringify(w));
      }
      this.db.exec('COMMIT');
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  close(): void {
    try {
      this.db.close();
    } catch {
      // ignore close errors
    }
  }
}

class MemoryStorage implements CheckoutStorage {
  readonly kind = 'memory' as const;
  load(): PersistedState | null {
    return null;
  }
  save(): void {
    // no-op
  }
  close(): void {
    // no-op
  }
}

/**
 * Automatically selects WAL-mode SQLite for `.sqlite` / `.db` paths (zero native compile deps via built-in `node:sqlite`)
 * or crash-safe atomic write-and-rename JSON persistence for `.json` paths.
 */
export function createCheckoutStorage(storagePath?: string): CheckoutStorage {
  if (!storagePath || storagePath.trim().length === 0) {
    return new MemoryStorage();
  }
  if (/\.(sqlite3?|db)$/i.test(storagePath)) {
    try {
      return new SqliteWalStorage(storagePath);
    } catch {
      // Graceful fallback to atomic JSON if runtime lacks node:sqlite
      return new AtomicJsonStorage(`${storagePath}.json`);
    }
  }
  return new AtomicJsonStorage(storagePath);
}
