# Claude Agent Teams Research Report

**Date:** March 2, 2026
**Status:** Complete
**Focus:** Multi-agent coordination feature (Claude Swarm) in Claude Code CLI

---

## Executive Summary

Claude Agent Teams is an **experimental feature** of Claude Code CLI (as of February 2026) enabling multi-instance coordination of Claude sessions. Unlike subagents (which report back to main agent), teammates work independently with **shared task lists**, direct inter-agent messaging, and automatic dependency resolution. Feature is disabled by default—enable via `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`.

---

## 1. Core Architecture & Components

### 1.1 Team Structure

Four primary components:

| Component | Role | Details |
|-----------|------|---------|
| **Team Lead** | Orchestration session | Main Claude Code instance; creates team, spawns teammates, coordinates work |
| **Teammates** | Worker instances | Separate Claude Code processes; own context window; independent execution |
| **Shared Task List** | Work queue | Central coordination; stored in `~/.claude/tasks/{team-name}/` |
| **Mailbox** | Message system | Async message delivery between agents; automatic idle notifications |

### 1.2 Storage Layout

```
~/.claude/teams/{team-name}/
  └── config.json              # Team metadata (members, agent IDs)

~/.claude/tasks/{team-name}/
  ├── task-1.json
  ├── task-2.json
  └── ...                      # Individual task files
```

### 1.3 Communication Model

- **Mesh topology** (not hub-and-spoke): teammates communicate directly without lead mediation
- **Message types**: direct message to individual teammate, broadcast to all teammates (costs scale with team size)
- **Automatic delivery**: messages queued in recipient mailbox; delivered on next poll
- **Idle notifications**: teammates auto-notify lead when going idle

---

## 2. How Teams Work (Lifecycle)

### 2.1 Team Creation (TeamCreate)

1. **Activation**: Set environment variable `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` in `settings.json` or shell environment
2. **Lead initiative**: Main Claude Code session initiates team creation via natural language request or explicit prompt
3. **Teammate spawning**: Lead specifies teammates (count, roles, models) or Claude decides based on task complexity
4. **Context transfer**: Each teammate loads same project context (CLAUDE.md, MCP servers, skills) but NOT lead's conversation history
5. **Configuration**: Team config written to `~/.claude/teams/{team-name}/config.json` with members array

**Spawn prompt example:**
```
"Create a team with 3 teammates to refactor modules in parallel.
 Use Claude Sonnet for each. One teammate on API, one on UI, one on tests."
```

### 2.2 Task Management (TaskCreate, TaskUpdate)

**Task lifecycle:**
- **Pending**: unassigned, ready for work
- **In Progress**: claimed by teammate
- **Completed**: marked done; dependent tasks unblock automatically

**Task properties:**
```json
{
  "id": "task-1",
  "title": "Review authentication module",
  "status": "pending",
  "assignee": null,
  "blockedBy": ["task-0"],          // Task IDs this task depends on
  "blocks": ["task-3", "task-4"],   // Tasks that depend on this one
  "completedAt": null
}
```

**Blocking mechanism:**
- Task with unresolved `blockedBy` dependencies cannot be claimed
- System automatically unblocks when dependency tasks complete (no manual intervention)
- Prevents race conditions via file locking during task claiming

### 2.3 Task Assignment Patterns

**Lead-assigned workflow:**
```text
Lead: "Assign security review task to researcher teammate"
→ Teammate claims task → Works on it → Marks complete
→ Dependent tasks automatically unblock
```

**Self-claim workflow:**
```text
Teammate finishes current task → Queries TaskList → Claims next available unblocked task
```

### 2.4 Teammate Execution

Teammates operate as **full Claude Code instances**:
- Each gets own context window (token consumption scales linearly)
- Can run bash commands, edit files, read project structure
- Execute in parallel—multiple teammates work simultaneously
- Spawn timeframe: 20-30 seconds typical
- Results production: within first minute common

### 2.5 Inter-Agent Messaging (SendMessage)

**Two message types:**

| Type | Scope | Use Case | Cost |
|------|-------|----------|------|
| **Direct message** | Specific teammate | Sharing findings, asking follow-up, redirecting approach | Standard |
| **Broadcast** | All teammates | Announcing discovery affecting entire team | Scales with team size |

