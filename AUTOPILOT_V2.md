# Growth OS Autopilot v2

## What changed
- Added authenticated `GET /api/autopilot`, `PUT /api/autopilot`, and `POST /api/autopilot/run` endpoints.
- Added a persistent Autopilot configuration and the last 30 run records inside the existing `growth_os.data` JSON document. No new Supabase table or schema migration is required.
- Added daily market rotation across India and international locations, deduplication against the existing CRM, source/evidence retention, run status and error history.
- Added a React Autopilot workspace to configure schedule, markets, industries, service, markets per run and prospects per market.
- Kept manual discovery, CRM, proposals, follow-ups, login and the existing daily plan intact.
- Autopilot performs research and CRM writes only. It does not send email, WhatsApp, SMS, make calls, or automatically approve/send proposals.

## Default configuration
- Disabled until explicitly enabled in the Autopilot screen.
- Timezone: `Asia/Kolkata`.
- Time: `09:00`.
- Two markets per run; three prospects per market.
- Default rotation: Pune, Mumbai, Bengaluru, London, Dubai, Singapore.

## Deploy
1. Replace the project with this complete source, preserving your Render environment variables.
2. Commit and push the source to the connected GitHub repository.
3. Let Render deploy the new commit.
4. Sign in, open **Autopilot**, review markets/service/industry, click **Save settings**, then enable daily autopilot.
5. Click **Run now** once to verify Google Gemini Search grounding and Supabase persistence.

## Scheduling limitation
The scheduler runs in the Node process and checks every minute, with a startup catch-up check. Free Render web services can sleep when idle, so a scheduled run is best-effort and may run when the service next wakes. Guaranteed execution at a precise time requires an always-on host or an external scheduler/cron ping. This feature does not bypass hosting limits.

## AI usage and safety
Each run makes one Gemini grounded-search request per selected market. Usage may consume quota or incur charges according to the configured Google AI plan. Keep daily market count and prospects per market conservative. Research findings are potential-fit signals, not verified buying intent; manually verify contact information and evidence before outreach.

## Persistence
The existing Supabase REST integration, `public.growth_os` table, row `id=1`, service-role headers and save queue are retained. Autopilot settings and run history are stored as additional keys inside the existing `data` JSON object.
