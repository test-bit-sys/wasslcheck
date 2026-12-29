#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import {
  ALL_SYNTHETIC_FIXTURE_IDS,
  analyzeReceipt,
  buildAnonymizedPdfProfile,
  ccpToRip,
  expectedBaridiMobFee,
  getSyntheticFixture,
  inspectPdfForensics,
  isPdfBytes,
  normalizeDigits,
  validateRibOrRip,
  type Locale,
  type ReceiptIssuer,
} from '@wasslcheck/core';
import { JsonFileReplayStore } from './file-replay-store.js';

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
};

function printHelp(): void {
  console.log(`
${ANSI.bold}${ANSI.cyan}WasslCheck (وصل شيك) — Algerian Payment Receipt Forensics CLI${ANSI.reset}
100% local, privacy-first forensic inspection for BaridiMob, ECCP & SATIM receipts.

${ANSI.bold}USAGE:${ANSI.reset}
  wasslcheck inspect <file.pdf|png|jpg> [options]
  wasslcheck rip <ccp-or-20-digit-rip> [--amount <dzd>]
  wasslcheck fingerprint <genuine-receipt.pdf> [--issuer baridimob|satim|eccp] [--name <id>]
  wasslcheck fixtures --out <directory>

${ANSI.bold}INSPECT OPTIONS:${ANSI.reset}
  --expected-rip <rip|ccp>   Verify receiver RIP matches your merchant account
  --expected-amount <dzd>    Verify principal transfer amount in DZD
  --replay-db <file.json>    Check against local salted-hash replay ledger
  --record                   Record receipt hash into --replay-db after check
  --lang <ar|fr|en>          Report language (default: en)
  --json                     Print full structured JSON ForensicReport

${ANSI.bold}EXIT CODES:${ANSI.reset}
  0  LIKELY_AUTHENTIC or NEEDS_MANUAL_CHECK
  2  SUSPICIOUS or LIKELY_FORGED
  1  CLI usage or file error
`);
}

