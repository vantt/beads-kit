#!/usr/bin/env node
/**
 * beads-close-guard.cjs — PreToolUse hook
 *
 * Intercepts `bd close` and `bd update --status=closed` commands.
 * Checks the target issue's type + priority against the closure matrix.
 * Blocks premature closure by redirecting to `bd update --status=awaiting_review`.
 *
 * Closure Matrix:
 *   epic/feature/molecule/bug/merge-request → BLOCK always
 *   task P0-P2                              → BLOCK
 *   task P3-P4                              → ALLOW
 *   chore/gate/event                        → ALLOW
 *   any + --force                           → ALLOW (human override)
 *
 * Children follow same type/priority rules (NOT auto-closeable).
 *
 * Stdin: Claude Code PreToolUse JSON { tool_name, tool_input: { command } }
 * Exit 0 = allow | Exit 2 = block (message on stderr)
 * FAIL-OPEN: any error → exit 0 (never break agent workflow)
 */

'use strict';

const { execSync } = require('child_process');

// Types that are always blocked regardless of priority
const ALWAYS_BLOCKED_TYPES = new Set([
  'epic', 'feature', 'molecule', 'bug', 'merge-request', 'merge_request',
]);

// Types that are always allowed regardless of priority
const ALWAYS_ALLOWED_TYPES = new Set(['chore', 'gate', 'event']);

// Valid issue ID characters (security: prevent command injection)
const VALID_ID_PATTERN = /^[\w.-]+$/;

// ─── Command detection ─────────────────────────────────────────────────────

/**
 * Detects if the command is a bd close or bd update --status=closed.
 * Returns { type: 'close'|'update-closed', ids: string[] } or null.
 */
function detectBdClose(command) {
  if (!command || typeof command !== 'string') return null;

  // bd close <id1> [id2...] [flags]
  const closeMatch = /\bbd\s+close\b/.test(command);
  if (closeMatch) {
    const ids = extractCloseIds(command);
    if (ids.length === 0) return null; // no IDs — let bd handle error
    return { type: 'close', ids };
  }

  // bd update <id> --status=closed  OR  bd update <id> --status closed
  const updateClosedMatch = command.match(/\bbd\s+update\s+([\w.-]+).*--status[=\s]+closed\b/);
  if (updateClosedMatch) {
    const id = updateClosedMatch[1];
    if (!VALID_ID_PATTERN.test(id)) return null;
    return { type: 'update-closed', ids: [id] };
  }

  return null;
}

/**
 * Extracts issue IDs from a bd close command.
 * "bd close player-545.1 player-545.2 --reason=done" → ["player-545.1", "player-545.2"]
 */
function extractCloseIds(command) {
  // Remove everything before "bd close " and grab tokens until a flag or end
  const afterClose = command.replace(/^.*?\bbd\s+close\s+/, '');
  const tokens = afterClose.split(/\s+/);
  return tokens
    .filter(t => !t.startsWith('-') && VALID_ID_PATTERN.test(t) && t.length > 0);
}

/** Returns true if the command contains --force flag */
function hasForceFlag(command) {
  return /\s--force\b/.test(command);
}

// ─── Beads API ─────────────────────────────────────────────────────────────

/**
 * Fetches issue details via bd show --json.
 * Returns { type, priority } or null on any failure (fail-open).
 */
function fetchIssue(id) {
  try {
    const raw = execSync(`bd show ${id} --json`, {
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const data = JSON.parse(raw);
    // bd show --json may return an array or single object
    const issue = Array.isArray(data) ? data[0] : data;
    if (!issue) return null;
    // Field is issue_type (not type) in bd JSON output
    const rawType = issue.issue_type || issue.type || 'task';
    return {
      type: rawType.toLowerCase(),
      priority: typeof issue.priority === 'number' ? issue.priority : parseInt(issue.priority ?? '2', 10),
    };
  } catch {
    return null; // fail-open: unknown issue → allow
  }
}

// ─── Closure matrix ────────────────────────────────────────────────────────

/**
 * Applies closure matrix to a single issue.
 * Returns 'allow' or { blocked: true, reason: string }.
 */
function applyClosureMatrix(id, issue) {
  const { type, priority } = issue;

  if (ALWAYS_ALLOWED_TYPES.has(type)) {
    return 'allow';
  }

  if (ALWAYS_BLOCKED_TYPES.has(type)) {
    return {
      blocked: true,
      reason: `${type} issues require human verification before closure`,
    };
  }

  // type === 'task' (or unknown)
  if (priority <= 2) {
    return {
      blocked: true,
      reason: `task P${priority} requires human verification before closure`,
    };
  }

  return 'allow';
}

/** Formats the block message written to stderr */
function formatBlockMessage(id, issue, reason) {
  const p = typeof issue.priority === 'number' ? `P${issue.priority}` : '';
  return [
    `BLOCKED: Cannot directly close ${issue.type} issue ${id}${p ? ` (${p})` : ''}.`,
    `Policy: ${reason}.`,
    `Instead, run: bd update ${id} --status=awaiting_review`,
    `Human will review and close via: bd close ${id}`,
  ].join('\n');
}

// ─── Main ──────────────────────────────────────────────────────────────────

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { input += chunk; });
process.stdin.on('end', () => {
  try {
    const data = JSON.parse(input);
    const command = data?.tool_input?.command || '';

    // Fast path: not a bd command → pass through immediately
    if (!/\bbd\b/.test(command)) {
      process.exit(0);
    }

    const detected = detectBdClose(command);

    // Not a close/update-to-closed command → allow
    if (!detected) {
      process.exit(0);
    }

    // --force flag → human override → allow (H1: log to stderr for visibility)
    if (hasForceFlag(command)) {
      process.stderr.write(`[close-guard] --force override used: ${command.slice(0, 120)}\n`);
      process.exit(0);
    }

    // Check each issue ID
    for (const id of detected.ids) {
      const issue = fetchIssue(id);

      // bd show failed → fail-open
      if (!issue) continue;

      const result = applyClosureMatrix(id, issue);
      if (result !== 'allow') {
        process.stderr.write(formatBlockMessage(id, issue, result.reason) + '\n');
        process.exit(2);
      }
    }

    // All IDs passed → allow
    process.exit(0);
  } catch {
    // Any parse/runtime error → fail-open
    process.exit(0);
  }
});
