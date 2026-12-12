# ShrikantAI Business Growth OS – upgrade notes

## What this upgrade adds
- Private founder login using the existing ADMIN_USER / ADMIN_HASH / JWT_SECRET environment variables.
- Free public-data opportunity discovery using OpenStreetMap Nominatim and Overpass. Results are saved as potential-fit leads with source links and verification warnings.
- Lead CRM: search, status pipeline, notes, manual lead entry and delete.
- Editable proposal drafts generated from a local template; no AI API is called and nothing is sent automatically.
- Follow-up queue with due dates and completion tracking.
- Daily founder action plan assembled locally from the saved pipeline and follow-ups.
- Dashboard metrics and recent activity.
- Responsive desktop and mobile navigation.

## Important: no revenue guarantee
This is a sales-workflow MVP, not an automatic money generator. Public map listings may be incomplete, irrelevant or stale. Verify every business, source, need and contact detail before outreach. Proposal prices, scope and claims must be reviewed by the founder. No messages are sent automatically.

## 1. Local setup
From the project root:

```bash
npm install
npm run build
```

Backend:

```bash
cd server
npm install
Copy-Item .env.example .env  # PowerShell (or: cp .env.example .env on macOS/Linux)
```

Set real values in `server/.env`:
- `JWT_SECRET`: long random secret.
- `ADMIN_USER`: your chosen admin username.
- `ADMIN_HASH`: bcrypt hash for your password (never put a plain password here).
- `ALLOWED_ORIGINS`: exact website origin(s), comma separated.
- `DATA_DIR`: local `./data` for local development.
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: recommended for durable free-tier database storage; keep the service-role key server-side only. Run `SUPABASE_SETUP.sql` in the Supabase SQL Editor first.

Generate a bcrypt hash without putting your password in source code:

```bash
node -e "const b=require('bcryptjs'); console.log(b.hashSync(process.argv[1], 12))" "YOUR_STRONG_PASSWORD"
```

Start backend with `npm start` from `server/`; start frontend with `npm run dev` from project root. Set `VITE_API_URL=http://localhost:8080` in a root `.env.local` for local testing.

## 2. Render backend deployment
- Root directory: `server`
- Build command: `npm install`
- Start command: `npm start`
- Add all required environment variables listed above in Render.
- Recommended: create a free Supabase project, run `SUPABASE_SETUP.sql`, and set `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` in Render. The API will load and save the CRM data in Supabase.
- If Supabase is not configured, set `DATA_DIR=/var/data` and attach a persistent disk mounted at `/var/data`. Without Supabase or a persistent disk, local JSON data on Render may be lost when the service restarts/redeploys.
- Add your frontend origin to `ALLOWED_ORIGINS`.
- Health check path: `/health`.

The current API hostname in `src/lib/api.ts` remains `https://myapp-ufla.onrender.com`. Change it only if your Render service URL is different.

## 3. Android build
From project root after frontend build:

```bash
npx cap sync android
cd android
.\gradlew assembleDebug
```

Install the resulting APK from `android/app/build/outputs/apk/debug/app-debug.apk`.

## 4. First sales workflow
1. Sign in using your configured admin credentials.
2. Open Find business and select one service + geography + target industry.
3. Run Opportunity Hunter. Review the evidence/source links for every result.
4. Keep only good-fit leads and update their status.
5. Create a proposal draft for one lead, edit pricing/scope and verify every claim.
6. Send it yourself through your own business email/phone after approval.
7. Schedule follow-ups and update statuses after every real conversation.
8. Use the daily action plan to prioritize the next steps.

## Security and operational notes
- Never upload or commit `server/.env`; this patch does not include it.
- The current single-admin auth is suitable only for a private founder workspace, not a public multi-user SaaS.
- Supabase mode stores the current CRM as one JSONB record for a single-founder MVP. For multiple users, concurrent writes, backups and production scale, migrate to normalized PostgreSQL tables before opening access to a team.
- Discovery uses public OpenStreetMap endpoints without an AI API key. Public endpoints have usage policies, rate limits and may be temporarily unavailable; this app throttles requests and does not guarantee completeness.