function parseFlags(args: string[]): { positionals: string[]; flags: Record<string, string | boolean> } {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function severityBadge(sev: string): string {
  switch (sev) {
    case 'critical':
      return `${ANSI.red}[CRITICAL]${ANSI.reset}`;
    case 'high':
      return `${ANSI.red}[HIGH]${ANSI.reset}`;
    case 'medium':
      return `${ANSI.yellow}[MEDIUM]${ANSI.reset}`;
    case 'low':
      return `${ANSI.yellow}[LOW]${ANSI.reset}`;
    case 'pass':
      return `${ANSI.green}[PASS]${ANSI.reset}`;
    default:
      return `${ANSI.cyan}[INFO]${ANSI.reset}`;
  }
}

async function runInspect(filePath: string, flags: Record<string, string | boolean>): Promise<number> {
  const absPath = resolve(filePath);
  const bytes = new Uint8Array(readFileSync(absPath));
  const lang = ((flags.lang as string) || 'en') as Locale;
  const expectedReceiverRip = typeof flags['expected-rip'] === 'string' ? flags['expected-rip'] : undefined;
  const expectedAmountDzd =
    typeof flags['expected-amount'] === 'string' ? Number(flags['expected-amount']) : undefined;
  const replayDbPath = typeof flags['replay-db'] === 'string' ? resolve(flags['replay-db']) : undefined;
  const record = Boolean(flags.record);

  const report = await analyzeReceipt(
    {
      fileName: basename(absPath),
      bytes,
      ocrText: typeof flags['ocr-text'] === 'string' ? flags['ocr-text'] : undefined,
    },
    {
      expectedReceiverRip,
      expectedAmountDzd: Number.isFinite(expectedAmountDzd) ? expectedAmountDzd : undefined,
      replayStore: replayDbPath ? new JsonFileReplayStore(replayDbPath) : undefined,
      recordInReplayStore: record,
      replayLabel: basename(absPath),
    }
  );

  if (flags.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const verdictColor =
      report.verdict === 'LIKELY_AUTHENTIC'
        ? ANSI.green
        : report.verdict === 'NEEDS_MANUAL_CHECK'
          ? ANSI.yellow
          : ANSI.red;

    console.log(`\n${ANSI.bold}=== WasslCheck Forensic Report ===${ANSI.reset}`);
    console.log(`File:        ${report.fileName} (${report.fileType.toUpperCase()})`);
    console.log(`SHA-256:     ${ANSI.dim}${report.fileSha256}${ANSI.reset}`);
    console.log(
      `Verdict:     ${ANSI.bold}${verdictColor}${report.verdict}${ANSI.reset}  (Trust Score: ${ANSI.bold}${report.trustScore}/100${ANSI.reset})`
    );
    console.log(`Summary:     ${report.summary[lang] ?? report.summary.en}`);

    const f = report.extractedFields;
    console.log(`\n${ANSI.bold}Extracted Algerian Payment Fields:${ANSI.reset}`);
    console.log(`  Issuer:         ${f.issuer.toUpperCase()} (${f.operationType})`);
    if (f.amountDzd !== null) console.log(`  Amount:         ${f.amountDzd} DZD`);
    if (f.feeDzd !== null) console.log(`  Fee:            ${f.feeDzd} DZD`);
    if (f.timestampRaw) console.log(`  Timestamp:      ${f.timestampRaw}`);
    if (f.transactionId) console.log(`  Transaction ID: ${f.transactionId}`);
    if (f.orderNumber) console.log(`  Order #:        ${f.orderNumber}`);
    if (f.authCode) console.log(`  Auth Code:      ${f.authCode}`);
    if (f.senderRip) console.log(`  Sender RIP:     ${f.senderRip}`);
    if (f.receiverRip) console.log(`  Receiver RIP:   ${f.receiverRip}`);

    console.log(`\n${ANSI.bold}Forensic Findings (${report.findings.length}):${ANSI.reset}`);
    for (const item of report.findings) {
      const penaltyTag = item.penalty > 0 ? ` ${ANSI.red}(-${item.penalty})${ANSI.reset}` : '';
      console.log(`  ${severityBadge(item.severity)} ${item.title[lang] ?? item.title.en}${penaltyTag}`);
      console.log(`     ${ANSI.dim}${item.detail[lang] ?? item.detail.en}${ANSI.reset}`);
    }

    console.log(`\n${ANSI.dim}${report.safetyNotice[lang] ?? report.safetyNotice.en}${ANSI.reset}\n`);
  }

  return report.verdict === 'SUSPICIOUS' || report.verdict === 'LIKELY_FORGED' ? 2 : 0;
}

function runRipTool(rawAccount: string, flags: Record<string, string | boolean>): number {
  const digits = normalizeDigits(rawAccount);
  const amount = typeof flags.amount === 'string' ? Number(flags.amount) : undefined;

  let output: Record<string, unknown>;
  if (digits.length <= 10 && digits.length > 0) {
    const converted = ccpToRip(digits);
    output = {
      mode: 'ccp_to_rip',
      ...converted,
      bankName: 'Algérie Poste (CCP / BaridiMob)',
    };
  } else {
    const validated = validateRibOrRip(digits);
    output = {
      mode: 'rib_or_rip_validation',
      ...validated,
    };
  }

  if (amount !== undefined && Number.isFinite(amount) && amount > 0) {
    output.baridimobFee = expectedBaridiMobFee(amount);
  }

  if (flags.json) {
    console.log(JSON.stringify(output, null, 2));
  } else {
    console.log(`\n${ANSI.bold}${ANSI.cyan}WasslCheck — Algerian CCP / RIP / RIB Validator${ANSI.reset}`);
    for (const [k, v] of Object.entries(output)) {
      console.log(`  ${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`);
    }
    console.log('');
  }

  if (output.mode === 'rib_or_rip_validation' && output.valid === false) {
    return 2;
  }
  return 0;
}

async function runFingerprint(filePath: string, flags: Record<string, string | boolean>): Promise<number> {
  const absPath = resolve(filePath);
  const bytes = new Uint8Array(readFileSync(absPath));
  if (!isPdfBytes(bytes)) {
    console.error('Error: fingerprint command requires a valid PDF receipt file.');
    return 1;
  }
  const inspection = await inspectPdfForensics(bytes);
  const issuer = ((flags.issuer as string) || 'baridimob') as ReceiptIssuer;
  const profileId = (flags.name as string) || `${issuer}-community-profile`;
  const profile = buildAnonymizedPdfProfile(inspection, { profileId, issuer });
  console.log(JSON.stringify(profile, null, 2));
  return 0;
}

function runFixtures(flags: Record<string, string | boolean>): number {
  const outDir = resolve(typeof flags.out === 'string' ? flags.out : './synthetic-fixtures');
  mkdirSync(outDir, { recursive: true });
  for (const id of ALL_SYNTHETIC_FIXTURE_IDS) {
    const fixture = getSyntheticFixture(id);
    const target = join(outDir, fixture.fileName);
    writeFileSync(target, fixture.bytes);
    console.log(`${ANSI.green}✓${ANSI.reset} Wrote ${target}`);
  }
  return 0;
}

async function main(): Promise<void> {
  const { positionals, flags } = parseFlags(process.argv.slice(2));
  const cmd = positionals[0];

  if (!cmd || cmd === 'help' || flags.help) {
    printHelp();
    process.exit(0);
  }

  try {
    let code = 0;
    if (cmd === 'inspect') {
      if (!positionals[1]) {
        console.error('Error: missing file path. Usage: wasslcheck inspect <file>');
        process.exit(1);
      }
      code = await runInspect(positionals[1], flags);
    } else if (cmd === 'rip') {
      if (!positionals[1]) {
        console.error('Error: missing CCP or 20-digit RIP/RIB. Usage: wasslcheck rip <number>');
        process.exit(1);
      }
      code = runRipTool(positionals[1], flags);
    } else if (cmd === 'fingerprint') {
      if (!positionals[1]) {
        console.error('Error: missing PDF file path. Usage: wasslcheck fingerprint <file.pdf>');
        process.exit(1);
      }
      code = await runFingerprint(positionals[1], flags);
    } else if (cmd === 'fixtures') {
      code = runFixtures(flags);
    } else {
      console.error(`Unknown command: ${cmd}`);
      printHelp();
      process.exit(1);
    }
    process.exit(code);
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

void main();
