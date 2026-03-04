# Human-as-PM, AI-as-Developer: Beads + ClaudeKit + Agent Teams Integration

**Date:** 2026-03-02 | **Updated:** 2026-03-04 | **Status:** Research Complete (Addendum added)

---

## Executive Summary

Three tools solve three different problems. None overlaps cleanly with the others — they're complementary layers:

| Layer | Tool | Scope | Persistence |
|-------|------|-------|-------------|
| **Project Memory** | Beads (`bd`) | Epics, tasks, dependencies, cross-session state | Permanent (Dolt DB + git sync) |
| **Session Planning** | ClaudeKit (`/plan`, `/cook`) | Research → plan → implement → test → review → finalize | Session-scoped (temp files + plan files) |
| **Parallel Execution** | Agent Teams (`TeamCreate`, `SendMessage`) | Multi-agent coordination within single session | In-memory only (dies with session) |

**Core thesis:** Beads is the **persistent brain** (weeks/months), ClaudeKit is the **workflow engine** (hours), Agent Teams is the **parallel muscle** (minutes). Connecting them creates a full lifecycle: Human creates/prioritizes in Beads → ClaudeKit plans execution → Agent Teams parallelizes work → results flow back to Beads.

**Feasibility verdict:** YES, achievable with ~3 integration hooks + 1 custom agent definition. No new tools needed. Estimated effort: 2-3 days.

---

## The Gap Analysis

### What Each Tool Does NOT Do

| Capability | Beads | ClaudeKit | Agent Teams |
|-----------|-------|-----------|-------------|
| Cross-session memory | **YES** | NO (session-scoped) | NO (dies with session) |
| Structured planning (phases, research) | NO (flat issues) | **YES** | NO |
| Parallel agent execution | NO | Limited (`/cook --parallel`) | **YES** |
| Human review gates | NO | **YES** (4 review gates) | NO |
| Dependency tracking | **YES** (7 dep types) | Limited (phase N+1 blocks N) | YES (blockedBy) |
| Dashboard / visibility | YES (`bd stats`, TUI) | YES (`/kanban`) | NO |
| Git sync | **YES** (Dolt + git hooks) | NO (file-based only) | NO |
| Multi-machine | **YES** (federation) | NO | NO |

### The Three Gaps to Bridge

1. **Beads → ClaudeKit:** When session starts, agent needs to pick Beads issues and feed them into ClaudeKit's planning workflow
2. **ClaudeKit → Agent Teams:** When plan has parallel phases, `/cook --parallel` should spawn Agent Teams instead of sequential subagents
3. **Agent Teams → Beads:** When teammates complete tasks, results must flow back to Beads (`bd close`)

---

## The Integration Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    HUMAN (PM Role)                           │
│  - Creates epics/tasks in Beads (bd create)                 │
│  - Sets priorities (bd update --priority)                   │
│  - Reviews at ClaudeKit gates                               │
│  - Approves PRs                                             │
└──────────────┬──────────────────────────────────┬───────────┘
               │ bd ready --json                  │ Review gates
               ▼                                  │
┌──────────────────────────┐                      │
│   BEADS (Project Memory) │                      │
│  ┌────────────────────┐  │                      │
│  │ Epics & Tasks      │  │   ◄── bd close ──┐  │
│  │ Dependencies       │  │                   │  │
│  │ Cross-session state│  │                   │  │
│  └────────────────────┘  │                   │  │
└──────────┬───────────────┘                   │  │
           │ Session start:                    │  │
           │ bd ready --json                   │  │
           ▼                                   │  │
┌──────────────────────────────────────────┐   │  │
│  CLAUDEKIT (Workflow Engine)             │   │  │
│                                          │   │  │
│  /plan:hard  → Research + Deep Plan      │   │  │
│  /plan:parallel → Parallel Plan          │   │  │
│  /cook --auto → Execute with auto-gates  │◄──┘  │
│  /cook --interactive → Human review  ────┼──────┘
│                                          │
│  Workflow:                               │
│  [Research] → [Plan] → [Implement] →     │
│  [Test] → [Review] → [Finalize]         │
└──────────┬───────────────────────────────┘
           │ /cook --parallel spawns
           ▼
┌──────────────────────────────────────────┐
│  AGENT TEAMS (Parallel Execution)        │
│                                          │
│  Lead Agent ──┬── Teammate A (phase-01)  │
│               ├── Teammate B (phase-02)  │
│               └── Teammate C (phase-03)  │
│                                          │
│  Each teammate: implement → bd close     │
└──────────────────────────────────────────┘
```

---

## Concrete Workflow: End-to-End

### Phase 0: Human Plans in Beads (Async, Anytime)

Human creates project structure directly in Beads:

```bash
# Human creates epic
bd create --title="User Authentication System" \
  --description="OAuth2 + session management for student player" \
  --type=feature --priority=1

