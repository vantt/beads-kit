# ClaudeKit Research Report
**Date:** 2026-03-02 | **Researcher:** AI Agent | **Focus:** Planning & Execution System

---

## Executive Summary

ClaudeKit is a multi-agent development platform with specialized skills (`/plan`, `/cook`, `/test`, etc.) that orchestrate 14 developer agents. Core innovation: **dual-track planning** (fast vs hard, parallel vs sequential) + **cook workflow** with review gates for human-in-the-loop execution. Hook system manages session state, plan tracking, and context injection.

**Key Finding:** ClaudeKit plans are **file-based with session-state tracking**, not directly integrated with external task trackers. Plans can be extended via hooks but external integrations require custom implementation.

---

## 1. Planning Skills: `/plan:fast` vs `/plan:hard` vs `/plan:parallel`

### 1.1 Available Planning Variants

| Command | Mode | Research | Scout | Output | Use Case |
|---------|------|----------|-------|--------|----------|
| `/plan` | interactive | ✓ | ✓ | Full plan + reports | Default, user-guided |
| `/plan:fast` | fast | ✗ | ✓ only | Scout results only | Quick fixes, known patterns |
| `/plan:hard` | hard | ✓✓ | ✓ | Deep analysis + plan | Complex decisions, trade-offs |
| `/plan:parallel` | parallel | Optional | ✓ | Dependency graph + ownership | Multi-team, large features |

### 1.2 What Each Generates

**Planning skill outputs** (from `planning/SKILL.md`):
- `plan.md` — Overview with YAML frontmatter (title, status, priority, effort, issue, branch, tags)
- `phase-XX-{name}.md` — Detailed phase files with:
  - Context links, Overview, Key insights, Requirements, Architecture
  - Related code files (modify/create/delete lists)
  - Implementation steps (numbered), Todo list (checkbox format)
  - Success criteria, Risk assessment, Security considerations
- `research/` folder — Researcher reports (≤150 lines each)
- `reports/` folder — Scout + merged reports
- `scout/` folder — Codebase analysis reports

**File Structure:**
```
plans/{date}-{slug}/
├── research/
│   └── researcher-{N}-{topic}.md
├── reports/
│   ├── scout-report.md
│   ├── researcher-report.md
│   └── ...
├── scout/
│   └── scout-{N}-{topic}.md
├── plan.md                           # <--- Main entry point
├── phase-01-setup.md
├── phase-02-implementation.md
└── phase-NN-final.md
```

### 1.3 Plan Context Injection

Session hook (`session-init.cjs`) injects `## Plan Context` section into CLI sessions with:

```
## Plan Context
Plan: {absolute-path}  OR  "Plan: none"
Suggested: {path}      (branch-matched hint only)
Plan dir: {computed}
Report: {computed}
Naming: {pattern}
```

**Resolution Order** (cascading, per `ck-config-utils.cjs`):
1. **'session'** → Explicitly set via `set-active-plan.cjs` script → **ACTIVE** (directive)
2. **'branch'** → Matched from git branch name → **SUGGESTED** (hint only, do NOT auto-use)
3. **'mostRecent'** → REMOVED (caused stale plan pollution)

---

## 2. Cook Skill: Implementation Execution System

### 2.1 Cook Workflow Modes

Invoked via `/cook <task-or-plan-path> [flags]`

| Mode | Flags | Research | Testing | Review Gates | Progression | Intent Detection |
|------|-------|----------|---------|--------------|-------------|------------------|
| **interactive** | (default) | ✓ | ✓ | **User approval each step** | Sequential | None/default |
| **auto** | `--auto` | ✓ | ✓ | Auto if score≥9.5 | All at once | "trust me", "auto" |
| **fast** | `--fast` | ✗ | ✓ | **User approval each step** | Sequential | "fast", "quick" |
| **parallel** | `--parallel` | Optional | ✓ | **User approval each step** | Parallel groups | 3+ features OR "parallel" |
| **no-test** | `--no-test` | ✓ | ✗ | **User approval each step** | Sequential | "no test", "skip test" |
| **code** | `path/to/plan.md` | ✗ | ✓ | **User approval each step** | Per plan | Path to plan file |

### 2.2 Cook Workflow Steps

**All Modes Flow:**
```
[Step 0: Intent Detection] →
[Step 1: Research?] →
[Review Gate 1] →
[Step 2: Planning] →
[Review Gate 2] →
[Step 3: Implementation] →
[Review Gate 3] →
[Step 4: Testing?] →
[Review Gate 4] →
[Step 5: Code Review] →
[Step 6: Finalize]
```

