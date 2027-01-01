# JPF website improvement plan | 27 December 2026

Phase 1 implemented locally. Full browser verification remains open. The existing development team has one head and eight specialists. No automated agent has been connected to live NGO operations.

## Phase 1 worklog — 27 December 2026

The head and specialist memory directory is read-only. This entry records the handoff.

- Database and security — db.mjs, src/server/app.mjs, middleware/auth.mjs and services/export.mjs. Version 4 retains case records, withdraws old approvals for review and stores only hashes of new tracking keys. Tested an isolated v3 upgrade, repeated startup and integrity check. Back up before updating any existing installation.
- API — src/server/routes and validators. New public reports issue a private key once. Duplicate requests and older reports cannot retrieve it. Lookups return status and last update only. Admin reviews species, broad area, summary and consent separately. Private rescue images are excluded from public rescue listings.
- Admin — admin/js. Admins and coordinators handle assignments, urgent and unassigned queues. Only admins approve publication. Closing records a resolution time and reopening clears it.
- Public views and UI — public/js and public/site.css. Matching status filters, private lookup, mobile receipt styling, English and Hindi tracking labels, in-memory drafts on language switches and a privacy dialog. Leaving the page discards unsaved drafts. Receipt confirms recording only. Dispatch and outgoing messages remain separate.
- QA — test/integration.test.mjs, test/public-render.test.mjs, test/browser-review.mjs. Syntax checks, 27 tests and backend smoke passed. Chrome startup and Edge automation failed in this environment. Verify a disposable report, privacy dialog, language switch, tracker and coordinator workflow in a real browser before release.

## First milestone — one private rescue report from submission to closure

The head owns the workflow and release decision. Begin with a synthetic case. A visitor should be able to submit a report, receive a reference, see when a coordinator acknowledges it and check a safe status through closure without publishing the case.

### Findings from the three specialist reviews

- Public views — public/js/views/rescue.js promises tracking and routing, while search covers only published cases. Its filters include foster and adopted, which the current database cannot store. Use the existing stored statuses first. Remove unsupported promises until each feature works.
- Backend API — src/server/validators/content.mjs sets consent_confirmed from required intake consent and defaults to unpublished. src/server/routes/public.mjs selects submitted location, description and photo on publication. Separate permission to contact from permission to publish. Review any previously published cases before showing them again.
- Admin operations — admin/js/config/collections.js uses a users relation for assignment. The coordinator lacks access to the full directory and admin/js/api.js can silently return an empty list. Applications and enquiries also lack ownership and follow-up dates.

### Head agent assignments in dependency order

| Order | Specialist | Deliverable and acceptance check |
| --- | --- | --- |
| 1 | jpf-database-architect | Reuse assigned_to and resolved_at. Separate private intake from reviewed public area, summary, media and approval. Add private tracking credential storage and history. Test migration and restore on a disposable copy. Never infer permission for existing reports. |
| 2A | jpf-backend-api | Supply eligible staff IDs and display names only. Implement acknowledgement, assignment, and one transition handler for single and bulk updates. Reject invalid transitions. A retry must not create a duplicate case or duplicate notification. |
| 2B | jpf-backend-security | Define reporter access with a separate private tracking secret. A public case code alone must not unlock a report. Apply the same publication checks to bulk edits, search, media and public results. Verify staff roles and revocation. |
| 3A | jpf-frontend-views | Show received, acknowledged and resolved accurately. Add private lookup, align filters with stored states and keep public browsing separate. Preserve drafts in memory when opening privacy information or changing language. Clear on successful submission. |
| 3B | jpf-admin-ops | Provide unassigned and urgent queues, visible assignment errors and a reviewed publication preview. Preserve prior assignment on a failed lookup. A coordinator must be able to assign and reopen without user-management access. |
| 3C | jpf-ui-ux-designer | Review mobile, keyboard, English and Hindi flows. Make pending, failed and acknowledged states distinguishable without colour. Verify the form and private receipt fit at 360 px. |
| 4 | jpf-qa-verifier | Exercise reporter, coordinator, reviewer and anonymous journeys with synthetic data. Test private lookup before publication, individual and bulk updates, invalid access, retries and closure. Check actual browser behaviour and run the project suites. |
| 5 | jpf-devops-deploy | Before release, verify persistent storage, restore, health and readiness checks, worker monitoring and rollback. Keep hosting and paid services deferred. |

The head agrees field names, roles and status rules before parallel work. Each specialist returns evidence, changed paths, test results and open risks. QA failures return to their owner. The head releases only after the full journey passes.

## Second milestone — follow-up across the NGO

