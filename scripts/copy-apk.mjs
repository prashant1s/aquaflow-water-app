import { copyFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";

const source = path.join(
  process.cwd(),
  "android",
  "app",
  "build",
  "outputs",
  "apk",
  "debug",
  "app-debug.apk",
);
const releaseDirectory = path.join(process.cwd(), "release");
const destination = path.join(releaseDirectory, "AquaFlow-debug.apk");

await mkdir(releaseDirectory, { recursive: true });
await copyFile(source, destination);

const details = await stat(destination);
console.log(`APK ready: ${destination} (${(details.size / 1024 / 1024).toFixed(2)} MB)`);
