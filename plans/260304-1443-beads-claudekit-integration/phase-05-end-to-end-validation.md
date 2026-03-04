# Phase 5: End-to-End Validation

**Beads:** player-545.5 | **Priority:** P2 | **Status:** completed | **Effort:** 1h
**Parent Plan:** [plan.md](./plan.md) | **Epic:** player-545
**Research:** [research-260302-1743](./research/research-260302-1743-human-pm-ai-dev-integration.md)
**Dependencies:** Phase 2 (player-545.2), Phase 3 (player-545.3), Phase 4 (player-545.4)

---

## Overview

Validate all integration points work together: convention docs → bridge script → close guard hook → epic rollup hook. Uses a test epic with children to exercise the full lifecycle.

## Key Insights

- All components must work in concert, not just individually
- Test must cover: bridge creates issues, hook blocks close on protected types, hook allows close on children, rollup detects eligible epic
- Must test in actual Claude Code session (hooks only fire in Claude Code)
- Verify no regressions in normal `bd` usage (non-close commands unaffected)

## Requirements

### Functional
- F1: Full lifecycle test: create test epic → bridge → agent close attempts → review → cleanup
- F2: Verify bridge script output matches expected Beads structure
- F3: Verify close guard blocks protected types, allows children
- F4: Verify epic rollup fires after last child closes
- F5: Verify `bd list --status=awaiting_review` shows correctly

### Non-Functional
- NF1: All test issues cleaned up after validation (no orphan issues)
- NF2: Validation complete in <30 minutes

## Test Plan

### Test 1: Bridge Script (Phase 2)

1. Create a test plan.md with 3 phases:
   ```markdown
   | # | Phase | Beads ID | Effort | Status | Depends On |
   |---|-------|----------|--------|--------|------------|
   | 1 | Test Setup | — | 0.5h | pending | — |
   | 2 | Test Core | — | 0.5h | pending | Phase 1 |
   | 3 | Test Cleanup | — | 0.5h | pending | Phase 1, 2 |
   ```

2. Create test epic:
   ```bash
   bd create "E2E Test Epic" --type=epic --priority=4
   ```

3. Run bridge:
   ```bash
   node .claude/scripts/plan-to-beads-bridge.cjs test-plan.md <test-epic-id>
   ```

4. **Verify:**
   - [ ] 3 sub-tasks created under test epic
   - [ ] Dependencies mirrored: Phase 2 blocked by 1, Phase 3 blocked by 1+2
   - [ ] `bd ready` shows only Phase 1 (others blocked)

5. Run bridge again (idempotency):
   - [ ] No new issues created (all skipped)

### Test 2: Close Guard Hook (Phase 3)

Test in Claude Code session:

1. **Block: epic close**
   ```bash
   bd close <test-epic-id>
   # Expected: BLOCKED message, suggests awaiting_review
   ```

2. **Block: task P2 close** (create a P2 task first)
   ```bash
   bd create "Test P2 task" --type=task --priority=2
   bd close <p2-task-id>
   # Expected: BLOCKED
   ```

3. **Allow: child close**
   ```bash
   bd close <phase-1-child-id>
   # Expected: allowed, closes successfully
   ```

4. **Allow: P4 task close**
   ```bash
   bd create "Test P4 task" --type=task --priority=4
   bd close <p4-task-id>
   # Expected: allowed
   ```

5. **Allow: --force override**
   ```bash
   bd close <test-epic-id> --force
   # Expected: allowed (but don't actually run this — just note it's testable)
   ```

6. **Block: circumvention via update**
   ```bash
   bd update <test-epic-id> --status=closed
   # Expected: BLOCKED by hook
   ```

7. **Verify:**
   - [ ] Protected types blocked with clear message
   - [ ] Children and low-priority tasks allowed
   - [ ] Anti-circumvention pattern caught
   - [ ] Non-bd commands unaffected (no latency)

### Test 3: Epic Rollup (Phase 4)

1. Close all test epic children:
   ```bash
   bd close <phase-1-id>
   bd close <phase-2-id>  # now unblocked after phase-1 closed
   bd close <phase-3-id>  # now unblocked after phase-1+2 closed
   ```

2. **Verify:**
   - [ ] After last child close, stdout shows "[beads-rollup] Epics now close-eligible: <test-epic-id>"
   - [ ] Suggestion to run `bd epic close-eligible`

### Test 4: Human Review Flow

1. Create test feature:
   ```bash
   bd create "Test feature" --type=feature --priority=1
   ```

2. Agent tries to close → blocked → uses `awaiting_review`:
   ```bash
   bd update <feature-id> --status=awaiting_review
   ```

3. **Verify:**
   - [ ] `bd list --status=awaiting_review` shows the feature
   - [ ] `bd ready` does NOT show the feature
   - [ ] Human can close: `bd close <feature-id> --reason="Verified"`

### Test 5: Cleanup

```bash
# Close/delete all test issues
bd close <test-epic-id> --force --reason="E2E test cleanup"
# Close any remaining test issues
bd list --json | jq '.[] | select(.title | startswith("Test ") or startswith("E2E Test"))' | ...
```

- [ ] No orphan test issues remain
- [ ] No test artifacts in `.beads/`

## Todo List

- [ ] Create test plan.md for bridge test
- [ ] Run bridge script test (creation + idempotency)
- [ ] Run close guard tests (block + allow + circumvention)
- [ ] Run epic rollup test (child close → rollup suggestion)
- [ ] Run human review flow test
- [ ] Clean up all test issues
- [ ] Document any issues found → create follow-up beads issues if needed

## Success Criteria

- Bridge creates correct sub-tasks with correct dependencies
- Close guard blocks all protected types, allows all permitted types
- Anti-circumvention catches `bd update --status=closed`
- Epic rollup detects eligible epics after last child closes
- `awaiting_review` correctly excluded from `bd ready`
- Human can close `awaiting_review` issues
- All test issues cleaned up
- Zero regressions in normal bd usage

## Risk Assessment

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| Beads DB state interference with real project issues | Low | High | Use P4 priority + "Test" prefix for all test issues; clean up after |
| Hook doesn't fire in Claude Code (config issue) | Medium | High | Verify `.claude/settings.json` loaded; check Claude Code logs |
| `bd epic close-eligible` not yet implemented | Medium | Medium | Phase 4 already accounts for this; skip rollup test if unavailable |

## Next Steps

After validation passes:
1. Mark all phase beads issues as `awaiting_review` (per our own closure policy)
2. Human reviews complete integration
3. `bd epic close-eligible` on player-545 (or human `bd close player-545`)
4. Update MEMORY.md with Beads integration patterns
