# ShrikantAI Growth OS — Free Autopilot v3

## Zero-paid-API design
- Removed Gemini SDK initialization and the mandatory `GEMINI_API_KEY` environment variable.
- Opportunity discovery uses OpenStreetMap Nominatim for location lookup and Overpass for nearby public business listings.
- The CRM stores business name, OSM category, any publicly tagged website/email/phone, location and an OpenStreetMap source link. Missing fields remain blank; the app does not invent contact details or buying intent.
- Proposal drafts use an editable local template. Daily plans and the legacy text utility use local deterministic rules. They are not represented as generative AI.
- Existing login, CRM, proposals, follow-ups, Supabase persistence and Autopilot run history are retained. No new SQL table is required.

## Deploy
1. Replace the repository source with this v3 project.
2. Keep existing Render secrets `JWT_SECRET`, `ADMIN_USER`, `ADMIN_HASH`, and existing Supabase variables. `GEMINI_API_KEY` is no longer required; you may remove it from Render after deploying.
3. Do not enable Google billing.
4. Deploy and sign in. Test **Find businesses** in one city first, then run Autopilot.

## Important limitations
- OpenStreetMap is community-maintained map data, not a commercial lead database. Some businesses, websites, emails or phone numbers will be missing or outdated. It does not show verified demand, decision-makers, budgets or intent to buy.
- Public Nominatim and Overpass services have fair-use policies, rate limits and occasional outages. The app uses request throttling and a secondary Overpass endpoint, but cannot guarantee availability.
- This free engine does not scrape search engines, directories or private data. Review and verify every lead before contacting.
- Render Free may sleep; scheduled scans are best-effort while the service is awake.
- Free hosting/database quotas and provider terms still apply. No paid AI API is used by this v3 application.

## Data attribution
OpenStreetMap contributors: https://www.openstreetmap.org/copyright
