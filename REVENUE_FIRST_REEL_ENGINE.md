# ShrikantAI Revenue-First Reel Engine

This upgrade preserves the existing React app, authenticated Node.js/Express backend, Instagram draft/approval/scheduling flow, and Node FFmpeg renderer. It upgrades the Reel workflow to optimize for qualified enquiries and recorded revenue.

## What changed

- A Revenue-First Reel form lets the founder choose an industry, buyer, offer, language, creative style and voice gender.
- AI creates one focused 25–35 second concept: strong hook, specific buyer pain, practical solution, demo direction, clear `DM GROWTH` CTA, caption and qualification questions.
- The script is saved as an Instagram draft in the existing social store.
- Sarvam Bulbul V4 Flash generates the voice-over on the Node backend. API credentials remain server-side.
- FFmpeg renders a 1080×1920 MP4 with voice audio, optional low-volume background music, captions and branded overlays.
- Noto Sans Devanagari fonts are bundled so Marathi/Hindi subtitles are not stripped to ASCII or rendered as blank squares.
- Manual Reel attribution records profile visits, DMs, qualified enquiries, demos, clients won and collected revenue.

## Required Render environment

Set these on the existing **Node.js service**:

```env
SARVAM_API_KEY=your_sarvam_api_key
SARVAM_TTS_MODEL=bulbul:v4-flash
PUBLIC_URL=https://myapp-ufla.onrender.com
SARVAM_MR_MALE_SPEAKER=soham_mr_narration
SARVAM_MR_FEMALE_SPEAKER=neha_mr_narration
SARVAM_HI_MALE_SPEAKER=shubh_hi_customer
SARVAM_HI_FEMALE_SPEAKER=ritu_hi_sales
SARVAM_EN_MALE_SPEAKER=sunny_en_social
SARVAM_EN_FEMALE_SPEAKER=simran_en_sales
```

The voice defaults use dedicated Bulbul v4 Flash personas for Marathi, Hindi and English. You can override them with the environment variables above after auditioning the voice samples.

Optional background music file (must be royalty-free/licensed and present on the Node service):

```env
REEL_MUSIC_PATH=/var/data/reel-music-bed.mp3
```

Do not put API keys in frontend `.env`, source code, Git or the Android app. Configure them only in the Render service environment and redeploy.

## How to use

1. Open Instagram Agent / Revenue-First Reel Engine.
2. Select the target industry, buyer, one primary offer, language, style and voice.
3. Generate a Reel. Review the hook, script, caption and qualification prompts.
4. Preview the MP4. If the video does not load, verify `SARVAM_API_KEY`, the speaker ID, `PUBLIC_URL` and Render logs.
5. Edit the caption and schedule only after human approval.
6. When a real DM, qualified enquiry, demo or paid client comes in, open that Reel's **Track enquiry / sale** section and record the event. Enter the actual collected amount for a won client.

## Attribution limitation

The current dashboard records conversion events manually against a Reel. It does not claim to automatically read Instagram DMs, profile visits, reach or insights. Fully automatic attribution requires a configured Meta webhook/Instagram Graph API app with the necessary permissions and verified callback URL.

## Safety and truthfulness

The AI prompt forbids fabricated testimonials, customer names, statistics, revenue claims and guaranteed outcomes. Creative readiness is a heuristic checklist score, not a prediction. Every Reel remains a draft until the founder approves it.

## Existing services preserved

- Existing Node.js/Express API and authentication.
- Existing JSON/Supabase persistence model and social post store.
- Existing Instagram publish scheduler and Meta Graph API integration.
- Existing FFmpeg-based Reel renderer; it is enhanced, not replaced.
- Existing HeyGen avatar workflow remains optional and unchanged.
