#!/usr/bin/env node
/**
 * beads-kit — CLI entry point for Beads ↔ ClaudeKit integration.
 *
 * Routes subcommands to existing scripts in src/ and root:
 *   beads-kit install [--target <path>] [--global] [--dry-run] [--force]
 *   beads-kit doctor  [--fix]
 *   beads-kit bridge  <plan.md> <epic-id> [--dry-run]
 */

'use strict';

const { execFileSync } = require('child_process');
const path = require('path');

// Package root is one level up from bin/
const ROOT = path.join(__dirname, '..');

const SCRIPTS = {
  install: path.join(ROOT, 'install.cjs'),
  doctor:  path.join(ROOT, 'src', 'scripts', 'beads-integration-doctor.cjs'),
  bridge:  path.join(ROOT, 'src', 'scripts', 'plan-to-beads-bridge.cjs'),
};

const HELP = `beads-kit — Beads ↔ ClaudeKit Integration CLI

Usage:
  beads-kit install [--target <path>] [--global] [--dry-run] [--force]
  beads-kit doctor  [--fix]
  beads-kit bridge  <plan.md> <epic-id> [--dry-run]

Commands:
  install   Deploy hooks and scripts to a project (.claude/) or globally (~/.claude/)
  doctor    Diagnose & fix integration issues (bd version, .beads dir, awaiting_review status)
  bridge    Sync plan.md phase table → create Beads sub-tasks under an epic
`;

const [,, cmd, ...rest] = process.argv;

if (!cmd || cmd === '--help' || cmd === '-h') {
  process.stdout.write(HELP);
  process.exit(0);
}

const scriptPath = SCRIPTS[cmd];
if (!scriptPath) {
  process.stderr.write(`beads-kit: unknown command "${cmd}"\n\n${HELP}`);
  process.exit(1);
}

try {
  execFileSync('node', [scriptPath, ...rest], { stdio: 'inherit' });
} catch (err) {
  process.exit(err.status ?? 1);
}
