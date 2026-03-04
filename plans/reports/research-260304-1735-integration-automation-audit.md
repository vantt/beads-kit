# Research Report: Integration Automation Audit

**Date:** 2026-03-04 | **Scope:** All 8 source files in beads_integration

---

## Executive Summary

Project is **v1.1, production-ready** with **6 source files** (3 hooks + 2 scripts + 1 CLI). All core automation flows are implemented. The automation covers the full agent lifecycle: plan creation → task sync → closure enforcement → epic rollup suggestion.

**Overall automation level: ~85%** — remaining 15% are intentionally manual (human-in-the-loop by design).

---

## Automation Matrix

| Flow                                          | Trigger                                                   | Automation                                                                | Status                        |
| --------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------- |
| **Closure guard**                       | Agent runs `bd close`                                   | Auto-intercept via PreToolUse hook, blocks per closure matrix             | ✅ Fully auto                 |
| **Plan→Beads sync**                    | Agent writes `plan.md` with `beads_epic:` frontmatter | PostToolUse Write hook auto-invokes bridge                                | ✅ Fully auto                 |
| **Plan→Beads sync (manual)**           | Agent writes `plan.md` WITHOUT frontmatter              | Hook prints manual command suggestion                                     | ⚠️ Semi-auto                |
| **Epic rollup**                         | Agent runs `bd close` on a sub-task                     | PostToolUse checks `bd epic close-eligible`, prints suggestion          | ✅ Auto-detect, manual action |
| **Preflight setup**                     | `beads-kit setup --fix`                                 | Checks bd CLI, .beads dir, custom status, dirs; auto-fixes fixable issues | ✅ Fully auto                 |
| **Installation**                        | `beads-kit install --target <path>` or `--global`     | Copies files, merges settings.json hooks config                           | ✅ Fully auto                 |
| **Epic closure**                        | Human decision                                            | Intentionally NOT automated — advisory only                              | 🔒 By design                  |
| **CLAUDE.md / AGENTS.md patching**      | Post-install                                              | Manual copy-paste from template docs                                      | ❌ Not automated              |
| **Bidirectional sync** (Beads→plan.md) | N/A                                                       | Not implemented — one-way only                                           | ❌ Not in scope               |

---

## File-by-File Assessment

### Hooks (3 files — all auto-triggered by ClaudeKit)

| File                              | Lines | Hook Type         | Trigger                                          | Fail Mode            |
| --------------------------------- | ----- | ----------------- | ------------------------------------------------ | -------------------- |
| `beads-close-guard.cjs`         | 201   | PreToolUse:Bash   | Any `bd close` / `bd update --status=closed` | fail-open (exit 0)   |
| `beads-epic-rollup.cjs`         | 50    | PostToolUse:Bash  | After `bd close` succeeds                      | fail-silent (exit 0) |
| `beads-plan-bridge-trigger.cjs` | 103   | PostToolUse:Write | After writing `plans/*/plan.md`                | fail-open (exit 0)   |

All hooks: ✅ Zero manual intervention required. ✅ Fail-open design. ✅ Input validation (VALID_ID_PATTERN).

### Scripts (2 files — invoked by hooks or CLI)

| File                            | Lines | Invocation                            | Notes                                                                |
| ------------------------------- | ----- | ------------------------------------- | -------------------------------------------------------------------- |
| `beads-integration-setup.cjs` | 192   | `beads-kit setup [--fix]`           | Auto-fixes: custom status, missing dirs. Blocking: bd version < 0.57 |
| `plan-to-beads-bridge.cjs`    | 284   | Auto via hook OR `beads-kit bridge` | Idempotent, 3-pass (populate → create → deps), no write-back       |

### CLI + Installer (2 files)

| File                  | Lines | Notes                                                        |
| --------------------- | ----- | ------------------------------------------------------------ |
| `bin/beads-kit.cjs` | 55    | Thin router: install/setup/bridge subcommands                |
| `install.cjs`       | 266   | Project + global modes, settings.json merge, dry-run support |

