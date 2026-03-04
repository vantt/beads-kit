# Phase 4: Epic Rollup PostToolUse Hook

**Beads:** player-545.4 | **Priority:** P2 | **Status:** completed | **Effort:** 0.5h
**Parent Plan:** [plan.md](./plan.md) | **Epic:** player-545
**Research:** [research-260302-1743 §Layer 3](./research/research-260302-1743-human-pm-ai-dev-integration.md)
**Dependencies:** Phase 3 (player-545.3) — needs settings.json created

---

## Overview

Create a PostToolUse hook that fires after a successful `bd close`. It runs `bd epic close-eligible --dry-run --json` and if any epics are newly eligible, outputs a suggestion to stdout for the agent to see. Informational only — does NOT auto-close epics.

## Key Insights

- PostToolUse fires AFTER tool execution succeeds
- `bd epic close-eligible --dry-run --json` shows which epics could be closed (all children done)
- Hook is purely informational — agent sees suggestion, human decides
- Must NOT fire on blocked close attempts (PreToolUse already blocked those, so PostToolUse won't trigger)
- Must always exit 0 — PostToolUse hooks should never fail the pipeline

## Requirements

### Functional

- F1: Detect successful `bd close` in PostToolUse stdin
- F2: Run `bd epic close-eligible --dry-run --json`
- F3: If eligible epics found → stdout hint with IDs
- F4: If none eligible or command fails → silent (no output)

### Non-Functional

- NF1: Always exit 0 (never break agent workflow)
- NF2: Timeout: 5s for `bd epic close-eligible`
- NF3: No external dependencies

## Architecture

```
Claude Code PostToolUse → stdin: { tool_name, tool_input: { command }, stdout, stderr }
  │
  ├── Not a bd close? → exit 0 (silent)
  │
  ├── bd epic close-eligible --dry-run --json
  │     → eligible: [{ id, title }]
  │
  ├── eligible.length > 0?
  │     YES → stdout: "[beads-rollup] Epics now close-eligible: {ids}"
  │     NO  → exit 0 (silent)
  │
  └── exit 0
```

## Related Code Files

### Create

- `D:/_1.FWG_PARA/1.Projects/dev/toys/beads_integration/.claude/hooks/beads-epic-rollup.cjs`

### Modify

- `D:/_1.FWG_PARA/1.Projects/dev/toys/beads_integration/.claude/settings.json` — add PostToolUse hook entry

## Implementation Steps

1. **Create `beads-epic-rollup.cjs`:**

   ```javascript
   #!/usr/bin/env node
   /**
    * Beads Epic Rollup — PostToolUse hook
    *
    * After bd close succeeds on a child issue,
    * check if any parent epics are now close-eligible.
    * Outputs suggestion to stdout (agent sees it).
    * Always exits 0.
    */
   const { execSync } = require("child_process");

   let input = "";
   process.stdin.setEncoding("utf8");
   process.stdin.on("data", (chunk) => (input += chunk));
   process.stdin.on("end", () => {
     try {
       const data = JSON.parse(input);
       const command = data?.tool_input?.command || "";

       // Only trigger on bd close (not bd update, etc.)
       if (!/bd\s+close\s+/.test(command)) {
         process.exit(0);
       }

       // Check epic eligibility
       const result = execSync("bd epic close-eligible --dry-run --json", {
         encoding: "utf8",
         timeout: 5000,
         stdio: ["pipe", "pipe", "pipe"],
       });

       const eligible = JSON.parse(result);
       if (Array.isArray(eligible) && eligible.length > 0) {
         const ids = eligible.map((e) => e.id || e).join(", ");
         console.log(`[beads-rollup] Epics now close-eligible: ${ids}`);
         console.log("Suggest human runs: bd epic close-eligible");
       }
     } catch {
       // Silent fail — never break agent workflow
     }
     process.exit(0);
   });
   ```

2. **Update `.claude/settings.json`** — add PostToolUse section:

   After Phase 3 creates the file with PreToolUse, add:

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
       ],
       "PostToolUse": [
         {
           "matcher": "Bash",
           "hooks": [
             {
               "type": "command",
               "command": "node .claude/hooks/beads-epic-rollup.cjs"
             }
           ]
         }
       ]
     }
   }
   ```

3. **Test manually:**

   ```bash
   # Simulate PostToolUse stdin
   echo '{"tool_name":"Bash","tool_input":{"command":"bd close player-545.1"}}' | \
     node .claude/hooks/beads-epic-rollup.cjs
   # Should silently exit 0 (epic not eligible yet, or show suggestion if it is)
   ```

4. **Test in live session** (as part of Phase 5 E2E validation)

## Todo List

- [ ] Create `beads-epic-rollup.cjs`
- [ ] Update `.claude/settings.json` with PostToolUse hook
- [ ] Manual test with simulated stdin
- [ ] Verify always exits 0 even on errors

## Success Criteria

- Hook fires after `bd close` commands only
- Shows suggestion when epics are eligible
- Silent when no epics eligible or `bd epic close-eligible` fails
- Always exits 0 (never blocks agent)
- Non-`bd close` commands: zero output, immediate exit

## Risk Assessment

| Risk                                                         | Likelihood | Impact | Mitigation                                                                   |
| ------------------------------------------------------------ | ---------- | ------ | ---------------------------------------------------------------------------- |
| `bd epic close-eligible` not available in current bd version | Medium     | Low    | Hook silently fails — no impact                                              |
| `--dry-run --json` output format unknown                     | Medium     | Low    | Parse defensively; if not array, skip                                        |
| Hook fires too often (every Bash command)                    | Low        | Low    | First regex check is instant; `bd epic` only runs after confirmed `bd close` |

## Next Steps

Phase 5 validates the complete hook pipeline end-to-end.
