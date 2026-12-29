import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ReplayRecord, ReplayStore } from '@wasslcheck/core';

/**
 * Local JSON file-backed ReplayStore for CLI, Telegram/WhatsApp bots, and self-hosted Node.js merchants.
 * Stores strictly salted SHA-256 hashes & 64-bit dHashes — never PII.
 */
export class JsonFileReplayStore implements ReplayStore {
  constructor(private readonly filePath: string) {}

  getAll(): ReplayRecord[] {
    if (!existsSync(this.filePath)) return [];
    try {
      const raw = readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ReplayRecord[]) : [];
    } catch {
      return [];
    }
  }

  save(record: ReplayRecord): void {
    const records = this.getAll();
    const idx = records.findIndex((r) => r.hash === record.hash);
    if (idx >= 0) {
      records[idx] = record;
    } else {
      records.unshift(record);
    }
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(records, null, 2), 'utf-8');
  }

  clear(): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, '[]', 'utf-8');
  }
}
