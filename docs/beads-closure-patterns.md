## Closure Patterns by Issue Type (2026-03-04)

### Beads Type System (Full)

From `bd create --type`:
```
bug | feature | task | epic | chore | merge-request | molecule | gate | agent | role | rig | convoy | event
```

Key hierarchical features:
- `--parent <id>` — creates child under parent (any type can have children)
- `--acceptance "..."` — acceptance criteria field (for verification)
- `--waits-for <id>` + `--waits-for-gate all-children|any-children` — fanout gates
- `bd epic close-eligible` — auto-close epics when ALL children are closed
- `bd swarm create` — creates molecule from epic for parallel agent coordination

### Core Principle: Closure Authority Scales with Blast Radius

```
Low blast radius   → Agent can close directly
Medium blast radius → Needs review state (human verifies, then closes)
High blast radius   → Needs gate (blocks close until external event)
```

### Per-Type Closure Matrix

| Type | Blast Radius | Agent Closes Directly? | Closure Pattern | Rationale |
|------|-------------|----------------------|-----------------|-----------|
| **chore** | Low | YES (if CI passes) | `bd gate --type=gh:run` → auto-close | Refactoring, deps update, formatting — low risk if tests pass |
| **children** (sub-tasks) | Low | YES | Agent `bd close` directly | Granular steps; parent's pattern gates the rollup |
| **task** | Medium | P3-P4: yes; P0-P2: no | P0-P2: `set-state review=pending`; P3-P4: direct close | Priority determines review need |
| **bug** | Medium-High | NO | `bd gate --type=gh:pr` or `set-state review=pending` | Bug "fixed" might not be — human must verify regression is gone |
| **feature** | High | NEVER | `bd gate --type=gh:pr` mandatory + `--acceptance` check | New code, new behavior, new surface area — highest risk |
| **epic** | High (container) | NEVER directly | `bd epic close-eligible` (auto when ALL children closed) | Epic = sum of children; verified if all children verified |
| **molecule/swarm** | High (coordination) | NEVER | `--waits-for-gate all-children` | Multi-agent orchestration — needs structured completion |
| **merge-request** | Medium | NEVER | Tied to actual git merge | Self-evident: MR closes when merged |
| **gate** | N/A | N/A | Self-resolving (by type: human, timer, gh:pr, gh:run, bead) | Gates are the verification mechanism itself |

### Pattern Details per Type

#### Epic: Never Agent-Closed

Epics are containers. They close when all children are verified.

```bash
# Agent NEVER runs: bd close <epic-id>

# Instead: epic auto-closes via rollup
bd epic close-eligible --dry-run   # preview what would close
bd epic close-eligible             # close all eligible epics
```

**How it works:**
1. Human creates epic + children (tasks/features/bugs)
2. Agent works on children, each following its own closure pattern
3. When ALL children closed → `bd epic close-eligible` auto-closes epic
4. Human can run this periodically, or hook it to CI

**With swarm (parallel agents):**
```bash
bd swarm create <epic-id>              # creates molecule from epic
# molecule uses --waits-for-gate all-children
# → epic only closes when ALL swarm polecats report done
```

#### Feature: Gate + PR + Acceptance Criteria

Features introduce new behavior — highest verification bar.

```bash
# Create with acceptance criteria
bd create --title="OAuth2 login flow" --type=feature --priority=1 \
  --acceptance="1. User can login via Google OAuth\n2. Session persists across tabs\n3. Logout clears all tokens"

# Agent finishes work:
git push -u origin feat/oauth-login
gh pr create --title "feat: OAuth2 login flow" --body "Resolves beads-xxx1"
bd set-state beads-xxx1 review=pending --reason="PR created, acceptance criteria in description"

# Gate blocks close until PR merged:
bd gate add-waiter beads-xxx1 --type=gh:pr

# Human reviews PR against acceptance criteria → approves → merges
# Gate auto-resolves → bd close beads-xxx1
```

#### Bug: Verify Regression is Gone

Bug fixes need proof the bug is actually fixed, not just "code changed."