# Human creates tasks under epic
bd create --title="Setup OAuth2 provider config" --type=task --priority=2
bd create --title="Implement login/logout flow" --type=task --priority=2
bd create --title="Add session middleware" --type=task --priority=2
bd create --title="Write auth integration tests" --type=task --priority=3

# Human sets dependencies
bd dep add beads-xxx2 beads-xxx1  # login depends on OAuth config
bd dep add beads-xxx3 beads-xxx2  # middleware depends on login
bd dep add beads-xxx4 beads-xxx3  # tests depend on middleware
```

### Phase 1: Session Start → Beads Context Injection

Already works via `bd setup claude` SessionStart hook. Agent sees:

```
# Beads Context (bd prime)
Priority breakdown: P1: 1 epic, P2: 3 tasks, P3: 1 task
Ready work: beads-xxx1 "Setup OAuth2 provider config" (P2, unblocked)
Blocked: beads-xxx2 (by beads-xxx1), beads-xxx3 (by beads-xxx2)...
```

### Phase 2: Human Triggers Planning

Human says: *"Plan the auth feature from beads ready tasks"*

Agent workflow:
```
1. bd ready --json → get unblocked tasks
2. /plan:hard "Implement [task title] per Beads [task id]"
   → Researchers investigate OAuth2 patterns
   → Planner creates phases in plans/{date}-auth-system/
3. Human reviews plan at gate
4. Agent: bd update beads-xxx1 --status=in_progress
```

### Phase 3: Human Triggers Execution

Human says: *"/cook plans/{date}-auth-system/plan.md --auto"*

For sequential tasks:
```
Cook executes phases 1→2→3→4 sequentially
Each phase completion → bd close beads-xxxN
Dependencies auto-unblock next task in Beads
```

For parallel-safe tasks (independent phases):
```
Cook detects parallel opportunities
Spawns Agent Team with 2-3 teammates
Each teammate works in isolation (worktree optional)
Each teammate → bd close on completion
```

### Phase 4: Finalize → Beads Sync

Cook's Step 6 (Finalize) includes:
```
1. project-manager → update plan status
2. docs-manager → update docs
3. git-manager → commit + push
4. [NEW] bd close beads-xxx1 beads-xxx2 ... (close all completed)
5. [NEW] bd sync (push to Dolt remote)
```

### Phase 5: Next Session

New session starts, `bd prime` shows:
```
Completed: beads-xxx1 "Setup OAuth2 provider config" (closed 2h ago)
Ready: beads-xxx2 "Implement login/logout flow" (unblocked, was blocked by xxx1)
```

Human says: *"Continue with the auth feature"* → cycle repeats.

---

## Implementation Plan: What to Build

### Integration Point 1: `beads-bridge` Hook (Session Start Enhancement)

**What:** Custom hook that enriches session context with structured Beads data.

**Why:** Current `bd prime` gives prose summary. Agent needs structured JSON to auto-map Beads issues to ClaudeKit plans.

**How:** Add to `~/.claude/hooks/beads-session-bridge.cjs`:

```javascript
// Pseudocode
const beadsReady = execSync('bd ready --json').toString();
const beadsInProgress = execSync('bd list --status=in_progress --json').toString();

// Inject as structured context
console.log('## Beads Work Queue');
console.log(`Ready tasks: ${JSON.parse(beadsReady).length}`);
console.log(`In-progress: ${JSON.parse(beadsInProgress).length}`);
// ... format for agent consumption
```

**Effort:** ~2 hours. Low risk.

### Integration Point 2: `/cook` Finalize Step Enhancement

**What:** Extend Cook's Step 6 (Finalize) to close Beads issues.

**How:** Two options:

**Option A — Custom Agent Definition (Recommended):**

Create `~/.claude/agents/beads-manager.md`:
```markdown
---
name: beads-manager
description: Manages Beads issue lifecycle during workflow
tools: [Bash, Read]
---

# Beads Manager Agent

Close completed Beads issues and sync state.

