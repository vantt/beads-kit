# System Architecture — beads_integration

**Version:** 1.0 | **Last Updated:** 2026-03-04

---

## High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│  beads_integration Repository (Source)                             │
│                                                                       │
│  ├── install.cjs (Installer Entry Point)                           │
│  ├── src/hooks/                                                     │
│  │   ├── beads-close-guard.cjs (PreToolUse)                       │
│  │   ├── beads-epic-rollup.cjs (PostToolUse Bash)                 │
│  │   └── beads-plan-bridge-trigger.cjs (PostToolUse Write)        │
│  └── src/scripts/                                                   │
│      ├── beads-integration-doctor.cjs (Preflight)                   │
│      └── plan-to-beads-bridge.cjs (Bridge)                         │
│                                                                       │
└─────────────────────────────────────────────────────────────────────┘
         │
         │ node install.cjs --target <project>
         │ OR
         │ node install.cjs --global
         │
         ▼
┌─────────────────────────────────────────────────────────────────────┐
│  Target Project (.claude/ directory)                               │
│  or Global ~/.claude/ (for --global mode)                          │
│                                                                       │
│  ├── .claude/hooks/                                                │
│  │   ├── beads-close-guard.cjs (Installed copy)                  │
│  │   ├── beads-epic-rollup.cjs (Installed copy)                  │
│  │   └── beads-plan-bridge-trigger.cjs (Installed copy)          │
│  ├── .claude/scripts/                                              │
│  │   ├── beads-integration-doctor.cjs (Installed copy)            │
│  │   └── plan-to-beads-bridge.cjs (Installed copy)               │
│  └── .claude/settings.json (Hook paths configured)                │
│                                                                       │
└─────────────────────────────────────────────────────────────────────┘
         │
         │ During Claude Code Session
         │
         ▼
