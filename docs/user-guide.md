# User Guide — beads_integration

**Version:** 1.0 | **Last Updated:** 2026-03-04

---

## Quick Start: Your First Day

### Morning: Install the Integration

Install as npm CLI (recommended):

```bash
# 1. Install globally from beads_integration folder
npm install -g /path/to/beads_integration
# Now you have `beads-kit` command available

# 2. Install into your project
beads-kit install --target /path/to/my-project

# 3. Run preflight (auto-fixes most issues)
beads-kit doctor --fix

# 4. Done! Hooks are now active
```

Or using Node directly (fallback):

```bash
# 1. Install into your project
node install.cjs --target /path/to/my-project

# 2. Run preflight
node /path/to/my-project/.claude/scripts/beads-integration-doctor.cjs --fix
```

### Afternoon: Create Your First Plan

```bash
# 1. Start a Claude Code session
cd /path/to/my-project
claude code

# 2. In the agent session, use /plan to create a plan
/plan Implement user authentication

# 3. Wait for /plan to create plans/260304-1601-auth/plan.md

# 4a. Auto-trigger (recommended): Add beads_epic to plan.md frontmatter
#     Edit plans/260304-1601-auth/plan.md top to include:
#     ---
#     beads_epic: epic-123
#     ---
#     Save the file; hook auto-triggers bridge!

# 4b. Manual trigger (fallback):
beads-kit bridge plans/260304-1601-auth/plan.md epic-123
# Or using Node:
# node .claude/scripts/plan-to-beads-bridge.cjs plans/260304-1601-auth/plan.md epic-123

# 5. Verify in Beads:
bd show epic-123
# Should show 5 child tasks (one per phase)
```

### Evening: Watch Closure Guard in Action

```bash
# In the same Claude Code session, try closing something:

# ✓ Allowed: This should close without issue
bd close beads-task-456 --type=task --priority=P3

# ❌ Blocked: You'll see this message:
bd close epic-123

# Output:
# ❌ Cannot close epic-123 directly.
# Issue is of type 'epic' (high impact).
# Use instead: bd update epic-123 --status=awaiting_review
# After human verification, human can close: bd close epic-123 --force
```

---

## Using the beads-kit CLI

After installing `beads_integration` with `npm install -g`, you have the `beads-kit` command available globally.

### Command Reference

```bash
# Install integration into a project
beads-kit install --target /path/to/project [--dry-run] [--force]

# Run global installation (all Claude Code sessions)
beads-kit install --global [--dry-run] [--force]

# Setup: Run preflight check and auto-fix
beads-kit doctor [--fix]

# Bridge: Sync plan.md to Beads (manual trigger)
beads-kit bridge <plan.md> <epic-id> [--dry-run]
```

### Examples

```bash
# Install into single project
beads-kit install --target ~/my-project

# Verify setup is correct
beads-kit doctor
# If issues found, auto-fix them:
beads-kit doctor --fix

# Sync a plan to Beads (see what would be created first)
beads-kit bridge plans/260304-1601-auth/plan.md epic-123 --dry-run
# Then actually create the tasks:
beads-kit bridge plans/260304-1601-auth/plan.md epic-123
```

**Note:** All `beads-kit` commands are equivalent to running the Node.js scripts directly; the CLI is just a convenience wrapper.

---

## How Closure Guard Works

### The Problem It Solves

Without closure guard, agents can call `bd close` on any issue, including:
- Epics (affects entire project)
- Features (affects feature teams)
- Critical bugs (affects production)

Result: Issues get closed without human review.

### The Solution: Closure Matrix

Closure guard checks **type + priority** before allowing closure:

| Issue Type | P0 | P1 | P2 | P3 | P4 | Rule |
|------------|----|----|----|----|----|----|
| epic | ❌ | ❌ | ❌ | ❌ | ❌ | Always blocked |
| feature | ❌ | ❌ | ❌ | ❌ | ❌ | Always blocked |
| molecule | ❌ | ❌ | ❌ | ❌ | ❌ | Always blocked |
| bug | ❌ | ❌ | ❌ | ❌ | ❌ | Always blocked |
| merge-request | ❌ | ❌ | ❌ | ❌ | ❌ | Always blocked |
| task | ❌ | ❌ | ❌ | ✅ | ✅ | Blocked if P0-P2 |
| chore | ✅ | ✅ | ✅ | ✅ | ✅ | Always allowed |
| gate | ✅ | ✅ | ✅ | ✅ | ✅ | Always allowed |
| event | ✅ | ✅ | ✅ | ✅ | ✅ | Always allowed |