## Instructions
1. Receive list of completed task IDs from lead agent
2. Run `bd close <id1> <id2> ...` for all completed tasks
3. Run `bd sync` if remote configured
4. Report status back
```

Then reference in Cook's finalize step via custom hook or skill extension.

**Option B — Direct CLI in Cook Workflow:**

Agent already has Bash access. After Cook's Step 6, agent runs:
```bash
bd close beads-xxx1 --reason="Completed in plan {plan-name}, phase {N}"
bd close beads-xxx2 --reason="Completed in plan {plan-name}, phase {N}"
```

No code changes needed — just establish convention via CLAUDE.md instructions.

**Effort:** Option A: ~4 hours. Option B: ~30 minutes (just documentation).

### Integration Point 3: Agent Teams + Beads Coordination

**What:** When `/cook --parallel` spawns Agent Teams, each teammate should claim and close Beads issues.

**How:** In the teammate's prompt, include:
```
You are working on Beads issue beads-xxx1: "[title]"
When you complete your phase:
1. Run: bd close beads-xxx1 --reason="Completed phase {N}"
2. Mark your task as completed via TaskUpdate
```

This requires no code changes — it's prompt engineering in the `/cook --parallel` skill's subagent-patterns.

**Effort:** ~1 hour (prompt template update).

### Integration Point 4: CLAUDE.md Convention (Zero Code)

**What:** Document the Beads→ClaudeKit→Teams workflow in project CLAUDE.md.

```markdown
## Beads Integration Protocol

### Starting Work
1. Check `bd ready` output in session context
2. Use `/plan:hard` or `/plan:parallel` for ready Beads tasks
3. Reference Beads issue ID in plan frontmatter: `issue: beads-xxx1`

### During Execution
1. `bd update <id> --status=in_progress` when starting
2. `/cook` executes the plan
3. Each phase maps to a Beads task when applicable

### Completing Work
1. `bd close <id> --reason="..."` for each completed task
2. `git push` (mandatory)
3. `bd sync` (if Dolt remote configured)
```

**Effort:** ~30 minutes. Zero risk.

---

## Comparison: With vs Without This Integration

| Scenario | Without Integration | With Integration |
|----------|-------------------|-----------------|
| **Session start** | Agent sees `bd prime` prose, must manually decide what to work on | Agent sees structured Beads queue, auto-suggests next task |
| **Planning** | Human must manually tell agent what to plan | Agent reads Beads ready queue, proposes plan for top-priority unblocked tasks |
| **Execution** | Cook runs, no connection to Beads state | Cook phases map to Beads tasks, auto-close on completion |
| **Cross-session** | Agent starts fresh, re-reads everything | Agent runs `bd ready`, sees exactly where project left off |
| **Parallel work** | Agent Teams' tasks die with session | Teammates close Beads issues, progress persists |
| **Human visibility** | Must run `bd stats` manually | Dashboard shows real-time progress as agents close tasks |

---

## Risk Assessment

### Low Risk
- **CLAUDE.md conventions** — Zero code, just documentation
- **Beads CLI in Cook finalize** — Agent already has Bash, just runs `bd close`
- **Beads SessionStart hook** — Already exists via `bd setup claude`

### Medium Risk
- **Custom beads-bridge hook** — New code in hooks/, but fail-open design (exit 0 on error)
- **Agent Teams prompt engineering** — Teammates might forget to `bd close`; mitigate with explicit instructions

### Known Limitations
1. **No bidirectional sync** — Beads changes don't auto-trigger ClaudeKit plans. Human must initiate.
2. **No conflict prevention** — Two agents might try to claim same Beads issue. Mitigate with `bd update --claim` atomic operation.
3. **Dolt server dependency** — Beads requires running Dolt server. If server down, `bd` commands fail. Mitigate: start Dolt in session-init hook.
4. **Token overhead** — Adding Beads JSON to session context uses ~1-2k tokens. Acceptable.

---

## Recommended Approach: Phased Rollout

### Phase 1: Convention Only (Day 1) — Zero Code
1. Update CLAUDE.md with Beads integration protocol
2. Ensure `bd setup claude` hooks installed
3. Establish convention: plan frontmatter includes `issue: beads-xxx`
4. Manual `bd close` after `/cook` finishes

### Phase 2: Automated Bridge (Day 2) — Light Code
1. Create `beads-session-bridge.cjs` hook for structured context
2. Add `bd close` to Cook finalize convention (Option B)
3. Test end-to-end: `bd ready` → `/plan:hard` → `/cook --auto` → `bd close`

### Phase 3: Full Automation (Day 3) — Agent Integration
1. Create `beads-manager` agent definition
2. Integrate into Cook's Step 6 finalize (alongside project-manager, docs-manager, git-manager)
3. Add Beads issue assignment to `/cook --parallel` teammate prompts
4. Auto-start Dolt server in session-init if not running

---

## Architecture Diagram: Data Flow

```
Human PM                    Beads (Dolt DB)                 ClaudeKit                    Agent Teams
   │                            │                               │                            │
   │── bd create ──────────────►│                               │                            │
   │── bd dep add ─────────────►│                               │                            │
   │── bd update --priority ───►│                               │                            │
   │                            │                               │                            │
   │   "Plan the auth feature"  │                               │                            │
   │────────────────────────────┼──────────────────────────────►│                            │
   │                            │◄── bd ready --json ───────────│                            │
   │                            │── [ready tasks JSON] ────────►│                            │
   │                            │                               │── /plan:hard ──►           │
   │                            │                               │◄── plan.md ────            │
   │◄── Review Gate ────────────┼───────────────────────────────│                            │
   │── "Approved" ─────────────►│                               │                            │
   │                            │                               │── /cook --auto             │
   │                            │◄── bd update --claim ─────────│                            │
   │                            │                               │                            │
   │                            │                               │── TeamCreate ─────────────►│
   │                            │                               │── Agent(teammate A) ──────►│
   │                            │                               │── Agent(teammate B) ──────►│
   │                            │◄── bd close (teammate A) ─────┼────────────────────────────│
   │                            │◄── bd close (teammate B) ─────┼────────────────────────────│
   │                            │                               │◄── TaskUpdate(complete) ───│
   │                            │                               │                            │
   │                            │                               │── Step 6: Finalize         │
   │                            │◄── bd close (remaining) ──────│                            │
   │                            │◄── bd sync ───────────────────│                            │
   │                            │                               │── git push ────────────────│
   │                            │                               │                            │
   │◄── bd stats ──────────────►│                               │                            │
   │   (Human checks dashboard) │                               │                            │
