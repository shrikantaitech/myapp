# Phase 3 – Founder Sales Intelligence Agent

## What changed

- Added authenticated `POST /api/sales/pitch` endpoint.
- Endpoint accepts a CRM `leadId`, verifies that the lead exists and is still open, and returns a lead-specific outreach draft.
- Uses the existing server-side AI provider chain (`askJson`) when configured; otherwise returns a deterministic template. No new paid API or environment variable is required.
- AI instructions explicitly prohibit invented clinic facts, patient volumes, existing systems, buying intent, guarantees, medical claims, pressure and false urgency.
- Added WhatsApp draft, email subject/body, first-call opener, objection handling and suggested follow-up.
- Added per-endpoint rate limiting (30 requests per 10 minutes), input bounds and response field bounds.
- Added UI actions in Sales Intelligence to generate and copy drafts.
- No message is sent, no lead status is changed, and no external contact is initiated by this feature.

## API

`POST /api/sales/pitch`

Authenticated JSON body:

```json
{ "leadId": "<existing CRM lead id>" }
```

Returns `mode: "ai-assisted"` when an existing configured AI provider succeeds, or `mode: "template"` when no provider is configured or the provider chain cannot return valid JSON.

## Validation performed

- `node --check server/index.js` passed.
- `node --check server/llm.js` passed.
- Full frontend build could not be run: dependencies were not present and `npm ci` timed out. Global TypeScript also reports missing `vite/client` and `node` type packages.
- Backend test suite could not be run: server dependencies were not installed (`express-rate-limit` missing). This is an environment/dependency limitation, not a passing test result.

## Deployment

No new environment variables. Deploy the updated source to the existing Render service. Ensure the existing AI provider key is configured if AI-assisted copy is wanted; otherwise the template fallback works. After deployment, sign in, open Sales AI, run pipeline analysis, then select **Create personalized pitch** on an open prospect.
