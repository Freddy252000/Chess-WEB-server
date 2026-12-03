# Deploy: API + database on Railway, website on Vercel

| Part | Where |
|---|---|
| API (`server/`, this repo) | Railway service, deployed from GitHub |
| Database (SQLite) + uploaded photos | Railway **volume** mounted at `/data` (kept across restarts and deploys) |
| Website + admin panel (`web/`) | Vercel |

Railway (Railpack) detects the Node app by itself: it runs `npm run build`, then `npm start`. Node 22 comes from `.nvmrc` / `engines`.
In service → **Settings → Deploy → Healthcheck Path**, enter `/api/health`.

## 1. Create the service
1. https://railway.com → **New Project → Deploy from GitHub repo** → `Freddy252000/Chess-WEB-server`.
   The first deploy may fail because the variables below aren't set yet. That's expected.

## 2. Add the volume (persistent disk)
Click the service → right-click (or **⌘K / Ctrl+K**) → **Add Volume**. Set the **Mount path** to `/data`.
Without the volume, every deploy wipes the database.

## 3. Variables
Service → **Variables → Raw Editor**, paste and fill in:
```
NODE_ENV=production
JWT_SECRET=<long random string>
JWT_EXPIRES=7d
DB_PATH=/data/chess.db
UPLOAD_DIR=/data/uploads
CORS_ORIGIN=https://<your-project>.vercel.app
```
Generate the secret on your PC with: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
Don't set `PORT`; Railway provides it. `CORS_ORIGIN` takes several URLs separated by commas (for example your Vercel URL plus your own domain), with no trailing slash.

## 4. Public URL
Service → **Settings → Networking → Generate Domain**. You get something like `https://chess-web-server-production.up.railway.app`.
Check `https://…/api/health` → `{"status":"ok",…}`.

## 5. Point the website at it
Vercel → project → **Settings → Environment Variables**: `VITE_API_URL` = the Railway URL (without `/api`).
Then **Deployments → ⋯ → Redeploy**. Vite reads this variable only at build time.
`web/vercel.json` makes `/admin` and the other pages work when someone refreshes the page.

## 6. Secure it right away
On first start the empty database gets **demo accounts with public passwords** (`admin/admin123`, `vikram/staff123`, `arjun/student123`, …).
Log in at `https://<your-site>.vercel.app/admin` as `admin` → **My account** → change the password. Then under *Logins & passwords*, reset or delete every demo staff and student account.

---

## Everyday
* **Deploy:** `git push` to `main`; Railway rebuilds and redeploys automatically.
* **Logs:** service → **Deployments → View logs**.
* **Backups:** on paid plans, the volume's **Backups** tab can take or schedule snapshots. You can also download the DB through the Railway CLI (below).

### Upload your existing local database (optional)
Easiest with the Railway CLI (`npm i -g @railway/cli`, then `railway login` and `railway link` inside `server/`):
```powershell
# stop your local server first so chess.db is fully written
railway ssh "cat > /data/chess.db" < data\chess.db
railway ssh "rm -f /data/chess.db-wal /data/chess.db-shm"
railway redeploy
```
If `railway ssh` input redirection doesn't work in your shell, keep the demo data and enter the real data in the admin panel instead.
