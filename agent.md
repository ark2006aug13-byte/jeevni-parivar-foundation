# JPF Agent Directory and Operating Protocol

**Project:** Jeevni Parivar Foundation (JPF)  
**Owner:** ARK  
**Updated:** 28 December 2026

This directory documents all existing agent roles. `AGENTS.md` is the repository instruction entry point. `.agents/registry.json` is the authoritative development roster; `src/server/services/assistants.mjs` is the authoritative operational roster and implementation. The two teams have different permissions and purposes. Do not treat an operational assistant as a code-writing specialist, or a development agent as an authorized NGO staff account.

## 1. Head-first workflow

ARK can give a task in ordinary language without choosing an agent. The Head Agent receives it, identifies the desired outcome and constraints, checks the relevant project memory and implementation, and chooses the correct path. If an agent's expertise is needed, assign that agent the relevant portion of the work, not the entire request. A mixed request can use both paths.

```mermaid
flowchart TD
    U[ARK request] --> H[Head Agent]
    H --> R{Task classification}
    R --> A[Path A: Website engineering]
    R --> B[Path B: NGO operations]
    A --> D[Relevant development specialists]
    B --> O[Permitted operational assistants]
    D --> V[Integration and verification]
    O --> V
    V --> F[Head Agent returns unified result]
```

| Step | Head responsibility |
| --- | --- |
| Intake | Confirm scope, expected outcome and any approval constraints. Ask only for genuinely missing decisions. |
| Plan | Identify affected domains, divide tasks, set acceptance criteria and dependency order. |
| Delegate | Pick the minimum relevant specialist set. Parallelize independent work; sequence database, API, UI and QA where dependencies exist. |
| Integrate | Review changes and specialist evidence. Resolve conflicts and avoid overwriting unrelated work. |
| Verify | Run applicable checks, distinguish tested from untested outcomes, and return defects to their owner. |
| Close | Record changes, decisions, risks and next steps. Give ARK one consolidated answer. |

## 2. Path A — Website development specialists

The development team consists of one head and eight registered specialists. The Head always reads the registry and its own memory/skill before delegation. Each specialist must read its own skill and memory before beginning and stay within its assigned scope. Paths below summarize ownership; the registry has exact patterns.

| Agent ID | Role | Work and owned domain |
| --- | --- | --- |
| `jpf-head-analyzer` | Head Website Analyzer & Orchestrator | Intake, planning, task allocation, cross-layer integration, quality gates, status reporting, persistent team worklog. |
| `jpf-ui-ux-designer` | UI/UX, Accessibility & Assets Specialist | Public layout, responsive CSS, visual accessibility, approved imagery, localization; `public/site.css`, `public/index.html`, public assets, `public/js/i18n.js`. |
| `jpf-frontend-views` | Public Routes, Forms & Interactive Views Specialist | Public routes, submission forms, rescue tracking, dialogs, state, API client and rendering; `public/js/*` except the UI-owned localization file. |
| `jpf-admin-ops` | Admin Dashboard & Operations UX Specialist | Admin panels, operational inboxes, assignment controls, analytics displays, assistant workspace and staff UX; `admin/*`. |
| `jpf-backend-api` | Backend Routes, Validators & Domain API Specialist | Public/admin routes, validation, domain behavior and server integration; `server.mjs`, `src/server/app.mjs`, routes, validators, HTTP utilities. |
| `jpf-backend-security` | Security, Auth, Uploads, Exports & Receipts Specialist | RBAC, sessions, origin and rate controls, private uploads, redacted exports, notification processor and assistant services; `src/server/middleware/*`, `src/server/services/*`. |
| `jpf-database-architect` | SQLite Schema, Migrations, Indexes & Backup Specialist | Schema/versioning, constraints, indexes, query helpers, backup/restore; `db.mjs`, database files under `data/*`. |
| `jpf-qa-verifier` | Automated Testing, Smoke & Health Verification Specialist | Integration tests, public-render checks, migration coverage, browser acceptance and backend smoke; `test/*`, `backend-smoke.mjs`, test scripts in `package.json`. |
| `jpf-devops-deploy` | DevOps, GitHub, Supabase, Railway & Vercel Deployment Specialist | Deployment config, cloud migration, CI/CD, environment and rollback planning; `railway.json`, `Dockerfile`, `.gitignore`, `.env.example`, `supabase/migrations/*`, `.github/*`. |

For every development delegation, provide the agent ID, paths it may change, relevant context, dependencies, task deliverables, verification command, and required worklog fields. Refer to `.agents/skills/<agent-id>/SKILL.md` and the exact `memoryPath` in the registry. Do not grant unnecessary credentials or access. For read-only audits, do not authorize edits.

## 3. Path B — In-website NGO operational agents

These are the six agents available to authorized staff in the admin **Agents** workspace (`/admin/#assistants`). They use local, deterministic rules and are read-only. The Head can produce a combined briefing based on the role of the signed-in staff member. The current implementation supports a fixed task selection, not general chat or autonomous tool execution.

