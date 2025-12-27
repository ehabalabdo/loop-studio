<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/drive/1H8lgqE8gIuXahhjnWgIwAYAg5YJXYMJm

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Create environment variables (locally via `.env.local` and in Vercel Project Settings > Environment Variables):
   - `GEMINI_API_KEY` (server-side, required)
   - `VITE_FACEBOOK_APP_ID` (public app id for OAuth, optional if you do not need Meta login)
   - `VITE_API_BASE_URL` (optional; set to your deployed origin when running the frontend against a remote API)
3. To use the serverless API during development run `vercel dev` (or any proxy that exposes `/api/genai`), then start the frontend as usual with `npm run dev`.

## Deploy on Vercel

1. Push the repo to GitHub.
2. Create a Vercel project and import the repo.
3. Set `GEMINI_API_KEY` (required) and `VITE_FACEBOOK_APP_ID` (if needed) in Vercel Project Settings → Environment Variables.
4. Deploy. Vercel will build the Vite app and expose the secured `/api/genai` serverless route used by the frontend.
