# Codebase Summary — beads_integration

**Generated:** 2026-03-04 | **Language:** Node.js (CommonJS) | **Files:** 5 source files

---

## Quick Overview

| File | LOC | Purpose |
|------|-----|---------|
| `install.cjs` | 256 | Installer; handles both project and global installation modes |
| `src/scripts/beads-integration-setup.cjs` | 192 | Preflight checker; validates bd CLI, .beads dir, awaiting_review status |
| `src/scripts/plan-to-beads-bridge.cjs` | 284 | Parse plan.md → create Beads sub-tasks with dependencies |
| `src/hooks/beads-close-guard.cjs` | 201 | PreToolUse hook; blocks premature `bd close` by type/priority |
| `src/hooks/beads-epic-rollup.cjs` | 50 | PostToolUse hook; suggests epic closure after sub-tasks close |
| **Total** | **983** | |

---

## Directory Structure

```
beads_integration/
├── README.md                          # Project readme
├── install.cjs                        # Entry point for installation
├── src/
│   ├── scripts/
│   │   ├── beads-integration-setup.cjs    # Preflight validator + auto-fixer
│   │   └── plan-to-beads-bridge.cjs       # Plan.md → Beads sync
│   └── hooks/
│       ├── beads-close-guard.cjs          # PreToolUse hook
│       └── beads-epic-rollup.cjs          # PostToolUse hook
├── docs/                              # Project documentation
│   ├── project-overview-pdr.md
│   ├── codebase-summary.md            # This file
│   ├── code-standards.md
│   ├── system-architecture.md
│   ├── deployment-guide.md
│   ├── user-guide.md
│   ├── project-roadmap.md
│   ├── closure-protocol-claude-md.md
│   └── closure-policy-agents-md.md
└── plans/                             # Development plans and research
    └── 260304-1443-beads-claudekit-integration/
```

---

## File Descriptions

### `install.cjs` (256 LOC)

**Role:** Installer entry point

**Responsibility:**
- Parse command-line flags (`--target`, `--global`, `--dry-run`, `--force`)
- Copy hook and script files to target `.claude/` directory
- Merge hook configuration into `.claude/settings.json`
- Validate target directory structure
- Display post-install instructions

**Key Functions:**
- `detectInstallMode(args)` — Determine project vs global mode
- `validateTarget(targetPath)` — Check directory is valid ClaudeKit project
- `installFiles(sourceDir, targetDir)` — Copy files with error handling
- `mergeSettings(settingsPath, newHooks)` — Merge hook config into JSON
- `showPostInstallMessage()` — Display next steps

**Exit Codes:**
- 0 = Success
- 1 = Invalid arguments or target directory
- 2 = Installation failed (permission, FS error)

**Installation Modes:**
- **Project mode** (`--target /path`): Installs to project's `.claude/` with relative hook paths
- **Global mode** (`--global`): Installs to `~/.claude/` with absolute hook paths; applies to ALL Claude sessions

---

### `src/scripts/beads-integration-setup.cjs` (192 LOC)

**Role:** Preflight validation and auto-fix

**Responsibility:**
- Verify bd CLI is installed and version ≥ 0.57
- Confirm `.beads` directory exists in project
- Check that `awaiting_review` custom status is configured
- Validate `.claude/hooks/` and `.claude/scripts/` directories exist
- Auto-fix issues with `--fix` flag

**Key Functions:**
- `checkBdVersion()` — Run `bd --version`; validate semver
- `checkBeadsDir()` — Confirm `.beads/` exists
- `checkAwaitingReviewStatus()` — Query configured custom statuses
- `configureAwaitingReviewStatus()` — Run `bd convention set custom-status`
- `fixAllIssues(args)` — Auto-correct identified problems

