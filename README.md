# WLS Elite — flat files (phone upload version)

No folders. Upload **exactly these 7 files** to the GitHub repo root:

1. `index.html`
2. `main.js`
3. `style.css`
4. `logo.jpg`
5. `package.json`
6. `package-lock.json`
7. `README.md`

Do not upload the zip itself. If old zip files are already in the repo, they
can stay for now — Cloudflare ignores them — but the 7 files above must be at
the top level (not inside a folder).

## Cloudflare Pages settings
- Framework preset: Vite (or None)
- Build command: `npm run build`
- Build output directory: `dist`
- Environment variables (Production and Preview), then redeploy:
  - `VITE_SUPABASE_URL` = `https://mpujfablcywvebchsudd.supabase.co`
  - `VITE_SUPABASE_ANON_KEY` = Supabase publishable key (`sb_publishable_…`)
  - Never use the `service_role` / secret key.

## How it works
- Players: view home, tables, fixtures, results and players — no account.
- Admins (Jay + co-owner): Admin tab → log in with the Supabase admin
  email/password → add divisions/players, generate fixtures, enter results.
  Tables update straight away for everyone who refreshes.
- League basics: all averages welcome, average-based divisions, no set
  times/dates, 4 weeks to play all league games, camera needed.

Supabase tables/admins must already be set up (schema was run 26 Dec 2026).
Free Supabase may pause after about a week of no activity in the off-season —
restore it in the Supabase dashboard before the next season, and use
Admin → Export CSV for backups.
