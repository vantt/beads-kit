# Code Review: Beads Integration Hooks & Scripts

**Date:** 2026-03-04
**Reviewer:** code-reviewer agent
**Scope:** 4 files — hooks and utility scripts for Beads issue tracker integration

---

## Scope

- `D:/_1.FWG_PARA/1.Projects/dev/toys/beads_integration/.claude/scripts/beads-integration-setup.cjs` (192 lines)
- `D:/_1.FWG_PARA/1.Projects/dev/toys/beads_integration/.claude/scripts/plan-to-beads-bridge.cjs` (253 lines)
- `D:/_1.FWG_PARA/1.Projects/dev/toys/beads_integration/.claude/hooks/beads-close-guard.cjs` (201 lines)
- `D:/_1.FWG_PARA/1.Projects/dev/toys/beads_integration/.claude/hooks/beads-epic-rollup.cjs` (51 lines)

**Total LOC:** ~697
**Language:** Node.js CJS (CommonJS)
**Context:** Claude Code hooks + utility scripts; hooks must FAIL-OPEN (exit 0 on error)

---

## Overall Assessment

The code is well-structured and correctly addresses the primary security concern (command injection via `VALID_ID_PATTERN`). Fail-open semantics are consistently applied across both hooks. The main concerns are: one residual injection vector in `plan-to-beads-bridge.cjs`, a fail-open bypass through the `--force` flag design, and several robustness edge cases in parsing and dependency wiring.

---

## Critical Issues

### C1 — Command Injection in `plan-to-beads-bridge.cjs` (line 142)

`VALID_ID_PATTERN` is validated on `epicId` from CLI args, but `phase.title` and `phase.description` are interpolated directly into a shell string passed to `execSync`:

```js
// Line 142 — VULNERABLE
const cmd = `bd create --title="${title}" --type=task --priority=2 --parent=${parentEpicId} --description="${description}" --json`;
```

`title` comes from `parsePhasesTable()` which strips markdown links but does NOT sanitize shell metacharacters. A plan.md with a phase title like:

```
| 1 | Foo$(rm -rf ~)" --title= | — | 1h | pending | — |
```

would inject into the shell command. `parentEpicId` (which is user-supplied `epicId`) is also not validated against `VALID_ID_PATTERN` before use (only checked implicitly via arg presence, not format).

**Fix required:** Either use `execFileSync` with an args array (avoids shell entirely), or sanitize `title`/`description` by escaping double-quotes and stripping shell metacharacters before interpolation. Validate `epicId` against `VALID_ID_PATTERN` at startup.

### C2 — `epicId` Not Validated in `plan-to-beads-bridge.cjs` (line 28-35)

```js
const [, , planPath, epicId] = process.argv;
if (!planPath || !epicId) { ... }
```

Existence is checked but format is not. `epicId` goes directly into shell commands as `--parent=${parentEpicId}`. A value like `player-545 --json; malicious-command` would inject commands.

**Fix:** Add `if (!VALID_ID_PATTERN.test(epicId)) { console.error('Invalid epic ID'); process.exit(1); }` after the null check.

---

## High Priority

### H1 — `--force` Flag Bypass Is Trivially Exploitable by LLM Agents

In `beads-close-guard.cjs` (line 176-178):

```js
if (hasForceFlag(command)) {
  process.exit(0); // unconditional allow
}
```

This is by design ("human override"), but in an LLM agent context where the agent constructs bash commands, an adversarial or hallucinating agent can bypass ALL guards simply by appending `--force`. There is no audit log, no confirmation prompt, and no check that `--force` is a valid `bd close` flag.

**Risk:** The guard's entire value is nullified if the agent learns or guesses `--force` bypasses it.

**Recommendation:** At minimum, log to stderr when `--force` is used so the human sees it in the hook output. Optionally, check that `bd close` actually accepts `--force` (if not, the flag may just be ignored by `bd` while the hook allows it).

### H2 — `fetchIssue` Uses Unvalidated `id` in Shell Command

In `beads-close-guard.cjs` (line 91):

```js
const raw = execSync(`bd show ${id} --json`, { ... });
```

`id` has passed `VALID_ID_PATTERN` (`/^[\w.-]+$/`) at this point — this is correct and adequate for known Beads ID formats. However, `\w` includes Unicode word characters in some regex engines. In Node.js `\w` is ASCII-only (`[A-Za-z0-9_]`), so the pattern is safe. This is not a bug but worth a code comment to prevent future regressions.

### H3 — `addDependency` in `plan-to-beads-bridge.cjs` Also Has Injection Risk

Line 159:

```js
runCmd(`bd dep add ${thisId} ${depId}`);
```

