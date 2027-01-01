# JPF first local build — verification report

Date: 26 December 2026. Local implementation only; no deployment/hosting/domain configured.

## V2.4 completion — 28 December 2026

- `npm test` passed 49 checks. The suite verifies v4-to-v9 migration, report snapshots and analytics, offline donation acknowledgments, invitation acceptance and suspension, owner password rotation, staff session revocation, and assistant proposal freshness and approval.
- Syntax, backend smoke, Chrome desktop/mobile browser acceptance, and the disposable backup/restore drill passed. The browser reopened a saved report link, loaded analytics, approved an owner proposal, and accepted a limited-role staff invitation. No live accounts, external model service, or production environment were used.

## V2.5 stabilization — 28 December 2026

- `npm run check`, `npm test` (46 passing), and `npm run test:backend` passed. Coverage includes unpublished media and rescue attachment privacy, redacted exports, hostname validation, migrations, role boundaries and operations reporting.
- `npm run test:browser` passed in Chrome at desktop and mobile viewport sizes. It exercised keyboard skip links, dialog and menu focus, staff navigation, operations reporting with CSV and PDF, and the existing public and staff workflows.
- `npm run test:restore` passed. It restored a downloaded database snapshot and matching uploads into a second instance, verified database integrity, and confirmed recovered access, records, private file bytes and session invalidation.
- This verification used disposable local data. Hosted TLS, storage persistence and cutover, independent security review, and real-device and screen-reader testing remain launch checks. See the [release readiness plan](RELEASE-READINESS.md) and [recovery guide](BACKUP-RESTORE.md).

## Follow-up implementation and verification (26 December 2026)

- Visual update: six AI-generated illustrative photos were added to `public/media/` as separate 512×512 optimized JPEGs. The five program cards and detail pages use contextual fallbacks; the community concept appears on Home and About. Approved program photos override generated imagery. All six assets loaded successfully in the actual in-app browser; the updated test suite passed 21/21 checks.

- `npm run check`: passed after public and staff workspace changes.
- `npm test`: 20 passing checks, zero failures, including access-controlled redacted CSV export, audit and privacy enforcement, Instagram link validation, role-aware reporting, homepage/gallery links without embeds, concept-image labelling, content escaping, and closed-event registration protection.
- `npm run test:backend`: passed after changes.
- Browser review: Chrome failed to start its crash server. An Edge run reached public desktop and mobile screenshots, completed the volunteer submission, and passed the login visibility step. The legacy admin overview assertion expected the wrong visible heading and has been corrected. A subsequent run could not complete because the Edge DevTools connection timed out before rendering. Full repeatable browser signoff is therefore still pending; the public desktop/mobile layout was visually reviewed from the successful screenshots. The hero loading transition has been corrected and regression-tested at template level.
- Instagram profile and reel are now configurable outbound links; no reel video/audio was copied or embedded. Official source media and soundtrack permissions are still needed for on-site playback.
- Local launcher: `Run-JPF-Public.cmd` starts a visible public preview terminal without asking for new admin credentials; PowerShell syntax validated.

To retry browser review with Edge on Windows, set `JPF_CHROME_PATH` to the installed `msedge.exe` path and run `npm run test:browser`.

## Passed checks

- JavaScript syntax: `server.mjs`, `db.mjs`, `public/site.js`, `admin/admin.js`.
- `npm test` / `node --test test/integration.test.mjs`: 13 passing tests (12 subtests plus the parent): public/admin HTML served, five categories, no invented impact or public private records, public auth denied, validated consent and saved forms, admin login/session, staff access to applications, editor permission boundaries, private upload gating, draft/publication transition, event capacity, logout, persistence across restart. Test data is synthetic and created in a temporary database.
- `npm run test:backend` / `node backend-smoke.mjs`: additional backend smoke coverage passed — cross-origin rejection, duplicate submissions, content moderation, media protection, evidence requirements, settings, notification outbox and disabled live payment routes.
- Public frontend rendering logic was exercised in a simulated DOM, across 16 page render paths, including escaping and unsafe URL rejection. This is not a real browser/device test.
- Admin frontend simulated-DOM smoke: six checks passed (overview, project relations/table, editor, brand-asset upload controls, manual donation notice and role-gated navigation). This is not a real browser/device test.

## Original build: checks not yet verified at that stage

- Actual desktop/mobile visual inspection and click-through in a full browser: the temporary headless Chrome instance could not start because the environment's Chrome crash server failed; an in-app local browser navigation then timed out. These are testing environment limitations. The HTTP and persistence tests passed, but a real browser runtime/device test is still needed before signoff.
- External SMTP/email delivery, Instagram integration and online donations: not configured, because foundation account credentials, authorisation and reviewed policies are not available. Notification records are queued locally; no external delivery claimed.
- Production access/security, TLS, backups and restore drill, online payment sandbox, performance and accessibility audit, and real organisation content signoff: required before launch.

## How to repeat

```powershell
npm run check
npm test
npm run test:backend
# Optional: requires successfully launchable Chrome
npm run test:browser
```

All local test routes use a temporary database and sample data. Do not use real applicant/beneficiary data during development review. The generated hero is illustrative and explicitly labelled; replace it with approved foundation media before publication.
