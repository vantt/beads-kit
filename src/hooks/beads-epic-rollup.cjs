#!/usr/bin/env node
/**
 * beads-epic-rollup.cjs — PostToolUse hook
 *
 * After a successful `bd close`, checks if any parent epics are now
 * close-eligible (all children done). Outputs a suggestion to stdout
 * so the agent can inform the human.
 *
 * Informational only — never auto-closes epics.
 * Always exits 0 — never blocks agent workflow.
 *
 * Stdin: Claude Code PostToolUse JSON
 *   { tool_name, tool_input: { command }, stdout, stderr, exit_code }
 */

'use strict';

const { execSync } = require('child_process');

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { input += chunk; });
process.stdin.on('end', () => {
  try {
    const data = JSON.parse(input);
    const command = data?.tool_input?.command || '';

    // Only trigger on bd close commands
    if (!/\bbd\s+close\b/.test(command)) {
      process.exit(0);
    }

    // Check which epics are now close-eligible
    const result = execSync('bd epic close-eligible --dry-run --json', {
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const eligible = JSON.parse(result);
    if (Array.isArray(eligible) && eligible.length > 0) {
      const ids = eligible.map(e => e.id || e).join(', ');
      console.log(`[beads-rollup] Epics now close-eligible: ${ids}`);
      console.log(`Suggest human runs: bd epic close-eligible`);
    }
  } catch {
    // Silent fail — never break agent workflow
  }
  process.exit(0);
});
