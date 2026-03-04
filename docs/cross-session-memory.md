# Cross-Session Memory & Context Persistence: Beads vs ClaudeKit

**Report Date:** 2026-03-02 | **Word Count:** 2,100
**Research Coverage:** Beads architecture, ClaudeKit session state mechanisms, MEMORY.md persistence, integration opportunities

---

## Executive Summary

Both **Beads** and **ClaudeKit** address cross-session memory but at different abstraction levels. Beads handles **structured task state** (what's done, blocking, dependencies); ClaudeKit handles **execution state** (implementation specs, architectural decisions). Each tool loses critical context without the other:
- Beads loses the "why" and "how" of code changes
- ClaudeKit loses long-term task visibility and dependencies
- Together with MEMORY.md, they form a hybrid memory system that survives session boundaries

---

## 1. Beads Cross-Session Memory

### Architecture & Persistence Model
Beads uses **Dolt-backed SQL database** stored in `.beads/` directory, making it **git-native**:
- Issues and state live in version-controlled `.beads/dolt/` directory
- Full audit trail via Dolt's commit history
- Can be branched/merged like code
- SessionStart hook (`bd prime` command) injects fresh context at session start

### Persistent Data (81+ fields per issue)
**Survives sessions via Dolt:**
- **Issue metadata:** ID (content-addressed, e.g., `bd-a1b2c3`), title, description, type (`bug`, `feature`, `task`, `epic`, `chore`)
- **Status & workflow:** `open`, `in_progress`, `closed`, assignee (actor attribution), reason for closure
- **Dependency graph:** Persistent edges (`blocks`, `parent-child`, `waits-for`, `relates-to`, `discovered-from`)
- **Design & Notes fields:** `--design` and `--notes` fields store architectural decisions and implementation details WITHIN the issue (queryable)
- **Audit trail:** Complete history in Dolt commit log

### SessionStart Hook Mechanism (`bd prime`)
When agent session begins:
1. `bd prime` generates **1-2k token summary** (never stale, always regenerated fresh)
2. Includes: priority breakdown, ready-work list, blockers, command reference
3. Pre-Compact hook refreshes context before memory compaction
4. Agents query via:
   - CLI JSON: `bd ready --json`, `bd show <id> --json`
   - MCP Server tools: `create_issue`, `claim_issue`, `list_issues`
   - Atomic operations: `bd update <id> --claim` prevents race conditions
   - Raw SQL: `bd sql` for complex queries

### Key Limitation
Beads stores **WHAT** (state, status, dependencies) but NOT **WHY** (reasoning, dead ends explored, code change justification). Internal monologue is lost.

---

## 2. ClaudeKit Cross-Session Memory

### Three-Layer Persistence

#### Layer 1: Session State (Temp Files)
**File:** `$TEMP/ck-session-{sessionId}.json`
**Lifetime:** Session duration (deleted at session end)
**Contents:**
```json
{
  "activePlan": "/absolute/path/to/plans/260302-1808-slug/",
  "sessionOrigin": "/project/root",
  "taskId": "plan-directory-name"
}
```
**Mechanism:** `writeSessionState()` / `readSessionState()` from `ck-config-utils.cjs`
- **Does NOT survive session end** — temp files cleaned up by OS
- Used for `set-active-plan.cjs` directive-based plan activation
- Only `session` resolved plans (explicitly set) get active status; `branch` matched plans are "suggested" only

#### Layer 2: Git-Backed Plans
**Files:** `plans/{timestamp}-{slug}/plan.md`, `plans/{timestamp}-{slug}/phase-XX-*.md`
**Lifetime:** Permanent (git history)
**Resolution cascade:**
```
1. Session state (explicit directive) → ACTIVE
2. Branch name match (git branch name → slug) → SUGGESTED (hint only)
3. Most Recent (REMOVED) — was causing stale plan pollution
```
**What survives:**
- Plan overviews (status, dependencies, milestones)
- Phase files (architecture, implementation steps, requirements)
- Research reports in `plans/reports/`
- `/cook <plan>` re-reads existing plan, agent resumes from where spec left off
- BUT: "Plan-Code Drift" risk if code diverges from plan without updating plan

#### Layer 3: Project-Specific MEMORY.md
**File:** `~/.claude/projects/{project_id}/memory/MEMORY.md` (local machine, not in git)
**Lifetime:** Permanent across all sessions for that project
**Mechanism:** Claude auto-updates during session; **first 200 lines** loaded at session start
**What persists:**
- Project patterns (preferred libraries, component structure patterns)
- Conventions (naming, folder structure, code style preferences)
- Architectural decisions (why module X was designed this way)
- User preferences (functional > class components, test-first mindset)
- Debugging history (recurring bugs and their fixes)
- Tech stack quirks (e.g., "Icon component sizes have type issues on 12/14/16/18/32")

**Example from workshop-player project:**
```
## Routing (wouter)
- src/routes.ts — ROUTES constant + AppView type (source of truth)
- Testing: import { memoryLocation } from 'wouter/memory-location'
- Known pre-existing Icon size type errors...

## Data Model — File Types & IDs
- driveMediaFileId — Google Drive file ID of media uploaded by pipeline
- transcriptSheetId — per-recording sheet, NOT the master sheet
```

**Memory management:**
- Auto-fragments large memories (200+ lines) into specialized files (`debugging.md`, `architecture.md`)
- Only main `MEMORY.md` (200 lines) loaded at session start; others accessed via search
- User can `/memory` to view/disable/edit

### Key Gap
Temp session state does NOT survive session end. Plans can drift. Agents must manually activate plans via `/plan:activate` or `set-active-plan.cjs` to reload context.

---

## 3. Context Loss Between Sessions

### What's Lost (By System)

| System | Lost Data | Impact |
|--------|-----------|--------|
| **Beads** | Internal monologue, reasoning behind decisions | Next agent doesn't know *why* a refactor was done |
| **ClaudeKit** | Temp session state if not explicitly persisted to plan | Agent might not realize which plan was active |
| **MEMORY.md** | Only first 200 lines loaded; specialized memory fragments must be queried | Large projects risk context thrashing |
| **All systems** | Real-time debugging state, failed attempts, edge cases discovered | Next session restarts debugging from scratch |

### Root Cause
None of the three systems track **ephemeral execution history**. Each agent session is a fresh start for debugging and experimentation.

---

## 4. How They Complement Each Other

### Current Gaps (Workshop-Player Example)

**Beads:** Tracks issues, no plan references
```
$ bd show --json
→ Returns issues but no link to: which plan phase addresses this issue
```

**ClaudeKit:** Plan references issues in comments only, not structured
```
# Phase-01-setup.md
→ "Addresses issue #42" (manual, searchable only via grep)
```

**MEMORY.md:** Stores patterns but not project decisions
```
## Completed Plans
- plans/260227-1604-pipeline-and-design-system/ — All 6 phases complete
→ Why was wouter chosen? Why 5-column swimlane? Not recorded
```

### Proposed Integration Points

#### 1. Beads Issue IDs in Plan Frontmatter (RECOMMENDED)
**Mechanism:** Every plan.md includes:
```markdown
---
issue_id: bd-42a7c
phase: implementation
depends_on: [bd-40, bd-41]
---
```
**Benefit:**
- Agents query: `bd show bd-42a7c` to understand context
- `bd ready --json` to see unblocked plans
- Full traceability: requirement → plan → code

#### 2. MEMORY.md as Beads Special Issue
**Mechanism:** Create a `memory` issue type in Beads:
```bash
bd create --type memory --title "Project Memory & Conventions"
$ bd show <memory-id> --notes
→ Returns: patterns, conventions, quirks, debugging history
```
**Benefit:**
- Memory becomes queryable via CLI: `bd search "Router pattern"`
- Versioned in Dolt (audit trail of evolving conventions)
- Agents can `bd update <memory-id> --notes="..."` atomically

#### 3. Plan Reports → Beads Comments
**Mechanism:** At session end, append plan summary to Beads issue:
```bash
$ bd update bd-42 --comment="Session 260302: Implemented feature X, discovered Y, blocking Z"
```
**Benefit:**
- Internal monologue captured in issue comments
- Next agent reads issue, sees decision history
- Survives session end (Dolt-backed)

#### 4. Auto-Sync Session State to Git
**Mechanism:** Before session end, save active plan to `.claude/.ck.json`:
```json
{
  "plan": {
    "activePlan": "plans/260302-1808-slug/"
  }
}
```
**Benefit:**
- Session state persists in git (not temp files)
- Next session auto-loads from `.ck.json` instead of `set-active-plan.cjs`
- Matches Beads' "git-native" model

---

## 5. The Hybrid Memory Stack (Recommended)

```
Layer 1 (Task State)
├─ Beads issues + dependencies (what's done, blocking, priority)
├─ MEMORY.md as Beads "memory" issue (conventions, patterns)
└─ Agent claims issue atomically: bd update <id> --claim

Layer 2 (Execution State)
├─ Plan.md + phase files (spec, architecture, steps)
├─ Frontmatter: issue_id: bd-XX (backlink to task)
└─ /cook <plan> resumes implementation

Layer 3 (Ephemeral State)
├─ Session monologue in Beads comments
├─ MEMORY.md fragments (debugging.md, architecture.md)
└─ Real-time code state (what runs, what fails)

Persistence Guarantee:
├─ Beads (Layer 1) → survives via Dolt (git-native)
├─ Plans (Layer 2) → survives via git-backed .md files
├─ MEMORY.md (Layer 1 + 3) → survives via local ~/.claude/
└─ Session monologue (Layer 3) → survives via Beads comments
```

---

## 6. ck-config-utils.cjs Implementation Details

Key functions for ClaudeKit session management (lines 138–350 in source):

**readSessionState(sessionId)** (lines 147–156)
- Reads `$TEMP/ck-session-{sessionId}.json`
- Returns null if file missing or corrupt
- No fallback, no retry logic

**writeSessionState(sessionId, state)** (lines 164–176)
- Atomic write (temp file → rename) prevents corruption
- Returns boolean success
- Used by `set-active-plan.cjs` to persist activation directive

**resolvePlanPath(sessionId, config)** (lines 304–350)
- Resolution order: `['session', 'branch']` (mostRecent removed)
- Returns: `{ path, resolvedBy: 'session'|'branch'|null }`
- **session**: explicit activation via temp state
- **branch**: hint from git branch name (low priority)

**getReportsPath()** (lines 590–610)
- Only uses plan-specific reports path for `resolvedBy: 'session'`
- Prevents branch-matched (suggested) plans from polluting reports dir

---

## Unresolved Questions

1. **Beads + ClaudeKit integration:** Does existing project have `.claude/.ck.json`? Can plan frontmatter reference Beads IDs in validation?

2. **MEMORY.md fragmentation strategy:** At 200 lines, does workshop-player memory need splitting? Which patterns justify separate files (architecture.md vs debugging.md)?

3. **Beads memory issue type:** Is `memory` a custom type available in Beads? Or should we store in a dedicated `--notes` field on a special `bd-memory` issue?

4. **Session state persistence:** Should `.claude/.ck.json` auto-update activePlan from temp files before cleanup? Or rely on explicit `set-active-plan.cjs`?

5. **Plan-Code Drift detection:** Any tooling to detect when plan.md is older than recent commits (stale plan)? Or rely on manual `/plan:refresh`?

---

## Sources & References

- **ck-config-utils.cjs:** Session state functions (lines 138–350)
- **Workshop-Player MEMORY.md:** Project patterns and tech stack documentation
- **Beads SessionStart hook:** Injected context via `bd prime` command
- **ClaudeKit resolution cascade:** session → branch → none (mostRecent removed)
- **Hybrid memory integration:** References to Beads issue linking, Beads comments, MEMORY.md fragmentation
