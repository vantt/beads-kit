# Beads Closure Protocol (for CLAUDE.md)

**Copy this section into your project's `CLAUDE.md` file after the main guidelines.**

---

## Beads Closure Protocol

AI agents interact with Beads issue tracker through the `bd` CLI. To prevent premature closure of high-impact issues, a closure protocol is enforced via PreToolUse hooks.

### Understanding Closure Types

The Beads closure policy categorizes issues by type and priority:

| Category | Issues | Closure Rule |
|----------|--------|--------------|
| **High-Impact** | epic, feature, molecule, bug, merge-request | BLOCK `bd close` → use `bd update --status=awaiting_review` |
| **Medium-Impact** | task (P0-P2) | BLOCK `bd close` → use `bd update --status=awaiting_review` |
| **Low-Impact** | task (P3-P4), chore, gate, event | ALLOW `bd close` (safe, no review needed) |

**Impact principle:** The higher the blast radius, the stricter the closure rule.

### Agent Rules: What You Can and Cannot Do

#### ❌ DO NOT directly close:
```bash
bd close epic-123          # Epic (affects entire project)
bd close feature-456       # Feature (affects feature team)
bd close bug-789           # Bug (affects product quality)
bd close task-123 P0       # High-priority task (blocks team)
bd close task-456 P1       # Medium-high task (impacts multiple devs)
bd close task-789 P2       # Medium task (impacts small group)
bd close merge-request-100 # Code integration (requires review)
```

**What happens:** PreToolUse hook intercepts and blocks the command. You'll see:
```
❌ Cannot close epic-123 directly.
Issue is of type 'epic' (high impact).
Use instead: bd update epic-123 --status=awaiting_review
After human verification, human can close: bd close epic-123 --force
```

#### ✅ DO use instead:
```bash
# For high-impact issues, set awaiting_review status:
bd update epic-123 --status=awaiting_review --reason="Feature implementation complete; ready for human review"

# Human will review and decide to:
# - Close the issue (bd close epic-123)
# - Reopen for more work (bd reopen epic-123)
```

#### ✅ YOU CAN directly close:
```bash
bd close task-123 P3        # Low-priority task (P3 or P4 only)
bd close task-456 P4        # Low-priority task
bd close chore-789          # Maintenance work
bd close gate-100           # Async coordination gate
bd close event-200          # Milestone marker
```

**What happens:** PreToolUse hook checks closure matrix; sees these are safe to close → allows execution.

### Special Case: --force Override

If you have explicit human approval to close a high-impact issue immediately:

```bash
bd close epic-123 --force
```

The `--force` flag bypasses the closure guard. **Use only with human permission.**

### The awaiting_review Workflow

#### Agent Finishes Work
```bash
# Work is done; signal ready for review
bd update epic-123 --status=awaiting_review --reason="Implementation complete; all tests pass"
```

**Status meaning:** Issue is in limbo; waiting for human verification before closure.

#### Human Reviews
```bash
# Human checks: Is implementation correct? Are tests passing? Are acceptance criteria met?

# If approved:
bd close epic-123 --reason="Code reviewed and approved by team lead"

# If rejected:
bd reopen epic-123 --reason="Missing error handling for edge case X"
# Agent goes back to in_progress to fix
```

### Plan-to-Beads Integration

When your plan.md is synced to Beads via the plan-to-beads-bridge:

1. Each phase becomes a sub-task linked to parent epic
2. You can close phase tasks directly (usually P3-P4 priority)
3. When all phases are closed, hook suggests reviewing parent epic
4. Human approves epic → closes with `bd close epic-123 --force` or directly if unblocked

### Checklist: Before Closing Any Issue

```
[ ] Is this a high-impact issue (epic/feature/bug/P0-P2 task/merge-request)?
    [ ] If YES: Use bd update --status=awaiting_review (don't use bd close)
    [ ] If NO: Check priority and type (see table above)

[ ] Did I set status correctly?
    [ ] Used: bd update <id> --status=awaiting_review
    [ ] Not used: bd close <id> (which would be blocked anyway)

[ ] Am I using --force flag?
    [ ] Only if I have explicit human approval
    [ ] Documented the approval reason in --reason flag
```

### Common Scenarios

**Scenario 1: You finish implementing a feature**
```bash
# Don't do:
bd close epic-123

# Do this:
bd update epic-123 --status=awaiting_review

# Human reviews and either:
bd close epic-123              # Approved
# or
bd reopen epic-123             # Rejected; needs more work
```

**Scenario 2: You fix a high-priority bug**
```bash
# Don't do:
bd close bug-456

# Do this:
bd update bug-456 --status=awaiting_review --reason="Fix verified with test case; ready for human QA"

# Human QA tests and closes:
bd close bug-456
```

**Scenario 3: You complete a low-priority task**
```bash
# This is allowed (P3/P4 task):
bd close task-789 P3 --reason="Updated documentation with latest API examples"

# No block; closes immediately
```

**Scenario 4: All phase tasks are done; epic is complete**
```bash
# After you close final phase task:
bd close beads-task-005

# Hook suggests:
# "💡 All children of epic-123 are now closed!
#  Consider reviewing the epic and closing it:
#     bd update epic-123 --status=awaiting_review"

# You output that to human; human then:
bd close epic-123
```

### Error Messages & Solutions

**Error:** "Cannot close epic-123 directly. Issue is of type 'epic' (high impact)."

**Solution:** Use `bd update --status=awaiting_review` instead.

**Error:** "Cannot close task-123 directly. Task priority P0 (high impact)."

**Solution:** Use `bd update --status=awaiting_review` or wait for human review.

**Error:** (No error; closure succeeds)

**Solution:** This is expected for low-impact issues (P3-P4 tasks, chores, gates, events).

### Why This Exists

Without closure guards:
- Agents might close epics without verifying all child work is done
- High-priority bugs could be marked as fixed without proper QA
- Features could be closed prematurely, losing work visibility

With closure guards:
- High-impact issues require human verification before closure
- Low-impact issues close immediately (safe, low risk)
- Clear workflow: agent finishes → sets awaiting_review → human decides

### Exception Handling

If the closure guard fails or misbehaves:

1. **Hook says issue is blocked but I think it should be allowed:**
   - Contact team lead
   - Use `bd close <id> --force` with explicit approval
   - Note the issue for protocol review

2. **Hook is broken (not executing):**
   - Verify `.claude/settings.json` has hook path
   - Run: `node .claude/scripts/beads-integration-setup.cjs`
   - Reinstall if needed

3. **I need to close immediately (real emergency):**
   - Use `bd close <id> --force` (human override)
   - Document reason in commit/issue
   - Notify team that override was used

---

**For detailed information, see:**
- User Guide: `docs/user-guide.md`
- Closure Patterns: `docs/beads-closure-patterns.md`
- Architecture: `docs/system-architecture.md`
