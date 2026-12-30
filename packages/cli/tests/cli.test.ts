import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getSyntheticFixture } from '@wasslcheck/core';

const CLI_BIN = resolve(import.meta.dirname, '../dist/cli.js');

function runCli(args: string[]): { status: number; stdout: string } {
  try {
    const stdout = execFileSync(process.execPath, [CLI_BIN, ...args], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout };
  } catch (err: unknown) {
    const e = err as { status?: number; stdout?: string };
    return { status: e.status ?? 1, stdout: e.stdout ?? '' };
  }
}

describe('@wasslcheck/cli end-to-end', () => {
  it('computes RIP and BaridiMob fee via `wasslcheck rip`', () => {
    const res = runCli(['rip', '200', '--amount', '15000', '--json']);
    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout);
    expect(parsed.rip).toBe('00799999000000020091');
    expect(parsed.baridimobFee.feeDzd).toBe(15);
  });

  it('returns exit code 0 for genuine PDF, exit code 2 for forged PDF, and catches replay in replay-db', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wasslcheck-cli-'));
    try {
      const genuine = getSyntheticFixture('baridimob-genuine-pdf');
      const forged = getSyntheticFixture('baridimob-forged-ilovepdf');
      const genuinePath = join(dir, genuine.fileName);
      const forgedPath = join(dir, forged.fileName);
      const replayDb = join(dir, 'replay.json');

      writeFileSync(genuinePath, genuine.bytes);
      writeFileSync(forgedPath, forged.bytes);

      const first = runCli([
        'inspect',
        genuinePath,
        '--expected-rip',
        genuine.expectedReceiverRip,
        '--expected-amount',
        '15000',
        '--replay-db',
        replayDb,
        '--record',
        '--json',
      ]);
      expect(first.status).toBe(0);
      expect(JSON.parse(first.stdout).verdict).toBe('LIKELY_AUTHENTIC');

      // Replaying the same genuine receipt must exit with code 2!
      const replayed = runCli([
        'inspect',
        genuinePath,
        '--replay-db',
        replayDb,
        '--json',
      ]);
      expect(replayed.status).toBe(2);
      expect(JSON.parse(replayed.stdout).replay.isReplay).toBe(true);

      // Forged iLovePDF must exit with code 2!
      const forgedRes = runCli(['inspect', forgedPath, '--json']);
      expect(forgedRes.status).toBe(2);
      expect(JSON.parse(forgedRes.stdout).verdict).toBe('LIKELY_FORGED');

      // Anonymized fingerprint command must never leak RIP/amount/txId
      const fpRes = runCli(['fingerprint', genuinePath, '--issuer', 'baridimob']);
      expect(fpRes.status).toBe(0);
      expect(fpRes.stdout).not.toContain('00799999');
      expect(fpRes.stdout).not.toContain('006245657211');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 15_000);
});
