import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function readEnv(relativePath) {
  try {
    const content = await readFile(path.join(projectRoot, relativePath), "utf8");
    return Object.fromEntries(
      content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#") && line.includes("="))
        .map((line) => {
          const index = line.indexOf("=");
          return [line.slice(0, index), line.slice(index + 1).trim()];
        }),
    );
  } catch {
    return null;
  }
}

const frontend = await readEnv(".env.local");
const automation = await readEnv("automation/.env");

const groups = [
  {
    name: "Firebase Web",
    source: frontend,
    keys: [
      "NEXT_PUBLIC_FIREBASE_API_KEY",
      "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
      "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
      "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
      "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
      "NEXT_PUBLIC_FIREBASE_APP_ID",
    ],
  },
  {
    name: "Razorpay test checkout",
    source: frontend,
    keys: ["NEXT_PUBLIC_RAZORPAY_KEY_ID"],
    invalid: (value) => !value || value === "rzp_test_replace_me",
  },
  {
    name: "Gemini caption",
    source: automation,
    keys: ["GEMINI_API_KEY"],
  },
  {
    name: "Buffer Instagram publishing",
    source: automation,
    keys: ["BUFFER_API_KEY", "BUFFER_ORGANIZATION_ID", "BUFFER_CHANNEL_ID"],
  },
  {
    name: "Google Sheet selection",
    source: automation,
    keys: ["GOOGLE_SHEET_ID"],
  },
];

let ready = 0;
for (const group of groups) {
  const missing = !group.source
    ? group.keys
    : group.keys.filter((key) => {
        const value = group.source[key];
        return group.invalid ? group.invalid(value) : !value;
      });
  if (missing.length === 0) {
    ready += 1;
    console.log(`[ready]   ${group.name}`);
  } else {
    console.log(`[missing] ${group.name}: ${missing.join(", ")}`);
  }
}

const googleServicesReady = existsSync(path.join(projectRoot, "android", "app", "google-services.json"));
if (googleServicesReady) {
  ready += 1;
  console.log("[ready]   Firebase Android google-services.json");
} else {
  console.log("[missing] Firebase Android: android/app/google-services.json");
}

console.log(`\n${ready}/${groups.length + 1} integration groups configured.`);
if (!frontend || !automation) {
  console.log("Run `npm run automation:init` first.");
}
console.log("Google Sheets OAuth and Firebase Functions secrets are checked manually in their consoles.");