**Step Details:**

- **Step 0:** Intent detection + TaskCreate for workflow tasks
- **Step 1:** Research (skip if fast/code mode)
  - Spawn multiple `researcher` agents in parallel
  - Use `/scout:ext` or `scout` agent for codebase
  - Keep reports ≤150 lines
- **Review Gate 1:** User approval: "Proceed?" / "More research" / "Abort" (skip in auto mode)
- **Step 2:** Planning (skip if code mode — plan already exists)
  - Use `planner` agent with research context
  - Generate `plan.md` + `phase-XX-*.md` files
- **Review Gate 2:** User approval: "Validate plan?" / "Approve" / "Abort" (skip in auto mode)
- **Step 3:** Implementation
  - Parse plan, use `TaskCreate` for unchecked items
  - Execute phases sequentially (or parallel in parallel mode)
  - Use `ui-ux-designer` for frontend work
  - Run type checking after each file
- **Review Gate 3:** User approval: "Proceed to test?" / "Request changes" / "Abort" (skip in auto mode)
- **Step 4:** Testing (skip if no-test mode)
  - **MUST** spawn `tester` subagent to run full suite
  - **MUST** spawn `debugger` subagent if failures → fix → retry
  - Forbidden: fake mocks, commented tests, changed assertions
  - Requirement: 100% pass rate
- **Review Gate 4:** User approval: "Proceed to review?" / "Test fixes" / "Abort" (skip in auto mode)
- **Step 5:** Code Review
  - **MUST** spawn `code-reviewer` subagent (non-negotiable)
  - User approval required OR auto-approve if score≥9.5 + 0 critical issues
  - Max 3 revision cycles in interactive mode
- **Step 6:** Finalize (MANDATORY — never skip)
  - **MUST** spawn `project-manager` → update plan status to DONE
  - **MUST** spawn `docs-manager` → update `./docs` if needed
  - Use `TaskUpdate` to mark Claude Tasks complete
  - **MUST** spawn `git-manager` → stage + commit with conventional message
  - **CRITICAL:** Step 6 incomplete without all 3 subagents spawned

### 2.3 Task Tool Integration

Cook uses Claude Code's `Task` tool for subagent coordination:

```javascript
Task(
  subagent_type="[researcher|planner|tester|code-reviewer|project-manager|docs-manager|git-manager]",
  prompt="[detailed task description]",
  description="[brief]"
)
```

**Task List Coordination:**
- Session env var: `CLAUDE_CODE_TASK_LIST_ID` = plan directory name
- `TaskCreate` creates workflow tasks with dependencies
- `TaskUpdate` tracks progress: `in_progress` → `completed`
- `TaskGet` / `TaskList` retrieve task status
- Subagents coordinate via shared task list (automatic)

---

## 3. Hook System: Session & Context Management

### 3.1 Hook Files & Purposes

**Location:** `~/.claude/hooks/`

| Hook | Purpose | Fires | Output |
|------|---------|-------|--------|
| **session-init.cjs** | Initializes session, detects project, injects context | Session startup/resume/clear | `## Plan Context`, env vars, project detection |
| **subagent-init.cjs** | Injects context to subagents, minimal (~200 tokens) | Task tool spawn | `## Subagent Context`, naming pattern, plan paths |
| **cook-after-plan-reminder.cjs** | Reminds to invoke `/cook --auto` after plan completion | Plan subagent stop | Suggestion message + absolute plan path |
| **dev-rules-reminder.cjs** | Injects development rules reminder | Subagent start | Development guidelines context |
| **usage-context-awareness.cjs** | Tracks context usage across subagents | Subagent completions | Token efficiency metrics |
| **privacy-block.cjs** | Blocks access to sensitive files (.env, secrets) | File read attempt | Privacy prompt via `AskUserQuestion` tool |
| **scout-block.cjs** | Blocks scout/grep on sensitive patterns | Search execution | Scope restriction |
| **post-edit-simplify-reminder.cjs** | Reminds to simplify code after editing | Post-edit | Simplification guidance |
| **skill-dedup.cjs** | Prevents duplicate skill installations (disabled) | Skill load | Deduplication (DISABLED due to race conditions) |

### 3.2 Session State & Plan Tracking

