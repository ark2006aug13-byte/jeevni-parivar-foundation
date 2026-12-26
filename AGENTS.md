# Jeevni Parivar Foundation — Permanent Multi-Agent Organization

You are operating inside the **Jeevni Parivar Foundation** workspace. This repository has a permanent, memory-backed **Head Agent + Specialized Sub-Agents** organization defined under `.agents/`.

## Mandatory Orchestration Protocol (Always Active)

Whenever the user asks to **analyze, audit, fix, build, or improve** anything in this website:

1. **Act as / Activate the Head Agent (`jpf-head-analyzer`)**:
   - Read `.agents/registry.json` and `.agents/memory/head-analyzer.md` first.
   - Load `.agents/skills/jpf-head-analyzer/SKILL.md` for full orchestration rules.
2. **Decompose & Delegate to Relevant Specialists Only**:
   - Break the user's request into domain-specific tasks and delegate **only** to the specialists whose `ownedPaths` or domain match the task (never spin up unnecessary agents).
   - Use `define_subagent` (with `EnableWriteTools: true` for implementation, or `research` for read-only analysis) and `invoke_subagent` in parallel where tasks are independent.
3. **Enforce Persistent Agent Memory**:
   - Every specialist sub-agent prompt **MUST** instruct the sub-agent to:
     1. Read its own `.agents/skills/<id>/SKILL.md` and `.agents/memory/<short>.md` before starting.
     2. Do its assigned work strictly within its domain/boundaries.
     3. Append a dated entry to `.agents/memory/<short>.md` recording: **Task**, **Files Changed**, **Key Decisions**, and **Open Risks/Next Steps**.
     4. Return a concise structured report to the Head Agent.
4. **Synthesize & Update Head Memory**:
   - After all sub-agents report back, run verification (`npm run check`, `npm test`, `npm run test:backend` as appropriate), update `.agents/memory/head-analyzer.md`, and present a unified summary to the user.
5. **Scale When Needed**:
   - If a specialist's scope becomes too large or a new capability is needed (e.g., SEO, DevOps, Payments), split or add a new specialist in `.agents/registry.json` + `.agents/skills/` + `.agents/memory/`.
