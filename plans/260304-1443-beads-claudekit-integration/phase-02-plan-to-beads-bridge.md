# Phase 2: Plan-to-Beads Bridge Script

**Beads:** player-545.2 | **Priority:** P1 | **Status:** completed | **Effort:** 2h
**Parent Plan:** [plan.md](./plan.md) | **Epic:** player-545
**Research:** [research-260302-1743 §Bridge Script](./research/research-260302-1743-human-pm-ai-dev-integration.md)
**Dependencies:** Phase 1 (player-545.1) — needs `awaiting_review` status configured

---

## Overview

Create a CJS script that parses a plan.md phase table and creates corresponding Beads sub-tasks under a parent epic. Mirrors plan dependencies into Beads `bd dep add` calls. Enables `bd ready` to show which plan phases are unblocked.

## Key Insights

- Plan.md phase table follows consistent format: `| # | Phase | Beads ID | Effort | Status | Depends On |`
- Beads supports `--parent <id>` for child creation and `bd dep add` for dependencies
- One-way sync only: plan.md → Beads (never reverse)
- Script runs once after `/plan` completes — not a hook, not continuous
- Decision: CJS script (not skill) — simpler, no skill infrastructure needed
- Phase file names follow pattern: `phase-XX-slug.md`

## Requirements

### Functional

- F1: Parse plan.md phase table rows into structured data
- F2: Create Beads sub-task per phase under specified parent epic
- F3: Mirror dependency relationships via `bd dep add`
- F4: Set description linking to phase file path
- F5: Idempotent — skip phases that already have Beads IDs in the table
- F6: Output summary of created issues + deps

### Non-Functional

- NF1: Fail gracefully if `bd` not available or plan.md malformed
- NF2: Support dry-run mode (`--dry-run` flag)
- NF3: Complete in <10s for plans with up to 10 phases

## Architecture

```
Input: plan.md path + parent epic ID (CLI args)
  │
  ├── Parse plan.md → extract phase table rows
  │     Row: { number, title, beadsId, effort, status, dependsOn[] }
  │
  ├── For each phase (skip if beadsId already set):
  │     bd create --title="Phase N: {title}" --type=task --priority=2 \
  │       --parent={epicId} --description="Plan: {planDir}/phase-{NN}-*.md"
  │     → capture new beadsId
  │
  ├── For each dependency:
  │     bd dep add {childBeadsId} {parentBeadsId}
  │
  └── Output: summary table (phase → beadsId → deps)
```

## Related Code Files

### Create

- `D:/_1.FWG_PARA/1.Projects/dev/toys/beads_integration/.claude/scripts/plan-to-beads-bridge.cjs`

## Implementation Steps

1. **Create `.claude/scripts/` directory**

   ```bash
   mkdir -p .claude/scripts
   ```

2. **Create `plan-to-beads-bridge.cjs`** with the following structure:

   ```javascript
   #!/usr/bin/env node
   /**
    * plan-to-beads-bridge.cjs
    * Parses plan.md phase table → creates Beads sub-tasks under parent epic.
    *
    * Usage:
    *   node .claude/scripts/plan-to-beads-bridge.cjs <plan.md path> <parent-epic-id> [--dry-run]
    *
    * Example:
    *   node .claude/scripts/plan-to-beads-bridge.cjs plans/260304-.../plan.md player-545
    */
   ```

3. **Implement plan.md parser**
   - Read plan.md file
   - Find phase table (between `| # |` header and next `##` or empty line)
   - Parse each row: split by `|`, extract fields
   - Handle "Phase 1" or just phase number in depends-on column
   - Skip header/separator rows

4. **Implement Beads issue creation loop**
   - For each parsed phase where beadsId is empty or `—`:
     ```bash
     bd create --title="Phase {N}: {title}" --type=task --priority=2 \
       --parent={epicId} \
       --description="Plan: {planDir}/phase-{NN}-{slug}.md" \
       --json
     ```
   - Capture returned issue ID from JSON output
   - Store mapping: phaseNumber → beadsId

5. **Implement dependency mirroring**
   - Parse "Depends On" column (e.g., "Phase 1", "Phase 2, 3, 4")
   - For each dependency:
     ```bash
     bd dep add {thisPhaseBeadsId} {dependencyBeadsId}
     ```

6. **Implement dry-run mode**
   - `--dry-run` flag: print what would be created/linked without executing
   - Show table: `Phase | Title | Would Create | Would Depend On`

7. **Implement idempotency check**
   - If phase row already has a valid beadsId (not `—`), skip creation
   - Log: "Phase N already tracked as {beadsId}, skipping"

8. **Add summary output**

   ```
   Bridge complete:
   Phase 1 → player-545.1 (created) deps: none
   Phase 2 → player-545.2 (created) deps: player-545.1
   Phase 3 → player-545.3 (created) deps: player-545.1
   Phase 4 → player-545.4 (created) deps: player-545.3
   Phase 5 → player-545.5 (created) deps: player-545.2, player-545.3, player-545.4
   ```

9. **Test with this plan's own phases**
   - The plan.md for this epic already has beads IDs filled in
   - Create a test plan.md with empty beads IDs to verify creation

## Todo List

- [ ] Create `.claude/scripts/` directory
- [ ] Implement plan.md phase table parser
- [ ] Implement `bd create` loop with `--parent` and `--json`
- [ ] Implement dependency mirroring via `bd dep add`
- [ ] Implement `--dry-run` flag
- [ ] Implement idempotency (skip phases with existing beads IDs)
- [ ] Add error handling (fail gracefully on bd errors)
- [ ] Add summary output
- [ ] Test with a sample plan.md
- [ ] Test idempotency (run twice, second run skips all)

## Success Criteria

- Script parses plan.md phase table correctly (handles 1-10 phases)
- Creates Beads sub-tasks under parent epic with correct titles
- Dependencies in Beads mirror plan.md dependency column
- Dry-run shows plan without side effects
- Second run skips already-created phases (idempotent)
- `bd ready` shows correct unblocked phases after bridge runs

## Risk Assessment

| Risk                                                | Likelihood | Impact | Mitigation                                                   |
| --------------------------------------------------- | ---------- | ------ | ------------------------------------------------------------ |
| Plan.md table format varies across plans            | Medium     | High   | Parser uses flexible regex; document expected format         |
| `bd create --parent` flag syntax differs            | Low        | Medium | Test with `bd create --help`; adjust flag name               |
| Beads ID format changes (player-545.1 vs beads-xxx) | Low        | Medium | Parse ID from `bd create --json` output, don't assume format |
| Multiple phases depend on same phase                | Low        | Low    | Loop handles multi-dep naturally                             |

## Next Steps

After completion, this script is available for use in ClaudeKit `/plan` workflow. Phase 5 validates end-to-end.
