#!/usr/bin/env node
/**
 * Beads ↔ ClaudeKit Integration — Installer
 *
 * Deploys integration scripts and hooks into any target project.
 * Run from the beads_integration repo root.
 *
 * Usage:
 *   node install.cjs --target <project-path> [--dry-run] [--force]
 *   node install.cjs --global [--dry-run] [--force]
 *
 * Install modes:
 *   --target <path>  Project install — copies to <project>/.claude/, uses relative hook paths.
 *                    Hook commands: "node .claude/hooks/beads-close-guard.cjs"
 *                    Settings file: <project>/.claude/settings.json
 *
 *   --global         Global install — copies to ~/.claude/, uses absolute hook paths.
 *                    Hook commands: "node /abs/path/to/.claude/hooks/beads-close-guard.cjs"
 *                    Settings file: ~/.claude/settings.json (applies to ALL Claude sessions)
 *
 * Both modes install:
 *   <dest>/.claude/scripts/beads-integration-doctor.cjs — preflight checker
 *   <dest>/.claude/scripts/plan-to-beads-bridge.cjs     — plan → beads sync
 *   <dest>/.claude/hooks/beads-close-guard.cjs              — PreToolUse hook
 *   <dest>/.claude/hooks/beads-epic-rollup.cjs            — PostToolUse Bash hook
 *   <dest>/.claude/hooks/beads-plan-bridge-trigger.cjs    — PostToolUse Write hook
 *   <dest>/.claude/settings.json                          — hook config (merged)
 *
 * Options:
 *   --target <path>  Target project root (mutually exclusive with --global)
 *   --global         Install to ~/.claude/ with absolute hook paths
 *   --dry-run        Show what would be installed without making changes
 *   --force          Overwrite existing files (default: skip if unchanged)
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

// ─── CLI args ───────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const FORCE = args.includes('--force');
const GLOBAL = args.includes('--global');
const targetIdx = args.indexOf('--target');
const targetArg = targetIdx !== -1 ? args[targetIdx + 1] : null;

if (!targetArg && !GLOBAL) {
  console.error('Error: --target <project-path> or --global is required');
  console.error('Usage:');
  console.error('  node install.cjs --target <project-path> [--dry-run] [--force]');
  console.error('  node install.cjs --global [--dry-run] [--force]');
  process.exit(1);
}

if (targetArg && GLOBAL) {
  console.error('Error: --target and --global are mutually exclusive');
  process.exit(1);
}

// Determine install root and hook path style
// - Project: TARGET = project root, hooks dir = TARGET/.claude/hooks/
// - Global:  TARGET = ~/.claude, hooks dir = TARGET/hooks/
const TARGET = GLOBAL
  ? path.join(os.homedir(), '.claude')
  : path.resolve(targetArg);

// Absolute path to where hooks will reside (used in global settings.json)
const HOOKS_INSTALL_DIR = GLOBAL
  ? path.join(TARGET, 'hooks')
  : path.join(TARGET, '.claude', 'hooks');

// Sub-directory under TARGET where .claude/ lives
// - Project: .claude/ is inside TARGET
// - Global:  TARGET IS ~/.claude already (no .claude sub-dir)
const CLAUDE_DIR = GLOBAL ? TARGET : path.join(TARGET, '.claude');

const SRC = path.join(__dirname, 'src');

if (!GLOBAL && !fs.existsSync(TARGET)) {
  console.error(`Error: target directory not found: ${TARGET}`);
  process.exit(1);
}

if (!fs.existsSync(SRC)) {
  console.error(`Error: src/ directory not found in ${__dirname}. Run from beads_integration repo root.`);
  process.exit(1);
}

// ─── Install helpers ────────────────────────────────────────────────────────

let installed = 0;
let skipped = 0;

function ensureDir(dir) {
  if (DRY_RUN) {
    console.log(`  [dry-run] mkdir -p ${dir}`);
    return;
  }
  fs.mkdirSync(dir, { recursive: true });
}

function copyFile(src, dest) {
  const srcContent = fs.readFileSync(src, 'utf8');
  const exists = fs.existsSync(dest);
  const label = GLOBAL ? path.relative(TARGET, dest) : path.relative(TARGET, dest);

  if (exists && !FORCE) {
    const destContent = fs.readFileSync(dest, 'utf8');
    if (destContent === srcContent) {
      console.log(`  ✓ ${label} (unchanged)`);
      skipped++;
      return;
    }
    console.log(`  ↺ ${label} (updated)`);
  } else if (exists && FORCE) {
    console.log(`  ↺ ${label} (force overwrite)`);
  } else {
    console.log(`  + ${label} (new)`);
  }

  if (!DRY_RUN) {
    fs.writeFileSync(dest, srcContent, 'utf8');
  }
  installed++;
}

/**
 * Merges hook config into target settings.json.
 * Preserves existing hooks — adds Beads hooks if not already present.
 *
 * Project mode: relative paths ("node .claude/hooks/...")
 * Global mode:  absolute paths ("node /abs/path/hooks/...")
 */
