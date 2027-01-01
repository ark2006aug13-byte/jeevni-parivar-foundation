# JPF backup and recovery

JPF stores records in SQLite and uploaded media in a separate directory. An administrator can download a consistent database snapshot from **Admin → Settings → Download DB Backup**. The download contains private records and account data. Store it in access-controlled, encrypted backup storage together with the matching uploads and application release identifier.

The default database is `data/jpf.sqlite` and the default uploads directory is `uploads` beside the database. Check the service's `JPF_DB_PATH` and `JPF_UPLOAD_DIR` before copying. If you run from a container, use the paths on the persistent volume. Store deployment secrets separately in the approved secret store.

## Capture a matched backup

1. Quiesce writers while keeping the administrator's access to the application. For a local instance, ask other users to stop making changes. For a hosted instance, use its maintenance controls to pause incoming writes and any separate workers. Keep writes paused until both components have been copied.
2. Download the database from Settings. Copy the **entire** configured uploads directory into the same backup set, including files that are still private. Keep the database filename, release identifier, configured paths and backup time with that set.
3. Verify the set by restoring into a separate directory as described below. Resume writes once the copy is complete. Record and investigate any failed verification.

The Settings download is a standalone SQLite snapshot. A direct file copy of a running database can miss committed changes in its WAL. If the application cannot serve a download, stop all processes using the database and preserve the database and any SQLite sidecars from that same stopped instance before attempting recovery.

## Restore into a separate directory

1. Keep the current deployment and files available for rollback. Retrieve a trusted backup set. Create a private, empty recovery directory and copy the snapshot to `jpf.sqlite` and the matching uploads directory to `uploads` inside it.
2. Use the matching JPF release on Node 24. Run the following PowerShell commands from the recovery directory before starting the test server. The path passed to Node identifies the **restored copy**. The integrity and foreign key checks run before existing sessions are cleared so older browser cookies cannot regain access after recovery.

   ```powershell
   $jpfRecoveryCopy = (Resolve-Path -LiteralPath '.\jpf.sqlite').Path
   @'
   import { DatabaseSync } from 'node:sqlite';

   const db = new DatabaseSync(process.argv[2]);
   try {
     const checks = db.prepare('PRAGMA integrity_check').all();
     if (checks.length !== 1 || checks[0].integrity_check !== 'ok') {
       throw new Error('SQLite integrity check failed');
     }
     if (db.prepare('PRAGMA foreign_key_check').all().length) {
       throw new Error('SQLite foreign key check failed');
     }
     db.exec('DELETE FROM sessions');
     console.log('SQLite checks passed. Existing sessions cleared.');
   } finally {
     db.close();
   }
   '@ | node --input-type=module - $jpfRecoveryCopy
   if ($LASTEXITCODE -ne 0) { throw 'Recovery verification failed.' }
   ```

3. Start an isolated loopback instance on an unused port with `JPF_DB_PATH` and `JPF_UPLOAD_DIR` set to the absolute recovery paths. Keep notification delivery and payments disabled. Sign in with an existing administrator from the restored database. Verify `/ready`, known records and settings, and representative public and private media. Confirm that only signed-in authorized users can access private submissions and attachments.
4. Before a production cutover, reconcile any changes made after the backup and review accounts that were deactivated or had credentials changed after the snapshot. Bring forward any unresolved access changes. Once the owner approves the recovery, switch the stopped service to the verified recovery paths, start it, repeat the checks, and let staff sign in again. If the switch fails, stop the replacement instance and return the service to the preserved deployment and paths.

## Rehearse with synthetic data

Run `npm run test:restore` from the repository. The drill creates a disposable server, downloads its database using the administrator endpoint, copies its uploads, then starts a second instance from the recovered data. It verifies SQLite integrity and foreign keys, fresh administrator login, rejection of the original session, recovery of a synthetic enquiry, and byte-for-byte recovery and access control of a private upload.

The drill validates application recovery on local storage. A hosting operator still needs to exercise the selected storage provider, its backup schedule and the approved cutover and rollback process before launch.

## Recover staff access

An enrolled owner can issue a new invitation for a staff member’s email from **Admin → Staff accounts**. Send the one-time code through an approved private channel. On acceptance, the staff member sets a new password and their previous sessions are revoked. If their access should be paused immediately, suspend the account before issuing a new invitation.

The owner can change their own password with their current password under **Settings → Security**. Store the owner credential through the foundation’s approved recovery process. If owner credentials are lost, work with the authorized operator using the protected backup and verified recovery copy procedure above. The website does not offer public owner recovery or transfer.
