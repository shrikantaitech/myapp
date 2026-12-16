# Phase 4 — Founder Acquisition Engine

## What changed
- Added authenticated `POST /api/acquisition/audit/:id`.
- Generates a structured opportunity brief for a saved CRM prospect: recorded facts, opportunity hypotheses, validation questions, recommended first step, a small validation experiment, proposal outline and limitations.
- Uses the existing Groq → Gemini → OpenAI JSON provider chain when configured; otherwise returns a rules-based brief.
- Added a Build acquisition audit action to the Founder Sales Intelligence priority list and an in-page report view.
- Added request rate limiting. No outbound messages are sent and no new API key is required for the rules-based fallback.

## Important accuracy boundary
This phase does **not** crawl or scan websites, run SEO checks, inspect social profiles, estimate traffic, or verify patient volumes. It uses only fields already saved in the CRM and explicitly labels potential opportunities as hypotheses to validate with the business. It does not guarantee leads, conversions or revenue.

## Files changed
- `server/index.js`
- `src/lib/api.ts`
- `src/SalesIntelligence.tsx`
- `src/App.css`

## Deployment
1. Back up the current project and persistent `server/data` / Supabase record before deploying.
2. Merge the changed files into the existing Phase 3 project; do not replace `.env`, secrets, or persistent data.
3. Deploy the Node backend and frontend together using the existing Render setup.
4. Sign in, open Founder Sales Intelligence, analyse the pipeline, then choose **Build acquisition audit** on an open prospect.
5. Review every fact and hypothesis before using it in a customer conversation.

## Verification status
Backend syntax checks are run on the delivered source. A full frontend production build and automated test suite must be run in the deployment environment after dependencies are installed; do not treat this archive as production-certified until those checks pass.
