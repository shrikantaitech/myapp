# ShrikantAI Growth OS

AI-assisted business growth workspace with CRM, lead discovery, WhatsApp outreach tracking, marketing workflows, revenue records, and a self-hosted video engine.

## Technology

- React 19 + TypeScript + Vite 8
- Capacitor 9 / Android
- Node.js 20+ / Express 5 API
- Optional Supabase persistence
- Python FastAPI + FFmpeg video engine

## Local setup

1. Install Node.js 24 or newer for the complete frontend/mobile toolchain.
2. Install frontend dependencies: `npm ci`.
3. Install API dependencies: `npm --prefix server ci`.
4. Copy `server/.env.example` to `server/.env` and set the required values.
5. Start the API: `npm --prefix server start`.
6. Start the frontend in another terminal: `npm run dev`.
7. Set `VITE_API_URL` in the root `.env.local` if the API is not available at the same origin.

## Tests and build

- Backend tests: `npm test`.
- TypeScript check + frontend production build: `npm run build`.
- Backend start: `npm --prefix server start`.

## Deployment

See `RENDER_DEPLOY.md`, `DEPLOY_GROWTH_OS.md`, and `server/SUPABASE_SETUP.sql`. Do not deploy with temporary `/tmp` storage for real customer data. Configure Supabase or a persistent disk first.

## Security

- Never commit `.env`, `.env.local`, `.env.production`, signing properties, or service-role keys.
- Keep all AI, Meta, Razorpay, and Supabase secrets on the server.
- The current app is a single-admin workspace; multi-tenant SaaS authorization is not yet implemented.
- See `PHASE_1_AUDIT_AND_FIXES.md` for the audit, changes, test results, and remaining production work.
