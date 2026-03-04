# Project Overview & PDR — Beads ↔ ClaudeKit Integration

**Status:** Complete | **Version:** 1.1 | **Last Updated:** 2026-03-04

---

## Executive Summary

`beads_integration` is a tooling repository that installs pre-built hooks and scripts into ClaudeKit-enabled projects to enforce safe AI-to-issue-tracker workflow integration. It solves the critical problem of AI agents prematurely closing issues without human review, while maintaining seamless plan-to-tracking sync.

**Core Value:** Enable human-as-PM + AI-as-developer workflows with hard guardrails on closure policies and transparent issue tracking.

---

## Background & Problem Statement

### The Gap

ClaudeKit provides powerful session-based planning and execution (`/plan`, `/cook`), but:
- Agents can call `bd close` without human verification
- Plan phases and Beads issues exist in separate systems (no bidirectional sync)
- No structured enforcement of closure policies by issue type/priority
- No mechanism to track when plan → Beads issue mapping occurs

### The Risk

Uncontrolled closure of high-risk issues (epics, features, bugs) can result in:
- Misaligned expectations (agent closed issue without human verification)
- Lost audit trail (why was this closed? who approved it?)
- Unfinished child issues still marked as closed parent

### Existing Solutions Assessed

| Approach | Drawback |
|----------|----------|
| Manual agent discipline | Unreliable; depends on prompt engineering |
| Disable bd command in agents | Breaks legitimate workflow (P3/P4 tasks, chores) |
| Custom agent logic per project | Not reusable; scales poorly |
| Server-side Beads enforcement | Requires backend changes; not portable |

**Selected Solution:** Thin, portable, hook-based layer that sits between ClaudeKit and Beads.

---

## Solution Overview

### What It Does

1. **PreToolUse Hook (`beads-close-guard.cjs`)**
   - Intercepts `bd close` commands before execution
   - Checks issue type + priority against closure matrix
   - Blocks high-risk closures → redirects to `bd update --status=awaiting_review`
   - Allows safe closures (P3-P4 tasks, chores) to proceed
   - Respects `--force` flag for human override

2. **PostToolUse Hook (`beads-epic-rollup.cjs`)**
   - Fires after successful `bd close`
   - Checks if parent epic has all children closed
   - Suggests human review of parent epic closure

3. **PostToolUse Write Hook (`beads-plan-bridge-trigger.cjs`)** — Dual-mode
   - Fires after ClaudeKit writes any file
   - Detects `plans/*/plan.md` saves
   - Reads `beads_task:` or `beads_epic:` from YAML frontmatter
   - **Mode A (beads_task):** Auto-links plan to existing Beads issue (updates description)
   - **Mode B (beads_epic):** Auto-triggers plan-to-beads-bridge to create sub-tasks
   - Enables zero-friction workflow (save plan → sync auto-triggered)

4. **Plan-to-Beads Bridge (`plan-to-beads-bridge.cjs`)**
   - Parses plan.md phase table (structured format)
   - Auto-creates Beads sub-task for each phase
   - Sets up parent epic → child phase task dependencies
   - Idempotent: re-runs safely update existing tasks

5. **Preflight Checker (`beads-integration-doctor.cjs`)**
   - Verifies bd CLI version (≥ 0.57)
   - Confirms .beads directory exists
   - Checks awaiting_review custom status is configured
   - Validates hook installation directories
   - `--fix` flag auto-corrects configuration

6. **CLI Package (`beads-kit` command)**
   - npm-installable wrapper for all scripts
   - Global command: `beads-kit install|setup|bridge`
   - Friendlier than Node.js commands for daily use

### What It Does NOT Do

- Modify Beads core or ClaudeKit codebase
- Change agent reasoning or decision-making
- Automatically close parent issues
- Sync issue comments or updates back to plan.md
- Replace human code review process

---

## Functional Requirements

### FR1: Enforce Closure Policies by Type

**Description:** Block closure of high-risk issue types unless human review status is set.

