# Deploying the Vingrity NDT app

The app is one Node/Express server that also serves the built React front end. It needs:

1. A host that keeps a Node process running (Railway, Render, Fly.io, a VPS).
2. A PostgreSQL database (your Neon database is fine).
3. A persistent disk for uploads (photos, certificates, signatures).

**Vercel is not suitable** for the whole app: its functions are short-lived and its disk is temporary and read-only, so uploads would be lost.

---

## 1. Before you start

- Put the project in a GitHub repo. Do not commit `node_modules`, `dist` or `.env`.
- Add a `.gitignore` containing:
  ```
  node_modules
  dist
  .env
  uploads
  ```
- Have your Neon connection string ready (`DATABASE_URL`).

## 2. Deploy on Railway

1. railway.app → **New Project** → **Deploy from GitHub repo** → pick the repo.
2. **Settings → Build**
   - Build command: `npm install && npm run build`
   - Start command: `npm start`
3. **Variables**: copy every value from your local `.env`. At minimum:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | your Neon connection string |
   | `JWT_SECRET` (or the secret name in your `.env`) | the same long random string you use now |
   | `AUTO_MIGRATE` | `true` |
   | `NODE_ENV` | `production` |
   | `UPLOADS_DIR` | `/data/uploads` |

4. **Volume**: add a Volume and mount it at `/data`. Without it, photos disappear on every redeploy.
5. **Networking** → **Generate Domain**. Open it and log in.

## 3. Database update (migration 002)

Migration `db/migrations/002_coating_tpi_timesheets.sql` adds the Coating and TPI report types and the timesheet tables. With `AUTO_MIGRATE=true` it runs automatically the first time the server starts. It is safe to run again.

Other ways to run it:
- `npm run db:migrate` from a shell connected to the project, or
- paste the file into the Neon **SQL Editor** and run it.

## 4. Check it works

- Log in, open a job, tap **Start work**, then **End work**.
- Create a Coating report and a TPI report and open the preview.
- Add a photo to a report, redeploy once, and confirm the photo is still there (this proves the volume works).

## 5. Backups

Back up **both** the Neon database and the uploads volume. Photos are stored in the volume, not in the database.

## 6. Other hosts

- **Render**: Web Service, same build and start commands, add a Disk mounted at `/data`, set `UPLOADS_DIR=/data/uploads`.
- **Fly.io**: create a volume, mount it at `/data`, same variables.
- **VPS**: `npm install && npm run build`, then run `npm start` under pm2 or systemd behind nginx or Caddy for HTTPS.

## 7. If you want the front end on Vercel anyway

Possible, but it is a split setup:
- Host the API on Railway/Render as above.
- Deploy the front end to Vercel (build `npm run build`, output `dist/client`).
- Add an API base URL setting to the client and CORS to the server.
- Add a `vercel.json` rewrite so every path serves `index.html`.

Uploads still live on the API host, or move to object storage (Cloudflare R2 or S3). Ask if you want this set up.

## Troubleshooting

- **Blank page after deploy**: the build did not run. Check the build command and that `dist/client` exists.
- **Cannot connect to database**: check `DATABASE_URL` includes `sslmode=require` for Neon.
- **Photos missing after redeploy**: the volume is not mounted at `/data`, or `UPLOADS_DIR` is not set.
- **Timesheet or Coating report errors**: migration 002 has not run. Run it as in section 3.
