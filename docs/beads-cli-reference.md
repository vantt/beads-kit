# Research Report: Beads Issue Tracker for AI-Driven Development Workflows

**Date:** 2026-03-02
**Time:** 17:44
**Researcher:** AI Research Agent
**Work Context:** D:/\_1.FWG_PARA/1.Projects/dev/toys/beads_integration

---

## Executive Summary

Beads (bd) is a **distributed, git-backed graph issue tracker explicitly designed for AI-supervised coding workflows**. Unlike traditional issue trackers, Beads provides persistent, structured memory that enables AI agents to manage long-horizon tasks without losing context across sessions. The system combines a Dolt-backed storage layer with an agent-optimized CLI and MCP protocol support.

**Key finding:** Beads is production-ready for Claude Code integration with SessionStart/PreCompact hooks, MCP server support, and dedicated Claude plugin for the marketplace.

---

## 1. Beads CLI: Commands & JSON Output Modes

### Core Commands

| Command                       | Purpose                                 | Key Flags                                             |
| ----------------------------- | --------------------------------------- | ----------------------------------------------------- |
| `bd ready`                    | List unblocked tasks (ready to work on) | `--json`, `--priority N`, `--type X`                  |
| `bd create "Title"`           | Create new issue                        | `--description`, `-p PRIORITY`, `-t TYPE`, `--json`   |
| `bd update <id>`              | Modify issue state                      | `--claim`, `--status STATE`, `--priority N`, `--json` |
| `bd close <id>`               | Mark issue done                         | `--reason "text"`, `--json`                           |
| `bd list`                     | Query issues                            | `--status STATE`, `--assignee`, `--json`              |
| `bd show <id>`                | View issue details                      | `--json`, shows full audit trail                      |
| `bd dep add <child> <parent>` | Link dependencies                       | Creates blocking relationships                        |
| `bd blocked`                  | Find blocked issues                     | Shows issues waiting on dependencies                  |
| `bd dep tree <id>`            | Visualize dependency graph              | Shows hierarchical structure                          |
| `bd prime`                    | Generate workflow context               | ~1-2k tokens, injected into agent sessions            |
| `bd sync`                     | Synchronize with remote                 | Pushes/pulls changes via Dolt                         |
| `bd hooks install`            | Install git hooks                       | Auto-sync before commits                              |
| `bd doctor`                   | Diagnostic tool                         | Validates state, suggests fixes                       |
| `bd sql`                      | Raw SQL access                          | `--table`, `--json`, `--csv` output modes             |

### JSON Output Format

**All commands support `--json` flag** for structured machine-readable output. Agent integration uses:

```bash
bd ready --json           # Compact task list
bd show <id> --json       # Full issue object with all fields (~81 fields per issue)
bd create "..." --json    # Returns created issue with auto-assigned ID
```

**Critical for agents:** Commands auto-detect non-TTY stdin or `CI=true` environment to skip interactive prompts. Use `BEADS_ACTOR` or `BD_ACTOR` env vars to attribute changes.

---

## 2. Beads Data Storage: Dolt Database & Sync

### Storage Architecture (v0.51+)

**Primary Storage:** Dolt-backed SQL database

- **Embedded Mode (default):** Single-writer, auto-commits after each operation
- **Server Mode (recommended for agents):** Multi-writer via running `dolt sql-server` on port 3307
- **Fallback:** SQLite for ephemeral data (molecules, wisps)

### Issue Data Model

Issues contain ~81 fields:

- **Core:** ID (hash-based, e.g., `bd-a1b2c3`), title, description, status, priority, type
- **Metadata:** Created/updated timestamps, actor attribution, parent reference
- **Relations:** Dependency edges (blocks, parent-child, conditional-blocks, waits-for, relates-to)
- **Workflow:** Status (open/closed), assignee, reason (for closure)

### Zero-Conflict ID Design

IDs are **content-addressed hashes:** `sha256(prefix + title + description)[:6]`

- Prevents merge collisions when agents work in parallel across branches
- Enables safe rebasing/merging without manual conflict resolution
- Supports hierarchical IDs: `bd-a3f8` (epic) → `bd-a3f8.1` (task) → `bd-a3f8.1.1` (subtask)