```bash
# Agent fixes bug:
git push -u origin fix/audio-sync-drift
gh pr create --title "fix: audio sync drift on seek" --body "Fixes beads-xxx2"
bd set-state beads-xxx2 review=pending --reason="Fix applied, regression test added"

# Human must:
# 1. Reproduce original bug → confirm it existed
# 2. Apply fix → confirm bug is gone
# 3. Check regression test covers the case
# Then: merge PR → gate resolves → auto-close
```

**Simpler alternative for non-critical bugs (P3-P4):**
```bash
bd set-state beads-xxx2 review=pending
# Human verifies at their convenience → bd close beads-xxx2
```

#### Task: Priority-Based Closure

Tasks are the workhorses. Closure pattern depends on priority.

```bash
# P0-P1 (Critical/High): Same as feature — gate + PR
bd gate add-waiter beads-xxx3 --type=gh:pr

# P2 (Medium): Review state, human closes
bd set-state beads-xxx3 review=pending --reason="Phase 2 complete"

# P3-P4 (Low/Backlog): Agent can close directly
bd close beads-xxx3 --reason="Completed. CI passes. Low-risk chore."
```

**Decision tree:**
```
Is task P0-P2?
  YES → bd set-state review=pending (human closes)
  NO  → Does it touch production code?
    YES → bd set-state review=pending
    NO  → bd close directly (CI sufficient)
```

#### Chore: CI-Gated Auto-Close

Chores (refactoring, dep updates, formatting) are low risk IF tests pass.

```bash
# Agent finishes chore:
git push -u origin chore/update-deps
gh pr create --title "chore: update dependencies"

# CI gate — auto-close when GitHub Actions pass:
bd gate add-waiter beads-xxx4 --type=gh:run
# → When CI green → gate resolves → issue auto-closes

# OR for trivial chores (formatting, typos):
bd close beads-xxx4 --reason="Formatting fix, no behavior change"
```

#### Children (Sub-tasks): Agent Closes, Parent Gates

Children are granular steps. Agent can close them freely because the **parent's pattern** provides the verification gate.

```bash
# Epic with children:
bd create --title="Auth system" --type=epic --priority=1        # beads-epic
bd create --title="Setup OAuth config" --type=task --parent=beads-epic   # beads-c1
bd create --title="Implement login flow" --type=task --parent=beads-epic # beads-c2
bd create --title="Write auth tests" --type=task --parent=beads-epic     # beads-c3

# Agent works on children:
bd close beads-c1 --reason="OAuth config files created"  # ← OK, it's a child
bd close beads-c2 --reason="Login flow implemented"       # ← OK
bd close beads-c3 --reason="Tests written, all pass"      # ← OK

# BUT epic doesn't close until human verifies:
bd epic close-eligible  # checks all children closed → closes epic
# OR: epic has its own gate (gh:pr for the final integration PR)
```

**Key insight:** Children closing is "agent says step done." Epic closing is "human says feature done." The parent-child hierarchy naturally separates agent-completion from human-verification.

### The Hierarchy Verification Model

```
┌─────────────────────────────────────────────────────────┐
│                    EPIC (feature)                        │
│   Closure: bd epic close-eligible (after ALL children)  │
│   Gate: gh:pr on integration PR                         │
│   Verifier: HUMAN                                       │
│                                                         │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐              │
│  │ Child 1  │  │ Child 2  │  │ Child 3  │              │
│  │ (task)   │  │ (task)   │  │ (bug)    │              │
│  │ Agent    │  │ Agent    │  │ Agent    │              │
│  │ closes ✓ │  │ closes ✓ │  │ closes ✓ │              │
│  └──────────┘  └──────────┘  └──────────┘              │
│                                                         │
│  All children closed? ──YES──► Human reviews epic       │
│                                  └── PR merged?         │
│                                       └── YES → CLOSE   │
└─────────────────────────────────────────────────────────┘
```

**This is the natural pattern:** Agent is trusted to close granular steps (children). Human is trusted to verify the aggregate outcome (epic/feature). Neither needs to micromanage the other's domain.

### CLAUDE.md Convention Template

