# Code Standards — beads_integration

**Version:** 1.0 | **Language:** Node.js CommonJS | **Last Updated:** 2026-03-04

---

## Language & Format

### File Extension
- Use `.cjs` (CommonJS) for all Node.js files
- `.cjs` is explicit about not using ES modules
- Enables backward compatibility with older Node.js versions

### Header
Every file must include:
```javascript
'use strict';

/**
 * {Brief description of module purpose}
 *
 * Usage: {Example command or function call}
 */
```

Example:
```javascript
'use strict';

/**
 * PreToolUse hook for enforcing Beads closure policies.
 * Blocks premature `bd close` on high-risk issues.
 *
 * Usage: Configured in .claude/settings.json as PreToolUse hook
 */
```

---

## Code Style

### Naming Conventions

| Element | Convention | Example |
|---------|-----------|---------|
| Files | kebab-case | `beads-close-guard.cjs`, `plan-to-beads-bridge.cjs` |
| Functions | camelCase | `parseClosureCommand()`, `queryIssueType()` |
| Constants | UPPER_SNAKE_CASE | `VALID_ID_PATTERN`, `BLOCK_EXIT_CODE` |
| Variables | camelCase | `issueId`, `epicData`, `closureMatrix` |
| Classes | PascalCase (if used) | `BeadsClient`, `HookValidator` |

### Indentation
- Use 2 spaces (no tabs)
- Consistent throughout all files

### Line Length
- Prefer ≤ 100 characters
- Break long lines at logical boundaries (function calls, conditions)

### Comments
- Use `//` for single-line comments
- Use `/** ... */` for multi-line or docstring comments
- Comment WHY, not WHAT (code shows what; comments explain intent)
- For non-obvious security or performance decisions, add explanatory comment

Example:
```javascript
// BAD: Just restates the code
const id = data.issueId;  // Get the issue ID

// GOOD: Explains intent
// Validate ID before passing to shell command; prevents injection attacks
if (!VALID_ID_PATTERN.test(id)) {
  throw new Error('Invalid issue ID');
}
```

### String Literals
- Use single quotes (`'`) for strings
- Use template literals (backticks) for interpolation only
- Avoid concatenation; use template literals instead

```javascript
// Avoid
const msg = 'Issue ' + id + ' cannot be closed';

// Prefer
const msg = `Issue ${id} cannot be closed`;
```

---

## Security Standards

### Input Validation

**Rule:** All external input must be validated before use in commands or data operations.

**Pattern:**
```javascript
const VALID_ID_PATTERN = /^[\w.-]+$/;

function validateIssueId(id) {
  if (!VALID_ID_PATTERN.test(id)) {
    throw new Error(`Invalid issue ID: ${id}`);
  }
  return id;
}
```

**Rationale:** Prevents shell injection and malformed Beads queries.

### Command Execution

**Rule:** Use `execFileSync(command, [args])` NEVER `execSync(command)`.

**Why:** `execFileSync()` treats arguments as separate parameters, not shell-interpreted strings.

```javascript
const { execFileSync } = require('child_process');

// CORRECT: Arguments as array, no shell interpretation
const output = execFileSync('bd', ['show', issueId, '--json']);

// WRONG: Allows shell meta-characters; security risk
const output = execSync(`bd show ${issueId} --json`);
```

### Regex Patterns

**Rule:** Test all regex patterns against known inputs before deployment.

**Pattern for ID validation:**
```javascript
const VALID_ID_PATTERN = /^[\w.-]+$/;
// Allows: alphanumeric, underscore, hyphen, dot
// Blocks: spaces, special chars, quotes, shell operators
```

---

## Error Handling

### Philosophy
**Fail open for hooks; fail fast for scripts.**

| Context | Behavior |
|---------|----------|
| PreToolUse hook | Unknown command → exit 0 (allow); safe to pass-through |
| PreToolUse hook | bd command unavailable → exit 0 (assume allowed) |
| Script (setup/bridge) | Invalid input → exit 2 (blocking error) |
| Script | Partial failure → exit 1 (fixable) |
| Script | Success → exit 0 |

### Try/Catch Pattern

```javascript
try {
  const result = execFileSync('bd', ['show', id, '--json']);
  const data = JSON.parse(result);
  return data;
} catch (error) {
  // Log error; don't break workflow
  process.stderr.write(`Error querying issue ${id}: ${error.message}\n`);

  // For hooks: return null to allow (graceful degradation)
  // For scripts: return false or throw
  return null;
}
```

### Logging

**Output destinations:**
- Success/informational: stdout (visible to user)
- Warnings/errors: stderr (visible to user, separate stream)
- Blocking messages (hook): stderr (agent sees block reason)

**Pattern:**
```javascript
// Success
console.log(`Created task ${taskId}`);

// Error/warning
process.stderr.write(`Warning: ${message}\n`);

// Hook block message
process.stderr.write('❌ Epic cannot be closed. Use: bd update issue-123 --status=awaiting_review\n');
```

---

## Exit Codes

### Standard Exit Codes (All Scripts)