```

---

## Overlap Analysis: Beads vs Plan.md

### The Overlap Problem

Both systems track "tasks" with status and dependencies:

| Dimension | Beads Issue | ClaudeKit Plan Phase |
|-----------|-------------|---------------------|
| **Granularity** | Feature/epic level ("Sync Engine Extraction") | Implementation detail ("Create tsup config, extract port interfaces, write tests") |
| **Status** | `open → in_progress → closed` | `pending → in_progress → completed` |
| **Dependencies** | `bd dep add child parent` (7 dep types) | Phase table in plan.md ("Phase 4 depends on Phase 3") |
| **Priority** | P0-P4 | Per-phase effort estimate |
| **Persistence** | Permanent (Dolt DB, cross-session, cross-machine) | File-based (plan.md lives in git, session state in temp) |
| **Consumers** | Human PM + Agent at session start | Agent during `/cook` execution |

If you create a Beads task "Implement Phase 1: Project Scaffolding" AND have `phase-01-project-scaffolding.md` — you're tracking the same work in two places. This is the duplication to eliminate.

### Resolution: Beads = Status Token, Plan.md = Implementation Spec

**They serve different purposes:**

> **Plan.md** = the *how* (what to code, which files, architecture decisions, code snippets)
> **Beads issue** = the *status* (open/closed, who's working, what's blocked, cross-session memory)

Plan files are consumed by the agent during `/cook` execution for implementation detail. Beads issues are consumed by the human PM for visibility and by the agent at session start for context recovery.

### Solution: Beads as Parent, Plan Phases as Sub-tasks

**One-way sync: Plan.md → Beads (never reverse)**

```
/plan creates plan.md  ──parse phases──►  bd create (sub-tasks)
                                              │
/cook executes phase   ──on complete──►  bd close (sub-task)
                                              │
All sub-tasks closed   ──auto-detect──►  bd close (parent epic)
```

**Natural hierarchy mapping:**

```
Beads Epic: "Sync Engine Extraction" (beads-abc) ← Human created
  │
  ├── beads-abc.1  "Phase 1: Project Scaffolding"    ← auto from phase-01
  ├── beads-abc.2  "Phase 2: Cloud Adapters"          ← auto from phase-02
  ├── beads-abc.3  "Phase 3: P2P Leader Election"     ← auto from phase-03
  ├── beads-abc.4  "Phase 4: CRDT Resolution"         ← auto from phase-04
  └── ...