**Session State File Location:**
```
{OS_TEMP_DIR}/ck-session-{sessionId}.json
```

**Session State Schema:**
```json
{
  "activePlan": "/absolute/path/to/plans/260302-1744-feature",
  "sessionOrigin": "/home/user/project",
  "gitRoot": "/home/user/project",
  "gitBranch": "feat/my-feature"
}
```

**Set Active Plan Script:**
```bash
node ~/.claude/scripts/set-active-plan.cjs /path/to/plan/dir
```

**Plan Resolution Logic:**
1. Check session state → if `activePlan` exists, use it (ACTIVE)
2. Fall back to branch matching → if branch matches pattern, suggest it (SUGGESTED)
3. Otherwise → Plan: none

---

## 4. Plan File Structure & Naming

### 4.1 Naming Pattern

**Computed from Hooks:**
```
{date}-{issue}-{slug}
```

Format: `YYMMDD-HHmm-{kebab-case-slug}`

**Example Naming Output (injected by session-init.cjs):**
```
## Naming
Report: D:/_1.FWG_PARA/.../plans/reports/researcher-260302-1744-{slug}.md
Plan dir: D:/_1.FWG_PARA/.../plans/260302-1744-{slug}/
Pattern: {date}-{slug}
```

### 4.2 Plan YAML Frontmatter (Required)

All `plan.md` files must include YAML frontmatter:

```yaml
---
title: "Feature Implementation Plan"
description: "Add user authentication with OAuth2"
status: pending | in_progress | complete | blocked
priority: P0 | P1 | P2 | P3
effort: "8h" | "2d" | "1w"
issue: 123          # optional: Jira/Linear/Github issue
branch: feat/auth   # git branch name
tags: [auth, backend, security]
created: 2026-03-02
---
```

### 4.3 Report Locations

**Active Plan Reports:**
- Reports go to: `{plan-dir}/reports/`
- Named: `researcher-{N}-{topic}.md`, `scout-report.md`, etc.

**Suggested Plan Reports:**
- Reports go to: `{project}/plans/reports/` (NOT plan-specific)
- Prevents pollution of old plan folders

---

## 5. Planner Agent Workflow

**Trigger:** After researcher reports collected, `planner` subagent invoked with:

```javascript
Task(
  subagent_type="planner",
  prompt="Create implementation plan based on reports: [reports]. Save to [path]",
  description="Plan [feature]"
)
```

**Planner Responsibilities:**
1. **Codebase Understanding** → Load scout reports
2. **Solution Design** → Analyze trade-offs, recommend approach
3. **Task Breakdown** → Transform requirements into executable phases
4. **Plan Documentation** → Write `plan.md` + `phase-*.md` files
5. **Quality Review** → Ensure completeness, actionability, clarity

**Planner Outputs:**
- `plan.md` with YAML frontmatter + overview
- `phase-01-*.md` through `phase-NN-*.md` with:
  - Context links, Overview, Key insights, Requirements
  - Architecture, Related code files, Implementation steps
  - Todo list, Success criteria, Risk assessment, Security considerations

---

## 6. Extensibility & External Tool Integration

### 6.1 Hook System Extensibility

**Current Capabilities:**
- Custom hooks can be added to `~/.claude/hooks/`
- Each hook receives `stdin` with context payload
- Exit code `0` = non-blocking (continues), non-zero = blocks execution
- Hooks have access to:
  - Git info (branch, root, status)
  - Project detection (framework, package manager)
  - Session state (plan, origin, task list ID)
  - Environment variables

**Limitation:** Hooks are **ephemeral** — only fire during session, no persistent state beyond temp files.

### 6.2 External Task Tracker Integration Points

**Current Integration:** ClaudeKit uses **Claude Code's Task tool** (TaskCreate/TaskUpdate/TaskGet/TaskList) for coordination.

**To Integrate External Trackers (Jira, Linear, Asana):**

1. **Hook-based Sync:**
   - Create `~/.claude/hooks/plan-to-jira.cjs` hook
   - Fire after plan creation (session-init hook extension)
   - Parse plan YAML, POST to Jira API
   - Limitation: One-way, no feedback loop

2. **Subagent-based Sync:**
   - Create new subagent `jira-manager.md`
   - Invoked during finalize step (Step 6)
   - Reads plan + Claude Tasks, syncs to Jira
   - Enables bidirectional updates
   - Example:
     ```javascript
     Task(
       subagent_type="jira-manager",
       prompt="Sync completed tasks to Jira issue [issue-key]. Tasks: [task-list]",
       description="Sync tasks to Jira"
     )
     ```