**Legend:**
- ❌ = BLOCKED (use `bd update --status=awaiting_review` instead)
- ✅ = ALLOWED (safe to close directly)

### What Gets Blocked?

When you try to close a **blocked** issue:

```bash
bd close epic-123
```

Hook intercepts and shows:

```
❌ Cannot close epic-123 directly.
Issue is of type 'epic' (high impact).
Use instead: bd update epic-123 --status=awaiting_review
After human verification, human can close: bd close epic-123 --force
```

**Result:** Command does NOT execute. Epic stays open.

### What Gets Allowed?

When you try to close an **allowed** issue:

```bash
bd close task-789  # task with priority P3
```

Hook checks closure matrix:
- Type: task
- Priority: P3
- Matrix says: ✅ ALLOWED

**Result:** Command executes normally. Task closes.

### Override: --force Flag

If you have human approval to close a high-risk issue:

```bash
bd close epic-123 --force
```

Hook checks for `--force` flag → ALLOW (bypass matrix)

**Result:** Command executes. Epic closes.

---

## How Plan-to-Beads Bridge Works

### The Problem It Solves

ClaudeKit plans live in plan.md (session-local), but Beads issues live in `.beads/` database (persistent). They're disconnected.

Result: Plan phases aren't tracked in Beads; no cross-session visibility.

### The Solution: Dual-Mode Bridge

Two modes supported based on frontmatter:

**Mode A — Single Task Linking:**

Link one plan to one existing Beads issue:

```
plan.md frontmatter:
┌──────────────────────────────────────┐
│ ---                                   │
│ beads_task: bug-123                  │
│ ---                                   │
└──────────────────────────────────────┘
         ↓ (bridge hook)
        ↓
Beads bug-123 updated:
┌──────────────────────────────────────┐
│ Description: "Plan: plans/.../plan.md" │
│ (Link added to description)            │
└──────────────────────────────────────┘
```

**Mode B — Multi-Phase Epic Sync:**

Bridge script reads plan.md phase table and creates corresponding Beads tasks:

```
plan.md (session):
┌──────────────────────────────────────┐
│ Phase | Status | ID | Description    │
│ phase-01-setup | pending | — | ...   │
│ phase-02-database | pending | — | ..│
└──────────────────────────────────────┘
         ↓ (bridge script)
        ↓
Beads (persistent):
┌──────────────────────────────────────┐
│ epic-123                             │
│ ├── beads-task-001 (phase-01)       │
│ ├── beads-task-002 (phase-02)       │
│ └── ...                              │
└──────────────────────────────────────┘
         ↓ (updates plan.md)
plan.md (session):
┌──────────────────────────────────────┐
│ Phase | Status | ID | Description    │
│ phase-01-setup | pending | beads-task-001 | ... │
│ phase-02-database | pending | beads-task-002 | ..│
└──────────────────────────────────────┘
```

### How to Use It

#### Option A: Link to Single Task (beads_task mode)

For simple plans tied to one existing issue:

```bash
# 1. Edit plan.md frontmatter
---
title: "Fix login crash"
beads_task: bug-123
---

# 2. Save file; hook auto-triggers
# Output:
# ✓ Updated bug-123 description with plan path

# 3. In Beads, navigate from issue to plan via description link
```

#### Option B: Create Sub-Tasks (beads_epic mode)

For complex multi-phase plans:

```bash
# 1. Find your epic ID
bd show --type=epic | grep -i "my project"
# Output: epic-123 [open] My Project Epic

# 2a. Edit plan.md frontmatter OR run bridge with CLI
# Option A (auto-trigger):
---
title: "Implement feature"
beads_epic: epic-123
---
# Save file; hook auto-triggers

# Option B (manual):
beads-kit bridge plans/260304-1601-feature/plan.md epic-123

# Output:
# Phase: phase-01-setup
# ✓ Created beads-task-001
# ✓ Linked to epic-123
#
# Phase: phase-02-database
# ✓ Created beads-task-002
# ✓ Linked to epic-123
# ...
# Summary: Created 5 tasks; linked all to epic-123
```

### Idempotency: Safe to Re-Run