```

**Dependencies from plan.md get mirrored to Beads:**
```bash
# From plan.md: "Phase 4 depends on Phase 3"
bd dep add beads-abc.4 beads-abc.3
# From plan.md: "Phase 2 parallelizable with Phase 3, both depend on Phase 1"
bd dep add beads-abc.2 beads-abc.1
bd dep add beads-abc.3 beads-abc.1
```

**Result:** `bd ready` auto-shows which phases are unblocked — no need to read plan.md to determine execution order.

### Cook Granularity: Cook Phase, NOT Epic

```bash
# WRONG: cook the epic (too broad, no implementation detail)
/cook "Implement Sync Engine"

# RIGHT: cook individual phase file (has exact steps, files, architecture)
/cook plans/260302-sync-engine/phase-01-project-scaffolding.md --auto
```

Each phase file contains the *entire implementation spec* — file lists, code architecture, numbered steps, success criteria. The epic in Beads is just a progress container.

### The Bridge Script (Plan → Beads Sub-tasks)

Runs once after `/plan` completes. Parses plan.md phase table, creates Beads sub-tasks:

```bash
# Bridge pseudocode (run after /plan:hard completes)

# 1. Parse plan.md phase table
PHASES=$(grep -E '^\| [0-9]' plan.md)

# 2. Create sub-tasks in Beads for each phase
for phase in $PHASES; do
  PHASE_NUM=$(echo $phase | awk '{print $2}')
  PHASE_TITLE=$(echo $phase | awk -F'|' '{print $3}')
  PHASE_EFFORT=$(echo $phase | awk -F'|' '{print $4}')

  bd create \
    --title="Phase $PHASE_NUM: $PHASE_TITLE" \
    --description="Plan: plans/{date}-{slug}/phase-$PHASE_NUM-*.md" \
    --type=task --priority=2
done

# 3. Mirror dependencies from plan.md Key Dependencies section
bd dep add beads-abc.4 beads-abc.3   # Phase 4 depends on 3
bd dep add beads-abc.5 beads-abc.1   # Phase 5 depends on 1-4
```

### Full Execution Cycle

```
STEP 1 — Human creates epic:
  bd create "Sync Engine Extraction" --type=feature --priority=1
  → beads-abc

STEP 2 — Agent plans:
  /plan:hard "Plan beads-abc: Sync Engine Extraction"
  → plans/260302-sync-engine/plan.md (8 phases)

STEP 3 — Bridge: plan → Beads sub-tasks (run once):
  Parse plan.md → bd create per phase → bd dep add mirrors deps
  → beads-abc.1 through beads-abc.8

STEP 4 — Execute per-phase (can span multiple sessions):
  bd ready → "beads-abc.1: Phase 1 Project Scaffolding (unblocked)"
  bd update beads-abc.1 --status=in_progress
  /cook plans/.../phase-01.md --auto
  bd close beads-abc.1 --reason="Completed, all tests pass"

  [next session or immediately]
  bd ready → "beads-abc.2, beads-abc.3 (now unblocked, parallel-safe)"
  /cook plans/.../phase-02.md --auto  (or use Agent Teams for parallel)
  bd close beads-abc.2
  ... repeat

STEP 5 — Epic complete:
  All beads-abc.1 through beads-abc.8 closed
  bd close beads-abc --reason="All 8 phases complete, PR merged"
```

### Where Each Tool is Source of Truth

| Data | Source of Truth | Why |
|------|----------------|-----|
| What tasks exist | **Beads** | Persistent, cross-session, human-visible |
| Task status (open/blocked/done) | **Beads** | Cross-session, `bd ready` for agent context recovery |
| What to implement (steps, files, architecture) | **Plan.md** | Detailed spec, consumed by `/cook` |
| Execution order within session | **Beads** (`bd ready`) | Dependency graph resolves automatically |
| Human priority decisions | **Beads** (P0-P4) | Human sets, agent respects |
| Research findings | **ClaudeKit** (reports/) | Session-scoped, feeds into plan creation |

---

## Cross-Session Memory: How Beads & ClaudeKit Complement Each Other

### The Three Memory Layers

Each tool persists different types of knowledge. None alone covers the full "context recovery" problem:

```
Layer 1: TASK STATE (Beads — Dolt DB)
├─ What's done, what's blocked, dependencies, priorities
├─ Notes/design fields: bd update <id> --notes="..." --design="..."
├─ Closure reasons: bd close <id> --reason="Implemented in PR #42"
├─ Audit trail: full Dolt commit history
└─ Persistence: permanent, cross-session, cross-machine (git sync)

