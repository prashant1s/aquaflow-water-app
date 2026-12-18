// Run inside the n8n container. Keep private credential references out of the template.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const workflow = JSON.parse(readFileSync("/files/n8n-aquaflow-instagram.json", "utf8"));
const cli = (...args) => execFileSync("n8n", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const exists = cli("list:workflow").split(/\r?\n/).some(line => line.startsWith(workflow.id + "|"));
if (exists) {
  const backups = "/home/node/.n8n/aquaflow-backups";
  mkdirSync(backups, { recursive: true, mode: 0o700 });
  const backup = join(backups, workflow.id + "-" + Date.now() + ".json");
  cli("export:workflow", "--id=" + workflow.id, "--output=" + backup);
  const [current] = JSON.parse(readFileSync(backup, "utf8"));
  if (current.active || current.activeVersionId || current.name !== workflow.name) {
    throw new Error("The target workflow is published or has a different name. Review it before replacing it.");
  }
  const reader = current.nodes.find(node => node.name === "Read product queue")
    ?? current.nodes.find(node => node.type === "n8n-nodes-base.googleSheets" && !node.parameters.operation);
  if (!reader) throw new Error("Cannot identify the existing Sheets reader. No workflow was changed.");
  for (const node of workflow.nodes) {
    if (node.type !== "n8n-nodes-base.googleSheets") continue;
    const previous = current.nodes.find(n => n.id === node.id);
    node.credentials = previous?.credentials ?? reader.credentials;
    node.parameters.documentId = reader.parameters.documentId;
    node.parameters.sheetName = reader.parameters.sheetName;
  }
  console.log("Saved previous draft in the n8n volume at", backup);
}

const work = mkdtempSync(join(tmpdir(), "aquaflow-import-"));
try {
  const file = join(work, "workflow.json");
  workflow.versionId = randomUUID();
  writeFileSync(file, JSON.stringify(workflow), { mode: 0o600 });
  console.log(cli("import:workflow", "--input=" + file).trim());
} finally {
  rmSync(work, { recursive: true, force: true });
}