First run (no tasks exist):
```bash
beads-kit bridge plan.md epic-123
# Output: Created 5 tasks
```

Second run (tasks already exist):
```bash
beads-kit bridge plan.md epic-123
# Output: All 5 tasks already present; no changes
```

Safe to run anytime — never creates duplicates.

---

## Automatic Beads Issue Linking

### Overview

Add either `beads_task: <id>` or `beads_epic: <id>` to your plan.md YAML frontmatter. Bridge runs automatically — no manual invocation needed.

### Example Frontmatter

**Mode A (single task):**
```yaml
---
title: "Fix login crash"
beads_task: bug-456
status: pending
---
```

**Mode B (multi-phase):**
```yaml
---
title: "Implement user auth"
beads_epic: player-545
status: pending
priority: P2
---
```

When ClaudeKit writes `plan.md`, the `beads-plan-bridge-trigger` PostToolUse hook fires automatically:

1. Detects file path matches `plans/*/plan.md`
2. Reads file from disk, parses `beads_task:` or `beads_epic:` from frontmatter
3. Validates ID format (`/^[\w.-]+$/`)
4. **If beads_task:** Updates task description with plan path
5. **If beads_epic:** Runs `plan-to-beads-bridge.cjs` to create sub-tasks from phase table
6. Prints result to agent stdout

### Fallback: Neither Field Present

If neither `beads_task:` nor `beads_epic:` is present, hook prints a suggestion:

```
[beads-plan-bridge] No beads_task or beads_epic found in frontmatter.
  For single task linking, add:
    beads_task: <task-id>
  For multi-phase sync, add:
    beads_epic: <epic-id>
  Or run manually:
    node .claude/scripts/plan-to-beads-bridge.cjs "plans/.../plan.md" <epic-id>
```

### Idempotency

Bridge is idempotent for Mode B — safe to re-write `plan.md` (hook re-fires but skips phases that already have Beads IDs).

Mode A (beads_task) always updates description on re-trigger (safe, non-destructive).

---

## How Epic Rollup Suggestion Works

### The Problem It Solves

After all phase tasks are complete, you need to manually check if the parent epic should be closed.

Result: Forgotten parent issues; unclear when epic is done.

### The Solution: Auto-Suggestion

After each `bd close` on a sub-task, hook checks:

1. Does this sub-task have a parent epic?
2. Are ALL siblings now closed?
3. If yes: suggest human review of parent epic

### Example Workflow

You're running `/cook` (implementation phase):

```bash
# Agent closes phase-01 task:
bd close beads-task-001

# Hook triggers PostToolUse
# Checks: Does beads-task-001 have parent? Yes, epic-123
# Checks: Are all children of epic-123 closed? No, still 2 open
# Result: Silent (no suggestion)

# Agent closes phase-02 task:
bd close beads-task-002

# Result: Silent (still 1 task open)

# Agent closes final phase-05 task:
bd close beads-task-005

# Hook checks: All children closed? YES!
# Result: Suggestion appears:

# 💡 All children of epic-123 are now closed!
# Consider reviewing the epic and closing it:
#    bd update epic-123 --status=awaiting_review
```

Human then reviews epic and closes with:
```bash
bd close epic-123
# (or manually)
bd update epic-123 --status=awaiting_review
```

---

## The awaiting_review Status

### What It Means

`awaiting_review` is a custom Beads status indicating:

> "Work is done, waiting for human to verify before closing."

### When It's Used

1. **Agent finishes work** → Sets issue to `awaiting_review`
   ```bash
   bd update epic-123 --status=awaiting_review
   ```

2. **Human reviews** → Either closes or reopens
   ```bash
   # Approved:
   bd close epic-123

   # Rejected (reopen for more work):
   bd reopen epic-123
   ```

### Status Workflow

```
open ←────┐
│         │
├→ in_progress (agent working)
│         │
├→ awaiting_review (agent done, human reviews)
│         │
├→ closed (human approved)
│
└→ reopened (human rejected)
```

---

## Common Workflows

### Workflow 1: Single-Issue Planning (Quick Fix)

```bash
# 1. Human creates issue in Beads
bd create --type=bug --priority=P1 --title="Login page crashes"
# Output: bug-789

# 2. Human or agent triggers planning in ClaudeKit
/plan Fix login crash

# 3. Agent creates plan.md with single workflow (in plans/260304-1700-login-fix/)

# 4. Agent edits plan.md frontmatter:
---
beads_task: bug-789
---

# 5. Agent saves; hook auto-links
# Output: ✓ Updated bug-789 description with plan path

# 6. Agent implements fix from plan
/cook

# 7. Agent updates bug status when complete
bd update bug-789 --status=awaiting_review

# 8. Human reviews and closes
bd close bug-789
```