**Example patterns:**
```text
Lead: "Message researcher: 'Have you found the root cause?'"
→ Message queued in researcher's inbox
→ Researcher processes on next poll cycle

Researcher: "Broadcast: I found circular dependency in module X"
→ All teammates receive; can coordinate response
```

### 2.6 Team Shutdown

**Graceful termination:**

```text
Lead: "Ask researcher teammate to shut down"
→ Shutdown request sent
→ Teammate can approve (exits) or reject with explanation
→ Lead initiates cleanup only after all teammates confirmed shutdown
```

**Cleanup constraints:**
- Only lead can run cleanup (not teammates)
- Fails if active teammates still running
- Removes shared team resources from `~/.claude/teams/` and `~/.claude/tasks/`

---

## 3. Advanced Features

### 3.1 Task Dependency Resolution

**Automatic unblocking algorithm:**
1. Teammate marks task complete
2. System scans all tasks with `blockedBy` containing completed task ID
3. Removes completed task from `blockedBy` array
4. If `blockedBy` becomes empty, task transitions to claimable (pending)
5. Next teammate poll discovers now-available task

**Edge cases handled:**
- Multiple tasks blocking on same dependency: all unblock when dependency completes
- Circular dependencies: prevented by validation on TaskCreate
- Partial resolution: unblocking happens incrementally as each dependency completes

### 3.2 Display Modes

**In-process mode** (default):
- All teammates run inside main terminal
- Navigation: `Shift+Down` cycles through teammates
- Messaging: type directly to active teammate
- Task view: `Ctrl+T` toggles task list
- Works in any terminal; no setup required

**Split-pane mode** (requires tmux or iTerm2):
- Each teammate gets dedicated terminal pane
- All output visible simultaneously
- Click into pane for direct interaction
- Configuration:
  ```json
  { "teammateMode": "tmux" }  // or "in-process"
  ```

### 3.3 Quality Gates (Hooks)

**TeammateIdle hook:**
- Triggers when teammate about to go idle
- Exit with code 2 to send feedback → teammate continues
- Use case: validate work before idle transition
- Example: Check if tests pass before teammate goes idle

**TaskCompleted hook:**
- Triggers when task marked complete
- Exit with code 2 to prevent completion → send feedback
- Use case: enforce minimum quality standards
- Example: Require code review before task completion

### 3.4 Plan Approval Workflow

**For complex/risky tasks:**

```text
Lead: "Spawn architect teammate to refactor auth module.
Require plan approval before making changes."

→ Teammate works in read-only plan mode
→ Creates plan document
→ Sends plan approval request to lead
→ Lead reviews and approves or rejects with feedback
→ If approved: teammate exits plan mode, begins implementation
→ If rejected: teammate revises plan based on feedback
```

**Lead decision criteria** (specified in spawn prompt):
- "Only approve plans with full test coverage"
- "Reject plans modifying database schema"
- Lead makes autonomous decisions per criteria

---

## 4. Git Worktrees Integration

### 4.1 Isolation Parameter on Agent Tool

Agent Tool supports `isolation` parameter for git-worktree-based parallelism:

```
isolation: true
↓
Claude Code creates new git worktree in separate directory
↓
Teammate gets isolated working directory
↓
Shared .git database but separate index/working files
↓
Prevents merge conflicts; clean file isolation
```

**Benefits:**
- Multiple teammates on different branches simultaneously
- No lock contention on `node_modules` or build artifacts
- Can run full test suites in isolation
- Easy review: `cd` into worktree before merge

### 4.2 Worktree Setup Automation

Project may have `.opencode/scripts/worktree.cjs` for:
- Auto-creating worktrees for teammates
- Copying `.env.example` → `.env` (functional environment)
- Smart root detection (monorepo awareness)
- Running `pnpm install` automatically
- Placing worktrees in dedicated folder to avoid pollution

**Example worktree command:**
```bash
node .opencode/scripts/worktree.cjs create <feature-name> --prefix feat
```

---

## 5. Token Costs & Scaling

### 5.1 Token Consumption

**Scaling factor:** 3-4x tokens vs. single-session execution

