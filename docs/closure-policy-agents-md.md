# Beads Closure Policy (for AGENTS.md)

**Auto-injected by `beads-kit install`. Markers allow idempotent updates.**

---

## Beads Issue Closure Policy

Hard rules for agent teams. Enforced by PreToolUse/PostToolUse hooks in `.claude/hooks/`.

### Closure Matrix

| Issue Type | Rule |
|------------|------|
| epic, feature, molecule, bug, merge-request | FORBIDDEN — `bd update --status=awaiting_review` |
| task P0-P2 | FORBIDDEN — `bd update --status=awaiting_review` |
| task P3-P4 | ALLOWED — `bd close` OK |
| chore, gate, event | ALLOWED — `bd close` OK |
| any + `--force` | ALLOWED (human override only) |

### Core Rules

1. **Never directly close** epic/feature/bug/merge-request or P0-P2 tasks.
2. **Use** `bd update <id> --status=awaiting_review` for high-impact issues.
3. **Provide** `--reason="..."` on every close or status update.
4. **`--force`** only with explicit human permission. Logged for audit.

### Plan ↔ Beads Convention

Every task MUST be tracked in Beads AND linked to plan files:

- **Single task (no phases):** Add `beads_task: <id>` to plan.md frontmatter
- **Multi-phase plan:** Add `beads_epic: <id>` to plan.md frontmatter + use phase table

See CLAUDE.md "Plan ↔ Beads Convention" section for full details.

### After Closing Sub-tasks

When all children of an epic are closed, hook outputs:
```
[beads-rollup] Epics now close-eligible: <epic-id>
Suggest human runs: bd epic close-eligible
```

**DO:** Inform human team. **DON'T:** Ignore or auto-close epic.

### If Blocked by Hook

```bash
# Hook says BLOCKED → use awaiting_review instead:
bd update <id> --status=awaiting_review --reason="Implementation complete"

# Emergency with human approval:
bd close <id> --force --reason="Human approved: <reason>"
```
