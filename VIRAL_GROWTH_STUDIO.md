# ShrikantAI Viral Growth Studio — v1

## What this build does

- Creates multilingual (Marathi / Hindi / English) AI-tools, technology and automation Reel scripts.
- Uses a local multilingual template library when no text-model key is configured; optional Groq text generation can create varied scripts.
- Reads public trend headlines/search feeds for context when reachable; trend data is optional and is not a promise of virality.
- Renders vertical 9:16 motion-graphics Reels with captions, scene pacing, voice-over and music using the self-hosted Python + FFmpeg engine.
- Saves each result as a draft. The founder reviews the video, edits the caption and individually approves/schedules it.
- Tracks available Instagram insights (reach, views, saves, shares, comments and per-Reel follows when Meta exposes that metric) for connected professional accounts and can use them to inform future content.
- Uses the `AI` DM keyword for the optional Instagram webhook auto-reply, which asks what the person wants to automate.

## What it does NOT do yet

- It does not generate photorealistic human UGC, talking-head avatars or product demonstrations. The current renderer produces motion graphics / voice-over Reels. A true UGC pipeline needs an open video model and GPU inference on hardware you control; Render Free is not suitable for that workload.
- It cannot guarantee million views, follower growth or enquiries. It creates a repeatable test-and-learn workflow; results depend on content quality, audience fit, consistency and Instagram distribution.
- It does not publish automatically without individual approval. Only a post explicitly approved and scheduled in its review card can be published through the optional official Instagram integration.

## No third-party video-generation APIs

The project no longer contains HeyGen calls or avatar endpoints. Video frames and MP4 files are rendered by `video-engine/app/main.py` with Pillow, NumPy and FFmpeg. The default Edge TTS voice uses Microsoft's online Edge speech endpoint; set `REEL_VOICE=off` for no voice, or later replace it with a local TTS model if you require every component to run offline. Optional Groq is used only for text/script generation, never for video generation. Public trend feeds and the official Instagram Graph API are separate optional integrations.

## Deploy to Render

1. Extract this ZIP and push its contents to a GitHub repository.
2. In Render, select **New → Blueprint** and connect the repository; Render reads `render.yaml`.
3. Set `ADMIN_USER` and `ADMIN_HASH` on `shrikantai-api`. Generate a bcrypt hash locally:

   ```bash
   cd server
   npm ci
   node --input-type=module -e "import bcrypt from 'bcryptjs'; console.log(await bcrypt.hash('YOUR_STRONG_PASSWORD', 12))"
   ```

4. After Render creates the static site, copy its public URL into the API service `FRONTEND_ORIGIN` environment variable and redeploy the API. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on the API service for durable database and video storage. Run `server/SUPABASE_SETUP.sql` in the Supabase SQL editor. The server creates a public `reels` storage bucket on first upload.
5. Set `GROQ_API_KEY` if you want AI-generated scripts. Without it, the built-in Marathi/Hindi/English templates still work. This key is not a video-generation API.
6. Wait for all three services to deploy. Test `/health` on the API and `/health` on the video engine, then open the static frontend URL.
7. Connect an Instagram Professional account only if you want insights and approved publishing. Configure Meta webhook fields `messages` and `comments` and set `IG_AUTO_REPLY=on` only after testing the `AI` keyword flow.

## Render Free limitations

- Free services sleep after inactivity and have limited CPU/RAM; first requests may be slow.
- Free filesystems are ephemeral. Without Supabase, posts/database files and generated MP4 links may disappear after a restart or redeploy. Configure Supabase before using it for real content.
- The free CPU video service is intentionally set to 480px wide and 24fps for short draft renders. For higher quality/faster output, move only the Python renderer to a GPU/paid compute host you control.
- This deployment is a self-hosted motion-graphics video system, not a photorealistic AI UGC generator.

## Local development

- Frontend: `npm ci && npm run dev`
- API: `cd server && npm ci && npm start`
- Video engine: `cd video-engine && pip install -r requirements.txt && uvicorn app.main:app --reload --port 8001`
- Copy `server/.env.example` to `server/.env` and set the required secrets. Keep `.env` out of Git.

## v2 quality update

- Reel scripts now explicitly distinguish native spoken Marathi and Hindi instead of literal translation. The prompt asks for short, voice-friendly sentences and separate on-screen copy.
- Marathi/Hindi output is checked for six complete scenes and a Devanagari-script threshold before rendering. Invalid model output falls back to the local reviewed-language template rather than producing a broken reel.
- Reels now include an animated editorial chapter marker (Hook, Moment, Problem, Fix, Payoff, Next Step) for clearer story progression.
- The renderer remains a locally rendered motion-graphics engine (Pillow + NumPy + FFmpeg), not a photorealistic human/UGC generator. No third-party video-generation API was added.
