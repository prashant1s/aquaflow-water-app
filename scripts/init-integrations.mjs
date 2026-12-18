import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { constants, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const frontendTarget = path.join(projectRoot, ".env.local");
const automationDir = path.join(projectRoot, "automation");
const automationTarget = path.join(automationDir, ".env");

await mkdir(automationDir, { recursive: true });

if (!existsSync(frontendTarget)) {
  await copyFile(path.join(projectRoot, ".env.example"), frontendTarget, constants.COPYFILE_EXCL);
  console.log("Created .env.local");
} else {
  console.log("Kept existing .env.local");
}

if (!existsSync(automationTarget)) {
  const template = await readFile(path.join(automationDir, ".env.example"), "utf8");
  const encryptionKey = randomBytes(32).toString("hex");
  await writeFile(
    automationTarget,
    template.replace("GENERATED_BY_AUTOMATION_INIT", encryptionKey),
    { encoding: "utf8", flag: "wx" },
  );
  console.log("Created automation/.env with a private encryption key");
} else {
  console.log("Kept existing automation/.env");
}

console.log("Next: fill the blank values, then run `npm run automation:check`.");