Layer 2: EXECUTION SPEC (ClaudeKit — git-backed plan files)
├─ Architecture decisions, file lists, implementation steps
├─ Research reports: plans/{slug}/research/*.md
├─ Phase files: plans/{slug}/phase-XX-*.md (the actual "how")
├─ Persistence: permanent in git (but session state is temp-only)
└─ Resume: /cook plans/.../phase-XX.md re-reads existing spec

Layer 3: PROJECT KNOWLEDGE (MEMORY.md — local Claude storage)
├─ Patterns, conventions, tech stack quirks
├─ User preferences, recurring bug fixes
├─ First 200 lines auto-loaded at session start
├─ Persistence: permanent on local machine (NOT in git)
└─ Limit: 200 lines loaded; fragments for large projects
```

### What Survives vs What Dies

| Data Type | Beads | ClaudeKit Plans | MEMORY.md |
|-----------|-------|-----------------|-----------|
| Task status (done/blocked) | **Survives** | N/A | N/A |
| Dependencies graph | **Survives** | In plan table only | N/A |
| Architecture decisions | In `--design` field | **In phase files** | Summary only |
| Implementation steps | N/A | **In phase files** | N/A |
| Research findings | N/A | **In reports/** | N/A |
| Code patterns/conventions | N/A | N/A | **Survives** |
| Active plan pointer | N/A | **DIES** (temp file) | N/A |
| Session debugging context | N/A | **DIES** | N/A |
| Internal monologue/reasoning | **DIES** | **DIES** | **DIES** |

**Critical gap:** Internal monologue (why decisions were made, what was tried and failed, edge cases discovered) is lost by ALL three systems.

### How They Support Each Other

**Session start — context recovery flow:**
```
1. bd prime (SessionStart hook)
   → "5 tasks open, 2 blocked, beads-abc.3 ready (P1)"
   → Agent knows WHAT to work on

2. MEMORY.md auto-loaded (first 200 lines)
   → "wouter for routing, shadcn/ui for components, Icon component has size type bugs"
   → Agent knows project CONVENTIONS

3. Agent reads plan.md (from Beads issue reference or /cook path)
   → Phase-03 has implementation steps, file lists, architecture
   → Agent knows HOW to implement

4. Agent reads Beads notes: bd show beads-abc.3 --json
   → notes: "Previous session tried approach X, failed because Y"
   → Agent knows what NOT to repeat
```

**Session end — context persistence flow:**
```
1. bd close beads-abc.3 --reason="Completed. Key decisions: chose X over Y because Z"
   → Task state + decision rationale persists in Beads

2. Plan phase status updated to "completed" by project-manager subagent
   → Execution spec archived in git

3. MEMORY.md updated with new patterns discovered
   → "DexieLocalAdapter needs generic <T extends { id: string } & SyncMeta>"

4. git push → plan files + code changes in git history
   → Everything except Beads DB is in git
```

### The Missing Piece: Session Monologue → Beads

The one integration that maximizes cross-session value:

**Before session ends, agent writes session summary to Beads:**
```bash
bd update beads-abc.3 --notes="Session 260302:
- Tried tsup bundler, works for ESM+CJS dual output
- DexieLocalAdapter generic extraction: removed 4 editorial-specific types
- Discovered: peer deps (react, yjs) must NOT be bundled
- Blocker resolved: subpath exports prevent tree-shaking from barrels
- Next: Phase 4 (CRDT) depends on Yjs layer from this phase"
```

Next session, agent reads `bd show beads-abc.4 --json` → sees parent's notes → knows full context without re-exploring the codebase.

### ClaudeKit Session State Gap

**Problem:** ClaudeKit's active plan pointer lives in `$TEMP/ck-session-{id}.json` — dies with session.

**Current workaround:** `/cook plans/.../phase-XX.md` explicitly passes path (no session state needed).

**Better:** Reference plan path in Beads issue description:
```bash
bd update beads-abc --description="Plan: plans/260302-sync-engine/plan.md"
```
Agent reads Beads → gets plan path → `/cook` that path. No temp file dependency.

---

## Parallel Execution: Worktrees + Auto-Orchestration

### Git Worktree for Parallel Agents

**Core pattern:** Each agent teammate gets its own worktree (isolated branch + directory), sharing `.git` objects (no history duplication).

```
Main Worktree (lead agent on main)
├── .claude/worktrees/phase-01/ → branch feat/phase-01 (Worker A)
├── .claude/worktrees/phase-02/ → branch feat/phase-02 (Worker B)
└── .claude/worktrees/phase-03/ → branch feat/phase-03 (Worker C)
```

**Key specs:**
- Creation: 50-200ms (hard link, not clone)
- Disk per worktree: ~100MB with pnpm CAS (vs ~500MB without)
- 50+ worktrees sustainable on 256GB machine
- Claude Code `isolation: "worktree"` parameter on Agent tool auto-creates

**Conflict prevention:** File ownership boundaries per phase (Worker A: `src/auth/`, Worker B: `src/ui/`). Plan phases naturally scope to different directories.

### Auto-Orchestration: Beads-Driven Agent Spawning

**The loop:**
```
bd ready --json → filter priority → bd update --claim (atomic) → spawn worker → bd close → next task unblocks
```

**Race condition prevention:** Beads' `--claim` uses Dolt ACID transactions — first-claim-wins, no distributed locks needed.

**Three trigger mechanisms (from simplest to most complex):**

| Trigger | Mechanism | Best For |
|---------|-----------|----------|
| **Human-initiated** | User says "work on beads-abc.1" | Daily development |
| **GitHub Actions cron** | Every 15-30min: `bd ready --json` → spawn agent | Overnight batch processing |
| **Beads git hook** | Post-commit on `.beads/` changes → trigger | Real-time auto-response |

**GitHub Actions cron example:**
```yaml
on:
  schedule:
    - cron: '*/30 * * * *'