| Configuration | Token Cost | Notes |
|---|---|---|
| 1 teammate | ~1x baseline | Standard single session |
| 3 teammates | ~3x baseline | Sweet spot; diminishing overhead |
| 5 teammates | ~5x baseline | Coordination overhead increases |
| 6+ teammates | 6x+ | Significant coordination overhead |

**Why scaling is linear:**
- Each teammate has independent context window
- No shared memory between teammates
- All communication via file-based task list + message queue
- Broadcast messages cost scales with recipient count

### 5.2 Best Practices for Token Efficiency

- **Start with 3-5 teammates**: balances parallelism vs. overhead
- **3-6 tasks per teammate**: keeps everyone productive
- **Minimize broadcasts**: use direct messages when possible
- **Sequential tasks**: use single session (subagents) instead
- **High-dependency work**: consider subagents (lower overhead)

---

## 6. Use Cases & Best Practices

### 6.1 Ideal Use Cases

**1. Parallel code review** (strong fit)
```text
Three reviewers: security, performance, test coverage
Each applies different lens simultaneously
Lead synthesizes findings
```

**2. Investigating competing hypotheses** (strong fit)
```text
Users report app crashes; root cause unclear
5 teammates investigate different theories
Teammates actively challenge each other's conclusions
Scientific debate structure finds actual root cause faster
```

**3. New modules/features** (strong fit)
```text
Each teammate owns separate piece (API, UI, tests)
No file contention; can work fully independently
Faster than sequential development
```

**4. Cross-layer coordination** (strong fit)
```text
Changes span frontend, backend, database
Each teammate owns their layer
Coordinate via shared task list
```

### 6.2 Weak Use Cases (Avoid)

- Sequential tasks with dependencies (single session better)
- Same-file simultaneous edits (merge conflicts)
- Routine maintenance (overhead not justified)
- Tasks requiring frequent synchronization (too much messaging)

### 6.3 Context Provisioning Best Practices

**What teammates auto-receive:**
- CLAUDE.md files from working directory
- MCP servers configured in settings.json
- Skills from `.claude/skills/`

**What teammates do NOT receive:**
- Lead's conversation history
- Lead's working directory uncommitted changes

**Recommendation:** Include detailed context in spawn prompt:

```text
"Spawn security reviewer teammate with prompt: Review src/auth/ for
vulnerabilities. Focus on token handling, session management, input validation.
App uses JWT in httpOnly cookies. Report issues with severity ratings."
```

---

## 7. Known Limitations

### 7.1 Session Persistence

| Limitation | Impact | Workaround |
|---|---|---|
| No `/resume` with in-process teammates | Can't resume session with running teammates | Spawn new teammates after resume |
| Lead fixed for team lifetime | Can't promote teammate or transfer leadership | Plan team composition upfront |
| Session death loses context | If lead crashes, teammates can't recover coordination state | Use persistent task files for critical work |

### 7.2 Task Management

| Limitation | Impact |
|---|---|
| Task status can lag | Teammate might not mark task complete; blocks dependent tasks |
| One team per session | Lead manages only one team at a time |

**Mitigation:** Manually verify/update task status if stuck:
```text
Lead: "Check if task X is actually done and update status if needed"
```

### 7.3 Structural Constraints

| Limitation | Reason |
|---|---|
| No nested teams | Teammates can't create sub-teams; only lead can manage team |
| No pre-spawn permission assignment | All teammates inherit lead's permission mode at spawn |
| Split-pane mode platform limits | Not supported in VS Code integrated terminal, Windows Terminal, Ghostty |

### 7.4 Communication

| Limitation | Impact |
|---|---|
| No shared memory | Communication only via task list + message queue |
| Broadcast cost scales | Messaging all teammates costs N× single message cost |
| Shutdown can be slow | Teammates finish current request/tool before exiting |

---

## 8. Task File Format & Pre-Population

### 8.1 Task File Structure

**Location:** `~/.claude/tasks/{team-name}/`
**Format:** JSON per task

```json
{
  "id": "task-unique-id",
  "title": "Descriptive title",
  "description": "Detailed context",
  "status": "pending",                    // pending | in_progress | completed
  "assignee": "teammate-name",
  "blockedBy": ["task-id-1", "task-id-2"],
  "blocks": ["task-id-3"],
  "createdAt": "2026-03-02T12:00:00Z",
  "completedAt": null,
  "priority": "high",                     // optional
  "labels": ["security", "critical"]     // optional
}
```