3. **Plan Field Extensions:**
   - Add `jira_issue`, `linear_issue`, `asana_project_id` to YAML frontmatter
   - Subagents parse these fields and sync accordingly
   - Add to schema in `plan-organization.md`

4. **Notification System:**
   - ClaudeKit has notification infrastructure (`~/.claude/hooks/notifications/`)
   - Discord/Telegram providers available
   - Can notify external trackers on plan completion

### 6.3 Limitations & Gaps

**Current Gaps:**
- No built-in external task tracker integration
- Plan tracking is **file-based + session-state**, not API-based
- No auto-sync between plan phases and external task statuses
- No bidirectional feedback from external trackers
- Hook system is synchronous, limited to session lifetime

**Would Require Custom Implementation:**
1. Jira sync hook + API client
2. Linear integration via API token
3. Asana webhook listeners
4. Persistent sync state (beyond temp files)

---

## 7. Key Patterns & Best Practices

### 7.1 Cook Workflow Best Practices

1. **Intent Detection:** Let cook detect mode automatically (better than forcing flags)
2. **Review Gates:** Non-auto modes stop at user approval points (safe for complex features)
3. **Task Coordination:** Use TaskCreate/TaskUpdate/TaskGet throughout implementation
4. **Testing:** 100% pass rate required (enforce via tester subagent, not yourself)
5. **Finalization:** Always spawn all 3 finalize subagents (project-manager, docs-manager, git-manager)

### 7.2 Plan Quality Factors

- **Frontmatter:** Complete YAML with status, priority, effort, issue, tags
- **Phase Breakdown:** 3–7 phases per feature (sweet spot for complexity)
- **Implementation Steps:** Numbered, specific, not too granular
- **Dependencies:** Link phases with clear blocking relationships
- **Risk Assessment:** Address security, performance, edge cases

### 7.3 Subagent Coordination

**Always Use Task Tool:**
- Don't implement testing/review/finalization yourself
- Delegate via Task tool with subagent_type + prompt
- Subagents auto-receive context via subagent-init hook

**Task Dependencies:**
- Phase N+1 can be blocked by Phase N
- Use `TaskCreate` with `blockedBy` parameter
- Parallel mode respects ownership matrices

---

## 8. Hook Configuration

**Config File:** `~/.claude/.ck.json` (or project-level `./.claude/.ck.json`)

**Example:**
```json
{
  "plan": {
    "namingFormat": "{date}-{issue}-{slug}",
    "dateFormat": "YYMMDD-HHmm",
    "reportsDir": "reports",
    "resolution": {
      "order": ["session", "branch"],
      "branchPattern": "(?:feat|fix|chore|refactor|docs)/(?:[^/]+/)?(.+)"
    }
  },
  "hooks": {
    "session-init": true,
    "subagent-init": true,
    "cook-after-plan-reminder": true,
    "dev-rules-reminder": true,
    "usage-context-awareness": true,
    "privacy-block": true,
    "scout-block": true,
    "post-edit-simplify-reminder": true
  }
}
```

