# Beads Closure Policy (for AGENTS.md)

**Copy this section into your project's `AGENTS.md` file in the agent team configuration section.**

---

## Beads Issue Closure Policy

This section defines hard rules for agent teams closing Beads issues. These rules are enforced by PreToolUse and PostToolUse hooks in `.claude/hooks/`.

### Quick Reference Matrix

| Issue Type | Closure Rule |
|------------|--------------|
| **epic** | FORBIDDEN — use `bd update --status=awaiting_review` |
| **feature** | FORBIDDEN — use `bd update --status=awaiting_review` |
| **molecule** | FORBIDDEN — use `bd update --status=awaiting_review` |
| **bug** | FORBIDDEN — use `bd update --status=awaiting_review` |
| **merge-request** | FORBIDDEN — use `bd update --status=awaiting_review` |
| **task (P0)** | FORBIDDEN — use `bd update --status=awaiting_review` |
| **task (P1)** | FORBIDDEN — use `bd update --status=awaiting_review` |
| **task (P2)** | FORBIDDEN — use `bd update --status=awaiting_review` |
| **task (P3)** | ALLOWED — `bd close` OK |
| **task (P4)** | ALLOWED — `bd close` OK |
| **chore** | ALLOWED — `bd close` OK |
| **gate** | ALLOWED — `bd close` OK |
| **event** | ALLOWED — `bd close` OK |

### Core Rules (Non-Negotiable)

#### Rule 1: Epics Are Never Directly Closed

**Forbidden:**
```bash
bd close epic-123
```

**Instead:**
```bash
bd update epic-123 --status=awaiting_review --reason="..."
```

**Why:** Epics affect entire projects. Closure requires human verification.

---

#### Rule 2: High-Impact Issues Require awaiting_review Status

**Forbidden for these types:**
- feature
- molecule
- bug
- merge-request
- task with P0, P1, or P2 priority

**Forbidden example:**
```bash
bd close feature-456 --reason="Feature complete"
```

**Correct usage:**
```bash
bd update feature-456 --status=awaiting_review --reason="Feature implementation complete and tested; ready for review"
```

**Why:** Human must verify before closure. This creates a review gate.

---

#### Rule 3: Low-Impact Issues Can Close Directly

**Allowed:**
```bash
bd close task-789 --priority=P3 --reason="Documentation updated"
bd close task-890 --priority=P4 --reason="Fixed typo in README"
bd close chore-100 --reason="Dependency upgrade complete"
bd close gate-200 --reason="Async coordination complete"
bd close event-300 --reason="Release milestone reached"
```

**Why:** Low-impact items have minimal blast radius. Safe to close without review.

---

#### Rule 4: Override Only With Human Permission

**Override syntax (human-approved only):**
```bash
bd close epic-123 --force --reason="Human PM approved immediate closure due to project cancellation"
```

**When to use --force:**
- Human explicitly approves in real-time
- Emergency closure needed (e.g., security incident)
- Documented approval trail exists

**When NOT to use --force:**
- Circumventing closure policy
- "It's taking too long to wait for review"
- "I think this is low-risk"

**Enforcement:** Hooks will allow `--force` but log the event for audit.

---

### Workflow: Implementing the Policy

#### Step 1: Determine Issue Type & Priority

```bash
# Query issue before deciding how to close
bd show epic-123 --json | jq '.type, .priority'

# Output might be:
# "type": "epic"
# "priority": null (epics don't have priority)
```

#### Step 2: Check the Matrix

Look up issue type + priority in matrix above.

```bash
# Example 1: epic → FORBIDDEN
# Example 2: task (P3) → ALLOWED
# Example 3: task (P1) → FORBIDDEN
```

#### Step 3: Take Correct Action

**If ALLOWED:**
```bash
bd close task-789 --reason="Phase 1 implementation complete"
# Success: issue closes immediately
```

**If FORBIDDEN:**
```bash
bd update epic-123 --status=awaiting_review --reason="Implementation complete; ready for human review"
# Status set; human decides next step
# Hook suggests: human can now close with bd close epic-123
```

**If FORBIDDEN but urgent (human approved):**
```bash
bd close epic-123 --force --reason="Human PM approved; project scope reduced"
# Allowed due to --force flag; logged for audit
```

---

### Agent Responsibilities

#### Responsibility 1: Know the Rules

- Read this section before your first session
- Memorize the closure matrix (or keep a reference)
- Ask if unclear (better to ask than violate policy)

#### Responsibility 2: Use Status Updates, Not Force

When work is done on high-impact issues:

✅ DO:
```bash
bd update epic-123 --status=awaiting_review
```

❌ DON'T:
```bash
bd close epic-123 --force  # Circumvents policy
```

#### Responsibility 3: Provide Context

Always include `--reason` when closing or updating status:

✅ DO:
```bash
bd close task-789 --reason="Unit tests pass; code review complete; ready for integration"
```

❌ DON'T:
```bash
bd close task-789
# No context; human can't understand what was done
```

#### Responsibility 4: Respond to Hook Suggestions

When you close all child tasks of an epic, hook suggests reviewing parent:

```bash
# After closing final task:
bd close beads-task-005

# Hook outputs:
# 💡 All children of epic-123 are now closed!
# Consider reviewing: bd update epic-123 --status=awaiting_review
```

✅ DO: Inform human team
❌ DON'T: Ignore suggestion

---

### Multi-Agent Teams: Special Rules

If multiple agents are working on same epic:

#### Rule: Serialize High-Impact Closures

```bash
# Agent A closes feature-part-1
bd update feature-456-part1 --status=awaiting_review

# Agent B waits for Agent A to finish before closing feature-part-2
# They coordinate via:
# - Beads dependencies (bd dep add)
# - Shared plan.md
# - Team communication
```

