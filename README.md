# Beads ↔ ClaudeKit Integration

Connect ClaudeKit workflow engine to Beads issue tracker for AI-driven development with human oversight.

## Problem

AI agents in ClaudeKit can prematurely close Beads issues without human review. Plan phases and Beads issues exist in separate systems with no sync mechanism.

## Solution

`beads_integration` installs hooks and scripts that:

1. **Enforce closure policies** — Block premature `bd close` based on issue type/priority; require human review via `awaiting_review` status
2. **Sync plans to Beads** — Auto-create Beads sub-tasks from plan.md phase table with proper dependencies
3. **Suggest epic rollup** — Notify agent when all sub-tasks are done to begin human epic closure review
4. **Provide safe defaults** — Fail-open hooks never break agent workflow; manual override available

## Quick Start

### Install as CLI (recommended)

```bash
# Install globally from the repo
npm install -g /path/to/beads_integration

# Deploy hooks to a project
beads-kit install --target /path/to/target-project

# Or deploy globally (all Claude Code sessions)
beads-kit install --global

# Run preflight check in the target project
cd /path/to/target-project
beads-kit doctor --fix
```

### Manual (no npm)

```bash
# Clone or download beads_integration
git clone <repo> /path/to/beads_integration
cd /path/to/beads_integration

# Install into target project
node install.cjs --target /path/to/target-project

# Run preflight check
node /path/to/target-project/.claude/scripts/beads-integration-doctor.cjs --fix
```

## Post-Install Setup

After installation completes:

1. **Configure awaiting_review status** (one-time per project):
   ```bash
   cd /path/to/target-project
   bd convention set custom-status awaiting_review "Awaiting Human Review"
   ```

2. **Add CLAUDE.md section** (copy from `docs/closure-protocol-claude-md.md`)

3. **Add AGENTS.md section** (copy from `docs/closure-policy-agents-md.md`)

4. **Verify installation**:
   ```bash
   node .claude/scripts/beads-integration-doctor.cjs
   ```

## What Gets Installed

| File | Purpose |
|------|---------|
| `.claude/scripts/beads-integration-doctor.cjs` | Preflight checker (bd version, .beads dir, awaiting_review status, hook dirs) |
| `.claude/scripts/plan-to-beads-bridge.cjs` | Parse plan.md phase table → create Beads sub-tasks with deps |
| `.claude/hooks/beads-close-guard.cjs` | PreToolUse hook: blocks premature `bd close` per closure matrix |
| `.claude/hooks/beads-epic-rollup.cjs` | PostToolUse hook: suggests epic closure after `bd close` |
| `.claude/hooks/beads-plan-bridge-trigger.cjs` | PostToolUse hook: auto-runs bridge when plan.md is written |
| `.claude/settings.json` | Hook configuration (merged with existing settings) |

## Key Concepts

### Closure Matrix

| Issue Type | Rule |
|------------|------|
| epic, feature, molecule, bug, merge-request | BLOCK `bd close` → use `bd update --status=awaiting_review` |
| task (P0-P2) | BLOCK `bd close` → use `bd update --status=awaiting_review` |
| task (P3-P4), chore, gate, event | ALLOW `bd close` |
| any + `--force` flag | ALLOW (human override) |

### Plan-to-Beads Sync

Run after creating a plan to auto-populate Beads sub-tasks:

```bash
node .claude/scripts/plan-to-beads-bridge.cjs plans/260304-1601-feature/plan.md beads-epic-id
```

Script is idempotent — re-runs update existing tasks.

### Auto-trigger (recommended)

Two modes supported. Add one of the following to your plan.md YAML frontmatter:

**Mode A — Single Task (new):**
```yaml
---
title: "Fix login bug"
beads_task: bug-123
---
```
Links one plan.md to one existing Beads issue. Hook updates the issue description with plan path.

**Mode B — Multi-Phase (existing):**
```yaml
---
title: "My feature"
beads_epic: player-545
---
```
Links plan phases to epic child tasks. Hook auto-creates sub-tasks from phase table.

ClaudeKit will automatically run the bridge when it writes `plan.md` — no manual invocation needed.
If neither field is present, the hook prints the manual run command as a suggestion instead.

## Documentation

| Document | Purpose |
|----------|---------|
| [project-overview-pdr.md](./docs/project-overview-pdr.md) | Project background, requirements, scope |
| [deployment-guide.md](./docs/deployment-guide.md) | Step-by-step installation and verification |
| [user-guide.md](./docs/user-guide.md) | Day-to-day usage patterns and workflows |
| [system-architecture.md](./docs/system-architecture.md) | Hook execution flow, data flow architecture |
| [code-standards.md](./docs/code-standards.md) | Code style, security, error handling conventions |
| [beads-claudekit-integration-guide.md](./docs/beads-claudekit-integration-guide.md) | Integration architecture and pattern analysis |
| [beads-closure-patterns.md](./docs/beads-closure-patterns.md) | Closure policies, hook implementation details |
| [closure-protocol-claude-md.md](./docs/closure-protocol-claude-md.md) | Ready-to-paste CLAUDE.md section |
| [closure-policy-agents-md.md](./docs/closure-policy-agents-md.md) | Ready-to-paste AGENTS.md section |
| [project-roadmap.md](./docs/project-roadmap.md) | Project status and future enhancements |

## Troubleshooting

**bd CLI not found**
```bash
# Install bd from https://github.com/beads-labs/bd or verify it's in PATH
which bd
bd --version  # Must be ≥ 0.57
```

**.beads directory missing**
```bash
cd /path/to/target-project
bd init
```

**awaiting_review status not configured**
```bash
bd convention set custom-status awaiting_review "Awaiting Human Review"
```

**Re-run preflight with auto-fix**
```bash
node .claude/scripts/beads-integration-doctor.cjs --fix
```

## Support

For issues or questions, see the unresolved questions section in `docs/beads-claudekit-integration-guide.md`.
