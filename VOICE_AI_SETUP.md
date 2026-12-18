# ShrikantAI Voice AI Calling — deployment notes

This is an incremental feature for the existing React + Capacitor Android app and Express API. It does not replace existing modules or add npm dependencies.

## Included behaviour

- **In-app Android voice agent:** microphone capture in the Android WebView, Sarvam Saaras v4 speech-to-text, the project's existing `askJson` AI provider chain for responses, and Sarvam Bulbul v4 Flash text-to-speech.
- **Outbound PSTN calls:** Twilio Programmable Voice starts the call, collects customer speech and returns short AI responses using Twilio's `<Gather>` / `<Say>` flow. Call status and a text transcript are stored in `DATA_DIR/voice-calls.json`.
- **Security:** the Sarvam key stays on Render. `/api/voice/*` routes use the existing JWT middleware. Twilio callbacks use a per-call random callback token. Audio recordings are not saved; transcripts are.

## Existing Render variables to reuse

Keep the existing `SARVAM_API_KEY` and `SARVAM_TTS_MODEL` values. Do not add the Sarvam key to Vite variables, Android resources, or the APK.

The in-app AI response uses the project's existing configured AI provider (`GEMINI_API_KEY`, `GROQ_API_KEY`, or `OPENAI_API_KEY`) through `server/llm.js`.

## Additional Render variables for outbound phone calls

Add these only if you want actual cellular/PSTN outbound calling:

```env
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=your_twilio_auth_token
TWILIO_FROM_NUMBER=+1xxxxxxxxxx
PUBLIC_BASE_URL=https://your-render-service.onrender.com
```

`TWILIO_FROM_NUMBER` must be a Twilio number enabled for outbound voice in the destination country. The Render service must be publicly reachable over HTTPS. Use the exact deployed service origin for `PUBLIC_BASE_URL`, with no trailing slash. No Twilio SDK is required; the server calls Twilio's REST API directly.

If these four values are absent, the in-app agent remains available (provided Sarvam and an AI provider are configured), while the outbound tab shows setup-required state and disables call launch.

## Deploy and Android build

1. Apply only the six source files in this patch to the matching paths.
2. Deploy the existing Node service to Render. No database migration is required; call history is stored separately at `DATA_DIR/voice-calls.json`.
3. Open **Voice AI Calling → Live Voice Agent** in the Android app and allow microphone access. Android WebView microphone support requires a current WebView and a secure context (`androidScheme: https` is already configured in this project).
4. For PSTN calls, add the Twilio variables, redeploy, then verify the caller ID and applicable destination-country permissions with Twilio.
5. Rebuild the Android app using the existing Capacitor build process after the frontend changes are deployed.

## Important production checks

- Test with a number you own before contacting customers.
- Obtain and retain the recipient's permission before placing an outbound call. Honour opt-outs and applicable DND/telemarketing, privacy and telecom requirements.
- The app requires an existing AI text provider for dynamic responses. If no provider is configured, the server returns a safe generic fallback response.
- Sarvam REST speech-to-text accepts short audio clips up to 30 seconds. The UI caps each microphone turn at 25 seconds.
- Outbound PSTN speech in this incremental implementation uses Twilio's speech recognition and `<Say>` voice. Sarvam Saaras/Bulbul are used for the in-app voice experience. A fully Sarvam-powered PSTN media stream requires a separate low-latency media-stream bridge and telephony configuration.
