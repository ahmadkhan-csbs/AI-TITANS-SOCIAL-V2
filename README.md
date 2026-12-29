# AI Titans Social

Draft social posts, plan a publishing schedule and explore sample analytics. The dashboard uses Firebase for authentication and a server-side endpoint for text generation.

[Open the demo](https://ai-titans-social-v2.vercel.app/)

[![AI Titans Social V2 landing page with login and signup controls](docs/preview.jpg)](https://ai-titans-social-v2.vercel.app/)

## Try the workflow

1. Sign in with email or Google and open **AI Content**.
2. Choose a platform, topic, tone and length. Edit the result and save a draft or download a text file.
3. Open **Scheduler** and choose a future date and time.

Drafts and schedules are stored in the browser and may be visible to others using the same browser profile. The scheduler does not publish to social networks. The inbox and analytics use demonstration data.

## Local development

Use Node.js and the Vercel CLI. Configure your own Firebase project in [firebase/firebase.js](firebase/firebase.js), enable the sign-in providers and authorize your development domain. For Groq generation, set `GROQ_API_KEY` in an untracked `.env.local` file.

```sh
npx vercel dev
```

Open the URL printed by the CLI. A static server can display the frontend, but it cannot run [the generation endpoint](api/generate.js). If generation fails, the editor uses a local template.

## Before deployment

Verify Firebase ID tokens on the server, set usage limits and keep provider secrets out of client-side code. Real publishing requires platform OAuth and approved API access.