```markdown
## Beads Closure Protocol

### Agent Rules (in CLAUDE.md or AGENTS.md):
- **epic/feature/molecule:** NEVER `bd close` directly. Use `bd set-state review=pending`.
- **bug:** Always `bd set-state review=pending`. Never assume fix is verified.
- **task P0-P2:** `bd set-state review=pending` + create PR.
- **task P3-P4:** `bd close` OK if CI passes and no production code changed.
- **chore:** `bd close` OK, or `bd gate --type=gh:run` for CI-gated close.
- **children:** `bd close` OK (parent pattern provides verification gate).

### Human Rules:
- Run `bd list --label review:pending` daily to see agent-completed work.
- Verify against `--acceptance` criteria for features.
- `bd close` after verification, or `bd reopen` if insufficient.
- Run `bd epic close-eligible` after verifying all children in an epic.
```

### Swarm-Specific Pattern

For parallel agent execution via `bd swarm`:

```bash
# 1. Human creates epic with children
bd create --title="Sync Engine" --type=epic --priority=1     # beads-epic
bd create --title="Phase 1: Scaffold" --type=task --parent=beads-epic
bd create --title="Phase 2: Adapters" --type=task --parent=beads-epic
bd create --title="Phase 3: CRDT" --type=task --parent=beads-epic
bd dep add beads-c2 beads-c1    # Phase 2 depends on 1
bd dep add beads-c3 beads-c1    # Phase 3 depends on 1 (parallel with 2)

# 2. Create swarm molecule
bd swarm create beads-epic
# → molecule with --waits-for-gate all-children

# 3. Agents work in parallel (each in worktree)
# Agent A: bd close beads-c1 → unblocks c2 and c3
# Agent B: bd close beads-c2 (parallel)
# Agent C: bd close beads-c3 (parallel)

# 4. All children closed → molecule complete
# 5. Human reviews integration → bd epic close-eligible
# OR: integration PR gate on epic
```

---

## Hook-Based Automation: Auto-Routing `bd close` by Type (2026-03-04)

### The Goal

Agent runs `bd close beads-xxx` → hook intercepts → checks type/priority → either allows or blocks and redirects to `awaiting_review`.

**No manual discipline needed.** The hook enforces the closure matrix automatically.

### Architecture: 3 Integration Layers

```
Layer 1: Beads Custom Status (bd config)
  → Adds "awaiting_review" as valid status
  → Agent can bd update --status=awaiting_review

Layer 2: Claude Code PreToolUse Hook
  → Intercepts bd close commands
  → Checks issue type + priority
  → Blocks + rewrites to bd update --status=awaiting_review if needed

Layer 3: Claude Code PostToolUse Hook (optional)
  → After bd close succeeds on child
  → Auto-runs bd epic close-eligible for parent
```

### Layer 1: Beads Custom Status Setup

One-time configuration per project:

```bash
bd config set status.custom "awaiting_review"
```

Now `awaiting_review` is a first-class status:
```bash
bd update beads-xxx --status=awaiting_review   # ✓ valid
bd list --status=awaiting_review                # ✓ filterable
bd ready                                        # won't show awaiting_review issues
```

**Human dashboard command:**
```bash
bd list --status=awaiting_review   # "What needs my review?"
```

### Layer 2: Claude Code PreToolUse Hook

#### Configuration (`.claude/settings.json` at project root):

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "node .claude/hooks/beads-close-guard.cjs"
          }
        ]
      }
    ]
  }
}
```

#### Hook Script (`.claude/hooks/beads-close-guard.cjs`):

```javascript
#!/usr/bin/env node
/**
 * Beads Close Guard — PreToolUse hook for Claude Code
 *
 * Intercepts `bd close` commands and enforces closure policy:
 * - epic/feature/molecule: ALWAYS block → awaiting_review
 * - bug: ALWAYS block → awaiting_review
 * - task P0-P2: block → awaiting_review
 * - task P3-P4: allow direct close
 * - chore: allow direct close
 * - children (has parent): allow direct close
 *
 * Exit codes: 0 = allow, 2 = block (message on stderr)
 */
const { execSync } = require('child_process');

