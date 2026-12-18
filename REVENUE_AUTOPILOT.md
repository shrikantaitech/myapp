# Revenue Autopilot (organic Reel -> offer -> payment -> daily report)

## Flow
Reel (keyword CTA, e.g. "Comment GROW") -> Instagram webhook -> private reply with the offer's tracked link
-> `/go/<slug>?r=<reelId>` (click counted) -> `/buy/<slug>` -> Razorpay payment link -> verified webhook
-> ledger marked paid, sale credited to the Reel, buyer saved as a won lead, delivery link emailed
-> daily report (in app + optional email).

## What was added
- `server/revenue.js`: offers CRUD, tracked links, Razorpay checkout + signed webhook (idempotent), Instagram
  webhook wiring, daily report scheduler. `server/igagent.js` now accepts several keywords and a per-offer reply.
- `src/RevenueOS.tsx`: "Revenue Autopilot" screen (today, next actions, offers, setup checklist).
- Fixed: `igagent.js` existed but `/webhooks/instagram` was never registered, so comment/DM auto-reply did nothing.
- `social.js` now stores `publishedAt` when a Reel goes live.

## Env (Render, server only)
RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, IG_APP_SECRET, IG_VERIFY_TOKEN, PUBLIC_URL,
optional OWNER_EMAIL + RESEND_API_KEY (+ RESEND_FROM), REPORT_HOUR_IST (default 21).

## Setup
1. Razorpay Dashboard -> Webhooks: URL `https://YOUR-API/webhooks/razorpay`, events `payment_link.paid`,
   `payment_link.expired`, `payment_link.cancelled`; paste the secret into RAZORPAY_WEBHOOK_SECRET.
2. Meta app -> Instagram webhooks: callback `https://YOUR-API/webhooks/instagram`, verify token = IG_VERIFY_TOKEN,
   subscribe to `comments` and `messages`. Live users need Meta App Review.
3. In the app: Revenue Autopilot -> add one offer -> put its keyword in the Reel CTA.
4. Render free sleeps. Ping `/health` every 5 minutes (e.g. UptimeRobot) or use an always-on plan, otherwise
   webhooks and the daily report can be late.

## Limits (honest)
- No app can guarantee daily income. Revenue needs reach, and organic reach usually takes weeks.
- Razorpay needs an activated (KYC complete) account for live payments.
- Comment replies follow Meta's messaging rules (one private reply per comment, within 7 days).
- Not wired yet: `server/monthplan.js` (30-day plan) has no route; auto-render/auto-schedule of a daily Reel still
  needs your approval in Reel Studio.

## Tests
`npm test` (9 new tests in `server/test/revenue-os.test.js`). `api-integration.test.js` waits for an FFmpeg render
and also fails on the original upload in a slow sandbox; it is unrelated to this change.
