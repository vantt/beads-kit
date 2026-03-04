# Deployment Guide — beads_integration

**Version:** 1.0 | **Last Updated:** 2026-03-04

---

## Prerequisites

Before deploying `beads_integration`, ensure you have:

### System Requirements
- **Node.js:** ≥ 18.0.0
- **Bash:** Available in PATH (Windows: Git Bash or WSL)
- **bd CLI:** ≥ 0.57 (from beads-labs/bd)

### Project Requirements
- **ClaudeKit:** Project must have `.claude/` directory with `settings.json`
- **Beads:** Project must be initialized with `bd init` (has `.beads/` directory)
- **Git:** Repository initialized (implied by ClaudeKit projects)

### Verification Checklist
```bash
# Check Node.js version
node --version
# Expected: v18.0.0 or higher

# Check bd CLI
bd --version
# Expected: 0.57.0 or higher (if < 0.57, preflight will block)

# Check project is Beads-enabled
cd /path/to/target-project
ls -la .beads/
# Expected: convention.toml, .db, git history

# Check ClaudeKit directory exists
ls -la .claude/
# Expected: settings.json, hooks/, scripts/ (may be empty)
```

---

## Quick Start with npm CLI (Recommended)

If `beads_integration` is installed globally via npm:

```bash
# Install into a single project
beads-kit install --target /path/to/my-project

# Run preflight check (auto-fix issues)
beads-kit doctor --fix

# Done! Hooks are active.
```

**Advantages:**
- Simpler command syntax than Node.js
- Single global `beads-kit` command works in any project
- Auto-updated when npm package updates

**Install beads-kit globally first:**
```bash
npm install -g /path/to/beads_integration
```

---

## Installation Procedures

### Option A: Project Install with CLI (Recommended)

Install using `beads-kit` command (requires global npm install above).

#### Step 1: Install with CLI

```bash
beads-kit install --target /path/to/target-project --dry-run
# Review output; if correct:
beads-kit install --target /path/to/target-project
```

#### Step 2: Run Preflight

```bash
cd /path/to/target-project
beads-kit doctor --fix
```

#### Remaining Steps: See "Option B" below (same post-install steps)

---

### Option B: Project Install with Node (Fallback)

Installs hooks and scripts into one target project. Good for testing or isolated deployments.

#### Step 1: Obtain beads_integration

```bash
# Option 1: Clone from repository
git clone https://github.com/beads-labs/beads_integration /tmp/beads_integration
cd /tmp/beads_integration

# Option 2: Download release zip
unzip beads_integration-v1.0.zip
cd beads_integration
```

#### Step 2: Run Installation

```bash
# Dry-run first (recommended)
node install.cjs --target /path/to/target-project --dry-run

# Review output; if correct, run for real:
node install.cjs --target /path/to/target-project
```

**Expected output:**
```
✓ Detected project install mode
✓ Validated target directory: /path/to/target-project/.claude
✓ Copying hooks...
✓ Copying scripts...
✓ Merging settings.json...
✓ Installation complete!

Next steps:
1. Run preflight check:
   node /path/to/target-project/.claude/scripts/beads-integration-doctor.cjs --fix

2. After preflight succeeds, add sections to your project:
   - Copy docs/closure-protocol-claude-md.md → CLAUDE.md
   - Copy docs/closure-policy-agents-md.md → AGENTS.md

3. Create Beads tasks from your plan.md:
   node /path/to/target-project/.claude/scripts/plan-to-beads-bridge.cjs <plan.md> <epic-id>
```

#### Step 3: Run Preflight Check

```bash
cd /path/to/target-project
node .claude/scripts/beads-integration-doctor.cjs --fix
```

**Expected output (success):**
```
✓ bd CLI found: 0.57.1
✓ .beads/ directory exists
✓ awaiting_review status configured
✓ .claude/hooks/ directory ready
✓ .claude/scripts/ directory ready
✓ All checks passed!
```

**If errors occur:**
- Re-run with `--fix` flag (auto-corrects most issues)
- See "Troubleshooting" section below

#### Step 4: Add Documentation Sections

The installer references documentation sections that must be added to your project:

**Add to `CLAUDE.md` (or create if missing):**
```bash
# Copy closure protocol section
cat docs/closure-protocol-claude-md.md >> /path/to/target-project/CLAUDE.md
```

**Add to `AGENTS.md` (or create if missing):**
```bash
# Copy closure policy section
cat docs/closure-policy-agents-md.md >> /path/to/target-project/AGENTS.md
```

#### Step 5: Verify Installation

```bash
# Confirm hook paths are in settings
cat /path/to/target-project/.claude/settings.json | grep -A 5 "hooks"

# Should show relative paths:
# "PreToolUse": ["./hooks/beads-close-guard.cjs"]
# "PostToolUse": ["./hooks/beads-epic-rollup.cjs"]

# Run a test session
cd /path/to/target-project
claude code  # or your ClaudeKit launcher
# In agent session, try: bd close <test-task> (should block if high-risk)
```

---

### Option B: Global Install (All Projects)

Installs hooks and scripts into `~/.claude/` where they apply to **every** Claude Code session on this machine.

#### Step 1: Obtain beads_integration

```bash
# Clone or download (same as Option A)
git clone https://github.com/beads-labs/beads_integration /tmp/beads_integration
cd /tmp/beads_integration
```

#### Step 2: Run Global Installation

```bash
# Dry-run (strongly recommended for global)
node install.cjs --global --dry-run

# Review output; if correct:
node install.cjs --global
```

**Expected output:**
```
✓ Detected global install mode
✓ Installing to ~/.claude/
✓ Copying hooks...
✓ Copying scripts...
✓ Merging settings.json...
✓ Installation complete!

⚠️ Global installation affects ALL Claude Code sessions on this machine.

Next steps:
1. Global preflight is per-project. In each project using Beads:
   node ~/.claude/scripts/beads-integration-doctor.cjs --fix

2. Add documentation sections to each project's CLAUDE.md and AGENTS.md
```

#### Step 3: Per-Project Setup

For each project using Beads:

```bash
cd /path/to/project-1
node ~/.claude/scripts/beads-integration-doctor.cjs --fix

# Add CLAUDE.md + AGENTS.md sections (same as project install)
```

#### Step 4: Verify Global Install

```bash
# Check settings.json has absolute paths
cat ~/.claude/settings.json | grep -A 5 "hooks"

# Should show absolute paths:
# "PreToolUse": ["/home/user/.claude/hooks/beads-close-guard.cjs"]

# Start any new Claude Code session; hooks should be active
claude code
```

---

## Configuration: Custom Status Setup

The `awaiting_review` custom status must be configured once per Beads project:

### Automatic (Recommended)

Preflight checker auto-configures with `--fix`:

```bash
node .claude/scripts/beads-integration-doctor.cjs --fix
```

### Manual

If auto-fix doesn't work:

```bash
cd /path/to/project
bd convention set custom-status awaiting_review "Awaiting Human Review"

# Verify it's configured
bd convention list | grep awaiting_review
```

---

## Post-Installation: Plan-to-Beads Bridge (Dual Mode)

After creating a plan with `/plan`, sync it to Beads using one of two modes:

### Option 1: Auto-Trigger (Zero-Friction)

Edit your plan.md and add to YAML frontmatter **Mode A or B:**

**Mode A — Single Task (new):**
```yaml
---
beads_task: bug-123
---
```
Links plan to one existing Beads issue; updates issue description with plan path.

**Mode B — Multi-Phase (existing):**
```yaml
---
beads_epic: epic-123
---
```
Creates sub-tasks from plan.md phase table; links all to epic parent.

Save the file. The `beads-plan-bridge-trigger` PostToolUse Write hook will auto-fire.

**Advantages:** No manual command needed; happens on save; auto-detects mode from frontmatter.

### Option 2: Manual CLI Command (Mode B only)

For multi-phase plans using Mode B (beads_epic):

```bash
beads-kit bridge plans/260304-1601-feature/plan.md epic-123
```

**Arguments:**
1. `plans/260304-1601-feature/plan.md` — Path to your plan file
2. `epic-123` — Beads epic ID (parent for all phase tasks)

**Optional flags:**
- `--dry-run` — Show what would be created without modifying Beads