// Read stdin (Claude Code passes tool call JSON)
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => input += chunk);
process.stdin.on('end', () => {
  try {
    const data = JSON.parse(input);
    const command = data?.tool_input?.command || '';

    // Only intercept bd close commands
    const closeMatch = command.match(/bd\s+close\s+([\w-]+)/);
    if (!closeMatch) {
      process.exit(0); // not a bd close → allow
    }

    const issueId = closeMatch[1];

    // Skip if closing with --force (human override)
    if (command.includes('--force')) {
      process.exit(0);
    }

    // Get issue details
    let issue;
    try {
      const raw = execSync(`bd show ${issueId} --json`, {
        encoding: 'utf8',
        timeout: 5000,
        stdio: ['pipe', 'pipe', 'pipe']
      });
      issue = JSON.parse(raw);
    } catch {
      // Can't read issue → allow (fail-open)
      process.exit(0);
    }

    const type = issue.type || 'task';
    const priority = parseInt(issue.priority ?? '2', 10);
    const hasParent = !!issue.parent;

    // POLICY: Determine if direct close is allowed
    const alwaysBlock = ['epic', 'feature', 'molecule', 'bug', 'merge-request'];
    const alwaysAllow = ['chore', 'gate', 'event'];

    let allowed = false;

    if (alwaysAllow.includes(type)) {
      allowed = true;
    } else if (hasParent) {
      // Children can always be closed by agent
      allowed = true;
    } else if (alwaysBlock.includes(type)) {
      allowed = false;
    } else if (type === 'task') {
      // Tasks: P3-P4 allowed, P0-P2 blocked
      allowed = priority >= 3;
    } else {
      // Unknown type → block (safe default)
      allowed = false;
    }

    if (allowed) {
      process.exit(0);
    }

    // BLOCKED: Suggest awaiting_review instead
    const suggestion = `bd update ${issueId} --status=awaiting_review`;
    const msg = [
      `BLOCKED: Cannot directly close ${type} issue ${issueId} (P${priority}).`,
      `Policy: ${type} issues require human verification before closure.`,
      `Instead, run: ${suggestion}`,
      `Human will review and close via: bd close ${issueId}`,
    ].join('\n');

    process.stderr.write(msg);
    process.exit(2);

  } catch (e) {
    // Parse error → fail-open (allow)
    process.exit(0);
  }
});
```

#### Behavior Matrix:

```
Agent runs: bd close beads-xxx

Hook checks issue type + priority:
┌──────────────┬──────────┬─────────────────────────────────────────┐
│ Type         │ Decision │ Hook Action                              │
├──────────────┼──────────┼─────────────────────────────────────────┤
│ epic         │ BLOCK    │ stderr: "use bd update --status=awaiting_review" │
│ feature      │ BLOCK    │ stderr: "use bd update --status=awaiting_review" │
│ bug          │ BLOCK    │ stderr: "use bd update --status=awaiting_review" │
│ molecule     │ BLOCK    │ stderr: "use bd update --status=awaiting_review" │
│ task P0-P2   │ BLOCK    │ stderr: "use bd update --status=awaiting_review" │
│ task P3-P4   │ ALLOW    │ exit 0 (direct close OK)                │
│ chore        │ ALLOW    │ exit 0 (direct close OK)                │
│ child (any)  │ ALLOW    │ exit 0 (parent gates verification)      │
│ gate/event   │ ALLOW    │ exit 0 (infrastructure types)           │
│ --force flag │ ALLOW    │ exit 0 (human override)                 │
└──────────────┴──────────┴─────────────────────────────────────────┘
```

**What the agent sees when blocked:**
```
BLOCKED: Cannot directly close feature issue beads-abc (P1).
Policy: feature issues require human verification before closure.
Instead, run: bd update beads-abc --status=awaiting_review
Human will review and close via: bd close beads-abc
```

Agent then adjusts and runs `bd update beads-abc --status=awaiting_review` instead.

### Layer 3: PostToolUse Hook — Auto Epic Rollup (Optional)

After a child is closed, auto-check if parent epic is now close-eligible.

#### Configuration (add to `.claude/settings.json`):

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "node .claude/hooks/beads-epic-rollup.cjs"
          }
        ]
      }
    ]
  }
}
```

#### Hook Script (`.claude/hooks/beads-epic-rollup.cjs`):