---

## What's Fully Automated (zero human touch after install)

1. **Closure policy enforcement** — agent cannot bypass without `--force`
2. **Plan→Beads task creation** — write plan.md with frontmatter → tasks created
3. **Dependency mirroring** — "Depends On" column in plan table → `bd dep add`
4. **Epic closure detection** — auto-checks `bd epic close-eligible` after every task close
5. **Hook registration** — installer merges into settings.json without overwriting existing hooks

## What Requires Manual Steps

1. **Initial install** — `beads-kit install` (one-time)
2. **CLAUDE.md / AGENTS.md sections** — copy-paste from templates (one-time)
3. **`beads_epic:` frontmatter** — agent must add to plan.md (or bridge won't auto-trigger)
4. **Epic closure** — human must run `bd epic close-eligible` (intentional)
5. **Plan.md ID write-back** — bridge creates tasks but doesn't update plan.md table

---

## Gaps & Improvement Opportunities

| Gap                                                                             | Impact                             | Effort      | Priority              |
| ------------------------------------------------------------------------------- | ---------------------------------- | ----------- | --------------------- |
| **Auto-patch CLAUDE.md/AGENTS.md** during install                         | Eliminate manual post-install step | Low (2h)    | High                  |
| **Write-back Beads IDs** to plan.md after bridge creates tasks            | Plan table stays in sync           | Medium (4h) | Medium                |
| **Auto-inject `beads_epic:`** when agent creates plan under active epic | Remove manual frontmatter step     | Medium (4h) | Medium                |
| **Bidirectional sync** (Beads status → plan.md)                          | Two-way visibility                 | High (2-3d) | Low (roadmap Phase 6) |
| **Automated tests** (unit + integration)                                  | CI/CD, regression safety           | Medium (1d) | Medium                |
| **bd version < 0.57 workaround**                                          | Currently blocks install entirely  | Low (2h)    | Low                   |

---

## Security Posture

- ✅ All shell commands use `execFileSync` with args arrays (no string interpolation)
- ✅ Input IDs validated against `VALID_ID_PATTERN` (`/^[\w.-]+$/`)
- ✅ No secrets, tokens, or credentials in any file
- ✅ Fail-open design prevents hooks from breaking agent workflow

---

## Verdict

**Strong automation foundation.** The 3-hook architecture covers the full agent lifecycle. The main gaps are ergonomic (CLAUDE.md patching, ID write-back) rather than functional. Epic closure is intentionally manual — this is the human-in-the-loop design goal.

**Top 2 quick wins:**

1. Auto-patch CLAUDE.md/AGENTS.md in installer (~2h)
2. Write-back Beads IDs to plan.md table after bridge (~4h)

---

## End-to-End Workflow: Human + Automation

> Legend: 🧑 = Human action | 🤖 = Agent action | ⚡ = Auto hook (zero touch)

### Step 1: Khởi tạo Epic

```
🧑  bd create --title="Feature X" --type=epic --priority=1
    → Tạo epic trong Beads (vd: player-600)
```

### Step 2: Tạo Plan

```
🤖  Agent chạy /plan → tạo plans/260304-XXXX-feature-x/plan.md
    Agent thêm YAML frontmatter:
    ---
    title: "Feature X"
    beads_epic: player-600      ← 🤖 Agent phải tự thêm dòng này
    ---
```

Bên trong plan.md có phase table:

| # | Phase         | Beads ID | Effort | Status  | Depends On |
|---|---------------|----------|--------|---------|------------|
| 0 | Setup env     | —        | 0.5h   | pending | —          |
| 1 | Implement API | —        | 2h     | pending | Phase 0    |
| 2 | Write tests   | —        | 1h     | pending | Phase 1    |

### Step 3: Plan → Beads Sync (AUTO)

```
⚡  PostToolUse:Write hook fires
    └─ beads-plan-bridge-trigger.cjs detects plans/*/plan.md
       └─ Reads beads_epic: player-600 from frontmatter
          └─ Auto-invokes plan-to-beads-bridge.cjs

⚡  Bridge executes 3-pass:
    Pass 1: Check existing Beads IDs (skip rows that already have ID)
    Pass 2: bd create --title "Phase 0: Setup env" --parent player-600
            bd create --title "Phase 1: Implement API" --parent player-600
            bd create --title "Phase 2: Write tests" --parent player-600
    Pass 3: bd dep add player-600.2 player-600.1   (Phase 1 blocks Phase 2)
            bd dep add player-600.1 player-600.0   (Phase 0 blocks Phase 1)
```

> ⚠️ **GAP:** Bridge KHÔNG ghi ID ngược lại plan.md table (Beads ID column vẫn là "—")

### Step 4: Làm việc (Implementation)

```
🤖  Agent picks task:
    bd update player-600.0 --status=in_progress

🤖  Agent implements Phase 0, then tries to close:
    bd close player-600.0

⚡  PreToolUse:Bash hook fires
    └─ beads-close-guard.cjs intercepts
       └─ bd show player-600.0 --json → { issue_type: "task", priority: 2 }
       └─ Closure matrix: task P2 → BLOCKED

    stderr:
      BLOCKED: Cannot directly close task issue player-600.0 (P2).
      Policy: task P2 requires human verification before closure.
      Instead, run: bd update player-600.0 --status=awaiting_review

🤖  Agent follows instruction:
    bd update player-600.0 --status=awaiting_review     ← hook cho phép
```

### Step 5: Human Review

```
🧑  Human reviews work:
    bd list --status=awaiting_review
    → Sees player-600.0 "Phase 0: Setup env"

🧑  Satisfied → closes with force override:
    bd close player-600.0 --force

⚡  PreToolUse hook sees --force → ALLOW (log to stderr)
    [close-guard] --force override used: bd close player-600.0 --force
```

### Step 6: Epic Rollup Check (AUTO after every close)

```
⚡  PostToolUse:Bash hook fires after bd close
    └─ beads-epic-rollup.cjs detects bd close command
       └─ Runs: bd epic close-eligible --dry-run --json
       └─ Returns [] (not all children done yet)
       └─ Silent — no output

    ... Agent continues Phase 1, Phase 2 ...
    ... Same cycle: implement → bd update --status=awaiting_review ...
    ... Human reviews + bd close --force for each ...

⚡  After LAST child closed:
    └─ bd epic close-eligible --dry-run --json → [{ id: "player-600" }]
    Console: [beads-rollup] Epics now close-eligible: player-600
             Suggest human runs: bd epic close-eligible

🧑  Human decides to close epic:
    bd close player-600 --force
```

### Flow Summary

```
┌──────────────────────────────────────────────────────────────────┐
│  🧑 Create epic                                                  │
│  🤖 Create plan.md + beads_epic frontmatter                      │
│  ⚡ AUTO: Bridge creates sub-tasks + dependencies                │
│                                                                   │
│  ┌─── Per phase loop ──────────────────────────────────────────┐ │
│  │  🤖 bd update --status=in_progress                          │ │
│  │  🤖 Implement code                                          │ │
│  │  🤖 bd close ← ⚡ BLOCKED by close-guard                    │ │
│  │  🤖 bd update --status=awaiting_review                      │ │
│  │  🧑 Review → bd close --force                               │ │
│  │  ⚡ AUTO: Epic rollup check                                 │ │
│  └─────────────────────────────────────────────────────────────┘ │
│                                                                   │
│  ⚡ AUTO: "Epic player-600 now close-eligible"                   │
│  🧑 bd close player-600 --force                                  │
└──────────────────────────────────────────────────────────────────┘
```

**Chốt:** Agent làm code, hooks tự động enforce policy + sync + detect milestones. Human chỉ cần review + `--force` close. Không có bước nào agent có thể bypass mà không qua human gate (trừ P3-P4 tasks + chores).