### Synchronization Mechanisms

**Three sync modes:**

1. **Dolt-native:** Dolt remotes only (`bd dolt push`/`bd dolt pull`)
2. **Dolt-in-Git:** JSONL export + Git tracking
3. **Belt-and-Suspenders:** Both Dolt + JSONL for maximum safety

**Federation System (multi-writer):**

- MySQL port (3306/3307) for SQL access
- RemotesAPI port (8080) for P2P sync
- Three topologies: hub-spoke, mesh, hierarchical
- Credentials: AES-256 encrypted, stored locally

**Sync Commands:**

```bash
bd dolt push                    # Push to Dolt remote
bd dolt pull                    # Pull from Dolt remote
bd federation add-peer <url>    # Multi-writer federation
bd federation sync              # Peer-to-peer synchronization
```

### Git Integration

**Embedded hooks** (auto-installed via `bd init` or `bd hooks install`):

- Pre-commit hook: Auto-commits pending Dolt changes
- Post-merge hook: Pulls remote changes after git merges
- Hooks are thin shims delegating to `bd hook {name}`, auto-updated on version changes
- Works for all users without per-user configuration

---

## 3. Beads Hooks System & External Process Triggering

### Hook Architecture

Beads uses a **lifecycle event model** with extension points:

**Persistent Hooks (CLI level):**

- `PersistentPreRun` — Before command execution (auto-import, DB validation)
- `PersistentPostRun` — After command completion (auto-flush, cleanup)

**FlushManager Triggers (internal data write synchronization):**

- `markDirtyCh` — Requests incremental/full export
- `timerFiredCh` — Debounce timer expiration
- `flushNowCh` — Synchronous flush requests
- `shutdownCh` — Graceful shutdown with final flush

### Claude Code Integration Hooks

**Two critical hooks for agent workflows:**

1. **SessionStart Hook** — Injects `bd prime` output at conversation start (~1-2k tokens of fresh context)
2. **PreCompact Hook** — Runs `bd prime` before context compaction to refresh stale state

**Installation:**

```bash
bd setup claude              # Global Claude Code integration
bd setup claude --project    # Project-only installation
bd setup claude --check      # Verify status
```

### Git Hooks (Auto-Sync)

```bash
bd hooks install              # Embeds pre-commit + post-merge hooks
bd hooks uninstall            # Remove hooks
```

**Mechanism:** Thin shims in `.git/hooks/` delegate to `bd hook pre-commit` and `bd hook post-merge`, ensuring agents/humans auto-sync Dolt changes.

### External Process Triggering

**No native hook system for external process invocation** (unlike GitHub Actions or webhooks). However:

1. **Subprocess invocation via CLI:** External tools can shell out to `bd` commands and parse JSON output
2. **MCP Server approach:** Agent hosts spawn `beads-mcp` server, which exposes tools
3. **Custom integrations:** Communities build TUIs, graph viewers, and external tools that read/write Dolt directly

**Best practice for external tools:** Invoke `bd` CLI with `--json` flag and parse structured output, rather than awaiting hook callbacks.

---

## 4. Integration Points: Programmatic Read/Write

### Integration Path 1: MCP Server (Recommended)

**Package:** `beads-mcp` (Python, PyPI)

**Exposed Tools:**

- `create_issue` — Create with title, description, priority, type
- `update_issue` — Modify status, assignee, priority, description
- `list_issues` — Query by status, assignee, priority
- `show_issue` — Fetch full details
- `claim_issue` — Atomic task acquisition (prevents race conditions)
- `close_issue` — Mark done with reason
- `ready_work` — Get unblocked tasks
- `add_dependency` — Link issues (blocks, parent-child, etc.)

**Setup:** Install `pip install beads-mcp`, configure in Claude Desktop or `.claude/settings.json`

**Why MCP:** Standardized protocol, zero-conflict resolution, token-efficient tool definitions

### Integration Path 2: Claude Code Plugin

**Type:** Community marketplace plugin (contributed user)

**Capabilities:** Slash commands like `/beads:ready`, `/beads:create`, `/beads:update`

**Mechanism:** Plugin calls `bd` CLI under the hood, displays formatted results in editor