### Workflow 2: New Feature Implementation

```bash
# 1. Human creates epic in Beads
bd create --type=epic --title="User authentication system"
# Output: epic-123

# 2. Human triggers planning in ClaudeKit
/plan Implement user authentication

# 3. Agent creates plan.md with phases (in plans/260304-1601-auth/)

# 4. Auto-sync OR manual sync
# Option A (Auto): Edit plan.md top to add "beads_epic: epic-123", save
#   → Hook fires automatically, creates tasks

# Option B (Manual):
beads-kit bridge plans/260304-1601-auth/plan.md epic-123
# Creates: beads-task-001, beads-task-002, ...

# 5. Agent runs /cook (implementation)
/cook

# 6. During /cook, agent closes each phase task as done
bd close beads-task-001 --reason="Setup complete"
# Hook allows (P3 task)

bd close beads-task-002
# Hook allows (P3 task)

# 7. After all phases closed, hook suggests:
# "💡 All children of epic-123 are closed! Consider:
#     bd update epic-123 --status=awaiting_review"

# 8. Human reviews epic and closes
bd close epic-123  # or
bd update epic-123 --status=awaiting_review
```

### Workflow 3: Bug Fix (High Priority)

```bash
# 1. Human creates bug issue
bd create --type=bug --priority=P0 --title="Login page crashes"
# Output: bug-456

# 2. Agent analyzes and runs /plan
/plan Fix login crash

# 3. Plan has phases; sync to Beads
beads-kit bridge plans/260304-1700-login-fix/plan.md bug-456

# 4. Agent tries to close bug directly
bd close bug-456

# 5. Hook blocks:
# ❌ Cannot close bug-456 directly.
# Issue is of type 'bug' (high impact).
# Use instead: bd update bug-456 --status=awaiting_review

# 6. Agent updates status (allowed)
bd update bug-456 --status=awaiting_review

# 7. Human reviews fix and closes
bd close bug-456
```

### Workflow 4: Routine Task (Low Priority)

```bash
# 1. Human creates P4 task (lowest priority)
bd create --type=task --priority=P4 --title="Update README examples"
# Output: task-789

# 2. Agent creates small plan
/plan Update documentation examples

# 3. Agent implements (no sub-tasks needed for small task)

# 4. Agent closes directly (allowed!)
bd close task-789 --reason="README updated with latest API"

# 5. Hook checks: type=task, priority=P4
# Matrix says: ✅ ALLOWED

# 6. Task closes immediately (no review needed)
```

---

## Troubleshooting Common Issues

### Issue: "I can't close my issue; hook keeps blocking"

**Solution:** Use the suggested alternative:

```bash
# ❌ This is blocked:
bd close epic-123

# ✅ Do this instead:
bd update epic-123 --status=awaiting_review

# Then, after human review, they can close with:
bd close epic-123
```

### Issue: "I need to close this right now; can't wait for human review"

**Solution:** Use `--force` flag (human override):

```bash
bd close epic-123 --force
# Hook allows because of --force flag
```

**Note:** Only use `--force` if you have explicit human approval.

### Issue: "Hook is not blocking anything; closes always succeed"

**Solution:** Check hook is installed:

```bash
# Verify hook path in settings.json
cat .claude/settings.json | grep beads-close-guard

# Should show something like:
# "PreToolUse": ["./hooks/beads-close-guard.cjs"]

# If missing, reinstall:
cd /path/to/beads_integration
node install.cjs --target /path/to/project --force
```

### Issue: "Plan-to-Beads bridge says 'Invalid plan.md format'"

**Solution:** Verify plan.md has correct table:

```bash
# Good format:
| Phase | Status | ID | Description |
|-------|--------|----|----|
| phase-01-setup | pending | — | Setup environment |

# Bad format:
phase-01-setup: Setup environment

# Fix and retry:
node .claude/scripts/plan-to-beads-bridge.cjs plan.md epic-123
```

### Issue: "I want to bypass the hook for testing"

