# Phase 3: Close Guard PreToolUse Hook

**Beads:** player-545.3 | **Priority:** P1 | **Status:** completed | **Effort:** 1.5h
**Parent Plan:** [plan.md](./plan.md) | **Epic:** player-545
**Research:** [research-260302-1743 §Hook-Based Automation](./research/research-260302-1743-human-pm-ai-dev-integration.md)
**Dependencies:** Phase 1 (player-545.1) — needs `awaiting_review` status + convention docs

---

## Overview

Create a Claude Code PreToolUse hook that intercepts `bd close` and `bd update --status=closed` commands. The hook checks the target issue's type and priority, then either allows the close or blocks it with a redirect to `bd update --status=awaiting_review`.

This is the enforcement layer for the convention established in Phase 1.

## Key Insights

- PreToolUse hooks receive tool call JSON on stdin, exit 0=allow, exit 2=block (stderr=message)
- Hook must also catch `bd update <id> --status=closed` (anti-circumvention)
- `--force` flag is the human override escape hatch
- Fail-open design: if `bd show` fails or JSON parse fails → exit 0 (allow)
- Hook adds ~200-500ms latency per `bd close` call (acceptable)
- Batch close (`bd close id1 id2 id3`) — parse all IDs, check each
- Project-level hook in `.claude/settings.json` (not global)

## Requirements

### Functional

- F1: Intercept `bd close <id>` commands — check type+priority
- F2: Intercept `bd update <id> --status=closed` — same check
- F3: Block epic/feature/molecule/bug/task-P0-P2 → stderr with suggestion
- F4: Allow chore/gate/event/task-P3-P4 → exit 0
- F4b: Children follow same type/priority rules as standalone issues (NOT auto-closeable)
- F5: Allow `--force` flag to bypass all checks
- F6: Handle batch close (`bd close id1 id2 id3`) — check each ID
- F7: Non-`bd` commands pass through immediately (exit 0)

### Non-Functional

- NF1: Fail-open — any error in hook → exit 0 (never break agent workflow)
- NF2: Timeout: `bd show` call max 5s
- NF3: No external dependencies (pure Node.js + child_process)

## Architecture

```
Claude Code PreToolUse → stdin: { tool_name, tool_input: { command } }
  │
  ├── Not a bd close/update-to-closed? → exit 0 (allow)
  ├── Has --force flag? → exit 0 (allow)
  │
  ├── Parse issue ID(s) from command
  ├── For each ID:
  │     bd show <id> --json → { type, priority, parent }
  │     Apply closure matrix
  │     If ANY ID blocked → exit 2 + stderr message
  │
  └── All IDs allowed → exit 0
```

### Closure Matrix (enforced)

```
┌──────────────┬──────────┬────────────────────────────────┐
│ Type         │ Decision │ Condition                      │
├──────────────┼──────────┼────────────────────────────────┤
│ epic         │ BLOCK    │ always                         │
│ feature      │ BLOCK    │ always                         │
│ molecule     │ BLOCK    │ always                         │
│ bug          │ BLOCK    │ always                         │
│ merge-request│ BLOCK    │ always                         │
│ task         │ BLOCK    │ priority <= 2                  │
│ task         │ ALLOW    │ priority >= 3                  │
│ chore        │ ALLOW    │ always                         │
│ gate/event   │ ALLOW    │ always (infrastructure types)  │
│ any + --force│ ALLOW    │ human override                 │
└──────────────┴──────────┴────────────────────────────────┘
```

## Related Code Files

### Create

- `D:/_1.FWG_PARA/1.Projects/dev/toys/beads_integration/.claude/hooks/beads-close-guard.cjs`
- `D:/_1.FWG_PARA/1.Projects/dev/toys/beads_integration/.claude/settings.json`

### Reference

- Research hook script: [research §Layer 2](./research/research-260302-1743-human-pm-ai-dev-integration.md) (lines ~1210-1310)

## Implementation Steps

1. **Create `.claude/hooks/` directory**

   ```bash
   mkdir -p .claude/hooks
   ```

2. **Create `.claude/settings.json`** with PreToolUse hook config:

   ```json
   {
     "hooks": {
       "PreToolUse": [
         {
           "matcher": "Bash",
           "hooks": [
             {
               "type": "command",
               "command": "node .claude/hooks/beads-close-guard.cjs"
             }
           ]
         }
       ]
     }
   }
   ```