#### Rule: Epic Status Reflects Team Progress

```bash
# When Agent A is done:
bd update epic-123 --status=awaiting_review

# When Agent B finishes:
# Don't change epic status again; A already set it
# Instead, update your phase task:
bd close beads-task-003 --reason="Agent B finished module X"
```

---

### Error Scenarios & Recovery

#### Scenario 1: You Tried to Close an Epic

```bash
$ bd close epic-123
# Hook output:
# ❌ Cannot close epic-123 directly.
# Issue is of type 'epic' (high impact).
# Use instead: bd update epic-123 --status=awaiting_review

# Fix: Use the suggested command
bd update epic-123 --status=awaiting_review
```

#### Scenario 2: Hook Blocked a Task Closure

```bash
$ bd close task-123
# Hook output:
# ❌ Cannot close task-123 directly.
# Task priority P1 (high impact).
# Use instead: bd update task-123 --status=awaiting_review

# Fix: Update status instead
bd update task-123 --status=awaiting_review
```

#### Scenario 3: Low-Priority Task Closed Successfully

```bash
$ bd close task-789 P3 --reason="Minor documentation fix"
# (No output; closes normally)
# ✓ Expected behavior; no action needed
```

#### Scenario 4: Human Approved Emergency Closure

```bash
# Human said: "Close epic due to project cancellation"
$ bd close epic-123 --force --reason="Project cancelled per PM; approved by executive decision"
# Success; issue closes
# (Logged for audit trail)
```

---

### Interaction with Plan-to-Beads Bridge

When your plan.md is synced to Beads:

```bash
node .claude/scripts/plan-to-beads-bridge.cjs plans/260304-1601-feature/plan.md epic-123
```

This creates sub-tasks for each phase:

```
epic-123 (parent)
├── beads-task-001 (phase-01-setup, P3)
├── beads-task-002 (phase-02-database, P3)
├── beads-task-003 (phase-03-api, P2)
└── beads-task-004 (phase-04-ui, P2)
```

**Closure rules apply:**
- Close P3 phase tasks directly (allowed)
- Update P2 phase tasks to awaiting_review (forbidden to close directly)
- After all phases → hook suggests epic review

**Workflow:**
```bash
# Agent closes P3 phase task
bd close beads-task-001 --reason="Setup environment complete"
# ✓ Allowed

# Agent tries to close P2 phase task
bd close beads-task-003
# ❌ Blocked; is P2 priority

# Agent updates P2 task status instead
bd update beads-task-003 --status=awaiting_review --reason="API implementation complete; ready for testing"
# ✓ Allowed

# After all tasks done, hook suggests:
# "💡 All children of epic-123 are now closed!
#  Consider: bd update epic-123 --status=awaiting_review"
```

---

### Enforcement Mechanisms

#### Mechanism 1: PreToolUse Hook

Runs before any `bd close` command:
- Intercepts `bd close`
- Checks issue type + priority
- Blocks or allows based on matrix
- Exit code 2 = block; exit code 0 = allow

#### Mechanism 2: PostToolUse Hook

Runs after successful `bd close`:
- Checks if parent epic now has all children closed
- If yes: suggests human review parent epic
- Non-blocking (advisory only)

#### Mechanism 3: Audit Trail

All closure attempts (even blocked ones) are logged:
- Timestamp
- Agent ID
- Issue ID + type
- Closure attempt (success/blocked)
- Reason provided

---

### FAQ for Agents

**Q: Why am I blocked from closing this epic?**
A: Epics affect entire projects. Use `bd update --status=awaiting_review` instead. Human will review and close.

**Q: Can I use --force to bypass the hook?**
A: Only with explicit human permission. Document it in --reason flag.

**Q: What if the hook is wrong and I really can close this?**
A: If confident: use `--force` + document reason. If unsure: ask human first.

**Q: Do P4 tasks always close immediately?**
A: Yes, P4 tasks are low-priority; safe to close. Just provide a reason.

**Q: What if I close a child task and the hook suggests epic closure?**
A: Correct behavior. Inform human team; they'll review epic closure.

**Q: Can I run plan-to-beads-bridge multiple times?**
A: Yes, it's idempotent. Safe to re-run anytime without duplicates.

**Q: What does awaiting_review status actually do?**
A: Marks issue as "work done, awaiting human verification." Human can then close or reopen.

---

### Compliance & Auditing

#### What Gets Logged

- Every `bd close` attempt (success + blocked)
- Timestamp and agent ID
- Issue ID, type, priority
- Closure reason provided
- Use of --force flag

#### Audit Queries

Team lead can check compliance:
```bash
# Show all closure attempts (including blocked)
bd show --type=* | grep -i "closed|awaiting_review"

# Show all forced closures
bd show --type=* | grep -i "force"
```

#### Compliance Standard

- 100% of high-impact closures use awaiting_review (not direct bd close)
- 100% of closures have --reason provided
- 0 forced closures without human approval documented

---

### Summary

**You MUST:**
- Never directly close epics, features, bugs, or merge-requests
- Never directly close P0-P2 tasks
- Always use `bd update --status=awaiting_review` for high-impact issues
- Always provide --reason for every closure/status update
- Ask human permission before using --force

**You CAN:**
- Directly close P3-P4 tasks, chores, gates, events
- Use `bd close` on low-impact issues without review
- Suggest epic closure after all children are done

**Enforcement:**
- PreToolUse hook blocks policy violations
- PostToolUse hook provides helpful suggestions
- Human retains final authority with --force override

For detailed information, see docs/user-guide.md and docs/beads-closure-patterns.md.