**Note:** Mode A (beads_task) is single-issue linking; no sub-tasks to create, so no manual bridge needed.

### Option 3: Node.js Command (Fallback)

```bash
node .claude/scripts/plan-to-beads-bridge.cjs plans/260304-1601-feature/plan.md epic-123
```

### Example: Mode A (Single Task)

```yaml
# Edit plan.md frontmatter:
---
title: "Fix login crash"
beads_task: bug-456
---

# Save file
# Output (auto-trigger):
# ✓ Updated bug-456 description with plan path: plans/260304-1700-login-fix/plan.md
```

### Example: Mode B (Multi-Phase, Dry-Run First)

```bash
# See what will be created
beads-kit bridge plans/260304-1601-feature/plan.md epic-123 --dry-run

# Output:
# Would create 5 tasks:
# - beads-xxx1 (phase-01-setup)
# - beads-xxx2 (phase-02-database)
# - ...

# Then actually create
beads-kit bridge plans/260304-1601-feature/plan.md epic-123

# Output:
# Created 5 tasks; linked to epic-123
```

### Idempotency

**Mode A:** Safe to re-save plan.md; description updated each time (non-destructive).

**Mode B:** Safe to re-run on same plan.md:

```bash
# First run: creates 5 tasks
beads-kit bridge plan.md epic-123
# Output: Created 5 tasks

# Second run: skips existing tasks
beads-kit bridge plan.md epic-123
# Output: All 5 tasks already present; no changes
```

---

## Troubleshooting

### Issue: "bd: command not found"

**Cause:** bd CLI not in PATH

**Solution:**
```bash
# Install bd from https://github.com/beads-labs/bd
# Then verify it's in PATH:
which bd
bd --version
```

**Verify in preflight:**
```bash
node .claude/scripts/beads-integration-doctor.cjs
# If blocked by version: upgrade bd
# If "command not found": add bd to PATH
```

### Issue: ".beads directory not found"

**Cause:** Project not initialized with `bd init`

**Solution:**
```bash
cd /path/to/project
bd init
# This creates .beads/ directory with Dolt database

# Verify:
ls -la .beads/
```

### Issue: "awaiting_review status not configured"

**Cause:** Custom status not added to Beads convention

**Solution (automatic):**
```bash
node .claude/scripts/beads-integration-doctor.cjs --fix
```

**Solution (manual):**
```bash
cd /path/to/project
bd convention set custom-status awaiting_review "Awaiting Human Review"

# Verify:
bd convention list | grep awaiting_review
```

### Issue: Hook not executing (closure not being blocked)

**Cause:** Hook path not in `.claude/settings.json` or path is wrong

**Solution:**
```bash
# Check settings.json has correct paths
cat .claude/settings.json | grep -A 10 "hooks"

# If missing or wrong, reinstall:
cd /path/to/beads_integration
node install.cjs --target /path/to/project --force

# Or manually merge settings.json if it contains custom hooks
```

### Issue: "Permission denied" when running installer

**Cause:** File permissions or directory not writable

**Solution:**
```bash
# Check permissions
ls -la /path/to/project/.claude/
# Should have write permission for your user

# Fix permissions:
chmod -R u+w /path/to/project/.claude/

# Re-run installer:
node install.cjs --target /path/to/project
```

### Issue: Plan-to-Beads bridge fails with "Invalid plan.md format"

**Cause:** Plan.md doesn't have expected markdown table format

**Solution:**
```bash
# Verify plan.md has this table structure:
# | Phase | Status | ID | Description |
# |-------|--------|----|----|
# | phase-01-setup | pending | — | ... |

# If table is malformed, reformat and retry:
node .claude/scripts/plan-to-beads-bridge.cjs plan.md epic-123 --dry-run
# Should show which rows are being parsed
```

### Issue: "bd version 0.47.1 is below minimum 0.57"

**Cause:** bd CLI is outdated

**Solution:**
```bash
# Upgrade bd to latest version
# Visit: https://github.com/beads-labs/bd/releases
# Download and install ≥ 0.57

# Verify upgrade:
bd --version
# Should show 0.57.0 or higher
```

### Issue: Multiple hooks in settings.json

**Cause:** You have other hooks already configured