### Integration Path 3: Direct CLI (Subprocess)

**Pattern:** Agent shells out to `bd` commands, parses JSON response

```bash
bd ready --json | jq '.issues | length'
bd create "New task" --json | jq '.id'
bd update bd-abc123 --claim --json
```

**Limitations:** Requires non-interactive environment (no `$EDITOR` prompts)

**Flags for agents:**

- `--json` — Machine-parseable output
- `CI=true` or `GITHUB_ACTIONS=true` — Auto-detect non-interactive mode
- `BEADS_ACTOR="agent-name"` — Attribution

### Integration Path 4: Raw SQL Access

**Command:** `bd sql "SELECT * FROM issues WHERE status = 'open'"`

**Output modes:** `--table`, `--json`, `--csv`

**Requirement:** Running `dolt sql-server` (started via `bd dolt start`)

**Use case:** Bulk operations, complex queries beyond CLI scope

---

## 5. Dependency Tracking: Graph-Based Task Management

### Dependency Types

| Type                 | Semantics                                           | Blocking? |
| -------------------- | --------------------------------------------------- | --------- |
| `blocks`             | Sequential — child cannot start until parent closes | Yes       |
| `parent-child`       | Hierarchical — parent status cascades to children   | Yes       |
| `conditional-blocks` | Child runs only if parent fails                     | Yes       |
| `waits-for`          | Child waits for ALL children of parent to complete  | Yes       |
| `relates-to`         | Informational link (no blocking)                    | No        |
| `discovered-from`    | Knowledge graph edge                                | No        |
| `replies-to`         | Message threading                                   | No        |

### Ready Task Detection

**`bd ready` calculates unblocked issues** by:

1. Finding issues with `status = "open"`
2. Filtering out issues with any `blocks` edge pointing to them (uncompleted)
3. Returning issues with no blocking dependencies

**Agents use:** `bd ready --json` to auto-discover next work without manual dependency analysis

### Dependency Commands

```bash
bd dep add bd-child bd-parent      # Create blocks edge (child blocked by parent)
bd dep remove bd-child bd-parent   # Remove dependency
bd blocked                         # List all blocked issues (have incoming blocks edges)
bd dep tree bd-abc                 # Visualize full tree (hierarchical)
bd show bd-abc --json              # Full issue details including dependency array
```

### Multi-Level Hierarchies

Issues support nested structures: epic → task → subtask

- **Epics:** Parent issues with children
- **Protos:** Templates with `template` label for reusable patterns
- **Mols:** Persistent instances of protos
- **Wisps:** Ephemeral instances of protos

**Execution model:** "Children are parallel by default. Only explicit dependencies create sequence."

---

## 6. Workflow States & Issue Lifecycle

### Status Values

**Core states:**

- `open` — Available for work (includes both ready and blocked)
- `in_progress` — Claimed by an agent
- `closed` — Complete (with reason field explaining outcome)

### Atomic Operations

**`bd update <id> --claim`** is the critical agent operation:

- Atomically sets: `status = "in_progress"` + `assignee = ACTOR`
- Prevents race conditions when multiple agents compete for same task
- Uses database transactions to ensure one agent claims at a time

### Workflow Commands

```bash
bd ready --json                    # Filter: status=open AND no blocking dependencies
bd update bd-abc --claim --json    # Atomically claim (status→in_progress, assign→self)
bd update bd-abc --status open     # Revert to open (unclaim)
bd close bd-abc --reason "..."     # Transition to closed
bd list --status in_progress       # Find in-progress work
```

### Example Agent Workflow

```
1. bd ready --json                 # Ask: what can I work on?
2. bd update bd-abc --claim        # Atomically claim task
3. [Do work...]
4. bd close bd-abc --reason "Fixed X, merged PR #123"
5. bd sync                         # Push changes to remote
```

---

## 7. Existing Claude Code Integration Patterns

### Official Support

**Level:** First-class, with dedicated marketplace plugin + MCP server

**Hooks registered by `bd setup claude`:**

1. **SessionStart** → Injects `bd prime` output (1-2k tokens) at conversation begin
2. **PreCompact** → Runs `bd prime` before context compaction (keeps state fresh)

