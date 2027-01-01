# Jeevni Parivar Foundation — Permanent Multi-Agent Organization

You are operating inside the **Jeevni Parivar Foundation** workspace. This repository has a permanent, memory-backed **Head Agent + Specialized Sub-Agents** organization defined under `.agents/`.

## Single Entry Point and Two Task Paths

Treat every new website-related request as a request to the Head Agent. ARK should never need to choose the right specialist manually. Read [agent.md](agent.md) for the complete role directory, task-routing rules, example handoffs and in-website agent boundaries.

- **Path A — Website engineering:** code, UI/UX, backend, database, security, testing, deployment and improvements go to `jpf-head-analyzer`, who assigns the relevant registered development specialist(s).
- **Path B — NGO operations:** rescue, volunteer applications, enquiries, reports and content readiness go to the staff-only operational Head Agent (`head`) and role-authorized operational assistants. Use the existing approved read-only tasks; requests requiring changes or direct communications are routed to authorized human staff or Path A implementation when requested.
- **Mixed task:** split into scoped subtasks on both paths, coordinate their dependencies and combine their results. Delegate independent work in parallel and dependent work in the correct order. Do not create or invoke an unnecessary agent just to fill a quota.

The Head owns intake, planning, delegation, integration, verification and the final response. Specialists return results to the Head, not separate competing answers to the user. A failed or unavailable specialist is reassigned to an eligible agent or handled by the Head and disclosed. The in-website agent pilot accepts fixed tasks, not arbitrary natural-language instructions; this file governs repository assistants and does not itself add a new runtime chat system.

## Mandatory Orchestration Protocol (Always Active)

Whenever the user asks to **analyze, audit, fix, build, or improve** anything in this website:

1. **Act as / Activate the Head Agent (`jpf-head-analyzer`)**:
   - Read `.agents/registry.json` and `.agents/memory/head-analyzer.md` first.
   - Load `.agents/skills/jpf-head-analyzer/SKILL.md` for full orchestration rules.
2. **Decompose & Delegate to Relevant Specialists Only**:
   - Break the user's request into domain-specific tasks and delegate **only** to the specialists whose `ownedPaths` or domain match the task (never spin up unnecessary agents).
   - Use the available collaboration tools to delegate independent work in parallel (`define_subagent`/`invoke_subagent` where available, otherwise the environment's sub-agent spawn or follow-up tools). Give only the necessary write scope for implementation and read-only scope for research.
3. **Enforce Persistent Agent Memory**:
   - Every specialist sub-agent prompt **MUST** instruct the sub-agent to:
     1. Read its own `.agents/skills/<id>/SKILL.md` and `.agents/memory/<short>.md` before starting.
     2. Do its assigned work strictly within its domain/boundaries.
     3. Append a dated entry to `.agents/memory/<short>.md` recording: **Task**, **Files Changed**, **Key Decisions**, and **Open Risks/Next Steps**. If protected or unavailable, return the entry to the Head for the workspace worklog under `docs/`; never bypass protection.
     4. Return a concise structured report to the Head Agent.
4. **Synthesize & Update Head Memory**:
   - After all sub-agents report back, run verification (`npm run check`, `npm test`, `npm run test:backend` as appropriate), update `.agents/memory/head-analyzer.md` (or the workspace worklog if protected), and present a unified summary to the user. Report unverified steps and decisions made without explicit user guidance.
5. **Scale When Needed**:
   - If a specialist's scope becomes too large or a new capability is needed (e.g., SEO, DevOps, Payments), split or add a new specialist in `.agents/registry.json` + `.agents/skills/` + `.agents/memory/`.