**Solution:** Temporarily disable in `.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      // "./hooks/beads-close-guard.cjs",  // Disabled for testing
      "./hooks/other-hook.cjs"
    ]
  }
}
```

Re-enable after testing.

---

## Best Practices

### 1. Always Use Beads Epic IDs

Keep epic IDs consistent between plan and Beads:

```bash
# ✓ Good:
/plan epic-123  # Provides epic to Claude
node .claude/scripts/plan-to-beads-bridge.cjs plan.md epic-123  # Same epic

# ✗ Avoid:
/plan epic-123
node .claude/scripts/plan-to-beads-bridge.cjs plan.md epic-999  # Different epic!
```

### 2. Review Before Closing High-Risk Issues

The hook requires manual closure for:
- Epics
- Features
- Bugs
- Merge requests
- High-priority tasks (P0-P2)

Always involve human review for these.

### 3. Use awaiting_review Status

Instead of closing directly:
```bash
# ✓ Good: Let human review
bd update epic-123 --status=awaiting_review

# ✗ Avoid: Sneaking around hook
bd close epic-123 --force  # Only if really necessary
```

### 4. Re-Run Bridge Periodically

If you modify plan.md phases:
```bash
# Safe to re-run anytime
node .claude/scripts/plan-to-beads-bridge.cjs plan.md epic-123
# Idempotent: updates existing tasks, creates new ones
```

### 5. Check Preflight Regularly

Ensure integration is healthy:
```bash
# Monthly check:
node .claude/scripts/beads-integration-doctor.cjs

# If issues found, auto-fix:
node .claude/scripts/beads-integration-doctor.cjs --fix
```

---

## Integration with Your Workflow

### Before Each Session

```bash
# 1. Verify hooks are active
beads-kit doctor
# If any issues, auto-fix:
beads-kit doctor --fix

# 2. Check your epic status
bd show epic-123

# 3. Start your session
/plan epic-123  # or
/cook epic-123
```

### During Execution

```bash
# Agent periodically closes completed phases
bd close beads-task-001
bd close beads-task-002
# (closure guard enforces policies)

# Hook suggests when epic is complete
# "💡 All children closed; consider bd update epic-123 --status=awaiting_review"
```

### After Session

```bash
# Review epic status
bd show epic-123
# If all children closed and work approved:
bd update epic-123 --status=awaiting_review

# Human reviews plan.md and Beads status together
# Then closes epic with human approval:
bd close epic-123
```

---

## FAQ

**Q: Why does the hook block epic closure?**
A: Epics affect entire projects. Closure requires human review to ensure nothing was missed.

**Q: Can I disable the hook?**
A: Yes, comment out hook path in `.claude/settings.json`. Not recommended; defeats safety.

**Q: What if I disagree with closure matrix?**
A: Edit `docs/code-standards.md` closure matrix section, adjust `CLOSURE_MATRIX` in `beads-close-guard.cjs`, and reinstall.

**Q: Does bridge sync back from Beads to plan.md?**
A: No, one-way only (plan.md → Beads). Changes in Beads don't update plan.md.

**Q: Can I run bridge on multiple epics?**
A: Yes, run separately for each epic/plan.md combination.

**Q: What if bd version is upgraded; are hooks still compatible?**
A: Hooks use stable bd CLI API. Should work with bd ≥ 0.57; preflight validates.

**Q: Auto-bridge not running when I save plan.md?**
A: Check frontmatter includes either `beads_task:` or `beads_epic:`. Formats:
```yaml
---
beads_task: task-123        # For single-issue linking
---
```
Or:
```yaml
---
beads_epic: epic-123        # For multi-phase sub-task creation
---
```
If missing, hook prints a suggestion to add one. Re-save plan.md after adding frontmatter.

**Q: What's the difference between beads-kit and node commands?**
A: `beads-kit` is a CLI wrapper around the Node.js scripts. Functionally identical:
- `beads-kit install --target X` ≈ `node install.cjs --target X`
- `beads-kit bridge X Y` ≈ `node plan-to-beads-bridge.cjs X Y`
- `beads-kit doctor` ≈ `node beads-integration-doctor.cjs`
Use whichever is convenient; CLI is just friendlier if you install globally.

---

## Getting Help

- **Setup issues?** See `docs/deployment-guide.md`
- **Code details?** See `docs/system-architecture.md`
- **Closure policies?** See `docs/beads-closure-patterns.md`
- **Code standards?** See `docs/code-standards.md`