┌─────────────────────────────────────────────────────────────────────┐
│  ClaudeKit Execution Environment                                   │
│                                                                       │
│  PreToolUse Hook Chain:                                            │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │ 1. Agent calls: bd close issue-123                           │  │
│  │ 2. ClaudeKit intercepts (PreToolUse)                         │  │
│  │ 3. Calls beads-close-guard.cjs                               │  │
│  │    - Query issue type/priority from Beads                    │  │
│  │    - Check closure matrix                                    │  │
│  │    - Exit 0 (allow) or 2 (block)                             │  │
│  │ 4. If exit 2: show block message, don't execute              │  │
│  │ 5. If exit 0: execute bd close                               │  │
│  └─────────────────────────────────────────────────────────────┘  │
│                                                                       │
│  PostToolUse Hook Chain:                                           │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │ 1. bd close completes successfully                            │  │
│  │ 2. ClaudeKit calls beads-epic-rollup.cjs                      │  │
│  │    - Query parent epic of closed issue                        │  │
│  │    - Check if all children are closed                         │  │
│  │    - Output suggestion if epic is complete                    │  │
│  │ 3. Always exits 0 (non-blocking)                              │  │
│  │ 4. Agent sees suggestion in stdout                            │  │
│  └─────────────────────────────────────────────────────────────┘  │
│                                                                       │
│  Auto Plan-Bridge (PostToolUse Write) — Dual Mode:                 │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │ 1. ClaudeKit writes plans/<slug>/plan.md                     │  │
│  │ 2. PostToolUse fires → beads-plan-bridge-trigger.cjs         │  │
│  │    - Check file_path matches plans/*/plan.md                 │  │
│  │    - Read file, parse YAML frontmatter                       │  │
│  │    - If beads_task: <id> found → Mode A: link to task        │  │
│  │      (Update task description with plan path)                │  │
│  │    - Else if beads_epic: <id> found → Mode B: create tasks   │  │
│  │      (execFileSync plan-to-beads-bridge for phase table)     │  │
│  │    - Else → print manual run suggestion                      │  │
│  │ 3. Always exits 0 (non-blocking)                             │  │
│  └─────────────────────────────────────────────────────────────┘  │
│                                                                       │
│  Plan-to-Beads Bridge (manual):                                    │
│  ┌─────────────────────────────────────────────────────────────┐  │
│  │ 1. After /plan finishes, user runs:                          │  │
│  │    node .claude/scripts/plan-to-beads-bridge.cjs [...]       │  │
│  │ 2. Script parses plan.md phase table                          │  │
│  │ 3. Creates Beads sub-task for each phase                      │  │
│  │ 4. Links phase tasks to epic as children                      │  │
│  │ 5. Writes task IDs back to plan.md (idempotent)              │  │
│  └─────────────────────────────────────────────────────────────┘  │
│                                                                       │
└─────────────────────────────────────────────────────────────────────┘
         │
         │ All hooks and scripts interact with
         │
         ▼
┌─────────────────────────────────────────────────────────────────────┐
│  Beads Issue Tracker                                               │
│                                                                       │
│  ├── Epics (top-level project containers)                          │
│  ├── Features / Bugs / Molecules (mid-level)                       │
│  ├── Tasks (granular work items) with Priority: P0-P4               │
│  ├── Custom Status: awaiting_review                                 │
│  └── Dependencies: parent-child relationships                       │
│                                                                       │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Installation Architecture

### Project Install Mode

**User command:**
```bash
node install.cjs --target /path/to/target-project
```

**Flow:**
1. Validate `/path/to/target-project/.claude/` exists
2. Copy hook files to `.claude/hooks/` (relative paths)
3. Copy script files to `.claude/scripts/` (relative paths)
4. Merge hook config into `.claude/settings.json` using **relative paths**:
   ```json
   {
     "hooks": {
       "PreToolUse": ["./hooks/beads-close-guard.cjs"],
       "PostToolUse": ["./hooks/beads-epic-rollup.cjs"]
     }
   }
   ```

**Scope:** Affects only that one project

**Uninstall:** Delete `.claude/hooks/` and `.claude/scripts/` entries and revert `.claude/settings.json`

### Global Install Mode

**User command:**
```bash
node install.cjs --global
```

**Flow:**
1. Detect if hooks already exist in `~/.claude/hooks/`
2. Copy hook files to `~/.claude/hooks/` (absolute paths)
3. Copy script files to `~/.claude/scripts/` (absolute paths)
4. Merge hook config into `~/.claude/settings.json` using **absolute paths**:
   ```json
   {
     "hooks": {
       "PreToolUse": ["/home/user/.claude/hooks/beads-close-guard.cjs"],
       "PostToolUse": ["/home/user/.claude/hooks/beads-epic-rollup.cjs"]
     }
   }
   ```

**Scope:** Applies to **ALL** Claude Code sessions on this machine

**Uninstall:** Remove entries from `~/.claude/settings.json` and delete hook files from `~/.claude/hooks/`

---

## Hook Execution Flow

### PreToolUse Hook (beads-close-guard.cjs)

**Trigger:** When ClaudeKit intercepts a command execution (before running)

**Input:** stdin contains JSON from ClaudeKit:
```json
{
  "toolName": "Bash",
  "command": "bd close issue-123",
  "args": {}
}
```

**Processing:**
```
1. Parse stdin JSON
2. Check if command starts with "bd close"
3. Extract issue IDs from command
4. For each issue ID:
   a. Validate ID with VALID_ID_PATTERN regex
   b. Query Beads: bd show <id> --json
   c. Extract type and priority
   d. Check closure matrix:
      - epic/feature/molecule/bug/merge-request? → BLOCK
      - task P0-P2? → BLOCK
      - task P3-P4/chore/gate/event? → ALLOW
      - --force flag present? → ALLOW
   e. If any issue should be blocked:
      - Write block message to stderr
      - Exit code 2
5. If no issues blocked:
   - Exit code 0 (allow)
```

**Exit Codes:**
- 0 = Allow execution (pass-through)
- 2 = Block execution (write reason to stderr)
- 1 = Internal error (fail-open; allow)

**Output Example (blocked):**
```
❌ Cannot close epic-123 directly.
Issue is of type 'epic' (high impact).
Use instead: bd update epic-123 --status=awaiting_review
After human verification, human can close with: bd close epic-123 --force
```

**Special Cases:**
- Unknown command (not `bd close`) → exit 0 (pass-through)
- bd CLI unavailable → exit 0 (assume allowed)
- Malformed issue ID → log warning, allow anyway (graceful)

---

### PostToolUse Hook (beads-epic-rollup.cjs)

**Trigger:** After successful tool execution (including `bd close`)

**Input:** stdin contains JSON from ClaudeKit:
```json
{
  "toolName": "Bash",
  "command": "bd close issue-123",
  "result": "success"
}
```

**Processing:**
```
1. Parse stdin JSON
2. Check if command starts with "bd close"
3. Extract issue ID from command
4. Query Beads: bd show <id> --json
5. Get parent epic (if any)
6. Query all children of parent epic
7. Check: are ALL children in 'closed' state?
8. If yes:
   a. Write suggestion to stderr
   b. Suggest: bd update <parent-epic-id> --status=awaiting_review
9. Exit code 0 (always non-blocking)
```

**Exit Codes:**
- 0 = Always (never blocks)

**Output Example:**
```
💡 All children of epic-456 are now closed!
Consider reviewing the epic and closing it:
   bd update epic-456 --status=awaiting_review
```

**Special Cases:**
- No parent epic → silent (no output)
- Some children still open → silent (no suggestion)
- bd query fails → silent (graceful)

---

## Plan-to-Beads Bridge Flow

**Trigger:** Manual execution after `/plan` completes

**User command:**
```bash
node .claude/scripts/plan-to-beads-bridge.cjs plans/260304-1601-feature/plan.md epic-123 [--dry-run]
```

**Processing:**
```
1. Validate arguments:
   - File exists: plans/260304-1601-feature/plan.md
   - Epic ID valid: epic-123

2. Parse plan.md markdown table:
   - Find table with headers: Phase | Status | ID | Description
   - Extract each row as a phase

3. For each phase row:
   a. Extract: phase-name (e.g., "phase-01-setup")
   b. Extract: description text
   c. Extract: existing ID (if any, not empty, not "—")

   d. If ID exists:
      - Skip creation (idempotent)
      - Log: "Phase already has ID: beads-task-456"

   e. If ID is empty or "—":
      - Create new task: bd create --type=task --title="phase-name" --description="..."
      - Extract task ID from bd output
      - Set priority (P1 if P0-phase, P2 if P1-phase, etc.)
      - Add dependency: bd dep add epic-123 → task-id
      - Log: "Created beads-task-789 for phase-01"
      - Save task ID for plan.md update

4. Update plan.md table:
   - Write task IDs back into ID column
   - Preserve original formatting

5. Output summary:
   - Total phases: 5
   - Created tasks: 3
   - Already present: 2
   - Total Beads issues: epic-123 + 5 child tasks
```

**Exit Codes:**
- 0 = Success (all phases processed, some or all created)
- 1 = Partial success (some phases failed)
- 2 = Total failure (invalid plan.md or epic not found)

**Idempotency:**
- Running twice on same plan.md is safe
- Existing IDs are preserved
- New rows created only for phases without IDs
- No duplicate tasks created

---

## Data Flow Architecture

### During Installation
```
beads_integration/src/
    ↓ (install.cjs copies files)
target/.claude/
    ├── hooks/
    │   ├── beads-close-guard.cjs
    │   ├── beads-epic-rollup.cjs
    │   └── beads-plan-bridge-trigger.cjs
    ├── scripts/
    │   ├── beads-integration-doctor.cjs
    │   └── plan-to-beads-bridge.cjs
    └── settings.json (hook paths merged)
```

### During Preflight Check
```
beads-integration-doctor.cjs
    ↓ (queries)
System:
    - Node.js version check
    - PATH check for bd command

bd CLI:
    - bd --version (parse semver)

Project:
    - .beads/ directory exists?
    - .claude/hooks/ exists?
    - .claude/scripts/ exists?

Beads convention:
    - bd convention list (check for awaiting_review status)
```

### During Close Guard Hook
```
Agent command: bd close issue-123
    ↓
ClaudeKit PreToolUse
    ↓
beads-close-guard.cjs
    ├─→ Extract issue ID: issue-123
    ├─→ bd show issue-123 --json
    │       ↓
    │   Beads returns:
    │       {
    │         "id": "issue-123",
    │         "type": "epic",
    │         "priority": "P0"
    │       }
    │
    ├─→ Check closure matrix:
    │   type = epic? → BLOCK
    │
    └─→ Decision: BLOCK
        ├─→ Exit code: 2
        ├─→ stderr: "Cannot close epic..."
        └─→ Result: Command NOT executed
```

### During Epic Rollup Hook
```
bd close issue-789 (sub-task)
    ↓ (succeeds)
    ↓
ClaudeKit PostToolUse
    ↓
beads-epic-rollup.cjs
    ├─→ Extract issue ID: issue-789
    ├─→ bd show issue-789 --json
    │       ↓
    │   Beads returns: { parent: epic-456, ... }
    │
    ├─→ bd show epic-456 --json
    │       ↓
    │   Beads returns: {
    │     id: epic-456,
    │     children: [task-1, task-2, task-3],
    │     ...
    │   }
    │
    ├─→ Query children status:
    │   - bd show task-1 → closed ✓
    │   - bd show task-2 → closed ✓
    │   - bd show task-3 → closed ✓
    │
    ├─→ All children closed? YES
    │
    └─→ Decision: SUGGEST
        ├─→ Exit code: 0
        ├─→ stdout: "💡 All children closed..."
        └─→ Result: Agent sees suggestion
```

### During Single-Task Link (Mode A)
```
plan.md frontmatter:
    ---
    beads_task: bug-123
    ---

    ↓ (trigger)

beads-plan-bridge-trigger.cjs detects beads_task

    ↓ (link task)

bd update bug-123 --description="Plan: plans/260304-1700-login-fix/plan.md"

    ↓

Result: Beads issue description now includes plan path
        Agent can navigate from issue to plan and vice versa
```

### During Plan-to-Beads Bridge (Mode B)
```
plan.md (markdown table)
    ↓ (parse)
Phase data:
    {
      name: "phase-01-setup",
      description: "Setup environment",
      id: "—"  (not yet created)
    }

    ↓ (bridge creates)

bd create --type=task --title="phase-01-setup"
    ↓
Beads returns: { id: beads-task-999 }

    ↓ (add dependency)

bd dep add epic-123 → beads-task-999

    ↓ (update plan.md)

plan.md (updated table):
    {
      name: "phase-01-setup",
      description: "Setup environment",
      id: "beads-task-999"  ← NEW
    }
```

---

## Closure Matrix Decision Tree

```
User runs: bd close <issue-id>

    ↓
Parse issue type + priority:
    bd show <issue-id> --json

    ├─→ type = epic?
    │   └─→ BLOCK (impact: entire project)
    │
    ├─→ type = feature?
    │   └─→ BLOCK (impact: major feature)
    │
    ├─→ type = molecule?
    │   └─→ BLOCK (impact: workflow component)
    │
    ├─→ type = bug?
    │   └─→ BLOCK (impact: defect fixing)
    │
    ├─→ type = merge-request?
    │   └─→ BLOCK (impact: code integration)
    │
    ├─→ type = task?
    │   ├─→ priority = P0 or P1 or P2?
    │   │   └─→ BLOCK (high impact task)
    │   │
    │   └─→ priority = P3 or P4?
    │       └─→ ALLOW (low impact; OK to close directly)
    │
    ├─→ type = chore?
    │   └─→ ALLOW (maintenance; safe to close)
    │
    ├─→ type = gate?
    │   └─→ ALLOW (async coordination; safe)
    │
    └─→ type = event?
        └─→ ALLOW (milestone; safe)

If BLOCK detected, check for --force:

    ├─→ --force flag present?
    │   └─→ ALLOW (human override)
    │
    └─→ --force NOT present?
        └─→ BLOCK (policy enforced)
```

---

## Security Architecture

### Input Validation Layer

```
User input → Regex Validation → Shell-Safe Execution

1. Extract issue ID from command: "bd close issue-123"
   → ID: "issue-123"

2. Validate: VALID_ID_PATTERN.test("issue-123")
   → Pattern: /^[\w.-]+$/
   → Result: Valid (alphanumeric + underscore/hyphen/dot)

3. Execute: execFileSync('bd', ['show', 'issue-123', '--json'])
   → Safe: arguments separate from command
   → Result: Cannot inject shell commands
```

### Defense Against Common Attacks

| Attack | Prevention |
|--------|-----------|
| Shell injection: `bd close $(rm -rf /)` | ID validation before execFileSync |
| Argument spoofing: `bd close issue-123 --force` | Parse `--force` separately from ID |
| JSON injection: Malformed bd output | JSON.parse wrapped in try/catch |
| Path traversal: `plan.md ../../etc/passwd` | Use require('path').resolve() |

---

## Failure Modes & Resilience

### Graceful Degradation

| Scenario | Hook Behavior |
|----------|---|
| bd CLI not in PATH | Exit 0 (allow) |
| bd query times out | Exit 0 (allow) |
| Malformed bd JSON output | Exit 0 (allow) |
| stdin is invalid JSON | Exit 0 (allow) |
| File system error | Exit 1 (error) |

### Fail-Open Philosophy

- **For hooks:** Prefer allowing over blocking (don't break agent workflow)
- **For scripts:** Prefer failing fast (inform user of issues)
- Reasoning: Hooks are invoked many times; scripts are manual

---

## Integration Points

### 1. ClaudeKit Hook Registry
- Configured in `.claude/settings.json`
- Pre- and PostToolUse hooks automatically invoked by Claude Code
- No special ClaudeKit code needed; standard hook protocol

### 2. Beads CLI
- All scripts use `execFileSync('bd', [args])`
- No custom Beads plugins; standard bd CLI commands
- Requires bd ≥ 0.57 (preflight validates)

### 3. Plan.md Format
- Standard markdown table format
- Columns: Phase | Status | ID | Description
- Bridge script parses using regex; robust to formatting variations

### 4. File System
- Reads: plan.md, .beads/, .claude/
- Writes: .claude/settings.json, plan.md (IDs), .beads/convention.toml
- Paths: relative (project mode) or absolute (global mode)

---

## Performance Characteristics

### Command Execution Overhead
- Each bd query: ~100-200ms (network + CLI startup)
- Close guard: 1-2 bd queries per close (blocking call, acceptable)
- Epic rollup: 2-3 bd queries (non-blocking, post-execution)
- Plan bridge: N bd queries (N phases; one-time operation)

### Optimization Opportunities
- Cache bd query results within session (not yet implemented)
- Batch dependencies with single bd dep add (not yet implemented)
- Async execution for epic rollup (would complicate error handling)

---

## Testing Strategy

### Manual Validation Checklist

**Preflight Check:**
- [ ] Detects bd CLI version correctly
- [ ] Identifies missing .beads/ directory
- [ ] Checks awaiting_review status
- [ ] Auto-fixes configuration with --fix

**Close Guard Hook:**
- [ ] Blocks epic closure without --force
- [ ] Allows P3 task closure
- [ ] Allows closure with --force flag
- [ ] Gracefully handles missing bd CLI

**Epic Rollup Hook:**
- [ ] Suggests closure when all children closed
- [ ] Silent when children remain open
- [ ] Never blocks (exit 0 always)

**Plan-to-Beads Bridge:**
- [ ] Parses plan.md correctly
- [ ] Creates tasks with correct priority
- [ ] Idempotent on re-run (no duplicates)
- [ ] Updates plan.md with task IDs

---

## Deployment Architecture Summary

| Aspect | Details |
|--------|---------|
| **Installation** | Single command: `node install.cjs --target <project>` or `--global` |
| **Configuration** | Merged into existing `.claude/settings.json`; no new config files |
| **Activation** | Automatic upon ClaudeKit session start (hooks read from settings) |
| **Deactivation** | Delete hook entries from settings; hooks no longer invoked |
| **Logging** | stderr for blocks/errors; stdout for informational output |
| **Dependencies** | bd CLI ≥ 0.57; Node.js ≥ 18; bash |
| **Scope** | Per-project (--target) or global (--global) |
| **Portability** | Works on Windows, macOS, Linux (bash required) |

