# AI Titans Social

Write a caption, choose a platform and plan a time to post. See the next seven days on your dashboard and take the schedule with you as a calendar file.

**[Try the guest workspace](https://ai-titans-social-v2.vercel.app/dashboard.html?demo=1)** · [Home](https://ai-titans-social-v2.vercel.app/) · [Sign in](https://ai-titans-social-v2.vercel.app/login.html)

[![AI Titans Social home page with a five-platform calendar preview](docs/preview.jpg)](https://ai-titans-social-v2.vercel.app/)

## Try it in a minute

1. Open **AI Content** and enter a topic. Guests use a local template. Verified users can generate text with Groq when the server is configured.
2. Edit the caption. Select **Schedule** to save your current draft and bring it into the planner.
3. Pick a future date and time in your device’s time zone. Add the plan and check **Dashboard**.
4. Use **Scheduler** to find, edit, remove or reschedule posts. **Download visible plans** exports the filtered results as private 15-minute calendar events. The file contains your captions. Import it into a trusted calendar and configure reminders there.

You publish posts manually. The inbox is a practice area with scripted replies and local file-name previews. Reloading resets the conversation. Analytics updates the draft count, upcoming platform mix and past plan totals as local records change. A separate demo report uses sample data and supports filtered CSV and print/PDF reports. There is no billing or social network connection.

## Plan, review and measure a campaign

- **Scheduler → Plan a week** generates seven editable suggestions. Deselect any days you want to skip. Drag a card onto a new day to keep its time, or activate the card to choose a date and time with a keyboard or touchscreen.
- **AI Content** can suggest hashtags for a topic. Select individual tags to add them to the caption. Like the weekly planner, this uses Groq for verified accounts and labels local suggestions when in guest mode or generation fails.
- **AI Content → Team review** shares a fixed caption with up to five verified email addresses. Send the code privately yourself. Reviewers enter it under **Open / Refresh** and can leave a note, approve or request changes. Refresh to read new notes. The owner can delete the review early. Access ends after seven days. A later edit in the editor requires a new review.
- **Media editor** crops and adjusts images and video, adds text, and exports PNG or up to 60 seconds of WebM. For video use desktop Chrome and keep the tab visible during recording. Download the result separately. Files stay on your device.
- **Analytics** compares manually logged performance for your account and competitors on one platform. The recommendation compares hours with at least two of your posts each. It needs at least two eligible hours and a unique highest ratio of total interactions to impressions. Use comparable observation periods. These results stay on this browser. Export a CSV or select Save as PDF in the print dialog.
- Use the header controls to change theme or switch the main interface between English and Hindi. Save edits before switching languages as this reloads the page. The workspace guide is in English.

For preview integration testing, run `node scripts/check-review.mjs` in a Vercel preview build with private Blob storage. It checks invite access, feedback and deletion with a disposable review.

## Manual cloud sync

Verified accounts can use **Settings → Cloud sync**. Check the cloud copy, upload on the first device, then check and restore on the second. Each operation replaces the chosen destination. Record limit is 750 KB. Deleting a cloud copy removes the content and leaves a fresh revision marker. Guests never call the cloud endpoint. Unfinished forms and preferences stay local.

Deploy with a private Vercel Blob store connected to the project. The server uses the injected `BLOB_READ_WRITE_TOKEN` and the verified Firebase UID. Preview and production use separate path prefixes. The editor and scheduler work locally without storage access.

## Storage and privacy

The guest workspace is shared by people using the same browser profile. Signed-in data uses a separate namespace for each Firebase user ID. Start a named draft with **New draft** or branch from a saved version with **Save as copy**. Each draft has its own history. Preview layout and truncation hints adjust to the selected network. The editor keeps a local version each time you save a changed caption or its settings. Select a saved version and choose **Open version** to recover it. Older single drafts remain readable. Character limits are estimates, especially for links and emoji.

Unfinished plans are recovered in the same tab until submitted or discarded. **Later today** and the seven day links show upcoming posts for the selected local day. Calendar export respects these filters.

Use **Exit demo** to keep or clear guest data. Close other guest tabs first because unfinished forms are tab-specific. Clearing the demo leaves signed-in data alone. Signing out leaves local data on the device. Browser storage is not encrypted account storage. Avoid sensitive content on shared devices.

The previous version used unscoped keys such as `aiTitansSocialDraft` and `aiTitansSocialScheduledPosts`. Those records remain untouched. The application cannot establish who created them, so it does not import them automatically. If you own the old records, use your browser’s local storage inspector to recover your text before clearing site data.

Account name and email come from Firebase Authentication. The local profile can store a bio and an optional HTTPS avatar URL. The browser requests that image directly from its host. Generation sends the topic and selected options to Groq through a server endpoint. It does not send the contents of your saved draft.

## Run the local demo

A static server is enough to explore the guest workspace.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [the guest dashboard](http://127.0.0.1:8000/dashboard.html?demo=1).

## Configure authentication and generation

Use Node.js 22 or newer. To deploy your own copy, use your own Firebase web app configuration in [firebase/firebase.js](firebase/firebase.js) and the same project ID in [api/generate.js](api/generate.js). Enable email/password and Google sign-in, configure verification email templates and authorize the relevant development and production domains. Signups use Firebase Auth and no longer depend on a Firestore profile write.

Set `GROQ_API_KEY` in an untracked `.env.local` or in Vercel’s server environment. Never embed the provider key in the frontend.

```sh
npm ci
npx vercel dev
```

The generation endpoint validates Firebase ID tokens against Google’s signing keys and requires verified email. The 10 requests per minute limit is per user per running server instance. Configure shared rate limits and provider spending caps before scaling. If generation fails, existing editor text is preserved. An empty editor gets a labelled local template.

## Regression checks

```sh
npm ci
npm test
python -m pip install playwright
python -m playwright install chromium
python -B -m unittest discover -s tests -v
```

Set `CHROMIUM_PATH` to use an existing Chromium executable. Browser tests stub Firebase and the generation request. They exercise account isolation, sign-in and registration failures, drafts, schedule conflicts, daylight saving time, downloads, preferences, the sample inbox and responsive navigation. No real user, email or paid generation is required.
