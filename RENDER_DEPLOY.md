# ShrikantAI – Render deployment package

This package preserves the existing React frontend, Node.js API, and Python/FFmpeg video engine.
It removes local secrets, Git history, `node_modules`, Android build output, and generated bundles.

## Deploy

1. Push the contents of this folder to a new private GitHub repository.
2. In Render, choose **New → Blueprint** and connect that repository.
3. Render reads `render.yaml` and creates:
   - `shrikantai-web` – React/Vite static site
   - `shrikantai-api` – Node.js API
   - `shrikantai-video-engine` – Python/FFmpeg Docker web service
4. During Blueprint setup, provide:
   - `ADMIN_USER`: your chosen admin login name
   - `ADMIN_HASH`: bcrypt hash of your chosen admin password
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: optional but recommended for durable app data.
5. After deployment, open the API service logs and confirm `/health` is healthy.
6. Open the video engine URL + `/health` and confirm `ffmpeg_available` is true.
7. Open the frontend URL and test login and a short video render.

## Generate ADMIN_HASH on your computer

From the `server` folder, run:

```bash
npm ci
node --input-type=module -e "import bcrypt from 'bcryptjs'; console.log(await bcrypt.hash('YOUR_STRONG_PASSWORD', 12))"
```

Paste the resulting hash into Render's `ADMIN_HASH` environment variable. Set `ADMIN_USER` to your login name.
Do not put the plain password or hash in Git.

## Important free-plan limitations

- Render Free web services sleep after inactivity and have limited CPU/RAM.
- Free services have ephemeral filesystems. Generated MP4 files and local JSON data can disappear on restart/redeploy.
- The current engine is a Pillow/NumPy/FFmpeg animated-video renderer. It is **not** a photorealistic AI human/UGC video model.
- This deployment does not call a hosted third-party video-generation API. The existing Edge TTS package uses Microsoft's online Edge speech endpoint; it is not a self-hosted voice model.
- Genuine AI UGC generation (photorealistic people, facial motion and lip-sync) cannot realistically run on Render Free. It needs a separate GPU machine you control or a suitable GPU host.
- Supabase credentials are optional for boot, but without durable storage the Node app's local JSON data is temporary. Configure Supabase and create the table using `server/SUPABASE_SETUP.sql` if you need persistent business data.

## Security

- The uploaded `server/.env` and `server/audit.log` were deliberately excluded.
- Keep all API keys and passwords in Render environment variables, never in Git.