jobs:
  orchestrate:
    steps:
      - run: |
          TASK=$(bd ready --json | jq -r '.[0]')
          bd update "$(echo $TASK | jq -r '.id')" --claim
          claude -p "Execute: $(echo $TASK | jq -r '.title')" --output-format json
```

### Hierarchical Pattern: Planner → Workers → Judge

**Scales to 5+ parallel agents:**

```
Planner Agent (reads bd ready → creates plan phases)
  ├── Worker A (phase-01, worktree, feat/phase-01)
  ├── Worker B (phase-02, worktree, feat/phase-02)
  ├── Worker C (phase-03, worktree, feat/phase-03)
  └── Judge Agent (reviews each worker's branch against success criteria)
       ├── Pass → approve for merge
       └── Fail → send back to worker with feedback

Planner (final): merge all branches → integration test → bd close → git push
```

**vs simple delegation:** Judge independently verifies (workers don't self-review), structured feedback loops prevent rework, file scoping per worker reduces conflict surface.

### Merge Strategy

**Per-worktree PR (recommended for visibility):**
1. Each worker pushes to `feat/phase-XX` branch → auto PR
2. Judge reviews each PR independently
3. Planner merges approved PRs to main sequentially

**Single integration merge (simpler):**
1. All workers push to distinct branches
2. Planner creates single integration branch merging all
3. Judge reviews combined diff
4. Single merge to main

### Auto-Unblocking Workflow

```
beads-abc.1 (Phase 1: Setup) ← Worker A executing
  │ completes → bd close beads-abc.1
  │
  ├── beads-abc.2 (Phase 2, blocked by .1) → NOW READY
  │     └── Worker B auto-spawned (or next cron cycle picks up)
  │
  └── beads-abc.3 (Phase 3, blocked by .1) → NOW READY
        └── Worker C auto-spawned (parallel with Worker B)
```

Beads' `bd ready --json` automatically filters to only unblocked tasks — no manual dependency checking.

---

## Addendum: The `bd close` Premature Closure Problem (2026-03-04)

### The Problem

The original research (sections "Integration Point 2" and "Integration Point 3") describes agents running `bd close beads-xxx1 --reason="Completed phase {N}"` after `/cook` finishes. **This is architecturally flawed.**

**`bd close` immediately sets status to `closed`.** There is NO intermediate verification state. The issue is done, period. But the reality is: AI agent says "done" ≠ actually done. Human must verify code correctness, test coverage, edge cases, and business requirements.

**Verified from CLI:**
```
$ bd close --help
→ "Close one or more issues"
→ Flags: --reason, --continue, --suggest-next, --force
→ NO --pending-review, --needs-verification, or --draft flags
```

Beads core status model: `open → in_progress → closed`. No review state between `in_progress` and `closed`.

### Beads' Built-in Solutions (3 mechanisms)

Beads doesn't have a "pending_review" status, but it has **three mechanisms** that solve this properly:

#### 1. `bd gate` — Async Coordination Gates (BEST FIT)

Gates are async wait conditions that **block workflow steps**. Type `human` requires manual resolution.

```bash
# Agent finishes phase → instead of bd close, creates a human gate
bd gate add-waiter beads-xxx1 --type=human --reason="Phase 1 code ready for review"

# Human verifies → resolves gate
bd gate resolve <gate-id>

# Gate resolution triggers: bd close beads-xxx1 (or next workflow step)
```

Gate types available:
| Type | Trigger | Use Case |
|------|---------|----------|
| `human` | Manual `bd gate resolve` | Human code review |
| `gh:pr` | PR merge event | Close after PR approved+merged |
| `gh:run` | GitHub Actions pass | Close after CI passes |
| `timer` | Timeout expiry | Auto-close after N days if no objection |
| `bead` | Cross-rig bead closes | Cross-project dependency |

**`gh:pr` is the ideal pattern:** Agent creates PR → gate waits for merge → issue auto-closes only after human approves PR.

#### 2. `bd set-state` — Operational State Dimensions

Atomic state-setting with event trail. Custom dimensions like `review:pending`.

```bash
# Agent finishes work → sets review state (issue stays OPEN)
bd set-state beads-xxx1 review=pending --reason="Phase 1 complete, awaiting human verification"

# Human reviews → transitions state
bd set-state beads-xxx1 review=approved --reason="Code verified, tests pass"

# Then close
bd close beads-xxx1 --reason="Approved by human reviewer"
```

State labels follow `<dimension>:<value>` convention (e.g., `review:pending`, `review:approved`, `review:rejected`). Each change creates an event bead (full audit trail).

#### 3. `bd label` — Simple Label-Based Workflow

Lightest approach. Agent adds label, human removes + closes.

```bash
# Agent finishes → labels instead of closing
bd label add beads-xxx1 needs-review

# Human reviews → closes
bd label remove beads-xxx1 needs-review
bd close beads-xxx1 --reason="Human verified"
```

Can filter: `bd list --label needs-review` to see all pending-review items.

### Recommended Pattern: Gate + PR Merge

**The gold standard for AI-agent-driven development:**

```
Agent completes work
  │
  ├── git commit + git push (to feature branch)
  ├── gh pr create (PR with phase summary)
  ├── bd set-state beads-xxx1 review=pending
  └── bd gate add-waiter beads-xxx1 --type=gh:pr  ← BLOCKS close
       │
       │  [Human reviews PR]
       │  [Human approves + merges PR]
       │
       └── Gate auto-resolves → bd close beads-xxx1  ← ONLY NOW
```

**Why this works:**
- Agent cannot prematurely close (gate blocks it)
- Human reviews actual code diff in PR (not just agent's claim)
- CI runs in PR (automated verification layer)
- Close only happens after merge (ground truth)
- Full audit trail: event beads + git history + PR comments

### Corrected Workflow: What Should Replace `bd close` in Cook

**WRONG (original research):**
```bash
# In /cook finalize step:
bd close beads-xxx1 --reason="Completed phase 1"  # ← premature!
```

**RIGHT (corrected):**
```bash
# In /cook finalize step:
git push -u origin feat/phase-01
gh pr create --title "Phase 1: OAuth2 config" --body "Closes beads-xxx1"
bd set-state beads-xxx1 review=pending --reason="PR created, awaiting review"
# DO NOT bd close — gate/human will close it
```

**For simpler workflows (no PR-based):**
```bash
# Agent marks as needing review
bd label add beads-xxx1 needs-review
bd update beads-xxx1 --notes="Session 260304: Phase 1 complete. Files: src/auth/*"
# Human runs: bd close beads-xxx1 after verification
```

### Impact on Integration Points (from original research)

| Integration Point | Original Design | Corrected Design |
|---|---|---|
| **Point 2: Cook Finalize** | `bd close` per phase | `bd set-state review=pending` + create PR |
| **Point 3: Agent Teams** | Teammates run `bd close` | Teammates run `bd set-state review=pending` |
| **Point 4: CLAUDE.md Convention** | "Agent closes after cook" | "Agent proposes, human closes" |
| **Auto-Orchestration** | `bd close → unblocks next` | `gate resolve → bd close → unblocks next` |

### Tradeoff: Automation Speed vs Safety

| Approach | Speed | Safety | Best For |
|----------|-------|--------|----------|
| Agent `bd close` directly | Fast (auto-unblock) | Low (no verification) | Trusted trivial tasks, CI-verified-only |
| `bd set-state` + human close | Medium | High | Default for all work |
| `bd gate --type=gh:pr` | Slow (PR cycle) | Highest | Production-critical, team projects |
| `bd gate --type=timer` | Auto after timeout | Medium | Low-priority tasks, "close if no objection in 3 days" |

### `bd reopen` as Safety Valve

If agent DID close prematurely: `bd reopen beads-xxx1` restores to active state. Not ideal (broke dependency chain if downstream tasks already started), but recoverable.

---

