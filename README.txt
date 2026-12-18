ShrikantAI AI Employee Theme Fix

This patch is based on the autonomous AI Employee VoiceAgent.css from the current
voice_patch_bundle. It fixes the light controls inside the dark Growth OS workspace:
- AI Employee message input
- New conversation button
- Language dropdown
- Recent conversation rows and status pill

Apply:
1. In the deployed React project, replace src/VoiceAgent.css with this file.
2. Rebuild the frontend (npm run build) and deploy the frontend service.
3. Hard refresh the app (Ctrl+Shift+R) or clear the installed app's web cache.

No TSX, backend, database, auth, or provider logic is changed.
