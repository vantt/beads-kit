#!/usr/bin/env node
/**
 * plan-to-beads-bridge.cjs
 * Parses a plan.md phase table → creates Beads sub-tasks under a parent epic.
 *
 * Usage:
 *   node .claude/scripts/plan-to-beads-bridge.cjs <plan.md path> <parent-epic-id> [--dry-run]
 *
 * Example:
 *   node .claude/scripts/plan-to-beads-bridge.cjs plans/260304-1443-.../plan.md player-545
 *
 * Requirements:
 *   - bd CLI available
 *   - plan.md contains a phase table with columns: # | Phase | Beads ID | Effort | Status | Depends On
 *   - parent epic must already exist in Beads
 *
 * Idempotent: skips phases that already have a Beads ID in the table.
 * One-way sync: plan.md → Beads (never reverse).
 */

'use strict';

const { execSync, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Valid Beads issue ID format — used to prevent shell injection (C2, H2)
const VALID_ID_PATTERN = /^[\w.-]+$/;

const DRY_RUN = process.argv.includes('--dry-run');
const [, , planPath, epicId] = process.argv;

// ─── Validation ────────────────────────────────────────────────────────────

if (!planPath || !epicId) {
  console.error('Usage: node plan-to-beads-bridge.cjs <plan.md path> <parent-epic-id> [--dry-run]');
  process.exit(1);
}

// C2: Validate epicId before any use in shell commands
if (!VALID_ID_PATTERN.test(epicId)) {
  console.error(`Error: invalid epic ID format: "${epicId}". Expected pattern: [a-zA-Z0-9_.-]+`);
  process.exit(1);
}

if (!fs.existsSync(planPath)) {
  console.error(`Error: plan.md not found at: ${planPath}`);
  process.exit(1);
}

// ─── Phase table parser ─────────────────────────────────────────────────────

/**
 * Parses the phase table from plan.md.
 * Expects format:
 *   | # | Phase | Beads ID | Effort | Status | Depends On |
 *   |---|-------|----------|--------|--------|------------|
 *   | 0 | Setup | player-545.6 | 0.5h | pending | — |
 *   | 1 | Convention | — | 1h | pending | Phase 0 |
 *
 * @param {string} content - plan.md file content
 * @returns {{ number: string, title: string, beadsId: string, effort: string, status: string, dependsOn: string[] }[]}
 */
function parsePhasesTable(content) {
  const lines = content.split('\n');
  const phases = [];
  let inTable = false;
  let headerFound = false;

  for (const line of lines) {
    const trimmed = line.trim();

    // Detect phase table header: must have # and Phase columns
    if (!headerFound && /\|\s*#\s*\|.*Phase.*\|.*Beads ID/i.test(trimmed)) {
      headerFound = true;
      inTable = true;
      continue; // skip header row
    }

    // Skip separator row (|---|---|...)
    if (inTable && /^\|[-:\s|]+\|$/.test(trimmed)) {
      continue;
    }

    // End of table: non-pipe line after table started
    if (inTable && !trimmed.startsWith('|')) {
      break;
    }

    if (!inTable || !trimmed.startsWith('|')) continue;

    // Parse table row — split by | and trim each cell
    const cells = trimmed.split('|').map(c => c.trim()).filter((c, i, arr) => i > 0 && i < arr.length - 1);
    if (cells.length < 6) continue;

    const [num, titleRaw, beadsIdRaw, effort, status, dependsOnRaw] = cells;
    if (!num || !titleRaw) continue;

    // Strip markdown links from title: [Title](./phase-X.md) → Title
    const title = titleRaw.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();

    // Parse phase number (may be "0", "1", etc.)
    const phaseNum = num.trim();
    if (!/^\d+$/.test(phaseNum)) continue; // skip non-numeric rows

    // Beads ID: "—" or empty means not yet created
    const beadsId = (beadsIdRaw || '').replace(/^—$/, '').trim();

    // Parse depends-on: "Phase 1", "Phase 2, 3, 4", "—", "Phase 0, 1"
    const dependsOn = parseDependsOn(dependsOnRaw || '');

    phases.push({ number: phaseNum, title, beadsId, effort: effort.trim(), status: status.trim(), dependsOn });
  }

  return phases;
}

/**
 * Parses "Depends On" cell into phase number strings.
 * Input examples: "—", "Phase 1", "Phase 2, 3, 4", "Phase 1, Phase 2"
 */
function parseDependsOn(raw) {
  const cleaned = raw.replace(/—/g, '').trim();
  if (!cleaned) return [];

  // Extract all numbers mentioned (e.g., "Phase 1, 3" → ["1", "3"])
  const numbers = cleaned.match(/\d+/g);
  return numbers ? [...new Set(numbers)] : [];
}

// ─── Beads operations ──────────────────────────────────────────────────────

/** Runs bd CLI via execFileSync (args array) to avoid shell injection. */
function runBd(...args) {
  return execFileSync('bd', args, {
    encoding: 'utf8',
    timeout: 15000,
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
}

/**
 * Creates a Beads sub-task for the given phase.
 * Returns the new issue ID (e.g., "player-545.7").
 * C1 fix: uses execFileSync args array — title/description never interpolated into shell string.
 */
function createBeadsTask(phase, parentEpicId, planDir) {
  const phaseLabel = String(phase.number).padStart(2, '0');
  const title = `Phase ${phase.number}: ${phase.title}`;
  const description = `Plan: ${planDir}/phase-${phaseLabel}-*.md | Effort: ${phase.effort}`;

  if (DRY_RUN) {
    console.log(`  [dry-run] Would create: "${title}" --parent=${parentEpicId}`);
    return `dry-run-${phase.number}`;
  }

  // C1: args array — title and description passed as separate args, never shell-interpolated
  const output = runBd('create',
    '--title', title,
    '--type', 'task',
    '--priority', '2',
    '--parent', parentEpicId,
    '--description', description,
    '--json',
  );
  const data = JSON.parse(output);
  // H2: validate the returned ID before use in subsequent dep add commands
  const newId = data.id || data.issue_id;
  if (!newId || !VALID_ID_PATTERN.test(newId)) {
    throw new Error(`bd create returned unexpected or invalid ID: ${JSON.stringify(data)}`);
  }
  return newId;
}

/**
 * Adds a dependency: thisId depends on depId (depId blocks thisId).
 * H2 fix: IDs validated against VALID_ID_PATTERN before use.
 */
function addDependency(thisId, depId) {
  if (DRY_RUN) {
    console.log(`  [dry-run] Would dep: ${thisId} depends on ${depId}`);
    return;
  }
  // H2: ids already validated when stored in phaseIdMap, double-check here
  if (!VALID_ID_PATTERN.test(thisId) || !VALID_ID_PATTERN.test(depId)) {
    console.warn(`  ⚠️  dep add skipped — invalid ID format: ${thisId} or ${depId}`);
    return;
  }
  try {
    runBd('dep', 'add', thisId, depId);
  } catch (err) {
    console.warn(`  ⚠️  dep add ${thisId} → ${depId} failed: ${err.message}`);
  }
}

// ─── Main ──────────────────────────────────────────────────────────────────

function main() {
  const content = fs.readFileSync(planPath, 'utf8');
  const planDir = path.dirname(path.resolve(planPath));
  const phases = parsePhasesTable(content);

  if (phases.length === 0) {
    console.error('Error: No phases found in plan.md. Expected table with columns: # | Phase | Beads ID | ...');
    process.exit(1);
  }

  console.log(`Plan-to-Beads Bridge`);
  console.log(`====================`);
  console.log(`Plan: ${planPath}`);
  console.log(`Epic: ${epicId}`);
  if (DRY_RUN) console.log(`Mode: DRY RUN (no changes made)`);
  console.log(`Phases found: ${phases.length}`);
  console.log('');

  // Map phaseNumber → beadsId (for dependency resolution)
  const phaseIdMap = {};

  // First pass: populate existing IDs
  for (const phase of phases) {
    if (phase.beadsId) {
      phaseIdMap[phase.number] = phase.beadsId;
    }
  }

  // Second pass: create missing issues
  const results = [];
  for (const phase of phases) {
    if (phase.beadsId) {
      console.log(`  Phase ${phase.number}: already tracked as ${phase.beadsId} — skipping`);
      results.push({ phase, newId: phase.beadsId, created: false });
      continue;
    }

    process.stdout.write(`  Phase ${phase.number}: creating "${phase.title}"... `);
    try {
      const newId = createBeadsTask(phase, epicId, planDir);
      phaseIdMap[phase.number] = newId;
      console.log(newId);
      results.push({ phase, newId, created: true });
    } catch (err) {
      console.log(`FAILED: ${err.message}`);
      results.push({ phase, newId: null, created: false, error: err.message });
    }
  }

  // Third pass: mirror dependencies
  console.log('');
  console.log('Dependencies:');
  for (const { phase, newId, error } of results) {
    if (error || !newId || phase.dependsOn.length === 0) continue;

    for (const depPhaseNum of phase.dependsOn) {
      const depId = phaseIdMap[depPhaseNum];
      if (!depId) {
        console.warn(`  ⚠️  Phase ${phase.number}: dep on Phase ${depPhaseNum} has no Beads ID — skipping`);
        continue;
      }
      console.log(`  ${newId} depends on ${depId}`);
      addDependency(newId, depId);
    }
  }

  // Summary
  console.log('');
  console.log('Bridge complete:');
  for (const { phase, newId, created, error } of results) {
    const depStr = phase.dependsOn.length
      ? `deps: ${phase.dependsOn.map(n => phaseIdMap[n] || `Phase ${n}`).join(', ')}`
      : 'deps: none';
    if (error) {
      console.log(`  Phase ${phase.number} → ERROR: ${error}`);
    } else {
      console.log(`  Phase ${phase.number} → ${newId} (${created ? 'created' : 'skipped'}) ${depStr}`);
    }
  }

  // Fourth pass: write-back Beads IDs into plan.md table
  writeBackIds(content, results);
}

/**
 * Writes newly created Beads IDs back into the plan.md phase table.
 * Replaces the `—` placeholder in the Beads ID column with actual IDs.
 * Only modifies rows where a new ID was created this run.
 */
function writeBackIds(originalContent, results) {
  const created = results.filter(r => r.created && r.newId);
  if (created.length === 0 || DRY_RUN) {
    if (DRY_RUN && created.length > 0) {
      console.log(`\n  [dry-run] Would write-back ${created.length} Beads IDs to ${planPath}`);
    }
    return;
  }

  // Build a map: phaseNumber → newId for created phases
  const idMap = {};
  for (const { phase, newId } of created) {
    idMap[phase.number] = newId;
  }

  // Replace in each matching table row: | <num> | <title> | — | ... → | <num> | <title> | <newId> | ...
  let updated = originalContent;
  for (const [phaseNum, newId] of Object.entries(idMap)) {
    // Match: | <phaseNum> | <anything> | — | (the — in Beads ID column, 3rd cell)
    const rowRe = new RegExp(
      `(\\|\\s*${phaseNum}\\s*\\|[^|]*\\|)\\s*—\\s*(\\|)`,
    );
    updated = updated.replace(rowRe, `$1 ${newId} $2`);
  }

  if (updated === originalContent) {
    return; // nothing changed (table format didn't match)
  }

  try {
    fs.writeFileSync(planPath, updated, 'utf8');
    console.log(`\nWrite-back: ${created.length} Beads IDs written to ${planPath}`);
  } catch (err) {
    console.warn(`\n  ⚠️  Write-back failed: ${err.message}`);
  }
}

try {
  main();
} catch (err) {
  console.error(`Fatal error: ${err.message}`);
  process.exit(1);
}