function mergeSettings(dest) {
  // Hook command paths differ by install mode
  const closeGuardCmd = GLOBAL
    ? `node "${path.join(HOOKS_INSTALL_DIR, 'beads-close-guard.cjs').replace(/\\/g, '/')}"`
    : 'node .claude/hooks/beads-close-guard.cjs';
  const epicRollupCmd = GLOBAL
    ? `node "${path.join(HOOKS_INSTALL_DIR, 'beads-epic-rollup.cjs').replace(/\\/g, '/')}"`
    : 'node .claude/hooks/beads-epic-rollup.cjs';
  const planBridgeCmd = GLOBAL
    ? `node "${path.join(HOOKS_INSTALL_DIR, 'beads-plan-bridge-trigger.cjs').replace(/\\/g, '/')}"`
    : 'node .claude/hooks/beads-plan-bridge-trigger.cjs';

  const beadsHooks = {
    PreToolUse: [
      {
        matcher: 'Bash',
        hooks: [{ type: 'command', command: closeGuardCmd }],
      },
    ],
    PostToolUse: [
      {
        matcher: 'Bash',
        hooks: [{ type: 'command', command: epicRollupCmd }],
      },
      {
        matcher: 'Write',
        hooks: [{ type: 'command', command: planBridgeCmd }],
      },
    ],
  };

  let existing = { hooks: {} };
  if (fs.existsSync(dest)) {
    try {
      existing = JSON.parse(fs.readFileSync(dest, 'utf8'));
      existing.hooks = existing.hooks || {};
    } catch {
      console.warn(`  ⚠️  Could not parse existing ${path.relative(TARGET, dest)} — will overwrite`);
      existing = { hooks: {} };
    }
  }

  // Merge: add Beads hook entries if not already registered
  let changed = false;
  for (const [event, entries] of Object.entries(beadsHooks)) {
    existing.hooks[event] = existing.hooks[event] || [];
    for (const entry of entries) {
      const alreadyRegistered = existing.hooks[event].some(h =>
        h.hooks?.some(hk => hk.command === entry.hooks[0].command)
      );
      if (!alreadyRegistered) {
        existing.hooks[event].push(entry);
        changed = true;
      }
    }
  }

  const destContent = JSON.stringify(existing, null, 2) + '\n';
  if (!changed && fs.existsSync(dest)) {
    console.log(`  ✓ ${path.relative(TARGET, dest)} (hooks already registered)`);
    skipped++;
    return;
  }

  console.log(`  ${fs.existsSync(dest) ? '↺' : '+'} ${path.relative(TARGET, dest)} (${changed ? 'hooks merged' : 'created'})`);
  if (!DRY_RUN) {
    fs.writeFileSync(dest, destContent, 'utf8');
  }
  installed++;
}

// ─── Markdown patching (CLAUDE.md / AGENTS.md) ─────────────────────────────

const MARKER_START = (id) => `<!-- beads-integration:${id}:start -->`;
const MARKER_END = (id) => `<!-- beads-integration:${id}:end -->`;

/**
 * Patches a markdown file by injecting template content between marker comments.
 * Idempotent: replaces existing block if markers found, appends if not.
 * Skips if content is already identical.
 *
 * @param {string} mdPath - Absolute path to CLAUDE.md or AGENTS.md
 * @param {string} templatePath - Absolute path to template file in docs/
 * @param {string} markerId - Unique marker ID (e.g., 'closure-protocol')
 */
