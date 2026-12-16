# Vingrity NDT Platform

Inspection jobs, reports and compliance for an NDT company. Technicians work on their phone at the job site, even without signal, and everything syncs when they are back online. Reports are signed by the technician and approved by a CWB supervisor.

- **Database:** PostgreSQL on [Neon](https://neon.tech)
- **Server:** Node.js + Express (TypeScript) · **App:** React + Tailwind, installable on phones (PWA)

---

## 1. Set up the database (Neon)

1. Create a project at **neon.tech** (the free plan is enough to start).
2. In the Neon dashboard open **Connect** and copy the **pooled** connection string (the host contains `-pooler`).
3. Open the file **`.env`** in this folder and paste it in:

   ```
   DATABASE_URL=postgresql://user:password@ep-xxxx-pooler.region.aws.neon.tech/dbname?sslmode=require
   ```
4. Create the tables:

   ```bash
   npm install
   npm run db:migrate
   ```
5. Start the app:

   ```bash
   npm run dev          # API on :4000, app on :3000
   ```

On the first start the server creates an **administrator** and prints the email and a one-time password in the terminal. To choose them yourself, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env` before the first start.

> The server also applies pending database changes by itself on start (`AUTO_MIGRATE=true`). Set it to `false` if you would rather run `npm run db:migrate` yourself.

## 2. Database changes and updates

| What | Command / file |
|---|---|
| Create or update all tables | `npm run db:migrate` |
| Create the first admin and the starter library | `npm run db:seed` |
| One file with the whole schema (paste into the Neon **SQL Editor**) | `db/schema.sql` |
| Rebuild `db/schema.sql` after adding a migration | `npm run db:schema` |

Migrations live in `db/migrations/` and run once each, in name order (`001_init.sql`, then `002_…`). Which ones have run is recorded in the `schema_migrations` table. **To update an existing database** after you receive a new version: replace the project files, keep your `.env`, run `npm run db:migrate`. To change the database yourself, add a new file such as `db/migrations/002_add_something.sql`. Never edit one that has already run.

**Tables:** `users`, `invitations`, `password_resets`, `clients`, `client_contacts`, `jobs`, `job_assignments`, `timesheets`, `time_entries`, `reports` (with technician and supervisor signature columns), `report_findings` (one row per examined item, with its accept/reject result), `attachments`, `equipment`, `equipment_calibrations`, `credentials` (safety tickets), `files`, `library_items`, `notifications`, `reminder_log`, `settings` (company details, AI settings), `audit_log`, `schema_migrations`.

**Connection handling:** one shared pool; idle connections are dropped before Neon suspends them; connection failures are retried with back-off; reads are retried and writes are never repeated after a statement may have run; while the database is unreachable the API answers `503 "The database is waking up"` and recovers by itself. `GET /api/health` reports the database state.

> Existing data from the old SQLite version is not carried over. Re-create clients and jobs, or ask for an import script.

## 3. Sign-up, approval and roles

1. Anyone can **request access** with a name, email, password and the role they need (Technician, or Client to view reports).
2. The account is created as **pending**. It **cannot sign in**: *"Your account is pending System Administrator approval."*
3. An administrator opens **Users**, sees every pending request, and **approves** (choosing the final role) or **rejects** it. Rejected people can be approved later.
4. Administrators can also change roles, **deactivate and reactivate** people (takes effect on their next request), send invitations, and send password resets.

| | Admin | Supervisor | Technician | Client / Viewer |
|---|---|---|---|---|
| Users, invitations, company, AI settings | yes | | | |
| Jobs, clients, library | yes | yes | | |
| Write reports and sign as technician | yes | yes | yes (assigned jobs) | |
| **Approve and add the CWB supervisor signature** | yes | yes | **no** | **no** |
| See approved reports | yes | yes | yes | yes |

## 4. CWB supervisor signature workflow (enforced on the server)

1. The technician writes the report and **signs their own signature**. Only the author can sign.
2. Submitting needs the technician signature; the report becomes **Pending Approval**.
3. Only an **Admin or Supervisor** sees the approval queue. They review, add the **CWB supervisor signature** (drawn, or their saved signature) and approve.
4. Approving stores the signature, name and time, sets **Approved**, and **locks** the report: no further edits, photos or deletions (only an admin can delete).
5. Or they **request changes** with a comment; the report returns to the technician as **Rejected**.

The API refuses any attempt by a technician to send a supervisor signature (`403`), signatures hidden inside form data are stripped, and the supervisor signature can only be set by the approval action. Statuses: `draft`, `pending_review`, `approved`, `rejected`.

## 5. Working on site, offline

- **Install it on the phone.** Android Chrome: menu → *Install app*. iPhone Safari: Share → *Add to Home Screen*. Open it once with a connection first.
- **Start a report at the site** with no signal. Everything is saved on the phone as you type, including photos and the technician signature.
- **Take photos** with the camera button. Photos are shrunk automatically, can be marked up (arrows, boxes, circles, a beam line, text) and each gets its own note (dictate it by voice if you like).
- **Finish it later**, on the phone or from **On this device** in Reports, **Continue where you left off** on the dashboard, or any other device once synced.
- **Sync is automatic** when the connection returns. The header shows *Offline*, *Syncing* or *n waiting to sync*. Repeated or interrupted syncs never create duplicate reports or photos, and a change the server refuses (for example the report was approved meanwhile) is flagged instead of retried forever.
- Lists you opened (jobs, clients, reports, library) stay readable offline. Submitting offline is queued and goes through on reconnect.
- Camera and offline mode need **HTTPS** on a real server (`localhost` is fine for testing).

## 6. Other features

Auto report numbers (`103026DM-MT01`) · library of procedures, standards and client specs with dropdowns · prefill from the job, your profile, your equipment register and your last report · results summary written from the results table · quick-add a range of weld IDs · AI review with one-click fixes, AI drafting and wording help (Claude, OpenAI, Gemini) · duplicate a report · equipment calibration and safety-ticket tracking with email reminders · print or save as PDF at Letter size.

## 7. Settings reference (`.env`)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | **Required.** Neon pooled connection string |
| `AUTO_MIGRATE` | Apply database changes on start (default `true`) |
| `JWT_SECRET` | **Required in production.** 32+ random characters (`openssl rand -hex 32`). Also protects saved AI keys |
| `APP_URL` | Public address, used in email links |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First administrator (only when the database is empty) |
| `SMTP_*`, `MAIL_FROM` | Email for invitations, approvals, reminders. Without it, links are shown on screen and reminders appear in the app |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` | Optional. Keys can also be added in **Settings → AI** |
| `UPLOADS_DIR` | Where report photos are stored (default `./uploads`) |

## 8. Going live

```bash
npm run build
NODE_ENV=production npm start      # needs JWT_SECRET and DATABASE_URL
```

- Serve it over **HTTPS** (Caddy, nginx, or your host's TLS). The phone app, camera and offline mode require it.
- Use a host that keeps a **running Node process** (a VPS, Render, Railway, Fly.io…). **Report photos and certificates are stored on disk in `UPLOADS_DIR`: put it on a persistent volume and back it up with the database.** On a host with a temporary disk they would be lost on redeploy.
- Replace `client/public/icon.svg` and `logo.svg` with your own, then run `npm run icons` to rebuild the phone icons.

## 9. Security notes

Passwords use bcrypt (8+ characters with a letter and a number). Sign-in, sign-up and reset requests are rate limited. Invitation and reset tokens are hashed, single use and expire. Accounts are re-checked on every request, so deactivation is immediate. Technicians only reach jobs and reports they are assigned to. Certificates are served only to their owner, supervisors and admins. AI is called only when someone presses an AI button, and never receives signatures or photos. An audit log records sign-ins, approvals, and admin changes.

## Troubleshooting

- **"DATABASE_URL is not set"**: copy `.env.example` to `.env` and paste your Neon string.
- **First request is slow**: Neon wakes from sleep; the server waits and retries.
- **"Migration … failed"**: the message names the file and the SQL error; nothing from that file is applied.
- **Phone app is out of date**: close and reopen it once online; it updates itself.


---

## Coating, Third Party Inspection and Timesheets (migration 002)

- **New report types:** Coating Inspection (CI) and Third Party Inspection (TPI). They use the same wizard, autosave, offline drafts, photos, signatures, AI review and approval flow as the other reports.
- **Coating checks:** dew point is calculated (steel must be at least 3 °C above it, RH 85% or less). Thickness readings suggest accept/reject against the specified range, and the technician can override.
- **Timesheets:** one sheet per technician, job and day, kept separate from the reports. Use Start work / End work (top bar or job page). Clock in/out works offline; editing sheet details needs a connection. A technician can be clocked in on one job at a time. Overtime counts after 8 h per day (`OT_AFTER_HOURS` in `server/routes/timesheets.ts`). Flow: record time, add details, sign, submit, manager approves or sends back.
- **Database update:** run `npm run db:migrate` (or start the server with `AUTO_MIGRATE=true`). Migration `002_coating_tpi_timesheets.sql` is safe to re-run.
