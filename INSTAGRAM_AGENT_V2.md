# Instagram Agent v2

## What changed
- **AUDIT auto-reply (new).** Every post says "DM AUDIT", but nothing answered. `POST /webhooks/instagram` now replies to DMs and comments containing the keyword (fixed wording, Marathi or English, no AI) and creates a CRM lead. One reply per person per day; Meta signature (`X-Hub-Signature-256`) is verified.
- **Learns from results (new).** Reach, saves, shares, likes and comments are pulled every 6 hours. The 7-day planner favours audiences that scored higher, passes the best hooks to the AI as inspiration, and avoids repeating recent hooks.
- **Safer publishing.** Transient failures retry automatically (3 attempts, 10/20 min backoff). A failure after `media_publish` is never retried, so no double posts. The 100-posts/24h API limit is checked first. Failed posts have a Retry button.
- **Token refresh.** Instagram-login tokens (`IG...`) refresh weekly and the new token is stored; a changed `IG_ACCESS_TOKEN` env value always wins.
- **Validation.** Caption max 2,200 characters and 30 hashtags are checked on approve. Hashtags are capped at 5 (Instagram now favours a few focused tags).
- **Housekeeping.** Old drafts/failed posts (60 days) and old published posts (180 days) are pruned so the Supabase JSON document stays small. Drafts can be deleted.
- **Redesigned page.** A "next 7 days" strip at the top shows what is scheduled each day (tap a slot to open it). Three tabs: **Create** (three reel modes with a live phone preview and idea suggestions), **Queue** (filters, phone-frame cards, inline editor, Retry and Delete) and **Results** (bar charts by audience and format, best hooks). Reach, saves and shares show on live posts, and the header shows quota, token and auto-reply status. Styles are in `src/Social.css`, scoped to the page so the rest of the app is unchanged.

## Setup for auto-reply
1. In your Meta app add the Instagram product, subscribe to `messages` and `comments`.
2. Callback URL: `https://YOUR-API/webhooks/instagram`; verify token = `IG_VERIFY_TOKEN`.
3. Set `IG_APP_SECRET` and `IG_VERIFY_TOKEN` on Render. Set `IG_AUTO_REPLY=off` to pause.
4. Needs `instagram_business_manage_messages` and `instagram_business_manage_comments`. Live (non-test) users require Meta App Review.

## Not changed / still manual
Planned "image" drafts and shooting-script drafts still need a media link or upload before approval.