function patchMarkdownFile(mdPath, templatePath, markerId) {
  const label = GLOBAL ? path.relative(TARGET, mdPath) : path.relative(TARGET, mdPath);

  // Read template — strip the copy-paste instruction header (first 5 lines)
  let template;
  try {
    const raw = fs.readFileSync(templatePath, 'utf8');
    // Remove lines before the first "---" separator (the instruction header)
    const firstSep = raw.indexOf('\n---\n');
    template = firstSep !== -1 ? raw.slice(firstSep + 5).trim() : raw.trim();
  } catch (err) {
    console.warn(`  ⚠️  Template not found: ${templatePath} — skipping`);
    return;
  }

  const block = `${MARKER_START(markerId)}\n${template}\n${MARKER_END(markerId)}`;

  // Read existing file (or empty if new)
  let existing = '';
  if (fs.existsSync(mdPath)) {
    existing = fs.readFileSync(mdPath, 'utf8');
  }

  // Check if markers already exist → replace block
  const markerRe = new RegExp(
    `${MARKER_START(markerId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${MARKER_END(markerId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
  );

  let updated;
  if (markerRe.test(existing)) {
    const oldBlock = existing.match(markerRe)[0];
    if (oldBlock === block) {
      console.log(`  ✓ ${label} (unchanged)`);
      skipped++;
      return;
    }
    updated = existing.replace(markerRe, block);
    console.log(`  ↺ ${label} (updated)`);
  } else {
    // Append with separator
    updated = existing ? `${existing.trimEnd()}\n\n${block}\n` : `${block}\n`;
    console.log(`  + ${label} (section injected)`);
  }

  if (!DRY_RUN) {
    fs.writeFileSync(mdPath, updated, 'utf8');
  }
  installed++;
}

// ─── Main ───────────────────────────────────────────────────────────────────

console.log('Beads ↔ ClaudeKit Integration — Installer');
console.log('==========================================');
console.log(`Mode:   ${GLOBAL ? 'GLOBAL (~/.claude/)' : 'PROJECT'}`);
console.log(`Target: ${GLOBAL ? TARGET : TARGET}`);
if (DRY_RUN) console.log('Dry-run: no changes will be made');
console.log('');

// Create install dirs (global: TARGET/scripts, TARGET/hooks; project: TARGET/.claude/*)
ensureDir(path.join(CLAUDE_DIR, 'scripts'));
ensureDir(path.join(CLAUDE_DIR, 'hooks'));

// Install scripts
console.log('Scripts:');
for (const file of fs.readdirSync(path.join(SRC, 'scripts'))) {
  copyFile(
    path.join(SRC, 'scripts', file),
    path.join(CLAUDE_DIR, 'scripts', file),
  );
}

// Install hooks
console.log('Hooks:');
for (const file of fs.readdirSync(path.join(SRC, 'hooks'))) {
  copyFile(
    path.join(SRC, 'hooks', file),
    path.join(CLAUDE_DIR, 'hooks', file),
  );
}

// Merge settings.json
console.log('Settings:');
mergeSettings(path.join(CLAUDE_DIR, 'settings.json'));

// Patch CLAUDE.md and AGENTS.md (project mode only — global doesn't have project-level md files)
if (!GLOBAL) {
  console.log('Markdown:');
  patchMarkdownFile(
    path.join(TARGET, 'CLAUDE.md'),
    path.join(__dirname, 'docs', 'closure-protocol-claude-md.md'),
    'closure-protocol',
  );
  patchMarkdownFile(
    path.join(TARGET, 'AGENTS.md'),
    path.join(__dirname, 'docs', 'closure-policy-agents-md.md'),
    'closure-policy',
  );
}

// Summary
console.log('');
console.log(`────────────────────────────`);
console.log(`Installed: ${installed} | Skipped (unchanged): ${skipped}`);

// Post-install instructions
const preflightPath = GLOBAL
  ? `node "${path.join(CLAUDE_DIR, 'scripts', 'beads-integration-doctor.cjs').replace(/\\/g, '/')}"`
  : 'node .claude/scripts/beads-integration-doctor.cjs';

const setupAlt = `beads-kit doctor --fix`;
console.log(`
Next steps:
  1. Run preflight check${GLOBAL ? ' (from any project with bd init)' : ' in target project'}:
       ${preflightPath} --fix
       (or: ${setupAlt})
${GLOBAL ? `
  2. Manually add Beads sections to each project's CLAUDE.md and AGENTS.md:
       See: ${path.join(__dirname, 'docs', 'closure-protocol-claude-md.md')}
       See: ${path.join(__dirname, 'docs', 'closure-policy-agents-md.md')}` : ''}
`);
