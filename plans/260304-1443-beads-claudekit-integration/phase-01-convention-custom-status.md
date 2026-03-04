# Phase 1: Convention + Custom Status Setup

**Beads:** player-545.1 | **Priority:** P2 | **Status:** completed | **Effort:** 1h
**Parent Plan:** [plan.md](./plan.md) | **Epic:** player-545
**Research:** [research-260302-1743](./research/research-260302-1743-human-pm-ai-dev-integration.md)
**Dependencies:** None (START HERE)

---

## Overview

Establish closure policy conventions and configure Beads custom status `awaiting_review`. This is the foundation — all other phases depend on these conventions being documented and the custom status being available.

## Key Insights

- `bd close` has no intermediate review state — goes straight to `closed`
- Beads supports custom statuses via `bd config set status.custom`
- `awaiting_review` status excludes issues from `bd ready` output (needs verification)
- Closure authority scales with blast radius: children=agent, epic/feature=human
- Convention-first approach: document rules in CLAUDE.md/AGENTS.md before automating with hooks

## Requirements

### Functional

- F1: `awaiting_review` registered as valid custom status in Beads
- F2: Closure matrix documented (type × priority → who can close)
- F3: Agent instructions in AGENTS.md reference closure rules
- F4: Human daily review workflow documented (`bd list --status=awaiting_review`)

### Non-Functional

- NF1: Convention must be enforceable by hook in Phase 3 (consistent terminology)
- NF2: Rules must be scannable — agents read CLAUDE.md at session start

## Related Code Files

### Modify

- `D:/_1.FWG_PARA/1.Projects/dev/toys/beads_integration/CLAUDE.md` — add "Beads Closure Protocol" section
- `D:/_1.FWG_PARA/1.Projects/dev/toys/beads_integration/AGENTS.md` — add agent closure rules

### Commands

- `bd config set status.custom "awaiting_review"` — one-time setup

## Implementation Steps

1. **Run custom status config**

   ```bash
   bd config set status.custom "awaiting_review"
   ```

2. **Verify status works**

   ```bash
   # Create test issue, set to awaiting_review, confirm it's filterable
   bd create "Test awaiting_review status" --type=task --priority=4
   bd update <test-id> --status=awaiting_review
   bd list --status=awaiting_review  # should show test issue
   bd close <test-id> --reason="Status test passed"
   ```

3. **Add Beads Closure Protocol to CLAUDE.md**

   Insert after the existing `<!-- END BEADS INTEGRATION -->` comment (or within the Beads section). Content:

   ````markdown
   ## Beads Closure Protocol

   ### Closure Matrix (enforced by hook in `.claude/hooks/beads-close-guard.cjs`)

   | Type                  | Agent Closes?     | Pattern                                               |
   | --------------------- | ----------------- | ----------------------------------------------------- |
   | epic/feature/molecule | NEVER             | `bd update --status=awaiting_review`                  |
   | bug                   | NEVER             | `bd update --status=awaiting_review`                  |
   | task P0-P2            | NO                | `bd update --status=awaiting_review`                  |
   | task P3-P4            | YES               | `bd close` (if CI passes)                             |
   | chore                 | YES               | `bd close` directly                                   |
   | children              | Follow type rules | Same matrix applies — children are NOT auto-closeable |

   ### Agent Rules

   - NEVER run `bd close` on epic, feature, bug, or P0-P2 task
   - Use `bd update <id> --status=awaiting_review` instead
   - Children sub-tasks: `bd close` is OK (parent provides the gate)
   - `--force` flag reserved for human override only

   ### Human Review Workflow

   ```bash
   bd list --status=awaiting_review   # daily: what needs review?
   bd close <id> --reason="Verified"  # after verification
   bd epic close-eligible             # close eligible epics
   ```
   ````

   ```

   ```

4. **Add closure rules to AGENTS.md**

   Insert in the "Workflow for AI Agents" section or as new subsection:

   ```markdown
   ### Closure Policy

   - Check issue type before closing: `bd show <id> --json | jq '.type, .priority'`
   - epic/feature/bug/task-P0-P2: `bd update <id> --status=awaiting_review`
   - task-P3-P4/chore/children: `bd close <id>` OK
   - NEVER use `bd update <id> --status=closed` to bypass closure policy
   ```

5. **Verify `awaiting_review` excluded from `bd ready`**
   ```bash
   bd create "Test ready exclusion" --type=task --priority=4
   bd update <test-id> --status=awaiting_review
   bd ready  # should NOT show this issue
   bd close <test-id> --reason="Ready exclusion test passed"
   ```

## Todo List

- [ ] Run `bd config set status.custom "awaiting_review"`
- [ ] Verify custom status works (create, set, filter, close test issue)
- [ ] Add Beads Closure Protocol section to CLAUDE.md
- [ ] Add Closure Policy subsection to AGENTS.md
- [ ] Verify `awaiting_review` excluded from `bd ready` output
- [ ] Verify `bd list --status=awaiting_review` returns expected results

## Success Criteria

- `bd update <id> --status=awaiting_review` succeeds without error
- `bd list --status=awaiting_review` returns matching issues
- `bd ready` does NOT show `awaiting_review` issues
- CLAUDE.md contains closure matrix table
- AGENTS.md contains closure policy rules

## Risk Assessment

| Risk                                           | Likelihood | Impact | Mitigation                                       |
| ---------------------------------------------- | ---------- | ------ | ------------------------------------------------ |
| `awaiting_review` not excluded from `bd ready` | Low        | Medium | Test in step 5; fallback to label-based approach |
| Agents ignore convention (no hook yet)         | High       | Low    | Phase 3 hook enforces automatically              |
| Custom status breaks existing Beads workflows  | Low        | Medium | Test thoroughly before proceeding                |

## Next Steps

After Phase 1 completes, Phase 2 (bridge script) and Phase 3 (close guard hook) can start **in parallel**.
