# Beads Closure Protocol (for CLAUDE.md)

**Auto-injected by `beads-kit install`. Markers allow idempotent updates.**

---

## Beads Closure Protocol

Closure hooks enforce human review for high-impact issues. Low-impact issues close freely.

### Closure Matrix

| Category | Issues | Rule |
|----------|--------|------|
| **High-Impact** | epic, feature, molecule, bug, merge-request | BLOCK → `bd update --status=awaiting_review` |
| **Medium-Impact** | task P0-P2 | BLOCK → `bd update --status=awaiting_review` |
| **Low-Impact** | task P3-P4, chore, gate, event | ALLOW `bd close` |
| **Override** | any + `--force` | ALLOW (human permission only) |

### Rules

- **Blocked?** Use `bd update <id> --status=awaiting_review` — human reviews and closes.
- **Allowed?** Use `bd close <id> --reason="..."` directly.
- **Override?** `bd close <id> --force` — only with explicit human approval.

### Plan ↔ Beads Convention

**Every task MUST be tracked in Beads AND linked to a plan file.** Two modes:

#### Mode A: Single Task (no phases)

For simple tasks — 1 beads issue, 1 plan.md, no sub-tasks.

```yaml
---
title: "Fix SQLite locking on rapid writes"
beads_task: beads-042
---
```

**Structure:**
```
plans/260304-1830-fix-sqlite-locking/
└── plan.md          ← contains steps + checklist, no phase table
```

Hook auto-links: updates beads issue description with plan path.

#### Mode B: Multi-Phase Plan (epic with sub-tasks)

For complex work — 1 beads parent + N beads children (1 per phase).

```yaml
---
title: "Implement authentication system"
beads_epic: beads-100
---
```

**Structure:**
```
plans/260304-1830-auth-system/
├── plan.md              ← overview + phase table
├── phase-01-setup.md
├── phase-02-api.md
└── phase-03-tests.md
```

**Phase table format (REQUIRED for Mode B):**

```markdown
| # | Phase           | Beads ID | Effort | Status  | Depends On |
|---|-----------------|----------|--------|---------|------------|
| 0 | Setup env       | —        | 0.5h   | pending | —          |
| 1 | Implement API   | —        | 2h     | pending | Phase 0    |
| 2 | Write tests     | —        | 1h     | pending | Phase 1    |
```

- **Beads ID**: `—` = new (bridge creates sub-task). Existing ID = skip.
- **Depends On**: `Phase N` or `Phase N, M`. Bridge creates `bd dep add`.

#### How to Choose

| Condition | Mode | Frontmatter |
|-----------|------|-------------|
| Plan has no phase files | A (single) | `beads_task: <id>` |
| Plan has phase-XX-*.md files | B (multi) | `beads_epic: <id>` |

#### What Happens Automatically

**Mode A:** Write plan.md → hook links beads issue to plan path
**Mode B:** Write plan.md → hook fires bridge → sub-tasks created with deps

After closing sub-tasks → hook checks if epic is close-eligible → suggests human review

### Workflow Summary

```
Agent: implement → bd close <task>
  ├─ Low-impact (P3-P4/chore) → closes immediately
  └─ High-impact → BLOCKED → bd update --status=awaiting_review
                                → Human reviews → bd close --force
```

### Troubleshooting

- **Hook blocks unexpectedly**: Use `bd close <id> --force` with human approval
- **Hook not executing**: Run `node .claude/scripts/beads-integration-doctor.cjs`
- **Bridge didn't trigger**: Check `beads_epic:` exists in plan.md frontmatter

For details: `docs/user-guide.md`, `docs/beads-closure-patterns.md`
