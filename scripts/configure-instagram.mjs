import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(projectRoot, "automation", ".env");
const content = await readFile(envPath, "utf8");
const values = Object.fromEntries(
  content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index), line.slice(index + 1)];
    }),
);

if (!values.INSTAGRAM_ACCESS_TOKEN) {
  console.error("Add INSTAGRAM_ACCESS_TOKEN to automation/.env first.");
  process.exit(1);
}

const version = values.META_GRAPH_VERSION || "v27.0";
const response = await fetch(
  `https://graph.instagram.com/${version}/me?fields=user_id,username,account_type`,
  { headers: { Authorization: `Bearer ${values.INSTAGRAM_ACCESS_TOKEN}` } },
);
const payload = await response.json();
if (!response.ok) {
  console.error(`Instagram rejected the token: ${payload?.error?.message || response.statusText}`);
  process.exit(1);
}

const account = Array.isArray(payload.data) ? payload.data[0] : payload;
const userId = account?.user_id || account?.id;
if (!userId) {
  console.error("The token worked, but Instagram returned no professional account user ID.");
  process.exit(1);
}

const updated = content.match(/^INSTAGRAM_USER_ID=/m)
  ? content.replace(/^INSTAGRAM_USER_ID=.*$/m, `INSTAGRAM_USER_ID=${userId}`)
  : `${content.trimEnd()}\nINSTAGRAM_USER_ID=${userId}\n`;
await writeFile(envPath, updated, "utf8");

console.log(`Instagram connected: @${account.username || "account"} (${account.account_type || "professional"})`);
console.log("Saved INSTAGRAM_USER_ID to automation/.env without displaying the access token.");
console.log("Restart n8n with `npm run automation:down` and `npm run automation:up`.");