`thisId` comes from `createBeadsTask` which returns `data.id` from JSON — not validated. `depId` comes from `phaseIdMap` which stores IDs from either the plan.md table (unvalidated) or the `bd create` JSON response. Both should be validated against `VALID_ID_PATTERN` before use.

---

## Medium Priority

### M1 — `parsePhasesTable` Exits Table on First Non-Pipe Line After Header

In `plan-to-beads-bridge.cjs` (line 77-78):

```js
if (inTable && !trimmed.startsWith('|')) {
  break;
}
```

If a plan.md has a blank line between the table header and data rows (e.g., due to editor formatting), parsing stops after the separator row, yielding zero phases. This is a silent failure — the script then exits with "No phases found." A blank line check or `continue` (instead of `break`) would be more resilient.

### M2 — `fixCustomStatus` Can Produce Duplicate Entry

In `beads-integration-setup.cjs` (line 117-119):

```js
const newVal =
  currentVal && currentVal !== "(none)"
    ? `${currentVal},awaiting_review`
    : "awaiting_review";
```

If `--fix` is run twice and `bd config get status.custom` returns a value that includes `awaiting_review` (but the `if (output.includes('awaiting_review'))` check at line 93 somehow doesn't match, e.g., case difference), the status is appended again: `awaiting_review,awaiting_review`. Low probability but worth guarding with a contains-check before appending.

### M3 — `checkCustomStatus` Returns `false` for Warnings (Misleading Semantics)

In `beads-integration-setup.cjs` (lines 102-111):

```js
warn('custom status', ...);
return false; // but uses warnCount, not failCount
```

The function returns `false` on a warning path even though the exit code logic distinguishes warns vs. fails. The return value is not used by the caller (line 171 ignores it: `checkCustomStatus()`), so this is harmless today but could confuse future maintainers.

### M4 — `bd epic close-eligible` Command May Not Exist

In `beads-epic-rollup.cjs` (line 34):

```js
const result = execSync('bd epic close-eligible --dry-run --json', { ... });
```

If this `bd` subcommand does not exist, `execSync` throws and the catch block silently swallows it. This is correct fail-open behavior. However, there is no way to distinguish "bd command not found" from "bd returned non-JSON." The silent swallow means no feedback if the command name is wrong/changes in a future bd version. A debug log to stderr (which Claude Code shows in hook output) would aid diagnostics without breaking workflow.

### M5 — `plan-to-beads-bridge.cjs` Exceeds 200-line Guideline

The file is 253 lines. Per project development rules, files exceeding 200 lines should be considered for modularization. The logical split is: parser functions (lines 55-120) into `plan-parser.cjs`, Beads operations (lines 122-162) into `beads-ops.cjs`, and the main orchestration stays in `plan-to-beads-bridge.cjs`.

---

## Low Priority

### L1 — `extractCloseIds` Stops at First Flag But Not at Subcommands

In `beads-close-guard.cjs` (line 72-75):

```js
const afterClose = command.replace(/^.*?\bbd\s+close\s+/, "");
const tokens = afterClose.split(/\s+/);
return tokens.filter(
  (t) => !t.startsWith("-") && VALID_ID_PATTERN.test(t) && t.length > 0,
);
```

A command like `bd close player-1 && rm -rf /` would have `&&` and `rm` filtered by `VALID_ID_PATTERN` (neither matches `^[\w.-]+$`), so no injection occurs. But `&&` and subsequent tokens are silently dropped rather than causing the hook to reject the compound command. This is safe but could silently miss IDs in unusual compound commands.

### L2 — `beads-integration-setup.cjs`: `fs.existsSync('.beads/')` Is Redundant

Line 77: `fs.existsSync('.beads') || fs.existsSync('.beads/')` — the trailing slash is ignored by Node.js `fs` on all platforms. Both calls check the same path. Remove the second condition.

### L3 — `checkDir` Uses Relative Paths Without CWD Anchoring

The setup script uses relative paths (`.claude/hooks`, `.beads`, etc.) without resolving against `process.cwd()`. This works correctly when run from the project root (the documented usage) but silently checks wrong paths if run from a subdirectory. A `process.chdir` or explicit `path.resolve(process.cwd(), dirPath)` would make the script more robust.

### L4 — No Validation That `bd create --json` Response Is Non-Empty Before `JSON.parse`

In `plan-to-beads-bridge.cjs` (line 144):

```js
const output = runCmd(cmd);
const data = JSON.parse(output);
```

If `bd create` outputs empty string or non-JSON (e.g., progress spinner on a slow system), `JSON.parse` throws and the per-phase catch on line 209 handles it. This is safe due to the existing try/catch, but the error message will be the raw JSON parse error rather than a user-friendly message.

---

## Edge Cases Found During Review

1. **Empty plan.md table body** — handled (exits with "No phases found").
2. **Plan.md with only already-tracked phases** — handled (all phases skipped, summary printed).
3. **`bd show` timeout (5s) during close-guard** — handled (fail-open via catch returning null).
4. **Multiple IDs in `bd close`** — handled; first blocked ID stops processing (subsequent IDs not checked). This is intentional but means partial enforcement: `bd close allowed-id blocked-id` blocks, but `bd close blocked-id allowed-id` also blocks (correct order doesn't matter because loop exits on first block).
5. **`bd update --status closed` (without `=`)** — regex at line 56 handles both `--status=closed` and `--status closed` via `[=\s]+`.
6. **Phase title with parentheses or brackets in plan.md** — markdown link stripping regex `\[([^\]]+)\]\([^)]*\)` is correct. Bare brackets (no link) pass through unchanged, which is fine.
7. **`issue_type` field fallback** — correctly handles `issue.issue_type || issue.type || 'task'` covering both old and new bd JSON schemas. Default `'task'` means unknown types get task priority rules (P0-P2 blocked), which is conservative/safe.
8. **Priority as string vs number** — `parseInt(issue.priority ?? '2', 10)` handles string priority correctly. Default `'2'` (P2) is conservative (blocked).

---

## Positive Observations

- Fail-open semantics are consistently and correctly implemented across both hooks — outer try/catch with `process.exit(0)` in all error paths.
- `VALID_ID_PATTERN` in close-guard correctly prevents injection for all IDs entering `execSync`.
- `fetchIssue` null-return on failure correctly propagates to `continue` (skip, allow) rather than block — correct fail-open for API errors.
- `beads-epic-rollup.cjs` is admirably minimal (51 lines) and single-responsibility.
- Idempotency logic in `plan-to-beads-bridge.cjs` (skip phases with existing Beads IDs) is well-designed.
- `parseDependsOn` uses `Set` for deduplication — correct.
- Hook matcher in `settings.json` correctly targets only `Bash` tool — minimizes hook invocations.
- `stdio: ['pipe', 'pipe', 'pipe']` on all `execSync` calls prevents hook output pollution.
- Version comparison in `checkBdCli` correctly handles `v0.57` vs `v1.x` (major=0, minor<57 check).

---

## Recommended Actions (Prioritized)

1. **(Critical)** Fix `plan-to-beads-bridge.cjs`: Validate `epicId` against `VALID_ID_PATTERN` at startup. Switch `bd create` and `bd dep add` calls from shell-string `execSync` to `execFileSync` with args array, or escape `title`/`description` values before interpolation.
2. **(Critical)** Validate IDs returned from `bd create --json` response (`data.id`) against `VALID_ID_PATTERN` before passing to `bd dep add`.
3. **(High)** Add stderr audit log when `--force` flag bypasses close-guard, so the human sees the bypass in Claude Code output.
4. **(Medium)** Guard `fixCustomStatus` against duplicate append — check `currentVal.includes('awaiting_review')` before concatenating.
5. **(Medium)** Make `parsePhasesTable` use `continue` instead of `break` on non-pipe lines to survive blank lines inside the table, or document the strict no-blank-lines requirement.
6. **(Low)** Remove redundant `fs.existsSync('.beads/')` call in `checkBeadsDir`.
7. **(Low)** Add a stderr debug log in `beads-epic-rollup.cjs` catch block (e.g., `process.stderr.write('[beads-rollup] check skipped: ' + err.message + '\n')`) to aid diagnostics without breaking fail-open.
8. **(Low)** Consider splitting `plan-to-beads-bridge.cjs` into parser + ops modules to stay under the 200-line guideline.

---

## Metrics

- Type Coverage: N/A (plain JS, no TypeScript)
- Test Coverage: 0% (no tests present)
- Linting Issues: Not run (no linter config found in scope)
- Security: 2 critical injection vectors (C1, C2), 1 high bypass risk (H1)

---

## Unresolved Questions

1. Does `bd close` actually accept a `--force` flag, or is it an invention of this codebase? If `bd` ignores `--force`, the bypass works only at the hook level while `bd` itself may reject the command — this needs verification.
2. What is the exact JSON schema of `bd create --json` output? The fallback chain `data.id || data.issue_id || data.issue?.id || Object.values(data).find(...)` in `createBeadsTask` suggests the schema is uncertain. Clarifying this would allow removing the fragile `Object.values` fallback.
3. Is `bd epic close-eligible --dry-run --json` a real `bd` subcommand? If not, the rollup hook is silently a no-op on every trigger.
4. Should `beads-close-guard.cjs` also intercept `bd update --status=awaiting_review` commands to prevent infinite re-queuing loops (an agent told to set awaiting_review could re-trigger the check)?
