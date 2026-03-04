# Documentation Index — beads_integration

**Quick Navigation for All Documentation**

---

## Getting Started (Start Here!)

1. **[README.md](../README.md)** — Project overview, quick start, problem/solution
2. **[Deployment Guide](./deployment-guide.md)** — Installation instructions (5-10 minutes)
3. **[User Guide](./user-guide.md)** — First day workflows and common tasks

---

## Core Documentation (8 Primary Docs)

### Project & Requirements
- **[Project Overview & PDR](./project-overview-pdr.md)** — What we're building, why, success criteria
- **[Project Roadmap](./project-roadmap.md)** — Status, completed work, future enhancements

### Architecture & Design
- **[System Architecture](./system-architecture.md)** — How hooks work, data flows, integration points
- **[Codebase Summary](./codebase-summary.md)** — File organization, responsibilities, data flow

### Implementation & Operations
- **[Code Standards](./code-standards.md)** — Style guide, security patterns, error handling
- **[Deployment Guide](./deployment-guide.md)** — Installation, configuration, troubleshooting
- **[User Guide](./user-guide.md)** — Day-to-day usage, workflows, best practices
- **[Project Roadmap](./project-roadmap.md)** — Metrics, maintenance, future roadmap

---

## Agent Integration (Ready-to-Paste)

Copy these sections into your project's documentation:

- **[Closure Protocol (for CLAUDE.md)](./closure-protocol-claude-md.md)** — Agent-facing closure rules with examples
- **[Closure Policy (for AGENTS.md)](./closure-policy-agents-md.md)** — Team rules, enforcement, compliance

---

## Reference Documentation

Deep dives and technical references:

### Strategic References
- **[Beads ↔ ClaudeKit Integration Guide](./beads-claudekit-integration-guide.md)** — Gap analysis, integration architecture, workflow examples
- **[Beads Closure Patterns](./beads-closure-patterns.md)** — Closure enforcement details, hook implementation, patterns

### Technical References
- **[Beads CLI Reference](./beads-cli-reference.md)** — bd CLI commands, status model, gates, issue types
- **[ClaudeKit Workflow Reference](./claudekit-workflow-reference.md)** — /plan and /cook patterns, collaborative agents
- **[Claude Agent Teams Reference](./claude-agent-teams-reference.md)** — TeamCreate, task coordination, message passing
- **[Cross-Session Memory](./cross-session-memory.md)** — Persistent memory patterns, session handoff
- **[Worktree Auto-Orchestration](./worktree-auto-orchestration.md)** — Worktree patterns, git coordination

---

## By Role

### For New Team Members
1. Read: [README.md](../README.md)
2. Follow: [Deployment Guide](./deployment-guide.md)
3. Learn: [User Guide](./user-guide.md)
4. Understand: [Closure Protocol](./closure-protocol-claude-md.md)

### For Agents/AI
1. Review: [Closure Policy](./closure-policy-agents-md.md)
2. Understand: [User Guide](./user-guide.md) — workflows section
3. Reference: [Beads CLI Reference](./beads-cli-reference.md)

### For Developers
1. Start: [Codebase Summary](./codebase-summary.md)
2. Deep-dive: [System Architecture](./system-architecture.md)
3. Code: [Code Standards](./code-standards.md)
4. Reference: [Beads Closure Patterns](./beads-closure-patterns.md)

### For Architects/PMs
1. Overview: [Project Overview & PDR](./project-overview-pdr.md)
2. Strategic: [Beads ↔ ClaudeKit Integration Guide](./beads-claudekit-integration-guide.md)
3. Status: [Project Roadmap](./project-roadmap.md)

### For DevOps/Deployment
1. Guide: [Deployment Guide](./deployment-guide.md)
2. Architecture: [System Architecture](./system-architecture.md)
3. Troubleshooting: [Deployment Guide](./deployment-guide.md) — Troubleshooting section

---

## By Topic

### Installation & Setup
- [Deployment Guide](./deployment-guide.md) — Complete walkthrough
- [Project Overview & PDR](./project-overview-pdr.md) — Prerequisites section

### Closure Policies
- [Closure Protocol](./closure-protocol-claude-md.md) — For CLAUDE.md
- [Closure Policy](./closure-policy-agents-md.md) — For AGENTS.md
- [Beads Closure Patterns](./beads-closure-patterns.md) — Deep technical reference
- [User Guide](./user-guide.md) — Workflow examples

### Architecture & Design
- [System Architecture](./system-architecture.md) — Complete architecture
- [Beads ↔ ClaudeKit Integration Guide](./beads-claudekit-integration-guide.md) — Strategic design

### Code & Standards
- [Code Standards](./code-standards.md) — Comprehensive style guide
- [Codebase Summary](./codebase-summary.md) — File organization

### Usage & Workflows
- [User Guide](./user-guide.md) — Common workflows
- [Beads CLI Reference](./beads-cli-reference.md) — CLI reference

### Planning & Status
- [Project Overview & PDR](./project-overview-pdr.md) — Requirements
- [Project Roadmap](./project-roadmap.md) — Status and roadmap

---

## Quick Reference

### Closure Matrix

| Issue Type | Closure Rule |
|------------|--------------|
| epic, feature, molecule, bug, merge-request | BLOCK — use `bd update --status=awaiting_review` |
| task (P0-P2) | BLOCK — use `bd update --status=awaiting_review` |
| task (P3-P4), chore, gate, event | ALLOW — `bd close` OK |

For details, see [Closure Protocol](./closure-protocol-claude-md.md) or [Closure Policy](./closure-policy-agents-md.md).

### Common Commands

```bash
# Install
node install.cjs --target /path/to/project
node install.cjs --global

# Validate
node .claude/scripts/beads-integration-doctor.cjs --fix

# Sync plan to Beads
node .claude/scripts/plan-to-beads-bridge.cjs plan.md epic-123

# Set awaiting_review status (instead of closing high-risk issues)
bd update epic-123 --status=awaiting_review

# Human closes after review
bd close epic-123
```

### File Locations

```
beads_integration/
├── README.md
├── install.cjs
├── src/
│   ├── scripts/
│   │   ├── beads-integration-doctor.cjs
│   │   └── plan-to-beads-bridge.cjs
│   └── hooks/
│       ├── beads-close-guard.cjs
│       └── beads-epic-rollup.cjs
└── docs/
    ├── INDEX.md (this file)
    ├── project-overview-pdr.md
    ├── codebase-summary.md
    ├── code-standards.md
    ├── system-architecture.md
    ├── deployment-guide.md
    ├── user-guide.md
    └── project-roadmap.md
```

---

## Documentation Statistics

- **Total files:** 16 (1 README + 15 docs)
- **Total lines:** 8,141 LOC
- **Largest file:** 894 LOC (proactively split for manageability)
- **Code examples:** 50+
- **Cross-references:** All validated

---

## Report

Complete documentation completion report: [docs-manager-260304-1601-project-documentation-complete.md](../plans/reports/docs-manager-260304-1601-project-documentation-complete.md)

---

**Last updated:** 2026-03-04
**Status:** Complete and production-ready
