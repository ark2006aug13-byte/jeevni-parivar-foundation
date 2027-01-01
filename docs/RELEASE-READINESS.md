# JPF V2.5 release readiness

V2.5 verifies the features currently implemented in the repository using synthetic records. The admin roadmap tracks the remaining V2.4 feature work. Use these checks before releasing a new revision of the application.

## Verify the release candidate locally

Run `npm run check`, `npm test`, `npm run test:backend` and `npm run test:browser` on Node.js 24. On Windows, set `JPF_CHROME_PATH` to the installed Edge executable if Chrome cannot start. Run the backup/restore drill from the recovery guide. Keep the browser and database fixtures separate from the foundation’s real accounts and data.

Check the release diff for approved content, private data and credentials. Record the tested revision and results, including the application and database versions used in the restore drill. Keep the release and the matching database and uploads snapshot available for rollback.

## Prepare staging after hosting approval

1. Run the Node application behind a TLS terminator as one service instance. The current application opens SQLite and local upload storage directly. Configure a persistent writable volume covering both `JPF_DB_PATH` and `JPF_UPLOAD_DIR`. The supplied Docker configuration expects these under `/app/data`. Keep the database, its SQLite sidecars and uploaded files together outside the image.
2. Set exact public and health check hostnames in `JPF_ALLOWED_HOSTS` as needed by the environment, and set `JPF_SECURE_COOKIE=1` for HTTPS. The service reads `PORT` when the host provides it. Keep the app listener behind the proxy and preserve the requesting hostname. Configure edge request limits for login and public form submissions, and verify them through the proxy. The application’s in-process limiter keys requests by socket address.
3. Use private credential storage for first-account bootstrap. Establish the authorized owner and verify the operator can sign in and recover access. Use synthetic credentials and data on staging. Keep outgoing email and online payments disabled until they have separate approvals and verified configuration.
4. Check `/health` for process liveness and `/ready` for SQLite access. Verify HTTPS redirects, secure session cookies, unrecognized host rejection, public form persistence, staff permissions and published versus private file access. Restart the service and check the same synthetic records and upload still exist.
5. Configure monitoring for availability, errors, storage and backup freshness. Schedule restricted off-host backups that capture the database and uploaded files together. Rehearse a restore on the staging volume. Agree on the acceptable data loss and recovery time with the operator.

## Promote or roll back

Before public launch, confirm the host and domain, the operator for backups and incidents, approved content and privacy/retention terms, and independent production security review. Record the authorized launch decision.

Before upgrading, take a paired snapshot during a maintenance window and verify it against the recovery guide. After promotion, repeat the staging checks against the approved release. If rollback is needed, pause writes and restore the matching application revision and paired snapshot to a fresh location. Verify it before switching traffic. Record any submissions accepted after the snapshot for operator review before retiring the failed release.
