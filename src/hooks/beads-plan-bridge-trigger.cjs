#!/usr/bin/env node
/**
 * beads-plan-bridge-trigger.cjs — PostToolUse hook
 *
 * After Write tool completes, handles Plan ↔ Beads linkage when the written
 * file matches plans/<slug>/plan.md. Two modes based on YAML frontmatter:
 *   - beads_epic: <id>  → multi-phase: invokes plan-to-beads-bridge.cjs to create sub-tasks
 *   - beads_task: <id>  → single-task: links plan path into beads issue description
 *
 * Fail-open: always exits 0 — never blocks Write operations.
 *
 * Stdin: Claude Code PostToolUse JSON
 *   { tool_name, tool_input: { file_path, content }, tool_response }
 */

'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const VALID_ID_PATTERN = /^[\w.-]+$/;
const PLAN_MD_PATTERN = /(?:^|[/\\])plans[/\\][^/\\]+[/\\]plan\.md$/i;

/** Returns true if the written path is a plans/<slug>/plan.md file. */
function isPlanMd(filePath) {
  return typeof filePath === 'string' && PLAN_MD_PATTERN.test(filePath);
}

/**
 * Parses YAML frontmatter and returns beads linkage info.
 * Supports two modes:
 *   - beads_epic: <id>  → multi-phase plan, triggers bridge to create sub-tasks
 *   - beads_task: <id>  → single-task plan, links plan to existing beads issue
 *
 * @returns {{ mode: 'epic'|'task', id: string } | null}
 */
function parseBeadsFrontmatter(content) {
  const fm = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return null;

  const epicMatch = fm[1].match(/^beads_epic:\s*(.+)$/m);
  if (epicMatch) return { mode: 'epic', id: epicMatch[1].trim() };

  const taskMatch = fm[1].match(/^beads_task:\s*(.+)$/m);
  if (taskMatch) return { mode: 'task', id: taskMatch[1].trim() };

  return null;
}

/**
 * Invokes plan-to-beads-bridge.cjs synchronously (multi-phase epic mode).
 * Prints bridge stdout. On failure prints a warning but never throws.
 */
function runBridge(planPath, epicId) {
  const bridgePath = path.join(__dirname, '..', 'scripts', 'plan-to-beads-bridge.cjs');
  try {
    const output = execFileSync('node', [bridgePath, planPath, epicId], {
      encoding: 'utf8',
      stdio: 'pipe',
    });
    if (output.trim()) process.stdout.write(output);
  } catch (err) {
    const msg = err.stdout || err.message || String(err);
    console.warn(`[beads-plan-bridge] Bridge invocation failed: ${msg.trim()}`);
  }
}

/**
 * Links a single-task beads issue to its plan.md by updating the issue description.
 * Appends "Plan: <path>" to the existing description (if any).
 */
function linkTaskToPlan(planPath, taskId) {
  try {
    // Read current description to avoid overwriting
    const showOutput = execFileSync('bd', ['show', taskId, '--json'], {
      encoding: 'utf8',
      stdio: 'pipe',
    });
    const data = JSON.parse(showOutput);
    const issue = Array.isArray(data) ? data[0] : data;
    const existing = (issue.description || '').trim();

    // Check if plan link already present
    const planRef = `Plan: ${planPath}`;
    if (existing.includes(planRef)) {
      console.log(`[beads-plan-bridge] Task ${taskId} already linked to ${planPath}`);
      return;
    }

    const newDesc = existing ? `${existing}\n${planRef}` : planRef;
    execFileSync('bd', ['update', taskId, '--description', newDesc], {
      encoding: 'utf8',
      stdio: 'pipe',
    });
    console.log(`[beads-plan-bridge] Linked task ${taskId} → ${planPath}`);
  } catch (err) {
    const msg = err.stdout || err.message || String(err);
    console.warn(`[beads-plan-bridge] Task link failed: ${msg.trim()}`);
  }
}

// ─── Main stdin handler ───────────────────────────────────────────────────────

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { input += chunk; });
process.stdin.on('end', () => {
  try {
    const data = JSON.parse(input);
    const filePath = data?.tool_input?.file_path;

    // Fast path: ignore non-plan.md writes
    if (!isPlanMd(filePath)) {
      process.exit(0);
    }

    // Read plan.md from disk (Write has already completed)
    let content;
    try {
      content = fs.readFileSync(filePath, 'utf8');
    } catch (readErr) {
      console.warn(`[beads-plan-bridge] Could not read ${filePath}: ${readErr.message}`);
      process.exit(0);
    }

    const beadsInfo = parseBeadsFrontmatter(content);

    if (beadsInfo === null) {
      // Suggest manual invocation so the user knows the options
      console.log('[beads-plan-bridge] No beads_epic: or beads_task: found in frontmatter.');
      console.log('  For multi-phase plans (creates sub-tasks):');
      console.log(`    Add "beads_epic: <id>" to frontmatter, or run manually:`);
      console.log(`    node .claude/scripts/plan-to-beads-bridge.cjs "${filePath}" <epic-id>`);
      console.log('  For single-task plans (links plan to issue):');
      console.log(`    Add "beads_task: <id>" to frontmatter`);
      process.exit(0);
    }

    if (!VALID_ID_PATTERN.test(beadsInfo.id)) {
      console.warn(`[beads-plan-bridge] Invalid beads ID format "${beadsInfo.id}" — skipping.`);
      process.exit(0);
    }

    if (beadsInfo.mode === 'epic') {
      console.log(`[beads-plan-bridge] Detected beads_epic: ${beadsInfo.id} — running bridge...`);
      runBridge(filePath, beadsInfo.id);
    } else {
      console.log(`[beads-plan-bridge] Detected beads_task: ${beadsInfo.id} — linking plan...`);
      linkTaskToPlan(filePath, beadsInfo.id);
    }
  } catch {
    // Malformed stdin or unexpected error — always fail-open
  }
  process.exit(0);
});