| Runtime ID | Agent | Assigned work | Eligible roles |
| --- | --- | --- | --- |
| `head` | Head Agent | Combines all permitted operational specialist reports into a briefing. | Admin, coordinator |
| `rescue` | Rescue Assistant | Counts active rescue reports, recorded high/critical urgency and unassigned cases; provides bounded source references for review. | Admin, coordinator |
| `volunteer` | Volunteer Agent | Reviews open applications, overdue follow-ups and assignment gaps. | Admin, coordinator |
| `communication` | Communication Agent | Reviews enquiries, overdue follow-ups and assignment gaps; prepares a neutral reply template for human review. | Admin, coordinator |
| `analytics` | Analytics Agent | Summarizes aggregate applications, enquiries, rescue assignment workload and measured acknowledgement time. | Admin, coordinator |
| `content` | Content Agent | Counts unpublished content and missing recorded publication consent in permitted content modules; provides examples, not publication approval. | Admin, editor, reviewer |

Individual entity permissions are also enforced. Finance and analyst roles do not have access to these assistants. Admin Head briefings may include all five specialists; coordinator Head briefings exclude content because that role is not authorized for this assistant. A content editor or reviewer can run the Content Agent directly, but cannot request an operational Head briefing or private operational reports.

The runtime currently delegates synchronously to permitted predefined sections. Route a targeted operational task to its relevant named assistant; a combined briefing uses the Head. Do not claim natural-language routing, background agent threads or autonomous scheduling have been implemented. For requests given to the repository Head in chat, use the matching assistant task when an authorized staff context is available, or direct the user to the appropriate existing workflow. Do not use database access to circumvent role restrictions.

### Runtime API and model boundaries

| Component | Contract |
| --- | --- |
| Catalog | `GET /api/admin/assistants` — role-filtered task catalog, mode and model-configuration flag. |
| Report | `POST /api/admin/assistants/run` with `{ "agent": "rescue" }` (replace the ID with an allowed ID above). The rule result contains metrics, summaries and bounded source references. |
| Optional local draft | `POST /api/admin/assistants/draft` with the same fixed body. Requires a configured and available installed local model; no provider is contacted automatically by a rule report. |
| Local model | `src/server/services/local-model.mjs`, configured by `JPF_LOCAL_MODEL`; fixed loopback Ollama endpoint. Only server-defined aggregate labels and numeric values/missing-measurement marker are sent, not names, contacts, record IDs, case text, tracking secrets or source references. |
| Human review | Staff verify current records, sources and any model draft. The assistant does not update status, assign staff, dispatch rescue, send messages, publish content or process payments. |

References are bounded examples (at most eight per section), not the whole queue. Counts reflect matching non-deleted records. A local model produces unverified optional draft text, never a new source of facts or permission to act. No live model connection or outbound email provider has been verified. The dashboard does not currently schedule reminders automatically.

V2.4 adds a workbench at `/admin/#assistants` backed by `/api/admin/assistant-tasks`. Staff select a predefined intent, see the routed agent and supporting evidence, and can view up to 50 of their own tasks from the past 30 days. The enrolled owner can also preview and approve or dismiss a proposal to save aggregate operations metrics in private task history. Approval expires after 15 minutes and the server checks that the proposed totals still match its records. The workflow does not send messages or make changes to source records.

## 4. Routing examples

| Request from ARK | Head allocation | Expected result |
| --- | --- | --- |
| Improve homepage layout and photos | Path A: UI/UX designer + frontend views as needed | Responsive, accessible, approved visual changes with checks. |
| Fix rescue tracking or assignment | Path A: backend API, security, database if necessary, public views/admin operations, QA | Private tracking and assignment workflow verified end-to-end. |
| Show overdue volunteer applications | Path B: Volunteer Agent | Authorized read-only report and source examples. |
| Prepare follow-up reply | Path B: Communication Agent | Draft only, for staff verification and manual sending. |
| Summarize all NGO workloads | Path B: Head + permitted Rescue, Volunteer, Communication, Analytics and Content agents | One role-scoped briefing, no operational changes. |
| Add a volunteer report feature | Path A: database/API/admin/QA as needed; Path B: Volunteer/Analytics for intended report behavior | Verified feature and appropriate staff workflow. |
| Audit authorization and deployment readiness | Path A: backend security, QA, DevOps where relevant | Evidence-based findings and recommended remediation. |
| Publish a beneficiary story or initiate a rescue | Human-authorized staff workflow; Path B may supply a review aid | No automatic publication or dispatch from an assistant. |

## 5. Specialist handoff and persistent memory

Every specialist reports back to the Head using the structure below. Keep secrets, personal data and private reports out of agent notes. Log only non-sensitive decisions and file paths.

```text
Date:
Agent ID:
Task:
Files Changed:
Key Decisions:
Verification / Evidence:
Open Risks / Next Steps:
Status: completed | partial | blocked
```

The Head updates `.agents/memory/head-analyzer.md` after integration, if writable. If agent memory is protected, save the dated non-sensitive worklog under `docs/` instead and report this limitation. Never bypass permissions. Do not create duplicate specialists when an existing role covers the work; if a genuinely new capability is required, update the registry, skill/memory definitions and this directory consistently when authorized.

## 6. Quality gates and escalation

- Test code changes with the relevant `npm run check`, `npm test`, `npm run test:backend` and browser acceptance checks. Documentation-only changes require roster/path consistency review and no application behavior changes.
- The Head reports blocked or unverified tasks, failed delegate runs, manual approval requirements and integration risks. It does not report a deployment or delivery as completed unless verified.
- Keep the live service and actual NGO records unchanged during synthetic tests. Do not publish, send, enable payments, deploy or spend money without appropriate authorization.
- For technical requests received by an operational agent, send the requirement back to the development Head; for operational decisions received by a development agent, return to authorized staff, rather than treating development access as operational authority.