**Solution:**
```bash
# install.cjs merges hooks; should preserve existing ones
# Check that both old and new hooks are present:
cat .claude/settings.json | jq '.hooks.PreToolUse'
# Should show: ["./hooks/your-hook.cjs", "./hooks/beads-close-guard.cjs", ...]

# If merge failed, manually add:
{
  "hooks": {
    "PreToolUse": [
      "./hooks/beads-close-guard.cjs",
      "./hooks/any-other-hook.cjs"
    ],
    "PostToolUse": ["./hooks/beads-epic-rollup.cjs"]
  }
}
```

---

## Uninstallation

### Project Install

```bash
# Remove hook entries from .claude/settings.json
# (Delete beads-close-guard.cjs and beads-epic-rollup.cjs from arrays)

# Delete hook and script files:
rm .claude/hooks/beads-close-guard.cjs
rm .claude/hooks/beads-epic-rollup.cjs
rm .claude/scripts/beads-integration-doctor.cjs
rm .claude/scripts/plan-to-beads-bridge.cjs

# Remove CLAUDE.md + AGENTS.md sections (manually delete or restore backup)
```

### Global Install

```bash
# Remove hook entries from ~/.claude/settings.json
# Delete hook files:
rm ~/.claude/hooks/beads-close-guard.cjs
rm ~/.claude/hooks/beads-epic-rollup.cjs
rm ~/.claude/scripts/beads-integration-doctor.cjs
rm ~/.claude/scripts/plan-to-beads-bridge.cjs
```

---

## Validation Checklist

After installation, verify with this checklist:

- [ ] `node --version` shows ≥ 18.0.0
- [ ] `bd --version` shows ≥ 0.57.0
- [ ] `.beads/` directory exists in project
- [ ] `.claude/settings.json` exists with hook paths
- [ ] Preflight check passes: `node .claude/scripts/beads-integration-doctor.cjs`
- [ ] CLAUDE.md includes closure protocol section
- [ ] AGENTS.md includes closure policy section
- [ ] Plan-to-Beads bridge runs without errors: `node .claude/scripts/plan-to-beads-bridge.cjs plan.md epic-123 --dry-run`
- [ ] Test hook: `bd close <test-task>` shows block message for high-risk issue
- [ ] No hook execution errors in first Claude Code session

---

## Advanced: Custom Hook Configuration

If you have existing hooks, you can manually configure the merger:

### Hook Ordering

Hooks execute in order. Beads close guard should execute **early** (before other hooks):

```json
{
  "hooks": {
    "PreToolUse": [
      "./hooks/beads-close-guard.cjs",
      "./hooks/your-other-hook.cjs"
    ],
    "PostToolUse": [
      "./hooks/beads-epic-rollup.cjs",
      "./hooks/your-telemetry-hook.cjs"
    ]
  }
}
```

### Disabling Hooks Temporarily

Comment out hook paths (don't remove) for temporary disable:

```json
{
  "hooks": {
    "PreToolUse": [
      // "./hooks/beads-close-guard.cjs",  // Temporarily disabled
      "./hooks/your-hook.cjs"
    ]
  }
}
```

---

## Monitoring & Maintenance

### Regular Checks

```bash
# Weekly: Verify hook is still active
bd close <test-task> --dry-run
# Should show block message or allow message

# Monthly: Re-run preflight
node .claude/scripts/beads-integration-doctor.cjs
# Should pass all checks

# On bd upgrade: Verify still compatible
bd --version  # Should be ≥ 0.57
```

### Logs

Hooks log to stderr; capture with:

```bash
# In a Claude Code session:
bd close epic-123 2>&1  # Capture both stdout and stderr
```

Scripts log to stdout and stderr:

```bash
# Capture plan bridge output:
node .claude/scripts/plan-to-beads-bridge.cjs plan.md epic-123 2>&1 | tee bridge.log
```

---

## Support & Documentation

- **Project README:** `README.md`
- **System Architecture:** `docs/system-architecture.md`
- **Code Standards:** `docs/code-standards.md`
- **User Guide:** `docs/user-guide.md`
- **Closure Policies:** `docs/beads-closure-patterns.md`
- **Issue Tracker:** See `docs/beads-claudekit-integration-guide.md` for unresolved questions

