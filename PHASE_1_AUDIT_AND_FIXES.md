# ShrikantAI Growth OS — Phase 1 Audit & Fix Report

Date: 16 December 2026

## Scope

This phase audited the uploaded project and made a focused authentication/session reliability patch. Existing React, Express, Capacitor, Supabase, marketing, CRM, revenue, and Python video-engine modules were preserved. This is not a claim that every requested SaaS capability is complete or production-certified.

## Existing architecture found

- Frontend: React 19, TypeScript, Vite 8.
- Mobile shell: Capacitor 9 / Android.
- API: Node.js, Express 5.
- Authentication: bcryptjs password hash + JWT.
- AI providers: Groq, Gemini, and OpenAI fallback structure.
- Storage: local JSON file, with optional Supabase JSONB persistence.
- Video service: Python FastAPI + FFmpeg.
- Deployment: Render blueprint for API, static frontend, and video engine.

## Existing modules found

- Business lead discovery and lead CRM.
- WhatsApp outreach queue and follow-up tracking.
- Proposal generation and follow-up reminders.
- Lead scoring, growth dashboard, forecasts, and AI analysis endpoints.
- Autopilot market discovery.
- Social/Instagram planning, posting workflow, insights, and video creation.
- Revenue Desk with manual payment/subscription records and optional Razorpay subscription checkout/webhook support.
- Public plans and enquiry capture.

## Changes made in Phase 1

1. Access JWT lifetime reduced from 12 hours to 15 minutes.
2. Added 30-day opaque refresh tokens. Only SHA-256 token hashes are stored server-side.
3. Refresh tokens rotate on use; replay of an old refresh token is rejected.
4. Logout revokes the current refresh token.
5. Refresh sessions are pruned when expired and capped at five active sessions per admin account.
6. Access JWTs carry an `admin` role; protected `/api/*` routes reject tokens without that role.
7. Frontend retries one authenticated request after refreshing an expired access token.
8. Removed forced full-page reloads on 401 responses. The app now returns to the login view and displays a session-expired message.
9. Moved `app.listen()` to after all middleware and route registration.
10. Added a real Node test suite and a root `npm test` command.
11. Added a root `.env.example` and strengthened `.gitignore` rules for environment files and local Android SDK paths.

## Modified / added files

- `.gitignore`
- `.env.example` (new)
- `package.json`
- `server/index.js`
- `server/package.json`
- `server/test/core.test.js` (new)
- `src/App.tsx`
- `src/lib/api.ts`

## Test report

| Check | Result |
|---|---|
| Backend unit tests | 10 passed, 0 failed |
| Backend JavaScript syntax | Passed for all server JS and test files |
| TypeScript project check | Passed with the available global TypeScript 5.8.3 compiler |
| Auth integration smoke test | Passed: login, protected API, refresh rotation, replay rejection, logout revocation |
| Python video-engine syntax | Passed (`py_compile`) |
| Vite production build | Not completed: uploaded dependency tree is missing the platform-specific Rolldown native binding; `npm ci` did not finish in this environment |
| Android Gradle build | Not run |
| Live Supabase / Razorpay / Meta / Instagram integrations | Not run; requires the user's live service configuration and external credentials |

The auth smoke test used test-only credentials and temporary local storage. No production credentials were used for that test.

## Data compatibility / migration

No SQL migration is required for this phase. The existing JSON/Supabase record is backward-compatible: the backend adds an empty `refreshSessions` collection when loading older data and writes the new collection on the next save.

Existing access tokens from the old release do not include the new role claim or refresh session. After deploying this phase, sign in once again to establish a new session.

## Production configuration required before deployment

1. Set a new long random `JWT_SECRET` in Render.
2. Set `ADMIN_USER` and a bcrypt hash in `ADMIN_HASH`.
3. Configure durable storage. The current Render blueprint sets `DATA_DIR=/tmp/shrikantai-data`, which is ephemeral. Use Supabase (run `server/SUPABASE_SETUP.sql` and set `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`) or attach a persistent disk and set `DATA_DIR` to its mount path.
4. Set `FRONTEND_ORIGIN` to the deployed frontend origin.
5. Set an AI provider key on the server only if AI generation is required.
6. Configure Razorpay key, secret, webhook secret, and all three subscription plan IDs before enabling checkout.
7. Configure Meta/Instagram tokens and webhook settings only if those features are enabled.
8. Deploy the Python video engine separately and set `VIDEO_ENGINE_URL` / `VIDEO_ENGINE_PUBLIC_URL`.

## Security note about the uploaded archive

The uploaded ZIP contains populated server environment values and Android signing-properties values even though those files are ignored by Git. Treat the API key and JWT signing secret in that archive as exposed to anyone who receives the ZIP: rotate the AI API key, replace the JWT secret, and reset the admin password/hash before production use. The configured Android keystore file itself was not present at the path named by the properties file; do not change Play signing credentials without first confirming that the original keystore is backed up and recoverable.

## Known gaps — not implemented in Phase 1

- Multi-user registration, invitations, teams, tenant isolation, and granular RBAC. The current product is a single-admin workspace; an `admin` claim is not a complete multi-role SaaS identity system.
- A normalized relational data model and migration from the current JSONB document row. The current storage model is not suitable for high-concurrency multi-tenant scale without a deliberate migration.
- A full admin control plane for user, plan, subscription, and usage management.
- End-to-end validation of every UI action and external integration.
- Browser/mobile production build and Android release validation.
- Automated email campaigns and a fully instrumented marketing attribution pipeline.

## Recommended next phase

Implement a proper multi-tenant identity and persistence foundation first (users, organizations, memberships, roles, sessions, and audit events), then migrate CRM, campaigns, subscriptions, and usage into relational tables with tenant-scoped API authorization. Only after that should the full SaaS admin panel and subscription entitlements be exposed.