1. Database, API and admin add an owner and next follow-up date to applications and enquiries. Verify Mine, Unassigned and Overdue across reassignment and closure.
2. Backend and security extend the existing notification queue to rescue status changes, including bulk updates. Show queued, sent and failed separately. Test with a fake sender, including retry and duplicate suppression. Live delivery depends on a configured sender.
3. QA checks all four form types for draft loss. Track aggregate unassigned reports, time to first acknowledgement and overdue follow-ups. Establish a baseline before setting targets.

## Optional in-site assistants

After the workflows pass, pilot one staff-only assistant that drafts an overdue-case digest from records the signed-in coordinator can access. Compare it against the queue, require source references and allow dismissal. Expand to draft volunteer replies and bilingual content reviews only after staff evaluation. Keep dispatch, urgency decisions, publishing, sending and payments under human control. Keep private reports out of external AI services unless separately approved.

## Phase 2 worklog - 28 December 2026

Head delegated database, backend API and admin operations in parallel. Specialists wrote partial changes before their usage limit stopped the runs; the head completed the integration, notification processor and QA. The protected `.agents` directory was not changed. This section serves as the specialist and head handoff.

| Specialist | Task and files changed | Key decisions and remaining risks |
| --- | --- | --- |
| Database architect / Head | `db.mjs`: additive v5, ownership and date fields on applications/enquiries, indexes, queue queries, acknowledgement trigger and outbox claim timestamp | Existing submissions retained; no fabricated historical acknowledgements. Overdue means before today in IST. Accepted/rejected/declined/completed/archived applications and resolved/closed/archived enquiries are terminal. Inactive or removed assignees appear in Unassigned. A disposable v4-like schema upgrade and repeated initialization passed. |
| Backend API / Head | `src/server/routes/admin.mjs`, `src/server/validators/content.mjs`: valid active staff, strict calendar dates, terminal date clearing, queue access, analytics and single/bulk status notifications | The same status submitted twice creates no duplicate event. Reopening can schedule a new follow-up. Analytics are scoped by permission. No external delivery or unattended actions enabled. |
| Admin operations / Head | `admin/js/config/collections.js`, `state.js`, `utils.js`, components and views: assignees, follow-up dates, queue selector and overdue labels, dashboard workload, notification states, aggregate CSV summary | Preserve current assignment if directory lookup fails. No contact information in the aggregate report. Overview reflects the current database at load/refresh, not scheduled push reminders. Browser end-to-end verification still outstanding. |
| Backend security / Head | `src/server/services/notifications.mjs`: transport-neutral processor and explicit activation | Pending items remain inert until reviewed and a delivery adapter is supplied. Stable delivery ID, atomic claim, retry only on confirmed non-delivery, ambiguous result held for manual review. No SMTP/provider, no scheduler, no live mail. A stranded processing record must be reconciled manually; no automatic replay. |
| QA / Head | `test/integration.test.mjs`, `test/browser-review.mjs`: verification of role restrictions, queue transitions, duplicate suppression, fake delivery/retry/failure, migration and UI acceptance assertions | `npm test` 30/30, syntax check and backend smoke passed. Browser assertions are prepared; not signed off. Back up live data before restarting the local platform. |

Browser attempt: `npm run test:browser` failed before the first browser assertion because Chrome Crashpad could not launch in the environment (`TransactNamedPipe` / crash server self-termination). This is not browser sign-off. The local production-data server was not restarted.

Next: verify the admin workflow in a real browser, configure an approved delivery adapter and recipient policy only when authorized, then pilot Phase 3 staff-only assistants with human review. No paid services, hosting or payments were enabled.

## Dated orchestration record

28 December 2026 — **Head / backend security**. Task: add the complete agent directory and two-path task allocation protocol. Files changed: `AGENTS.md`, `agent.md`, and this worklog. Key decisions: the repository Head is the intake point for website requests; engineering delegates to registered development specialists, operational work routes to role-permitted read-only assistants, and mixed tasks may use both paths. Backend security independently verified the six runtime IDs, role restrictions, fixed briefing behavior, and local model boundaries against the implementation (no application files changed by the review). Verification: roster consistency, `npm run check`, `npm test` (35/35) and `npm run test:backend` all passed after reconnection. Open risks / next steps: in-site arbitrary natural-language routing is not yet implemented; live Ollama and browser acceptance remain pending. Protected `.agents/` memory was not changed. The detailed roster and rules are maintained in `agent.md`; this is the dated handoff.

27 December 2026 — Head, frontend views, backend API and admin operations. Task — planning review and handoff. Files changed — this plan only. Key decision — rescue privacy, tracking and assignment first. Open risks — delivery unconfigured, browser acceptance outstanding, and protected agent memory could not be updated. The three reviews above preserve the specialist decisions. Baseline — syntax checks, 23/23 tests and backend smoke passed. Neither local preview port responded during the separate health probe.
