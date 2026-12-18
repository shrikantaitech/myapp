# ShrikantAI Autonomous Voice Agent — deployment notes

This is a changed/new-files patch for the uploaded `demo.zip` baseline. It intentionally does not replace the existing Growth OS data model, login/JWT middleware, Sarvam integration, Twilio integration, or LLM provider chain.

## What this patch adds

- A protected autonomous conversation workspace under `/api/voice/autonomous/*`.
- Sarvam speech-to-text and text-to-speech for the autonomous in-app conversation; existing live voice and Twilio calling routes remain present.
- Conversation sessions, messages, stage, lead details, meeting status, action status, and Google OAuth token storage.
- Google OAuth with one-time state, server-side AES-256-GCM encrypted refresh/access token storage, Calendar FreeBusy check, Calendar event creation, and Gmail confirmation.
- Explicit customer confirmation before Calendar event creation; idempotency key prevents duplicate meeting creation on repeat confirmation.
- Durable queued confirmation-email retries, meeting reminders, and post-meeting follow-up emails.
- A new AI Employee tab in `VoiceAgent.tsx` with voice and text input, saved sessions, Google connection state, and meeting/email status.

## 1. Apply source patch

Copy the contents of `server/` and `src/` from this patch into the matching folders in the existing project. Keep the rest of the uploaded project unchanged. Do not copy any `.env` file from the archive or patch.

`server/index.js` already mounts `registerVoice(app)` after the existing `/api` JWT middleware. This patch registers the autonomous routes inside the existing `registerVoice()` function, so no `index.js` rewrite is required.

## 2. Supabase

1. Open Supabase Dashboard → SQL Editor.
2. Run `server/VOICE_AUTONOMOUS_SETUP.sql` once.
3. Confirm the tables `voice_sessions`, `voice_messages`, `voice_actions`, `voice_google_tokens`, and `voice_jobs` exist.
4. Keep `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` configured on the Render backend only.

The autonomous tables are separate from `growth_os`; no existing `growth_os.data` record is rewritten by this patch. The local JSON fallback is for development only. For production durability, configure the Supabase tables and service-role credentials before using this feature.

## 3. Google Cloud OAuth

In Google Cloud Console:

1. Select/create the project used by this backend.
2. Enable **Google Calendar API** and **Gmail API**.
3. Configure the OAuth consent screen and add the intended operator Google account as a test user while the app is in Testing mode.
4. Create an OAuth Client ID of type **Web application**.
5. Add this exact Authorized redirect URI: `https://YOUR-RENDER-SERVICE.onrender.com/voice/google/callback`.
6. Add the required scopes: `openid`, `email`, `https://www.googleapis.com/auth/calendar.events`, `https://www.googleapis.com/auth/calendar.readonly`, `https://www.googleapis.com/auth/gmail.send`.

Configure these Render environment variables:

```env
GOOGLE_CLIENT_ID=your_web_client_id
GOOGLE_CLIENT_SECRET=your_web_client_secret
GOOGLE_REDIRECT_URI=https://YOUR-RENDER-SERVICE.onrender.com/voice/google/callback
GOOGLE_TOKEN_ENCRYPTION_KEY=BASE64_32_BYTE_KEY
APP_URL=https://YOUR-FRONTEND-URL
PUBLIC_BASE_URL=https://YOUR-RENDER-SERVICE.onrender.com
```

Generate the encryption key locally with:

```bash
openssl rand -base64 32
```

`GOOGLE_REDIRECT_URI` must match Google Cloud exactly. Never put Google credentials or the encryption key in React, Vite variables, GitHub Pages, or the Capacitor APK. If Gmail scopes remain in OAuth Testing mode, Google may expire refresh tokens after the testing period; move the OAuth app to the appropriate production/verification state before relying on it long-term.

## 4. Existing voice settings

Keep the existing backend environment variables:

- `SARVAM_API_KEY`
- `SARVAM_TTS_MODEL`
- `GROQ_API_KEY` and/or `GEMINI_API_KEY` and/or `OPENAI_API_KEY`
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`
- `PUBLIC_BASE_URL`
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`

The existing app already reads the JWT from `sessionStorage` and sends it as a Bearer token. Autonomous `/api` routes use the same middleware and the same JWT subject as `owner_id`.

## 5. Deploy and verify

1. Deploy the backend patch to the existing Render service.
2. Deploy the frontend `src/VoiceAgent.tsx` and `src/VoiceAgent.css` with the existing frontend build process.
3. Sign in to ShrikantAI and open Voice AI → **AI Employee**.
4. Connect Google. Verify the connected Google account appears in the panel.
5. Start a new conversation and ask for a demo meeting. Provide the name, email, future date, and India-local time when prompted.
6. Confirm the proposed booking. Verify the event in Google Calendar and the email in Gmail.
7. Try a busy calendar time; the agent must ask for another time and must not claim it booked.
8. Repeat the confirmation request; it must not create a duplicate event.
9. Inspect Supabase rows in all five `voice_*` tables and verify messages, action status, email status, and scheduled jobs.

## Important behavior and current scope

- Calendar booking is not attempted until the customer confirms the proposed details.
- A meeting is reported booked only after Google Calendar returns a created event ID.
- Email is reported sent only after Gmail returns a message ID. Failed confirmation emails are queued for retry; reminder and follow-up messages are queued too.
- The current autonomous workflow is wired into the in-app AI Employee voice/text conversation. The existing Twilio outbound-call route and its current call script are preserved, but Twilio calls have not yet been refactored to share the autonomous session/action engine. Do not describe outbound Twilio calls as booking meetings automatically until that separate call-flow integration is implemented and tested.
- The worker is an in-process minute scheduler. Render Free services can sleep while idle, so queued reminder/retry delivery may be delayed until the service wakes. For reliable timed delivery, use an always-on worker/cron or external scheduler in a later deployment phase.
- If a process stops after an action enters `creating`, the idempotency lock intentionally prevents an automatic duplicate. Inspect the `voice_actions` row and reconcile the Calendar event before manually resetting it.
- This patch has passed Node syntax checks and TSX transpilation parsing. Live Google OAuth, Google API, Supabase, Twilio, Sarvam, and end-to-end tests require your actual Render/Supabase/Google credentials and have not been executed in this environment.