### 8.2 Pre-Population Capability

**Current status:** File-based task creation supported

**Mechanism:**
1. Create task files manually in `~/.claude/tasks/{team-name}/`
2. Lead can query TaskList and discover pre-created tasks
3. Teammates automatically claim and work on them

**Supported formats:**
- JSON (primary)
- YAML (via conversion layer)
- Plain markdown with task metadata (informal)

**Bulk import pattern:**
```bash
# Create team directory
mkdir -p ~/.claude/tasks/my-team

# Populate task files
cp tasks/*.json ~/.claude/tasks/my-team/

# Lead discovers tasks via TaskList query
"I see X tasks ready. Assign them to teammates."
```

### 8.3 External Source Integration

**Patterns observed in field:**

1. **Git-based task generation:**
   - Script reads GitHub issues → generates task files
   - Useful for ticket-driven workflows

2. **Spreadsheet integration:**
   - Export tasks from Jira/Linear → JSON → pre-populate
   - Lead consumes task list from external system

3. **Dynamic task generation:**
   - Lead creates tasks based on codebase analysis
   - Example: scan for TODO comments → generate tasks

**Unresolved:** No official API for bulk task creation; file-based approach is current standard.

---

## 9. Comparison with Subagents

| Feature | Agent Teams | Subagents |
|---|---|---|
| **Context Window** | Independent | Shared with lead |
| **Communication** | Direct mesh between teammates | Report back to lead only |
| **Coordination** | Self-coordination via task list | Lead coordinates all work |
| **Best For** | Complex work requiring discussion | Focused tasks with clear results |
| **Token Cost** | Higher (linear scaling) | Lower (results summarized) |
| **Session Resumption** | Experimental; known issues | Stable |
| **Parallel Execution** | Full | Limited |

**Decision:** Use teams for exploration/review; subagents for focused work.

---

## 10. Unresolved Questions

1. **Task pre-population at team creation time**: Can tasks be specified in TeamCreate call, or must they be created after team startup?
2. **Task metadata schema**: Are additional custom fields supported beyond standard properties?
3. **Broadcast message cost**: Exact token cost multiplier for broadcast vs. direct messages?
4. **Worktree cleanup**: Does team cleanup auto-clean isolated worktrees, or manual cleanup required?
5. **Plan approval rejection cycles**: Max iterations for plan resubmission? Timeout on rejected plans?
6. **Teammate idle timeout**: Exact duration before teammate auto-shutsdown if idle (no explicit timeout mentioned)?
7. **Cross-team communication**: Can teammates from different teams communicate, or isolated per team?

---

## Sources

- [Orchestrate teams of Claude Code sessions - Claude Code Docs](https://code.claude.com/docs/en/agent-teams)
- [Claude Code Agent Teams: The Complete Guide 2026](https://claudefa.st/blog/guide/agents/agent-teams)
- [From Tasks to Swarms: Agent Teams in Claude Code | alexop.dev](https://alexop.dev/posts/from-tasks-to-swarms-agent-teams-in-claude-code/)
- [Claude Code Swarm Orchestration Skill - GitHub](https://gist.github.com/kieranklaassen/4f2aba89594a4aea4ad64d753984b2ea)
- [Claude Code Task Management: Native Multi-Session AI](https://claudefa.st/blog/guide/development/task-management)
- [Support for Claude Code Agent Teams (TeammateTool, SendMessage, TaskList) · Issue #429 · obra/superpowers](https://github.com/obra/superpowers/issues/429)
- [Agent Teams in Claude Code - Medium](https://medium.com/@dan.avila7/agent-teams-in-claude-code-d6bb90b3333b)
- [Agent Teams with Claude Code and Claude Agent SDK - Medium](https://kargarisaac.medium.com/agent-teams-with-claude-code-and-claude-agent-sdk-e7de4e0cb03e)

---

## Report Metadata

**Research Duration:** 60 minutes
**Sources Consulted:** 8 authoritative documentation + implementation guides
**Completeness:** Comprehensive coverage of public API and documented behaviors
**Experimental Status:** Feature is experimental; all details subject to change