### Context Injection: `bd prime`

**Purpose:** Generates ~1-2k tokens of fresh workflow summary

**Content:**

- Priority breakdown (how many issues at each priority)
- Blocking/blocked issues (what's stuck, what needs resolution)
- Ready work summary (top unblocked tasks)
- Available commands (quick reference)

**Why separate from docs:** Refreshes with every session, prevents stale knowledge, fits efficiently in context

### Plugin Architecture

**Claude marketplace plugin** (community-contributed):

- Provides slash commands: `/beads:ready`, `/beads:create`, `/beads:update`
- Wraps `bd` CLI commands for convenient access
- Auto-formats results as markdown tables/lists

### MCP Server (beads-mcp)

**Installation:**

```bash
pip install beads-mcp
# Configure in Claude Desktop or .claude/settings.json
```

**Benefits:**

- Standardized tool definitions across agents (Claude, Copilot, etc.)
- Per-request workspace routing (single server → multiple projects)
- Automatic error formatting as JSON (parseable by agents)

### Key Design Decision: Why NOT Skills or MCP-Only?

**Beads deliberately avoided Skills (.claude/skills/) because:**

1. **Redundancy** — `bd prime` context already provides workflow guidance
2. **Token overhead** — MCP tool schemas add 10-50k tokens vs. `bd prime`'s 1-2k (10-50x reduction)
3. **Editor agnosticism** — Beads supports Cursor, Windsurf, Zed, not just Claude
4. **Simplicity** — Workflow is simple (ready → create → update → close → sync)

**Result:** Hybrid approach with light CLI hooks + optional MCP for advanced clients

---

## 8. Dependency Tracking vs. Task Status

### Key Distinction

**Dependency graph** (directed edges) ≠ **workflow status** (open/in_progress/closed)

- **Dependencies:** Logical relationships (A blocks B, X parent of Y)
- **Status:** Progress state (is this task done?)
- **Ready detection:** Combines both — task must be `status=open` AND have no uncompleted blocking dependencies

### Blocking Semantics

A task is **blocked** if:

- There exists an incoming `blocks` edge
- The source issue of that edge is not `status=closed`

**Example:**

```
Task B blocks Task A
A.status = open, B.status = open → A is blocked (not ready)
A.status = open, B.status = closed → A is ready (not blocked)
```

---

## 9. Data Persistence & Compaction

### Issue Compaction

**Problem:** Long-running projects accumulate thousands of closed issues, bloating context window

**Solution:** `bd compact` command

- Summarizes closed task clusters into prose descriptions
- Preserves final metadata (closure reasons, timestamps)
- Reduces JSON size while maintaining historical knowledge
- Triggered manually or via PreCompact hook before context refresh

### Recovery After Compaction

Beads includes **post-compaction recovery** mechanisms:

- Audit trail preserved in Dolt history (`bd show --history`)
- Compacted summary is searchable
- Database remains queryable for data aggregation (PageRank, critical path analysis)

---

## 10. Multi-Repository & Multi-Agent Coordination

### Multi-Repo Support

**Routes-based routing** (`routes.jsonl`):

- Agents specify which repos they manage
- Beads auto-routes CLI commands to correct repo
- Enables single agent coordinating across monorepo

### Multi-Writer Coordination

**Server Mode + Federation:**

- Multiple agents can read/write simultaneously
- Dolt handles cell-level conflict resolution
- Atomic operations (`--claim`) prevent race conditions
- Changes sync via federation network (hub-spoke, mesh, hierarchical)

### "Landing the Plane" Protocol

**Critical mandate for completing agent work:**

When user says "land the plane," agent MUST:

1. File remaining work as issues
2. Run quality gates (tests, linting)
3. Update/close all related issues
4. Execute `git pull --rebase` then `git push` (non-negotiable)
5. Verify: `git status` shows "up to date with origin/main"
6. Cleanup: `git stash clear` and `git remote prune origin`

**Rule:** Work is NOT complete until `git push` succeeds. Local commits insufficient.

---

## 11. Community Tools & Ecosystem

### Official Tools

- **beads-mcp** — Python MCP server (pip installable)
- **Beads viewer** — Graph-aware TUI with PageRank, critical path analysis, kanban view
- **Beads-rs** — Rust rewrite (experimental)
- **gemini-beads** — Gemini CLI extension (Beads graph integration)
- **Ralph TUI** — Terminal interface with tracker plugin

### Integration Ecosystem

- VS Code extension (vscode-beads)
- LobeHub MCP registry
- AMP (Sourcegraph) integration
- Claude marketplace plugin (community)

---

## 12. Security & Credential Management

### Dolt Credentials

- AES-256 encrypted, stored locally
- Automatically used during sync (no interactive auth)
- Per-peer configuration in federation setup

### Git Credentials

- Standard Git credential management
- Thin hook shims ensure agent-compatible invocation

### Actor Attribution

- Tracked via priority: `BEADS_ACTOR` > `BD_ACTOR` > `git config user.name`
- Every operation attributed to agent/human for audit trail

---

## Unresolved Questions & Future Research

1. **Hooks for external process triggering:** Can custom hooks be registered to invoke external webhooks/CI systems? (Current design favors CLI-based integration)

2. **Compaction recovery specifics:** What is the exact algorithm for summarizing closed task clusters? How do agents recover context?

3. **Dolt server failover:** What happens when `dolt sql-server` crashes? Auto-recovery behavior?

4. **Conflict resolution strategies:** Beyond "ours" vs. "theirs", does Beads support custom merge strategies for specific fields?

5. **Scaling limits:** How many issues can a single Dolt database handle efficiently? Sharding strategy?

6. **Cross-org federation:** Can Beads federate across organizational boundaries? Permissions model?

---

## Recommendations for Claude Code Integration

### Short-term (Ready Now)

1. **Use SessionStart hook:** `bd setup claude` installs automatic context injection
2. **Leverage `bd ready --json`:** Auto-discover unblocked tasks (no documentation needed)
3. **Use `--claim` atomic operation:** Prevent race conditions in multi-agent scenarios
4. **Integrate MCP server:** Install `beads-mcp` for standardized tool access

### Medium-term (Next Phase)

1. **Custom Claude plugin:** Build project-specific slash commands beyond marketplace plugin
2. **Workflow visualization:** Link `bd prime` context to web dashboard showing dependency graph
3. **Multi-session memory:** Persist agent preferences (priority filters, auto-grouping) in Beads metadata

### Long-term (Strategic)

1. **Agent task affinity:** Track which agents complete which task types, optimize assignment
2. **Compaction pipeline:** Auto-summarize completed phases, keep context fresh
3. **Critical path analysis:** Surface bottleneck dependencies affecting overall timeline

---

## Sources

- [GitHub - steveyegge/beads: Beads - A memory upgrade for your coding agent](https://github.com/steveyegge/beads)
- [The Beads Revolution: How I Built The TODO System That AI Agents Actually Want to Use | Medium](https://steve-yegge.medium.com/the-beads-revolution-how-i-built-the-todo-system-that-ai-agents-actually-want-to-use-228a5f9be2a9)
- [Beads Issue Tracker for AI Agents | Better Stack Community](https://betterstack.com/community/guides/ai/beads-issue-tracker-ai-agents/)
- [AI Agent Integration | steveyegge/beads | DeepWiki](https://deepwiki.com/steveyegge/beads/8-ai-agent-integration)
- [Claude Plugin and Editor Integration | steveyegge/beads | DeepWiki](https://deepwiki.com/steveyegge/beads/9.2-claude-plugin)
- [Sync & Export | Beads Documentation](https://steveyegge.github.io/beads/cli-reference/sync)
- [IDE Setup | Beads Documentation](https://steveyegge.github.io/beads/getting-started/ide-setup)
- [Building Post-Compaction Recovery for AI Agent Workflows with Beads - Start AI Tools](https://startaitools.com/posts/building-post-compaction-recovery-for-ai-agent-workflows-with-beads/)
- [Beads MCP server for AI agents](https://playbooks.com/mcp/steveyegge-beads)
- [Beads Viewer - Graph-aware TUI for Beads issue tracker](https://github.com/Dicklesworthstone/beads_viewer)
- [Gemini CLI extension for Beads](https://github.com/thoreinstein/gemini-beads)