| Code | Meaning | When Used |
|------|---------|-----------|
| 0 | Success; proceed | Script completed; hook allows execution |
| 1 | Fixable error | Configuration issue; user can fix with `--fix` flag |
| 2 | Blocking error | Policy violation; operation must stop |

### Hook-Specific Exit Codes

**PreToolUse hooks:**
- 0 = Allow command execution
- 2 = Block command execution (write reason to stderr)
- 1 = Internal error; pass-through (allow as fallback)

**PostToolUse hooks (Bash):**
- 0 = Always (non-blocking; never exit with 2)

**PostToolUse Write hooks (file writes):**
- 0 = Always (non-blocking; never exit with 2)

---

## PostToolUse Write Hooks (New)

### Input Format

PostToolUse Write hooks receive stdin with file write details:

```json
{
  "tool_input": {
    "file_path": "plans/260304-1601-feature/plan.md",
    "content": "---\nbeads_epic: epic-123\n---\n..."
  }
}
```

**Available fields:**
- `tool_input.file_path` — Absolute path to file being written
- `tool_input.content` — File contents as string

### Pattern Matching

Match on file path using patterns:

```javascript
const PLAN_MD_PATTERN = /plans\/[^/]+\/plan\.md$/;

function matchesPlanPath(filePath) {
  return PLAN_MD_PATTERN.test(filePath);
}
```

### Output

Write advisory messages to stderr (visible to user):

```javascript
process.stderr.write('[hook-name] Message to user\n');
```

**Always exit 0** (non-blocking; never prevent write).

---

## JSON Handling

### Parsing Input
```javascript
// From stdin (hook input)
const stdinData = require('fs').readFileSync(0, 'utf-8');
let input;
try {
  input = JSON.parse(stdinData);
} catch (error) {
  // Malformed JSON: fail-open (allow)
  process.exit(0);
}
```

### Parsing External Commands
```javascript
const output = execFileSync('bd', ['show', id, '--json']);
let data;
try {
  data = JSON.parse(output);
} catch (error) {
  // bd output invalid: graceful fallback
  process.stderr.write(`Could not parse bd output: ${error.message}\n`);
  return null;
}
```

### Output Format
```javascript
// For human-readable output
console.log(`Created ${tasks.length} tasks`);

// For JSON responses (if needed)
console.log(JSON.stringify(results, null, 2));
```

---

## Function Structure

### Single Responsibility
Each function does ONE thing.

```javascript
// WRONG: Does too much
function processAndClose(id) {
  const data = execFileSync('bd', ['show', id, '--json']);
  const issue = JSON.parse(data);
  if (issue.type === 'epic') {
    process.stderr.write('Cannot close epic\n');
    process.exit(2);
  }
  execFileSync('bd', ['close', id]);
}

// CORRECT: Separated concerns
function queryIssue(id) {
  const data = execFileSync('bd', ['show', id, '--json']);
  return JSON.parse(data);
}

function shouldBlock(issue) {
  return issue.type === 'epic';
}

function closeIssue(id) {
  execFileSync('bd', ['close', id]);
}
```

### Early Returns
Return early to reduce nesting; improves readability.

```javascript
// AVOID: Deep nesting
function validate(id) {
  if (VALID_ID_PATTERN.test(id)) {
    return true;
  } else {
    return false;
  }
}

// PREFER: Direct return
function validate(id) {
  if (!VALID_ID_PATTERN.test(id)) {
    return false;
  }
  return true;
}
```

### Documentation Comments

```javascript
/**
 * Query issue from Beads and return type + priority.
 *
 * @param {string} issueId - Issue ID (e.g., 'epic-123')
 * @returns {object|null} - { type, priority } or null if query fails
 */
function queryIssueMetadata(issueId) {
  // Implementation...
}
```

---

## Constants & Configuration

### Define at Module Top Level
```javascript
'use strict';

const VALID_ID_PATTERN = /^[\w.-]+$/;
const BLOCK_EXIT_CODE = 2;
const ALLOW_EXIT_CODE = 0;
const ERROR_EXIT_CODE = 1;

const CLOSURE_MATRIX = {
  epic: { blocked: true },
  feature: { blocked: true },
  // ...
};
```

### Magic Numbers/Strings
Never use without explanation.

```javascript
// WRONG: What does 2 mean?
if (exitCode === 2) { ... }

// CORRECT: Named constant
const BLOCK_EXIT_CODE = 2;
if (exitCode === BLOCK_EXIT_CODE) { ... }
```

---

## Module Pattern

### Basic Structure
```javascript
'use strict';

/**
 * {Description}
 */

// Constants
const VALID_ID_PATTERN = /^[\w.-]+$/;

// Helper functions (internal)
function validateId(id) { ... }

// Main functions (exported or called by entry point)
function main(args) { ... }

// Entry point
if (require.main === module) {
  main(process.argv.slice(2));
}

// If exporting for testing: module.exports = { main, validateId };
```

### Minimal Exports
Most files are entry points (scripts/hooks), not libraries. Avoid overexporting.

```javascript
// If library-like, export only public API
module.exports = {
  queryIssue,
  // Don't export: _validateId (internal)
};
```

---

## Testing Mindset