**Merging Logic:**
- Global config: `~/.claude/.ck.json`
- Local config: `./.claude/.ck.json` (overrides global)
- Empty objects `{}` = inherit from parent (don't reset)
- Arrays = replace entirely (not concatenated)

---

## 9. Implementation Workflow (Cook Execution)

### 9.1 Typical Flow: `interactive` mode

```
User: /cook "Add user authentication"
  ↓
[Intent Detection] → interactive mode (default)
  ↓
[Step 1] Spawn researchers
  ├─ researcher #1: OAuth2 patterns
  ├─ researcher #2: Security best practices
  └─ reports written to plans/{date}-{slug}/reports/
  ↓
[Review Gate 1] User approves research findings
  ↓
[Step 2] Planner subagent
  → Reads research reports
  → Generates plan.md + phase-01-setup.md, phase-02-api.md, etc.
  → Stored in plans/{date}-{slug}/
  ↓
[Review Gate 2] User approves plan
  ↓
[Step 3] Implementation
  → Use TaskCreate for each phase
  → UI work via ui-ux-designer subagent
  → Type checking after each file
  → Use TaskUpdate to mark progress
  ↓
[Review Gate 3] User approves implementation
  ↓
[Step 4] Testing
  → Tester subagent spawned (MUST)
  → Run full test suite
  → Debugger subagent on failures (MUST)
  → Achieve 100% pass rate
  ↓
[Review Gate 4] User approves test results
  ↓
[Step 5] Code Review
  → Code-reviewer subagent spawned (MUST)
  → Interactive review cycle (max 3 rounds)
  → User approval required
  ↓
[Step 6] Finalize
  → Project-manager subagent: update plan status to DONE
  → Docs-manager subagent: update docs
  → TaskUpdate: mark Claude Tasks complete
  → Git-manager subagent: commit changes
  ↓
Workflow complete, plan marked complete
```

### 9.2 `auto` mode (Trust Me)

- Skips all review gates (user approval)
- Auto-approves code review if score ≥9.5 + 0 critical
- Auto-fixes critical issues (max 3 cycles)
- Completes all phases without user stops
- Still runs research, testing, code review (not skipped)

### 9.3 `fast` mode (Quick Fix)

- Skips research phase
- Uses scout results only
- Review gates ACTIVE (not auto)
- Good for urgent bugs or known patterns

### 9.4 `parallel` mode (Multi-Team)

- Spawns multiple `fullstack-developer` agents
- Phases execute in parallel (respecting dependencies)
- Optional research phase
- Each agent respects file ownership matrix

---

## 10. Plan Persistence & State

### 10.1 Session State Lifecycle

**Creation:**
```bash
node ~/.claude/scripts/set-active-plan.cjs /path/to/plan/dir
```

**State Written To:**
- `{OS_TEMP_DIR}/ck-session-{sessionId}.json`
- Persists across `/clear` commands
- Cleared on session end (optional user prompt)

**State Used By:**
- `session-init.cjs` → injects `## Plan Context`
- `subagent-init.cjs` → passes plan path to subagents
- `cook` skill → reads active plan for phase execution

### 10.2 Plan Updates

**Plan Status Progression:**
```
pending → in_progress → complete | blocked
```

**Updated By:**
- `project-manager` subagent (Step 6: Finalize)
- Manual edit of plan.md YAML

**Phase Status Tracking:**
```markdown
| # | Phase | Status | Effort | Link |
|---|-------|--------|--------|------|
| 1 | Setup | ✓ pending | 2h | [phase-01](./phase-01-setup.md) |
| 2 | Impl  | ✗ pending | 4h | [phase-02](./phase-02-impl.md) |
```

---

## 11. Integration with Development Rules

**YAGNI / KISS / DRY enforcement:**
- Planner avoids over-engineering (YAGNI)
- Simple solutions preferred over complex (KISS)
- Code duplication flagged (DRY)
- Enforced via code-reviewer subagent scoring

**File Size Management:**
- Warns if files exceed 200 lines (per development-rules.md)
- Planner recommends modularization in phase docs
- Subagents respect modularization guidelines

**Security Standards:**
- Phase files include security consideration section
- Code-reviewer checks auth/data protection
- Privacy-block hook prevents sensitive file commits

---

## 12. Unresolved Questions

1. **Bidirectional Sync:** How would external task tracker updates (e.g., Jira status change) feed back into ClaudeKit plans? Currently one-way only.

2. **Distributed Teams:** When multiple agents work on same plan simultaneously, how are merge conflicts handled? TaskCreate supports dependency graphs but no file-level locking.

3. **Plan Versioning:** If a plan is modified mid-execution, how are already-completed phases tracked? Current system uses YAML status but no commit-style versioning.

4. **Hook Performance:** Synchronous hook execution could bottleneck on slow git operations. Async hook support status unclear.

5. **Task Tracker Abstraction:** Could ClaudeKit support a pluggable task provider interface (TaskProvider protocol) instead of hardcoding to Claude Code tasks?

6. **Long-Running Plans:** For plans spanning weeks, how are session state cleanups managed? Temp files in OS_TEMP_DIR may accumulate.

---

## References

- **ClaudeKit Docs:** https://docs.claudekit.cc
- **Cook Skill:** `~/.claude/skills/cook/SKILL.md`
- **Planning Skill:** `~/.claude/skills/planning/SKILL.md`
- **Hook System:** `~/.claude/hooks/session-init.cjs`, `~/.claude/hooks/subagent-init.cjs`
- **Config Utils:** `~/.claude/hooks/lib/ck-config-utils.cjs`
- **Development Rules:** `./.claude/workflows/development-rules.md`