**Acceptance Criteria:**
- Epic/feature/molecule/bug/merge-request: block `bd close`, suggest `bd update --status=awaiting_review`
- Task P0-P2: block `bd close`, suggest status update
- Task P3-P4: allow `bd close` without block
- Chore/gate/event: allow `bd close` without block
- Any + `--force` flag: allow regardless of type
- Exit code 2 blocks execution; exit code 0 allows

### FR2: Create Sub-Task Dependencies from Plan

**Description:** Sync plan.md phase table to Beads sub-task tree with proper parent-child relationships.

**Acceptance Criteria:**
- Parse `phase-NN-name` rows from plan.md markdown table
- Create Beads task for each phase with title + description
- Link phase task to provided epic ID as parent
- Set task priority based on phase priority
- Idempotent: update existing tasks by ID if already created

### FR3: Suggest Epic Closure Review

**Description:** After sub-task closure, check if parent epic is now complete.

**Acceptance Criteria:**
- Trigger after successful `bd close`
- Query parent epic dependencies
- If all children are closed, suggest `bd close <parent-epic-id>`
- Non-blocking; output to stderr only

### FR4: Provide Fail-Open Hooks

**Description:** Hooks never break agent workflow.

**Acceptance Criteria:**
- Blocking exit codes (2) only on policy violations
- Fixable issues (config) exit 1
- Hooks exit 0 on success or unsupported commands
- Malformed input treated permissively (pass-through)

---

## Non-Functional Requirements

### NFR1: Security

**Requirement:** Prevent shell injection and malicious input.

**Implementation:**
- Validate all issue IDs with `VALID_ID_PATTERN = /^[\w.-]+$/`
- Use `execFileSync(command, [args])` instead of `execSync(command)` to avoid shell interpretation
- Never interpolate user input into shell strings
- Sanitize regex patterns before use

**Rationale:** Commands like `bd close` can be intercepted by agents; strict input validation prevents circumvention.

### NFR2: Compatibility

**Requirement:** Support bd CLI ≥ 0.57 only.

**Rationale:** 0.57+ includes custom status API and required subcommands.

**Verification:** Preflight checker validates version and blocks on < 0.57.

### NFR3: Reliability

**Requirement:** Hooks must fail gracefully and never block legitimate workflows.

**Implementation:**
- PreToolUse hook: exit 0 if unknown command → pass-through
- PreToolUse hook: exit 0 if bd validation unavailable → assume allowed
- PostToolUse hook: non-blocking (advisory only)
- Errors logged to stderr, not returned to agent

### NFR4: Portability

**Requirement:** Work in project install mode (relative paths) and global mode (absolute paths).

**Implementation:**
- Installer generates correct paths in `.claude/settings.json`
- Scripts detect current mode and construct paths accordingly
- No hardcoded absolute paths in installed scripts

---

## Technical Requirements

### TR1: Hook Protocol

**Input:** stdin contains JSON object with command details
```json
{
  "toolName": "Bash",
  "command": "bd close issue-123",
  "args": {...}
}
```

**Output:**
- Blocking message: write to stderr
- Allow: exit 0
- Block: exit 2
- Error: exit 1

### TR2: Plan.md Format

**Input format:** Markdown table with columns `Phase | Status | ID | Description`

Example:
```
| Phase | Status | ID | Description |
|-------|--------|----|----|
| phase-01-setup | pending | — | Setup environment |
```

**Output:** Create Beads issues for each phase row; update ID column if running idempotently.

### TR3: File Structure

```
beads_integration/
├── package.json                   # npm config (defines beads-kit command)
├── install.cjs                    # Entry point; handles --target/--global modes
├── bin/
│   └── beads-kit.cjs             # CLI entry point (routes commands)
├── src/
│   ├── scripts/
│   │   ├── beads-integration-doctor.cjs
│   │   └── plan-to-beads-bridge.cjs
│   └── hooks/
│       ├── beads-close-guard.cjs
│       ├── beads-epic-rollup.cjs
│       └── beads-plan-bridge-trigger.cjs
```

Post-install structure (project mode):
```
.claude/
├── scripts/
│   ├── beads-integration-doctor.cjs
│   ├── plan-to-beads-bridge.cjs
├── hooks/
│   ├── beads-close-guard.cjs
│   ├── beads-epic-rollup.cjs
│   └── beads-plan-bridge-trigger.cjs
├── settings.json                  # Merged with existing
```

