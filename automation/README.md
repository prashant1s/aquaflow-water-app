# AquaFlow AI automation setup

This folder contains a local n8n service and an importable daily Instagram workflow. Gemini writes the caption, Pollinations Free API Classic generates a unique AI image, Buffer imports and publishes it to an Instagram professional account, and the workflow marks the product row as posted in Google Sheets.

## 1. Initialize local configuration

From the project root:

```powershell
npm run automation:init
```

This safely creates ignored files `.env.local` and `automation/.env`, including a random n8n encryption key. Never send or commit those files.

## 2. Create the required keys

### Gemini

1. Open [Google AI Studio API keys](https://aistudio.google.com/app/apikey).
2. Create a key and put it in `automation/.env` as `GEMINI_API_KEY`.
3. The workflow uses `gemini-3.5-flash-lite` for captions through the Interactions API. If AI Studio shows a different model for your project, change `GEMINI_TEXT_MODEL`.

### Pollinations image generation

The workflow uses Pollinations Free API Classic for a 768×768 AI image. It needs no account or API key. n8n reads the downloaded JPEG or PNG, measures its size in bytes and sends it to [Buffer's file upload endpoint](https://developers.buffer.com/guides/hosting-media.html). The workflow does not need a public URL for the file.

### Buffer and Instagram

1. Connect an Instagram Business or Creator account as a Buffer channel.
2. In Buffer **Settings > API**, create a personal key named `AquaFlow n8n` with `accountRead`, `postsRead`, `postsWrite`, `assetsRead`, and `assetsWrite`.
3. Choose a one-year expiry, copy the key once, and put it in `automation/.env` as `BUFFER_API_KEY`. Never commit or send the key.
4. Run `npm run automation:buffer`. The helper verifies the key, finds the connected Instagram channel, and saves `BUFFER_ORGANIZATION_ID` and `BUFFER_CHANNEL_ID` without printing the key.

### Google Sheets

1. Create a sheet named `Products`.
2. Import `automation/products.csv` so the column names match exactly.
3. Copy the ID between `/d/` and `/edit` in the sheet URL into `GOOGLE_SHEET_ID`.
4. In n8n, connect your Google Sheets OAuth credential to both Sheets nodes. OAuth stays encrypted inside n8n and is not stored in this repository.

## 3. Start and import n8n

```powershell
npm run automation:check
npm run automation:up
```

Open `http://localhost:5678`, create the local owner account, then import the workflow:

```powershell
npm run automation:import
```

For a new setup, connect the same Google Sheets credential to `Read product queue` and `Record Buffer result`. Reimporting replaces the inactive workflow from this template. It backs up the previous draft under `/home/node/.n8n/aquaflow-backups` in the n8n volume, preserves Sheets credentials and uses the reader's document and tab for both nodes.

Run `npm run automation:test-upload` to check the file upload, delivery polling and Sheets field mapping using a local test server and an isolated n8n database. This test does not access the actual sheet or publish content.

**Executing the full workflow can publish a real Instagram post.** A manual run selects one queued row with no post ID or timestamp. Keep the sheet in the same order while a run is in progress. The update uses the original row number because Sheets can return the first column as `col_1`. The existing `instagram_media_id` column stores the Buffer post ID. A sent post gets `posted` and a timestamp. After six pending delivery checks, the row gets `submitted`. Other states, such as a failed post or a draft, get `review`. Check Buffer for these rows before requeuing. If a run stops after the publishing request, check Buffer before running again, since the sheet may not have been updated.

After verifying a manual post, activate the schedule if you want it to run daily at 8:00 AM Asia/Kolkata.

Useful commands:

```powershell
npm run automation:logs
npm run automation:down
```

## Safety and cost notes

- Buffer, Gemini, and other private tokens belong only in `automation/.env` or n8n credentials, never in a `NEXT_PUBLIC_` variable.
- AI image generation can require billing or quota even where a free tier exists. Confirm the provider limits before activating the daily schedule.
- The imported workflow is inactive. A manual run can publish a real Instagram post, so use a test professional account first.
- For a hosted always-on workflow, deploy n8n to a secured server and change `N8N_WEBHOOK_URL`, `N8N_HOST`, and `N8N_PROTOCOL`; do not expose this local Docker port to the public internet.