```javascript
#!/usr/bin/env node
/**
 * After bd close succeeds on a child issue,
 * check if parent epic is now close-eligible.
 * Informational only — outputs suggestion, doesn't auto-close.
 */
const { execSync } = require('child_process');

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => input += chunk);
process.stdin.on('end', () => {
  try {
    const data = JSON.parse(input);
    const command = data?.tool_input?.command || '';

    // Only trigger on successful bd close
    const closeMatch = command.match(/bd\s+close\s+([\w-]+)/);
    if (!closeMatch) process.exit(0);

    // Check epic close-eligible (dry-run)
    try {
      const result = execSync('bd epic close-eligible --dry-run --json', {
        encoding: 'utf8',
        timeout: 5000,
        stdio: ['pipe', 'pipe', 'pipe']
      });
      const eligible = JSON.parse(result);
      if (eligible.length > 0) {
        const ids = eligible.map(e => e.id).join(', ');
        // Output as stdout hint (agent sees it)
        console.log(`[beads-rollup] Epics now close-eligible: ${ids}`);
        console.log(`Run: bd epic close-eligible`);
      }
    } catch {
      // No eligible epics or command failed — silent
    }
  } catch {
    // fail-silent
  }
  process.exit(0);
});
```

### Full Integration Flow

```
                    Agent runs: bd close beads-xxx
                              │
                    ┌─────────▼──────────┐
                    │ PreToolUse Hook     │
                    │ beads-close-guard   │
                    └─────────┬──────────┘
                              │
                    ┌─────────▼──────────┐
                    │ Check type+priority │
                    └──┬──────────────┬──┘
                       │              │
                  ALLOWED          BLOCKED
                  (chore,          (epic, feature,
                   child,          bug, task P0-P2)
                   task P3-P4)         │
                       │              │
              ┌────────▼───┐    ┌─────▼──────────────────┐
              │ bd close   │    │ stderr: "Use            │
              │ executes   │    │ bd update --status=     │
              └────────┬───┘    │ awaiting_review"        │
                       │        └─────┬──────────────────┘
              ┌────────▼───┐          │
              │ PostToolUse│    Agent adjusts:
              │ epic-rollup│    bd update beads-xxx
              └────────┬───┘    --status=awaiting_review
                       │              │
              ┌────────▼───┐    ┌─────▼──────────────────┐
              │ Check epic │    │ Issue stays OPEN        │
              │ eligible?  │    │ Status: awaiting_review │
              └────────┬───┘    │ Visible in:             │
                       │        │ bd list --status=       │
               (if yes)│        │   awaiting_review       │
              ┌────────▼───┐    └─────┬──────────────────┘
              │ stdout:    │          │
              │ "Epic X    │    Human reviews:
              │ eligible"  │    bd list --status=awaiting_review
              └────────────┘    bd close beads-xxx  ← ONLY HUMAN
```

### Human Daily Workflow

```bash
# Morning: What needs my review?
bd list --status=awaiting_review

# Review each item:
bd show beads-xxx           # see details, notes, acceptance criteria
# Check PR / code / tests
# Then:
bd close beads-xxx --reason="Verified: tests pass, acceptance met"
# OR:
bd update beads-xxx --status=in_progress --notes="Rejected: missing error handling"

# Check if any epics auto-close:
bd epic close-eligible
```

### Setup Checklist

```bash
# 1. Enable custom status (one-time per project)
bd config set status.custom "awaiting_review"

# 2. Create hooks directory
mkdir -p .claude/hooks

# 3. Create hook scripts (beads-close-guard.cjs, beads-epic-rollup.cjs)
# (see scripts above)

# 4. Add hooks to .claude/settings.json
# (see config above)

# 5. Verify hook works:
# - Create a test feature issue
# - Agent tries bd close → should be blocked
# - Agent uses bd update --status=awaiting_review → should succeed
```

### Edge Cases & Mitigations

| Edge Case | Mitigation |
|-----------|-----------|
| `bd show` fails (DB locked, network) | Fail-open (exit 0) — allow close, don't break agent workflow |
| Agent closes multiple issues: `bd close id1 id2 id3` | Hook parses first ID only; for batch, each gets checked via `bd show` |
| Human wants to force-close via agent | `bd close --force` bypasses hook (detected by flag check) |
| Custom status not configured | `bd update --status=awaiting_review` fails → agent sees error → can fallback to `bd label add needs-review` |
| Agent circumvents via `bd update --status=closed` | Add second check in hook for `bd update.*--status.*closed` pattern |

