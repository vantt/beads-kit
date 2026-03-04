#!/usr/bin/env node
/**
 * Beads ↔ ClaudeKit Integration — Doctor (Diagnose & Fix)
 *
 * Checks prerequisites and auto-configures missing pieces.
 * Usage:
 *   node .claude/scripts/beads-integration-doctor.cjs [--fix]
 *
 * Checks:
 *   1. bd CLI available + version (≥ 0.57)
 *   2. .beads/ directory exists
 *   3. awaiting_review custom status configured
 *   4. .claude/hooks/ directory exists
 *   5. .claude/scripts/ directory exists
 *   6. .claude/settings.json exists (info only)
 *
 * Exit codes: 0=all pass, 1=fixable issues, 2=blocking issues
 */

'use strict';

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const FIX_MODE = process.argv.includes('--fix');

// ─── Result tracking ───────────────────────────────────────────────────────

let passCount = 0;
let warnCount = 0;
let failCount = 0;

function pass(name, detail) {
  passCount++;
  console.log(`✅ ${name}: ${detail}`);
}

function warn(name, detail, hint) {
  warnCount++;
  const fixHint = FIX_MODE ? '' : ` (--fix to auto-configure)`;
  console.log(`⚠️  ${name}: ${detail}${hint ? ` — ${hint}` : ''}${fixHint}`);
}

function fail(name, detail) {
  failCount++;
  console.log(`❌ ${name}: ${detail}`);
}

// ─── Check functions ───────────────────────────────────────────────────────

function checkBdCli() {
  try {
    const output = execSync('bd --version', { encoding: 'utf8', timeout: 5000 }).trim();
    // Parse version — expected format: "bd version X.Y.Z (dev)" or similar
    const match = output.match(/(\d+)\.(\d+)(?:\.(\d+))?/);
    if (!match) {
      warn('bd CLI', `found but version unclear: ${output}`, 'manual verify ≥ 0.57');
      return true; // non-blocking
    }
    const major = parseInt(match[1], 10);
    const minor = parseInt(match[2], 10);
    const version = `v${match[0]}`;
    if (major === 0 && minor < 57) {
      fail('bd CLI', `${version} — minimum required: v0.57`);
      return false;
    }
    pass('bd CLI', `${version} (≥ 0.57 required)`);
    return true;
  } catch {
    fail('bd CLI', 'not found — install bd CLI before proceeding');
    return false;
  }
}

function checkBeadsDir() {
  const exists = fs.existsSync('.beads') || fs.existsSync('.beads/');
  if (!exists) {
    fail('.beads/ directory', 'not found — run `bd init` first');
    return false;
  }
  pass('.beads/ directory', 'found');
  return true;
}

function checkCustomStatus() {
  try {
    const output = execSync('bd config get status.custom', {
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim();
    if (output.includes('awaiting_review')) {
      pass('custom status', "'awaiting_review' configured");
      return true;
    }
    const currentVal = output || '(none)';
    if (FIX_MODE) {
      fixCustomStatus(currentVal);
      return true;
    }
    warn('custom status', `'awaiting_review' not configured (current: ${currentVal})`);
    return false;
  } catch {
    if (FIX_MODE) {
      fixCustomStatus('');
      return true;
    }
    warn('custom status', "'awaiting_review' not configured");
    return false;
  }
}

function fixCustomStatus(currentVal) {
  try {
    // M2: guard against duplicate entries before appending
    const alreadySet = currentVal.toLowerCase().includes('awaiting_review');
    const newVal = (currentVal && currentVal !== '(none)' && !alreadySet)
      ? `${currentVal},awaiting_review`
      : 'awaiting_review';
    execSync(`bd config set status.custom "${newVal}"`, {
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    pass('custom status', "'awaiting_review' configured (auto-fixed)");
  } catch (err) {
    warn('custom status', `auto-fix failed: ${err.message}`, 'run manually: bd config set status.custom "awaiting_review"');
  }
}

function checkDir(dirPath, label) {
  if (fs.existsSync(dirPath)) {
    pass(label, 'exists');
    return true;
  }
  if (FIX_MODE) {
    try {
      fs.mkdirSync(dirPath, { recursive: true });
      pass(label, 'created (auto-fixed)');
      return true;
    } catch (err) {
      warn(label, `auto-fix failed: ${err.message}`);
      return false;
    }
  }
  warn(label, 'not found');
  return false;
}

function checkSettingsJson() {
  const exists = fs.existsSync('.claude/settings.json');
  if (exists) {
    pass('.claude/settings.json', 'found');
  } else {
    // Info only — Phase 3 creates this file
    console.log(`⚠️  .claude/settings.json: not found (created by Phase 3 close guard hook)`);
    warnCount++;
  }
}

// ─── Main ──────────────────────────────────────────────────────────────────

console.log('Beads ↔ ClaudeKit Integration — Preflight Check');
console.log('================================================');

const bdOk = checkBdCli();
const beadsOk = checkBeadsDir();

// Only continue with bd-dependent checks if bd CLI is present
if (bdOk) {
  checkCustomStatus();
}

checkDir('.claude/hooks', '.claude/hooks/');
checkDir('.claude/scripts', '.claude/scripts/');
checkSettingsJson();

console.log('────────────────────────────');
console.log(`Result: ${passCount} passed, ${warnCount} warnings, ${failCount} failures`);

if (!FIX_MODE && warnCount > 0) {
  console.log('Run with --fix to resolve warnings automatically.');
}

if (failCount > 0) {
  process.exit(2); // blocking issues
} else if (warnCount > 0) {
  process.exit(1); // fixable issues
} else {
  process.exit(0); // all clear
}
