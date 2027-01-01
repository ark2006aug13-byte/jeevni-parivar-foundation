# Jeevni Parivar Foundation — local platform

A working local-first build for the NGO's public website and staff operations dashboard. This repository is the implementation starting point, not a production deployment. No domain or hosting has been configured.

## Start the application on Windows

Requirements: Node.js 24 or later; no third-party npm package installation is required. Node's built-in HTTP server and SQLite database are used for the local implementation. This keeps the first build portable and runnable offline. The earlier Next.js/Supabase proposal remains a possible managed-production architecture, not a dependency of this local build.

For a quick public preview, double-click `Run-JPF-Public.cmd` in File Explorer (or run `.\Run-JPF-Public.cmd` from a terminal). It runs on port 4173 without prompting for new staff credentials. Open <http://127.0.0.1:4173/> and keep the terminal open. For first-time staff account setup, use the administrator launcher below.

1. Extract the project into a private writable directory, if you received a ZIP.
2. Open PowerShell in the project folder and run:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\Start-JPF.ps1
   ```

3. Provide your own administrator email and strong password on the first run. The password is not included in source files. The bootstrap values do not reset an existing account; sign in with the original credentials on later launches.
4. Open <http://127.0.0.1:3210/> for the website and <http://127.0.0.1:3210/admin/> for staff administration. The server binds to loopback only. Keep the terminal open.
5. Stop the server with Ctrl+C. Back up the data directory before changing versions.

Alternative launch from a terminal that already has environment variables securely configured: `npm start`. Set `JPF_PORT` to choose another local port (direct server defaults to port 4173; the launcher uses 3210). `npm run check` validates JavaScript syntax; `npm test` runs the automated local integration checks; `npm run test:backend` runs the additional backend smoke suite. `npm run test:browser` is an optional Chrome-based browser review; it needs an environment capable of launching an isolated headless Chrome instance. See `docs/TEST_REPORT.md` for actual results.

## Local platform modules

- Responsive public navigation, homepage, About, programs, projects, impact, events, media gallery, stories, reports and policies.
- Five content categories: Animal Welfare, Women Empowerment, Skill Development, Sports Development, Environment & Cleanliness. Plantation and cleanliness are part of the environmental category.
- Volunteer, member, mentor, event registration, general and CSR enquiry flows. A successful response from the backend represents a saved local record, not an email delivery.
- Private staff login, session management and administrative views for reviewing submissions, changing publication status and managing content/media.
- Real persistent SQLite database, server-side validation, access-control checks, and audit history.
- Online donations remain **disabled** pending foundation-approved merchant onboarding, verified donation policy, required legal documents, receipt requirements and a tested gateway. Authorised finance staff can record audited offline/manual donations; these are not payment processing or tax receipts. Never enter payment credentials in the public website.
- Original photos, logo, Instagram account, foundation contact details, founder profiles, registration details, impact metrics, reports and policies need accurate authorised inputs. There are no fabricated impact measurements, claimed partnerships, endorsements or beneficiary stories.

## Content handover

Log in as administrator. Update Settings with approved name, tagline, mission/vision, phone, email and address. Upload only authorised original photos and documents; add alternative text and attribution or consent information in content records. Enter the actual project/event dates, locations, narrative and verified outcomes. Keep items unpublished while reviewing. Publish only verified information, and check its appearance in the public website. Use the applications and enquiries modules to review submitted records. Process and retention policies should be approved before collecting real personal data.

For Instagram content, use the authorised original files from the foundation's account owner. The requester supplied the [foundation reels profile](https://www.instagram.com/jeevniparivarfoundation/reels/) and [a reel](https://www.instagram.com/reel/DeZTzViyuI8/). The public media could not be retrieved reliably: the website may link out to Instagram, but does not copy the reel, its soundtrack, or unverified project imagery. No private scraping or automatic account sync is enabled. Official integration can be configured after eligible account type and permissions are verified. To publish a local video, obtain the authorised original file, confirm rights to any included soundtrack (or supply a silent original), upload through Media, provide a caption/description, link it to the correct programme and complete consent review before publishing.

## Local security boundaries

Do not expose the local server directly to the internet or run it with a public bind address. It is an implementation for review and internal development, with local account protection and data persistence. Before public launch, add managed TLS, deployment secret storage, operational backups, monitoring, email sender verification, stronger multi-factor authentication where appropriate, a documented privacy and data-retention process, and an independent security review. Real payment integration needs provider credentials and legal/finance approval; never place secrets in source code or the browser.

## Release and recovery

See the [release readiness plan](docs/RELEASE-READINESS.md) for staging and promotion checks. The [backup and restore guide](docs/BACKUP-RESTORE.md) explains how to keep the SQLite database and uploads together and how to run the disposable recovery drill with `npm run test:restore`.

## Launch checklist

- Authorised logo, photography, verified team/mission/contact details, event/project dates, exact statistics and evidence, registration/financial documentation.
- Foundation-approved privacy, terms, participation eligibility and any donation-related requirements and policies.
- Real transactional email account, verified sender, notification templates, integration review; optional official Instagram integration.
- Production security and accessibility review, real device testing, a restore rehearsal on the approved hosting environment, and designated operations owners.
- Hosting/domain choice and final publication approval (intentionally deferred by the requester).