### Anti-Circumvention: Block `bd update --status=closed` Too

Extended hook pattern in `beads-close-guard.cjs`:

```javascript
// Also catch: bd update <id> --status=closed
const updateCloseMatch = command.match(
  /bd\s+update\s+([\w-]+).*--status[=\s]+closed/
);
if (updateCloseMatch) {
  const issueId = updateCloseMatch[1];
  // Same type/priority check as bd close
  // Block if not allowed
}
```

---

## Unresolved Questions

1. **Dolt server lifecycle:** Session-init hook auto-start? Or assume always running?
2. ~~**Beads ↔ Plan mapping:**~~ RESOLVED — 1 epic : N phases as sub-tasks.
3. **Priority override:** Human always wins — Beads advisory only.
4. **Multi-project repos:** Use Beads tags for sub-project scoping.
5. **beads-mcp vs CLI:** CLI + `--json` for now.
6. **Bridge automation:** Hook, script, or custom skill after /plan?
7. **Session monologue format:** Free-text `--notes` vs structured JSON?
8. **Plan-Code drift:** Detect stale plan.md vs recent commits?
9. **MEMORY.md fragmentation:** When to split at 200 lines?
10. **Claude headless + worktree:** Does `claude -p "..." --worktree` auto-create? Needs testing.
11. **Merge conflict resolution:** AI-assisted merge tool needed, or file boundaries sufficient?
12. **Self-healing retry limits:** Max 3 retries before human alert?
13. ~~**Agent premature `bd close`:**~~ RESOLVED — Use `bd gate` (type `human` or `gh:pr`) or `bd set-state review=pending` instead of direct `bd close`. See Addendum section.
14. **Gate auto-wiring:** Should `/cook` auto-create gates per phase, or leave to CLAUDE.md convention?
15. **`bd gate --type=gh:pr` setup:** Does Beads auto-discover PR number from branch, or need explicit `--await_id`?
16. **Child closure trust:** Should children inherit parent's closure pattern, or always allow agent-close? Current recommendation: agent-close children, gate at parent level.
17. **Priority-based auto-routing:** Can `bd close` be hooked to auto-route P0-P2 to `set-state review=pending` instead of closing? Or keep it convention-only?
18. **`bd epic close-eligible` scheduling:** Run on-demand by human, or auto-trigger via post-close hook?
19. **Swarm + gate interaction:** When swarm molecule has `waits-for-gate all-children`, does `bd epic close-eligible` respect this, or are they separate mechanisms?
20. **Hook scope:** Project-level (`.claude/settings.json`) vs global (`~/.claude/settings.json`)? If global, hook must find `.beads/` dynamically per project.
21. **Batch close parsing:** `bd close id1 id2 id3` — hook currently checks first ID only. Need to parse all IDs and check each? Or rely on `bd close` executing sequentially?
22. **`awaiting_review` → `bd ready` interaction:** Does `awaiting_review` custom status correctly exclude from `bd ready` output? Needs testing.
23. **Hook performance:** `bd show --json` in PreToolUse adds ~200-500ms latency per `bd close` call. Acceptable?

---

## Sources

### Research Reports
- `plans/reports/researcher-260302-1744-beads-cli-integration.md`
- `plans/reports/researcher-260302-1744-claudekit-workflow.md`
- `plans/reports/researcher-260302-1744-claude-agent-teams.md`
- `plans/reports/researcher-260302-1808-cross-session-memory.md`
- `plans/reports/researcher-260302-1825-worktree-auto-orchestration.md`

### Primary Sources
- [Beads GitHub](https://github.com/steveyegge/beads) — v0.57.0
- [ClaudeKit Docs](https://docs.claudekit.cc)
- [Claude Code Agent Teams](https://docs.anthropic.com/en/docs/claude-code)
- [Steve Yegge: The Beads Revolution](https://steve-yegge.medium.com/the-beads-revolution)
- [Worktrunk](https://github.com/worktrunk/worktrunk) — Rust-based ephemeral worktrees for LLM agents
- [pnpm CAS](https://pnpm.io/how-peers-are-resolved) — Content-addressable store for dedup
- User's existing research: `compass_artifact_wf-*.md`