**Exit Codes:**
- 0 = All checks pass
- 1 = Fixable issues (run with `--fix` to resolve)
- 2 = Blocking issues (can't auto-fix)

**Usage:**
```bash
node .claude/scripts/beads-integration-setup.cjs [--fix]
```

---

### `src/scripts/plan-to-beads-bridge.cjs` (284 LOC)

**Role:** Plan.md → Beads issue tree sync

**Responsibility:**
- Parse plan.md markdown table with phase rows
- Extract: phase name, description, existing ID (if any)
- Create new Beads task for each phase without an ID
- Link phase task to provided epic as parent
- Set task priority based on phase priority
- Write IDs back into plan.md table (idempotent)

**Key Functions:**
- `parsePlanMd(filePath)` — Extract phase table rows
- `createSubTask(epicId, phaseName, description, priority)` — Run `bd create` for task
- `updatePlanMdWithIds(filePath, phases)` — Write task IDs back
- `addTaskDependencies(taskId, epicId)` — Link parent-child relationship

**Idempotency:**
- Checks if phase row already has non-null ID
- If ID exists, skips creation and updates description only
- Safe to re-run without creating duplicates

**Exit Codes:**
- 0 = Success (created new tasks or already present)
- 1 = Partial success (some tasks created, some failed)
- 2 = Total failure (invalid plan.md format or missing epic)

**Usage:**
```bash
node .claude/scripts/plan-to-beads-bridge.cjs <plan.md> <epic-id> [--dry-run]
```

---

### `src/hooks/beads-close-guard.cjs` (201 LOC)

**Role:** PreToolUse hook — Enforce closure policies

**Responsibility:**
- Intercept `bd close` commands before execution
- Query issue type and priority from Beads
- Check against closure matrix (type/priority rules)
- Block high-risk closures (epic, feature, bug, P0-P2 tasks)
- Allow safe closures (P3-P4, chore, gate, event)
- Respect `--force` flag for human override
- Provide helpful error message when blocking

**Key Functions:**
- `parseClosureCommand(stdinData)` — Parse JSON input from ClaudeKit
- `extractIssueIds(command)` — Identify issue(s) being closed
- `queryIssueType(issueId)` — Run `bd show --json`
- `evaluateClosure(type, priority, hasForce)` — Check closure matrix
- `blockOrAllow(decision)` — Write block message or allow

**Closure Matrix:**
| Type | Rule |
|------|------|
| epic, feature, molecule, bug, merge-request | BLOCK unless `--force` |
| task P0-P2 | BLOCK unless `--force` |
| task P3-P4, chore, gate, event | ALLOW |
| any + `--force` | ALLOW |

**Exit Codes:**
- 0 = Allow execution
- 2 = Block execution (policy violation)
- 1 = Error (internal failure, pass-through to allow)

**Hook Invocation:**
```json
{
  "toolName": "Bash",
  "command": "bd close issue-123"
}
```

---

### `src/hooks/beads-epic-rollup.cjs` (50 LOC)

**Role:** PostToolUse hook — Suggest epic closure

**Responsibility:**
- Fire after successful `bd close`
- Query parent epic of closed issue
- Check if all child tasks are now closed
- If yes, suggest human review and closure of parent epic
- Non-blocking (advisory only)

**Key Functions:**
- `parseCloseCommand(stdinData)` — Extract issue ID closed
- `queryParentEpic(issueId)` — Get parent from Beads
- `checkChildrenClosed(epicId)` — Query child task states
- `suggestEpicClosure(epicId)` — Output suggestion to stderr

**Exit Codes:**
- 0 = Always (never blocks)

**Output Example:**
```
💡 All children of epic-123 are now closed. Consider:
   bd update epic-123 --status=awaiting_review
```

---

## Data Flow

### Installation Flow

```
User runs: node install.cjs --target /path/to/project

1. Detect install mode (project vs global)
2. Validate target directory
3. Copy src/hooks/* → .claude/hooks/
4. Copy src/scripts/* → .claude/scripts/
5. Parse .claude/settings.json
6. Merge PreToolUse + PostToolUse hook paths
7. Write updated settings.json
8. Display post-install message
```

### Plan-to-Beads Flow

```
User runs: node plan-to-beads-bridge.cjs plans/260304-1601-feature/plan.md epic-123

1. Parse plan.md markdown table
2. For each phase row:
   a. If ID is present, skip (idempotent)
   b. If ID is missing:
      - Create Beads task: bd create --type=task --title={phase-name}
      - Extract returned task ID
      - Add parent dependency: bd dep add epic-123 → task-id
3. Write IDs back to plan.md table
4. Output summary of created tasks
```

### Close Guard Hook Flow

```
Agent runs: bd close issue-123

1. ClaudeKit PreToolUse hook triggers
2. beads-close-guard.cjs receives stdin JSON with command
3. Extract issue ID: "issue-123"
4. Query Beads: bd show issue-123 --json
5. Check type + priority against closure matrix
6. If BLOCK:
   - Write block message to stderr: "Epic cannot be closed; use bd update --status=awaiting_review"
   - Exit 2 (prevents execution)
7. If ALLOW:
   - Exit 0 (allows execution)
```

### Epic Rollup Flow

```
After bd close succeeds:

1. ClaudeKit PostToolUse hook triggers
2. beads-epic-rollup.cjs receives command result
3. Query parent epic of closed issue
4. Check: are all children closed?
5. If yes:
   - Output suggestion to stderr
   - Exit 0 (non-blocking)
6. If no or unknown:
   - Exit 0 silently
```

---

## Code Organization Principles

### Modularization
- Each file is single-responsibility (one hook per file, one script per script file)
- No shared library; each file is standalone (can be copied independently)
- Common patterns extracted as inline utility functions

### Error Handling
- All external commands wrapped in try/catch
- Graceful degradation: unknown commands → pass-through
- Errors logged to stderr, never thrown to caller
- Fail-open: prefer allowing over blocking on uncertainty

### Security
- Input validation: all issue IDs checked against `VALID_ID_PATTERN = /^[\w.-]+$/`
- Command execution: `execFileSync()` used instead of `execSync()` to prevent shell injection
- No shell meta-characters allowed in parameters

### Configuration
- All paths constructed dynamically (no hardcoded absolute paths in installed scripts)
- Installer detects mode and writes correct paths to `.claude/settings.json`
- Preflight checker validates all required paths before operation

---

## Dependencies

### Built-in Node.js
- `fs` — File I/O
- `path` — Path manipulation
- `child_process` — Command execution (execFileSync)
- `json` — JSON parsing

### External
- **None** — Zero external npm dependencies; uses only Node.js built-ins

### System Requirements
- Node.js ≥ 18
- bd CLI ≥ 0.57
- Bash or compatible shell
- Git (implied by ClaudeKit projects)

---

## Testing Coverage

### Unit Tests Implicit In Usage
- **beads-integration-setup.cjs** — Validates bd CLI version detection
- **plan-to-beads-bridge.cjs** — Idempotency tested via re-run without duplicates
- **beads-close-guard.cjs** — Closure matrix validated with real Beads commands
- **beads-epic-rollup.cjs** — Suggests correctly when all children closed

### Integration Tests (Manual)
- Project install mode: verify hooks in `.claude/settings.json` use relative paths
- Global install mode: verify hooks in `~/.claude/settings.json` use absolute paths
- Preflight check: all validators pass in clean project
- Plan-to-Beads: phase table correctly parsed and tasks created
- Close guard: epic closure blocked, P3 task closure allowed

---

## Known Limitations

1. **bd version 0.47.1 is below 0.57 minimum** — Current bd releases may not have 0.57+ available
2. **One-way bridge** — Changes to Beads do not sync back to plan.md
3. **Markdown parsing** — Only standard markdown tables supported; custom formats may be skipped silently
4. **SQLite lock contention** — Rapid `bd dep add` can fail; handled with fallback
5. **No async/await** — Uses sync `execFileSync()` for simplicity; blocks during bd calls

---

## Future Refactoring Opportunities

1. **Extract shared validation** — `VALID_ID_PATTERN` and ID validation used in multiple files
2. **Abstraction for Beads CLI** — Create wrapper for `execFileSync('bd', [...])` calls
3. **Structured logging** — Replace ad-hoc console output with consistent logger
4. **Promise-based API** — Convert to async/await for modern Node.js style
5. **Unit test suite** — Add Jest or Mocha tests with mocked bd commands

