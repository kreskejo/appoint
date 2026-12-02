See the [deployment settings](../README.md#deployment) for the web and API services.

## Upgrading an existing installation to 1.0.0

The November 29 cleanup migrations remove 17 tables and two views. These include internal booking notes,
legacy billing and directory-sync records, and the derived booking reports. The main booking table is
retained. Export any historical records you need to keep accessible. [List of removed objects](../PATCHES.md#changes-for-appoint-100)

### Rehearse on a restored database

1. Record the installed web and API revisions. Keep the previous application configuration, encryption
   keys and database roles available for recovery. Use PostgreSQL tools compatible with the source
   server. A database dump includes its migration history. Cluster roles and application secrets need
   their own backup.
2. Create a private custom-format dump. For a reproducible comparison, take the dump and the reference
   measurements from the same read-only copy, or pause writes and jobs until both are complete.
   The example uses PostgreSQL service names configured in `pg_service.conf`. Point `appoint-source`
   at the source of the dump.

   ```sh
   set -eu
   umask 077
   backup_dir=$(mktemp -d "${BACKUP_ROOT:?set a private backup directory}/appoint-XXXXXXXX")
   pg_dump --dbname='service=appoint-source' --format=custom --file="$backup_dir/point.dump"
   (cd "$backup_dir" && sha256sum point.dump > point.dump.sha256)
   ```

3. Provision a new empty database from `template0` with the required roles and extensions available.
   Point `appoint-upgrade` at this database. Check the destination before restoring. Keep outbound
   email, provider calls and scheduled jobs isolated from real users during the rehearsal.

   ```sh
   (cd "$backup_dir" && sha256sum --check point.dump.sha256)
   psql -X --dbname='service=appoint-upgrade' -c 'SELECT current_database(), current_user'
   pg_restore --dbname='service=appoint-upgrade' --exit-on-error --single-transaction "$backup_dir/point.dump"
   ```

4. Before migrating, compare the restored schema, migration history, table contents and sequence values
   with the backup snapshot. Record booking and event-type counts and choose one public event type to
   read through both applications. Check past migration checksums against the release SQL. Some older
   installations applied a rebranded description in `20250502154530900_add_login_overlay`. Compare
   that file with the installed revision when investigating a mismatch. Preserve the recorded history.
5. Set `UPGRADE_DATABASE_URL` to a direct connection for the restored database. Use credentials scoped
   to that database. From the release checkout run the migrations and check the result.

   ```sh
   (
     export DATABASE_URL="${UPGRADE_DATABASE_URL:?set the rehearsal database URL}"
     export DATABASE_DIRECT_URL="$DATABASE_URL"
     cd packages/prisma
     yarn prisma migrate deploy
     yarn prisma migrate status
   )
   ```

6. Verify the expected removals and compare the retained application data and sequence values with
   the pre-upgrade snapshot. Start the matching web and API versions together with all database URLs,
   including read and write URLs, pointed at the upgraded copy. Open the chosen booking page and
   fetch the same event type from API v2. Compare its ID, slug and title with the saved record.
7. Restore the same dump into a second empty database. Use its own service name in step 3, for example
   `appoint-recovery`. Verify the original schema, data and sequence values there, including rows
   from removed tables. For a live cutover, pause writes and background jobs before taking the final
   recovery backup. Keep a verified copy off the deployment host. If recovery is needed, switch both
   previous application versions to the restored pre-upgrade database with their matching keys.
   Account for any writes accepted after the backup before reopening traffic.

### Rehearsal for release candidate `c10ee0f`

The local rehearsal used PostgreSQL 18.7 and a copy of an existing installation with 596 applied
migrations. Restoring its custom-format dump reproduced the schema, the contents of all 103 tables
and all 45 sequence states. We compared each table using its row count and a SHA-256 digest of its
sorted row hashes. Both pending migrations applied. A second deploy reported no pending migrations.
All 85 retained application tables and 41 sequences matched, including all 169 bookings.
A booking update succeeded in a transaction and rolling it back restored the original fingerprint.
With both services running against the upgraded database, the public booking page and the API v2
event-type endpoint returned HTTP 200 for the same pre-existing event type. The page showed its
original title, and the API returned its original ID, slug and title. This check also passed with
a production build of the public booking route with the E2E flag disabled.

After the upgrade, restoring the original dump into a newly initialized PostgreSQL cluster with the
original owner role recovered the pre-upgrade schema and all data, including rows from the removed
tables. Starting from the schema before the November 27 reset-token migration also expired an
outstanding reset request and produced the same final schema.