Global install (`~/.claude/`):
```
~/.claude/
├── scripts/
├── hooks/
│   ├── beads-close-guard.cjs
│   ├── beads-epic-rollup.cjs
│   └── beads-plan-bridge-trigger.cjs
├── settings.json                  # Merged with existing
```

---

## Scope

### Included

- 5 Node.js files (install.cjs + 4 hook/script files)
- 2 installation modes (project + global)
- Closure matrix enforcement (6 issue type rules)
- Plan-to-Beads sync (one-way bridge)
- Preflight validation + auto-fix
- Complete documentation (9 doc files)

### Explicitly Excluded

- Bidirectional sync (plan.md ← Beads)
- Server-side enforcement
- Custom UI or dashboard
- Beads workflow modifications
- ClaudeKit prompt modifications

---

## Success Criteria

1. **Installation succeeds** in both modes with correct hook path configuration
2. **Closure matrix is enforced** — epic closure blocked, P3 task closure allowed
3. **Plan-to-Beads bridge runs idempotently** — no duplicate tasks on re-run
4. **Preflight checker detects all prerequisites** and auto-fixes configuration
5. **Hooks never break legitimate workflows** — test with real agent sessions
6. **Documentation is complete** — deployment, usage, and code are documented

---

## Implementation Status

**Epic:** player-545 "Beads ↔ ClaudeKit Integration"

**Phase Status:**
- Phase 0: Setup & Preflight ✅ Complete
- Phase 1: Convention & Custom Status ✅ Complete
- Phase 2: Plan-to-Beads Bridge ✅ Complete
- Phase 3: Close Guard Hook ✅ Complete
- Phase 4: Epic Rollup Hook ✅ Complete
- Phase 5: End-to-End Validation ✅ Complete

**Code complete:** All 5 source files implemented and tested.

**Documentation status:** This document + 8 supporting docs.

---

## Dependencies & Integration Points

### External Dependencies

| Dependency | Version | Purpose | Install |
|------------|---------|---------|---------|
| Node.js | ≥ 18 | Runtime | System or `nvm` |
| bd CLI | ≥ 0.57 | Issue operations | Manual (beads-labs) |
| ClaudeKit | 0.47+ | `.claude/settings.json` | Included in Claude Code |

### Files Modified During Installation

- `.claude/settings.json` — Hook config merged in
- `.beads/convention.toml` — awaiting_review status added (if `--fix`)
- No changes to existing code or production files

---

## Risk Assessment

### Low Risk

- **Hooks are read-only** — only query Beads state, never modify without explicit user intent
- **Fail-open design** — blocking only on clear policy violations, not on uncertainty
- **Idempotent bridge** — safe to re-run without side effects
- **Reversible installation** — delete `.claude/` to uninstall

### Medium Risk

- **bd version dependency** — < 0.57 not supported; preflight catches this
- **Lock contention** — rapid `bd dep add` can hit SQLite lock; handled gracefully
- **Plan.md parsing** — non-standard table format could cause bridge to silently skip rows

### Mitigations

| Risk | Mitigation |
|------|-----------|
| Version incompatibility | Preflight check; block on < 0.57 |
| DB lock | Retry with backoff; fail-safe logging |
| Parse failures | Dry-run mode; log skipped rows with reasons |

---

## Success Metrics

1. **Adoption:** Used in ≥ 2 projects within 1 month
2. **Reliability:** 100% hook execution success (no agent workflow breakage)
3. **Coverage:** Enforces closure policy on ≥ 95% of `bd close` invocations
4. **User Satisfaction:** Zero support tickets for hook blocking legitimate workflows
5. **Documentation:** 100% of code paths documented with examples

---

## Future Enhancements (Out of Scope)

1. **Bidirectional Sync** — Beads issue updates → plan.md status reflection
2. **Global Install Promotion** — Streamline for team-wide deployment
3. **Beads Gate Integration** — Use `bd gate` instead of awaiting_review for async reviews
4. **Session Bridge Hook** — Auto-inject epic ID from Beads at session start
