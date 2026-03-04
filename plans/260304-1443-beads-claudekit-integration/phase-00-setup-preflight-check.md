# Phase 0: Setup & Preflight Check Script

**Beads:** player-545.6 | **Priority:** P2 | **Status:** completed | **Effort:** 0.5h
**Parent Plan:** [plan.md](./plan.md) | **Epic:** player-545
**Dependencies:** None (START HERE)

---

## Overview

Create a single CJS script that checks all prerequisites for the Beads↔ClaudeKit integration and auto-configures missing pieces. Run once before starting any phase. Idempotent — safe to re-run.

## Key Insights

- Multiple prerequisites spread across phases: bd CLI, custom status, hooks dir, settings.json
- Better to validate all upfront than discover missing pieces mid-implementation
- Script should be runnable by both human (`node .claude/scripts/...`) and agent

## Requirements

### Functional

- F1: Check `bd` CLI available and version ≥ 0.57
- F2: Check `.beads/` directory exists (bd initialized)
- F3: Check/create `awaiting_review` custom status via `bd config`
- F4: Check/create `.claude/hooks/` directory
- F5: Check/create `.claude/scripts/` directory
- F6: Check `.claude/settings.json` exists (warn if missing, Phase 3 creates it)
- F7: Check `node` and `jq` availability (jq optional but helpful)
- F8: Output summary: ✅ pass / ⚠️ warning / ❌ fail per check
- F9: `--fix` flag: auto-fix what can be fixed (create dirs, set config)
- F10: Exit code: 0 = all pass, 1 = fixable issues, 2 = blocking issues

### Non-Functional

- NF1: Pure Node.js, no external deps
- NF2: Completes in <5s
- NF3: Idempotent — safe to run multiple times

## Related Code Files

### Create

- `D:/_1.FWG_PARA/1.Projects/dev/toys/beads_integration/.claude/scripts/beads-integration-setup.cjs`

## Implementation Steps

1. **Create `.claude/scripts/` directory** (if not exists)

   ```bash
   mkdir -p .claude/scripts
   ```

2. **Create `beads-integration-setup.cjs`** with structure:

   ```javascript
   #!/usr/bin/env node
   /**
    * Beads ↔ ClaudeKit Integration — Setup & Preflight Check
    *
    * Checks prerequisites and auto-configures missing pieces.
    * Usage:
    *   node .claude/scripts/beads-integration-setup.cjs [--fix]
    *
    * Checks:
    *   1. bd CLI available + version
    *   2. .beads/ directory exists
    *   3. awaiting_review custom status configured
    *   4. .claude/hooks/ directory exists
    *   5. .claude/scripts/ directory exists
    *   6. .claude/settings.json exists (info only)
    *   7. node available (self-evident)
    *
    * Exit codes: 0=pass, 1=fixable, 2=blocking
    */
   ```

3. **Implement checks array pattern:**

   ```javascript
   const checks = [
     { name: "bd CLI", check: checkBdCli, fix: null }, // blocking if missing
     { name: ".beads/ dir", check: checkBeadsDir, fix: null }, // blocking
     { name: "custom status", check: checkCustomStatus, fix: fixCustomStatus },
     { name: ".claude/hooks/", check: checkHooksDir, fix: fixHooksDir },
     { name: ".claude/scripts/", check: checkScriptsDir, fix: fixScriptsDir },
     { name: "settings.json", check: checkSettingsJson, fix: null }, // info only
   ];
   ```

4. **Check functions:**
   - `checkBdCli()`: `execSync('bd --version')` — parse version, require ≥ 0.57
   - `checkBeadsDir()`: `fs.existsSync('.beads/')` or `.beads/*.db`
   - `checkCustomStatus()`: `execSync('bd config get status.custom')` — check includes `awaiting_review`
   - `checkHooksDir()`: `fs.existsSync('.claude/hooks/')`
   - `checkScriptsDir()`: `fs.existsSync('.claude/scripts/')`
   - `checkSettingsJson()`: `fs.existsSync('.claude/settings.json')`

5. **Fix functions (when `--fix` passed):**
   - `fixCustomStatus()`: `execSync('bd config set status.custom "awaiting_review"')`
   - `fixHooksDir()`: `fs.mkdirSync('.claude/hooks/', { recursive: true })`
   - `fixScriptsDir()`: `fs.mkdirSync('.claude/scripts/', { recursive: true })`

6. **Output format:**

   ```
   Beads ↔ ClaudeKit Integration — Preflight Check
   ================================================
   ✅ bd CLI: v0.62.0 (≥ 0.57 required)
   ✅ .beads/ directory: found
   ⚠️  custom status: 'awaiting_review' not configured (--fix to auto-configure)
   ✅ .claude/hooks/: exists
   ✅ .claude/scripts/: exists
   ⚠️  .claude/settings.json: not found (created by Phase 3)
   ────────────────────────────
   Result: 4 passed, 2 warnings, 0 failures
   Run with --fix to resolve warnings automatically.
   ```

7. **Test the script:**
   ```bash
   node .claude/scripts/beads-integration-setup.cjs
   node .claude/scripts/beads-integration-setup.cjs --fix
   # Second run after fix: all should pass
   node .claude/scripts/beads-integration-setup.cjs
   ```

## Todo List

- [ ] Create `.claude/scripts/` directory
- [ ] Implement check functions (bd CLI, .beads/, custom status, dirs, settings.json)
- [ ] Implement fix functions (custom status, dirs)
- [ ] Implement `--fix` flag parsing
- [ ] Implement summary output with ✅/⚠️/❌ icons
- [ ] Implement exit codes (0/1/2)
- [ ] Test: run without --fix → shows warnings
- [ ] Test: run with --fix → auto-fixes
- [ ] Test: re-run → all pass (idempotent)

## Success Criteria

- Script runs without errors on clean project
- Detects missing `bd` CLI → exit 2 (blocking)
- Detects missing custom status → ⚠️ (fixable)
- `--fix` creates dirs and configures status
- Second run after fix → all ✅, exit 0
- Non-destructive: never deletes or overwrites existing config

## Risk Assessment

| Risk                                      | Likelihood | Impact | Mitigation                                                |
| ----------------------------------------- | ---------- | ------ | --------------------------------------------------------- |
| bd CLI version format differs             | Low        | Low    | Parse defensively, fallback to "unknown version"          |
| `bd config get` returns unexpected format | Low        | Low    | Check for substring "awaiting_review"                     |
| Script run from wrong directory           | Medium     | Medium | Check for `.beads/` or `CLAUDE.md` to detect project root |

## Next Steps

After Phase 0 passes, proceed to Phase 1 (Convention + Custom Status).