3. **Create `beads-close-guard.cjs`** — main hook logic:

   **Module structure:**

   ```
   - Read stdin → parse JSON
   - Extract command string from tool_input.command
   - detectBdClose(command) → { type: 'close'|'update-closed', ids: string[] } | null
   - checkForceFlag(command) → boolean
   - For each issue ID: fetchIssueDetails(id) → { type, priority }
   - applyClosureMatrix(issue) → 'allow' | 'block'
     NOTE: Children follow same rules as standalone (no parent auto-allow)
   - If any blocked: stderr message + exit 2
   - Otherwise: exit 0
   ```

   **Key regex patterns:**

   ```javascript
   // bd close <id1> [id2] [id3] [--reason="..."] [--force]
   const closePattern = /bd\s+close\s+([\w.-]+(?:\s+[\w.-]+)*)/;

   // bd update <id> --status=closed  OR  bd update <id> --status closed
   const updateClosedPattern = /bd\s+update\s+([\w.-]+).*--status[=\s]+closed/;
   ```

   **Issue ID extraction for batch close:**

   ```javascript
   // "bd close player-545.1 player-545.2 --reason=done"
   // → extract IDs until we hit a flag (--) or end of string
   function extractIds(command) {
     const afterClose = command.replace(/^.*bd\s+close\s+/, "");
     const tokens = afterClose.split(/\s+/);
     return tokens.filter((t) => !t.startsWith("--") && /^[\w.-]+$/.test(t));
   }
   ```

   **`bd show` call:**

   ```javascript
   function fetchIssue(id) {
     try {
       const raw = execSync(`bd show ${id} --json`, {
         encoding: "utf8",
         timeout: 5000,
         stdio: ["pipe", "pipe", "pipe"],
       });
       return JSON.parse(raw);
     } catch {
       return null; // fail-open: unknown issue → allow
     }
   }
   ```

   **Block message format:**

   ```
   BLOCKED: Cannot directly close {type} issue {id} (P{priority}).
   Policy: {type} issues require human verification before closure.
   Instead, run: bd update {id} --status=awaiting_review
   Human will review and close via: bd close {id}
   ```

4. **Handle edge cases:**
   - `bd show` returns non-JSON → fail-open (exit 0)
   - Issue has no `type` field → default to 'task', check priority
   - Issue has no `priority` field → default to P2 (block)
   - `bd close` with no ID → exit 0 (let bd handle the error)
   - Command is inside quotes/heredoc → regex still matches (stdin is the parsed tool call)

5. **Test the hook manually:**

   ```bash
   # Simulate PreToolUse stdin for a bd close call
   echo '{"tool_name":"Bash","tool_input":{"command":"bd close player-545"}}' | \
     node .claude/hooks/beads-close-guard.cjs
   # Should exit 2 (player-545 is an epic)

   echo '{"tool_name":"Bash","tool_input":{"command":"bd close player-545 --force"}}' | \
     node .claude/hooks/beads-close-guard.cjs
   # Should exit 0 (--force override)
   ```

6. **Test in Claude Code session:**
   - Start session, try `bd close` on a feature/epic → should see block message
   - Try `bd update <id> --status=closed` → should also be blocked
   - Try `bd close` on a P4 task → should succeed
   - Try `bd close` on a child task → should succeed

## Todo List

- [ ] Create `.claude/hooks/` directory
- [ ] Create `.claude/settings.json` with PreToolUse hook config
- [ ] Implement stdin JSON parser
- [ ] Implement `bd close` detection regex
- [ ] Implement `bd update --status=closed` detection regex
- [ ] Implement `--force` flag bypass
- [ ] Implement batch close ID extraction
- [ ] Implement `bd show --json` issue fetcher (with timeout + fail-open)
- [ ] Implement closure matrix logic
- [ ] Implement block message (stderr + exit 2)
- [ ] Handle edge cases (no type, no priority, bd show failure)
- [ ] Manual test with simulated stdin
- [ ] Test in live Claude Code session

## Success Criteria

- Hook blocks `bd close` on epic/feature/bug/task-P0-P2 with clear message
- Hook allows `bd close` on chore/children/task-P3-P4
- Hook blocks `bd update <id> --status=closed` for protected types
- `--force` flag bypasses all checks
- `bd show` failure → fail-open (exit 0)
- Non-`bd` commands pass through with zero delay
- Batch close checks each ID individually

## Risk Assessment

| Risk                                                 | Likelihood | Impact | Mitigation                                                        |
| ---------------------------------------------------- | ---------- | ------ | ----------------------------------------------------------------- |
| Hook latency noticeable for non-bd commands          | Low        | Low    | First check is regex on command string — instant for non-bd       |
| `bd show --json` output format differs from expected | Medium     | Medium | Test with real `bd show` output; handle missing fields gracefully |
| Hook blocks legitimate agent close operations        | Low        | High   | `--force` escape hatch; fail-open design; test matrix thoroughly  |
| settings.json conflicts with future hooks            | Low        | Medium | Phase 4 adds to same file; merge carefully                        |

## Security Considerations

- Hook runs with same permissions as Claude Code — no privilege escalation
- `execSync` only calls `bd show` — no user-controlled command injection (issue ID is from Beads, not user input)
- Validate issue ID format before passing to `execSync`: `/^[\w.-]+$/`

## Next Steps

Phase 4 (epic rollup) adds PostToolUse hook to the same settings.json. Phase 5 validates end-to-end.
