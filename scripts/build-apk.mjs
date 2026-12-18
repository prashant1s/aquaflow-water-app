import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const env = { ...process.env };
if (process.platform === "win32" && env.LOCALAPPDATA) {
  const tools = join(env.LOCALAPPDATA, "AquaFlowTools");
  const portable = existsSync(tools) && readdirSync(tools).find(name =>
    name.startsWith("jdk-21") && existsSync(join(tools, name, "bin", "javac.exe")));
  if (portable && !env.JAVA_HOME) env.JAVA_HOME = join(tools, portable);
}
const windows = process.platform === "win32";
const result = spawnSync(windows ? ".\\gradlew.bat" : "./gradlew", ["assembleDebug"], {
  cwd: resolve("android"), shell: windows, env, stdio: "inherit",
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);
await import("./copy-apk.mjs");
