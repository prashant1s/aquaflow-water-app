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
      return [line.slice(0, index), line.slice(index + 1).trim()];
    }),
);

if (!values.BUFFER_API_KEY) {
  console.error("Add BUFFER_API_KEY to automation/.env first. Never paste it into chat.");
  process.exit(1);
}

async function bufferQuery(query) {
  const response = await fetch("https://api.buffer.com", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${values.BUFFER_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query }),
  });
  const payload = await response.json();
  if (!response.ok || payload.errors?.length) {
    const message = payload.errors?.map((error) => error.message).join("; ") || response.statusText;
    throw new Error(`Buffer rejected the request: ${message}`);
  }
  return payload.data;
}

const account = await bufferQuery("query GetOrganizations { account { organizations { id name } } }");
const organizations = account?.account?.organizations || [];
if (!organizations.length) throw new Error("Buffer returned no organization for this API key.");

const preferredOrganization = organizations.find((organization) =>
  organization.name?.toLowerCase().includes("organization"),
) || organizations[0];

const channelData = await bufferQuery(
  `query GetChannels { channels(input: { organizationId: ${JSON.stringify(preferredOrganization.id)} }) { id name service } }`,
);
const instagramChannels = (channelData.channels || []).filter((channel) =>
  String(channel.service).toLowerCase().includes("instagram"),
);
if (!instagramChannels.length) {
  throw new Error(`No Instagram channel found in Buffer organization "${preferredOrganization.name}".`);
}
if (instagramChannels.length > 1) {
  console.error("More than one Instagram channel was found. Set BUFFER_CHANNEL_ID manually:");
  for (const channel of instagramChannels) console.error(`- ${channel.name}: ${channel.id}`);
  process.exit(1);
}

const instagram = instagramChannels[0];
const updates = {
  BUFFER_ORGANIZATION_ID: preferredOrganization.id,
  BUFFER_CHANNEL_ID: instagram.id,
};

let updated = content;
for (const [key, value] of Object.entries(updates)) {
  updated = new RegExp(`^${key}=.*$`, "m").test(updated)
    ? updated.replace(new RegExp(`^${key}=.*$`, "m"), `${key}=${value}`)
    : `${updated.trimEnd()}\n${key}=${value}\n`;
}
await writeFile(envPath, updated, "utf8");

console.log(`Buffer connected: ${instagram.name} (${instagram.service})`);
console.log("Saved Buffer organization and Instagram channel IDs without displaying the API key.");
console.log("Restart n8n with `npm run automation:down` and `npm run automation:up`.");