### Testable Code
- Pure functions preferred (same input → same output)
- Separate I/O (command execution) from logic
- Avoid tight coupling to external commands

### Manual Testing
Since no automated test suite is configured, follow this checklist:

**For each hook/script:**
1. Run with valid input → verify exit code 0
2. Run with invalid input → verify graceful handling
3. Run with missing dependencies → verify fallback behavior
4. Run with edge cases (empty strings, special chars) → verify safety

**Before committing:**
```bash
# Syntax check all .cjs files
node --check src/hooks/*.cjs
node --check src/scripts/*.cjs

# Test with real bd commands in a test project
node src/scripts/beads-integration-doctor.cjs --fix
node src/scripts/plan-to-beads-bridge.cjs test.md epic-123 --dry-run
```

---

## Performance Considerations

### Synchronous Operations
All scripts use synchronous `execFileSync()` because:
- Scripts are single-use (not long-running daemons)
- Hooks must complete quickly and return exit code
- Simplicity is more important than raw throughput

If scripts grow to do many bd queries, consider:
- Batch operations into single `bd` command
- Cache bd query results within session
- Convert to async/await if performance becomes critical

### Minimize Command Invocations
```javascript
// WRONG: Two separate bd calls
const type = execFileSync('bd', ['show', id, '--json']).type;
const priority = execFileSync('bd', ['show', id, '--json']).priority;

// CORRECT: One call, reuse data
const issue = JSON.parse(execFileSync('bd', ['show', id, '--json']));
const type = issue.type;
const priority = issue.priority;
```

---

## File Size Guidelines

- Prefer scripts under 300 LOC
- If approaching 300 LOC, split responsibilities
- Hooks should be concise (< 250 LOC) due to invocation overhead

---

## Backward Compatibility

### Node.js Version
Target Node.js ≥ 18 (CommonJS stable, good support for required APIs).

### bd CLI Version
Support only bd ≥ 0.57; document minimum in preflight check.

### No Breaking Changes
When updating code:
1. Keep hook signatures compatible
2. Don't change CLI argument format (plan-to-beads-bridge)
3. Maintain exit code meanings
4. Preserve configuration file formats

---

## Documentation Standards

### README
Keep minimal; link to docs/ for detailed info.

### Code Comments
- Explain WHY, not WHAT
- Add comments for non-obvious security decisions
- Update comments when code changes

### Docstrings
Use JSDoc-style for public functions:
```javascript
/**
 * Brief one-line description.
 *
 * Longer explanation if needed.
 *
 * @param {type} paramName - Description
 * @returns {type} - Description
 * @throws {Error} When condition is met
 */
```

---

## Hook Registry

All installed hooks and their types:

| Hook | Type | Purpose | Exit 0 | Exit 2 |
|------|------|---------|--------|--------|
| `beads-close-guard.cjs` | PreToolUse (Bash) | Block dangerous closes | Allow | Block |
| `beads-epic-rollup.cjs` | PostToolUse (Bash) | Suggest epic closure | Always | N/A |
| `beads-plan-bridge-trigger.cjs` | PostToolUse (Write) | Auto-trigger bridge on plan.md save | Always | N/A |

### Hook Installation

Installer adds hooks to `.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      "./hooks/beads-close-guard.cjs"
    ],
    "PostToolUse": [
      "./hooks/beads-epic-rollup.cjs"
    ],
    "Write": [
      "./hooks/beads-plan-bridge-trigger.cjs"
    ]
  }
}
```

**Note:** "Write" is a sub-type of PostToolUse, triggered specifically on file writes.

---

## Common Patterns

### Reading stdin in Hooks
```javascript
const fs = require('fs');
const stdinData = fs.readFileSync(0, 'utf-8').trim();
let input;
try {
  input = JSON.parse(stdinData);
} catch (error) {
  // Fail-open: unknown format, allow
  process.exit(0);
}
```

### Parsing bd Output
```javascript
const { execFileSync } = require('child_process');
let data;
try {
  const output = execFileSync('bd', ['show', id, '--json']);
  data = JSON.parse(output);
} catch (error) {
  process.stderr.write(`Error: ${error.message}\n`);
  return null;
}
```

### Checking Exit Codes
```javascript
// execFileSync throws on non-zero; wrap in try/catch
try {
  execFileSync('bd', ['close', id]);
  process.stdout.write(`Closed ${id}\n`);
} catch (error) {
  process.stderr.write(`Failed to close: ${error.message}\n`);
  process.exit(1);
}
```

---

## Linting & Formatting

### Current Setup
No linter is configured. If added in future, prefer:
- **ESLint** with Node.js configuration
- **Prettier** for formatting (2 space indent)

### Manual Code Review Checklist
Before commit, verify:
- [ ] No `var` declarations (use `const` or `let`)
- [ ] No magic numbers or strings (use constants)
- [ ] All external commands use `execFileSync(cmd, [args])`
- [ ] All JSON parsing wrapped in try/catch
- [ ] All user input validated with pattern or type check
- [ ] Exit codes consistent with standards above
- [ ] Comments explain WHY for non-obvious logic
- [ ] Function names describe what they do
- [ ] No console.log in production code (use stdout/stderr deliberately)

