---
title: "Beads ↔ ClaudeKit Integration"
description: "Bridge ClaudeKit plans to Beads issues + close guard hooks"
status: completed
priority: P1
effort: 6.5h
branch: main
tags: [beads, claudekit, hooks, integration]
created: 2026-03-04
beads_epic: player-545
---

# Beads ↔ ClaudeKit Integration

**Epic:** player-545 | **Priority:** P1 | **Effort:** ~6h
**Research:** [research-260302-1743](./research/research-260302-1743-human-pm-ai-dev-integration.md)

## Problem

AI agents can prematurely `bd close` issues with no intermediate review state. ClaudeKit plan phases and Beads issues are disconnected — no auto-sync, no closure guards.

## Solution

1. Convention + custom status (`awaiting_review`) for closure policy
2. Bridge script to sync plan.md phases → Beads sub-tasks
3. PreToolUse hook to intercept and block premature `bd close`
4. PostToolUse hook for epic rollup suggestions
5. End-to-end validation

## Phases

| # | Phase | Beads ID | Effort | Status | Depends On |
|---|-------|----------|--------|--------|------------|
| 0 | [Setup & Preflight Check](./phase-00-setup-preflight-check.md) | player-545.6 | 0.5h | completed | — |
| 1 | [Convention + Custom Status](./phase-01-convention-custom-status.md) | player-545.1 | 1h | completed | Phase 0 |
| 2 | [Plan-to-Beads Bridge](./phase-02-plan-to-beads-bridge.md) | player-545.2 | 2h | completed | Phase 1 |
| 3 | [Close Guard Hook](./phase-03-close-guard-hook.md) | player-545.3 | 1.5h | completed | Phase 1 |
| 4 | [Epic Rollup Hook](./phase-04-epic-rollup-hook.md) | player-545.4 | 0.5h | completed | Phase 3 |
| 5 | [E2E Validation](./phase-05-end-to-end-validation.md) | player-545.5 | 1h | completed | Phase 2, 3, 4 |

## Dependency Graph

```
Phase 0 (setup) ──► Phase 1 (convention) ──┬──► Phase 2 (bridge) ─────────────┐
                                           └──► Phase 3 (close guard) ────┬───┤
                                                       │   │
                            Phase 4 (epic rollup) ◄────┘   │
                                                       │   │
                            Phase 5 (e2e validation) ◄─┴───┘
```

**Parallel:** Phase 2 + Phase 3 run simultaneously after Phase 1.

## Key Decisions

- **Closure policy:** Type+priority matrix enforced by hook, not convention alone
- **Children follow type rules:** Children are NOT auto-closeable — they follow same type/priority matrix as standalone issues (validated: Session 1)
- **Bridge approach:** CJS script (not skill) — simpler, one-time execution after `/plan`
- **Anti-circumvention:** Hook also blocks `bd update --status=closed` pattern
- **Fail-open:** All hooks exit 0 on error — never break agent workflow
- **Scope:** Project-level `.claude/settings.json` (not global)

## Files Created/Modified

| File | Action | Phase |
|------|--------|-------|
| `.claude/scripts/beads-integration-setup.cjs` | Create | 0 |
| `CLAUDE.md` | Modify — add Beads Closure Protocol | 1 |
| `AGENTS.md` | Modify — add closure rules | 1 |
| `.claude/hooks/beads-close-guard.cjs` | Create | 3 |
| `.claude/hooks/beads-epic-rollup.cjs` | Create | 4 |
| `.claude/settings.json` | Create | 3 |
| `.claude/scripts/plan-to-beads-bridge.cjs` | Create | 2 |

## Validation Log

### Session 1 — 2026-03-04
**Trigger:** Initial plan creation validation
**Questions asked:** 6

#### Questions & Answers

1. **[Architecture]** Phase 2 uses a standalone CJS script. Alternative: make it a ClaudeKit skill (`/plan:bridge`) that auto-runs after `/plan:hard`. Which approach?
   - Options: CJS script (Recommended) | ClaudeKit skill | Both — script first, skill later
   - **Answer:** CJS script (Recommended)
   - **Rationale:** Simpler, no skill infrastructure. Agent/human calls explicitly after /plan. Avoids over-engineering.

2. **[Scope]** The closure matrix blocks P0-P2 tasks and allows P3-P4. Is this priority cutoff correct?
   - Options: P0-P2 blocked, P3-P4 allowed (Recommended) | ALL tasks blocked (P0-P4) | Only P0-P1 blocked, P2+ allowed
   - **Answer:** P0-P2 blocked, P3-P4 allowed (Recommended)
   - **Rationale:** Low-priority/backlog tasks don't need human gate. Balances safety and velocity.

3. **[Architecture]** Children (sub-tasks with --parent) are always agent-closeable in plan. But a child could be type=bug or type=feature. Should children inherit parent verification or always be closeable?
   - Options: Children always closeable (Recommended) | Children follow type rules too | Children closeable unless P0-P1
   - **Answer:** Children follow type rules too
   - **Rationale:** A child bug still needs review. More consistent policy — type/priority rules apply universally regardless of parent relationship.

4. **[Scope]** Hook scope: project `.claude/settings.json` (this repo only) or global `~/.claude/settings.json` (all repos with beads)?
   - Options: Project-level (Recommended) | Global | Project now, migrate global later
   - **Answer:** Project-level (Recommended)
   - **Rationale:** Only this repo affected. Easier to test/iterate. Can promote to global after proven stable.

5. **[Risk]** When hook fails (bd show timeout, JSON parse error): fail-open (allow close) or fail-closed (block close)?
   - Options: Fail-open (Recommended) | Fail-closed
   - **Answer:** Fail-open (Recommended)
   - **Rationale:** Never breaks agent workflow. Hook error should not deadlock the agent.

6. **[Architecture]** Epic rollup hook: when all children closed, auto-close epic or just suggest?
   - Options: Suggest only (Recommended) | Auto-close eligible epics | Skip Phase 4 entirely
   - **Answer:** Suggest only (Recommended)
   - **Rationale:** Human decides when to close epic. Informational hint is sufficient.

#### Confirmed Decisions
- Bridge: CJS script, not skill
- Priority cutoff: P0-P2 blocked, P3-P4 allowed
- **Children: follow type rules** (changed from original "always closeable")
- Scope: project-level hooks
- Fail mode: fail-open
- Rollup: suggest only

#### Action Items
- [x] Update Phase 3 closure matrix — remove "children always closeable" rule
- [x] Update Phase 1 convention docs — children follow type rules
- [x] Update plan.md Key Decisions — add children rule

#### Impact on Phases
- Phase 1: Convention docs updated — children row in closure matrix changed to "Follow type rules"
- Phase 3: Hook logic simplified — removed `hasParent` auto-allow check; children go through same type/priority matrix
