// Run in an isolated n8n database. The local test mocks the Buffer API.
// --upload allows one real asset upload, with no publishing or Sheets nodes.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const source = JSON.parse(await readFile("/files/n8n-aquaflow-instagram.json", "utf8"));
const live = process.argv.includes("--upload");
const imagePath = process.argv[2];
if (live && !imagePath) throw new Error("Supply a saved JPEG or PNG before --upload.");
const bytes = imagePath
  ? await readFile(imagePath)
  : Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHLEAAAAASUVORK5CYII=", "base64");
const filename = bytes[0] === 255 ? "aquaflow-AF-101.jpg" : "aquaflow-AF-101.png";
const get = (name) => source.nodes.find((n) => n.name === name);
const upload = get("Upload image to Buffer");
assert.equal(upload.parameters.url, "https://uploads.buffer.com/uploads");
assert.equal(upload.parameters.method, "POST");
const folder = await mkdtemp(join(tmpdir(), "aquaflow-upload-"));
const env = {
  ...process.env,
  N8N_USER_FOLDER: folder,
  N8N_RUNNERS_BROKER_PORT: "5686",
  N8N_PORT: "5685",
  N8N_DIAGNOSTICS_ENABLED: "false",
  N8N_VERSION_NOTIFICATIONS_ENABLED: "false",
  N8N_LOG_LEVEL: "info",
};
delete env.DB_SQLITE_DATABASE;
delete env.DB_TYPE;
delete env.BUFFER_CHANNEL_ID;
delete env.GEMINI_API_KEY;
delete env.GOOGLE_SHEET_ID;
let receiver;
let checked = false;
let submissions = 0;
let polls = 0;
try {
  if (!live) {
    env.BUFFER_API_KEY = "local-test";
    env.BUFFER_ORGANIZATION_ID = "test-org";
    env.BUFFER_CHANNEL_ID = "test-channel";
    receiver = createServer(async (req, res) => {
      const parts = [];
      for await (const part of req) parts.push(part);
      assert.equal(req.method, "POST");
      assert.equal(req.headers.authorization, "Bearer local-test");
      if (req.url === "/graphql") {
        const { query, variables } = JSON.parse(Buffer.concat(parts).toString());
        res.writeHead(200, { "Content-Type": "application/json" });
        if (query.startsWith("mutation")) {
          submissions++;
          assert.equal(variables.input.channelId, "test-channel");
          assert.equal(variables.input.assets[0].image.id, "test-image");
          assert.equal(variables.input.text, "Upload verification");
          res.end(JSON.stringify({ data: { createPost: { post: { id: "post-1", status: "sending" } } } }));
        } else {
          polls++;
          assert.equal(variables.id, "post-1");
          res.end(JSON.stringify({ data: { post: { id: "post-1", status: "sent", sentAt: "2026-12-17T12:00:00Z" } } }));
        }
        return;
      }
      assert.equal(req.url, "/uploads");
      assert.equal(req.headers["tus-resumable"], "1.0.0");
      assert.equal(req.headers["content-type"], "application/offset+octet-stream");
      assert.equal(req.headers["upload-length"], String(bytes.length));
      const metadata = Object.fromEntries(req.headers["upload-metadata"].split(",").map((field) => {
        const [key, value] = field.trim().split(" ");
        return [key, Buffer.from(value, "base64").toString()];
      }));
      assert.deepEqual(metadata, { filename, organizationId: "test-org" });
      assert.deepEqual(Buffer.concat(parts), bytes);
      checked = true;
      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id: "test-image", type: "image", size: bytes.length, status: "ready" }));
    });
    receiver.listen(0, "127.0.0.1");
    await once(receiver, "listening");
    upload.parameters.url = "http://127.0.0.1:" + receiver.address().port + "/uploads";
  }
  const fixture = {
    ...get("Prepare caption"),
    parameters: {
      jsCode: "const bytes = Buffer.from('" + bytes.toString("base64") + "', 'base64');\n" +
        "const data = await this.helpers.prepareBinaryData(bytes, '" + filename + "');\n" +
        "return [{json: {id: 'AF-101', caption: 'Upload verification'}, binary: {data}}];",
    },
  };
  const nodes = [get("Test manually"), fixture, get("Validate generated image"), upload, get("Validate Buffer asset")];
  const connections = Object.fromEntries(nodes.slice(0, -1).map((n, i) => [
    n.name, { main: [[{ node: nodes[i + 1].name, type: "main", index: 0 }]] },
  ]));
  if (!live) {
    const localUrl = "http://127.0.0.1:" + receiver.address().port + "/graphql";
    for (const name of ["Publish through Buffer", "Read Buffer status"]) get(name).parameters.url = localUrl;
    get("Wait for delivery").parameters.amount = 1;
    const sheet = get("Record Buffer result");
    const row = get("Pick next queued product");
    const queue = { ...get("Read product queue"), type: fixture.type, typeVersion: 2,
      parameters: { jsCode: "return [{json:{row_number:2,col_1:'AF-101',status:'queued'}}];" } };
    connections["Test manually"] = source.connections["Test manually"];
    connections[queue.name] = source.connections[queue.name];
    connections[row.name] = { main: [[{ node: fixture.name, type: "main", index: 0 }]] };
    nodes.push(queue, row);
    for (const name of ["Validate Buffer asset", "Publish through Buffer", "Validate Buffer publish", "Waiting for Instagram?", "Wait for delivery", "Read Buffer status"]) {
      if (name !== "Validate Buffer asset") nodes.push(get(name));
      connections[name] = source.connections[name];
    }
    const columns = sheet.parameters.columns;
    assert.deepEqual(columns.matchingColumns, ["row_number"]);
    nodes.push({ ...sheet, type: "n8n-nodes-base.set", typeVersion: 3.4, parameters: {
      assignments: { assignments: Object.entries(columns.value).map(([name, value]) =>
        ({ name, value, type: name === "row_number" ? "number" : "string" })) }, options: {},
    } });
  }
  assert.ok(nodes.every(n => !n.type.includes("googleSheets") &&
    (n.type !== "n8n-nodes-base.httpRequest" ||
      (live ? n === upload : n.parameters.url.startsWith("http://127.0.0.1:")))));
  const id = "AquaUploadCheck1";
  const input = join(folder, "check.json");
  await writeFile(input, JSON.stringify({ id, name: "Upload check", nodes, connections, active: false, settings: source.settings }));
  const options = { env, timeout: 120000, maxBuffer: 8 * 1024 * 1024 };
  await run("n8n", ["import:workflow", "--input=" + input], options);
  const { stdout } = await run("n8n", ["execute", "--id=" + id, "--rawOutput"], options);
  const start = stdout.search(/^\{\s*"/m);
  if (start < 0) throw new Error("No n8n execution data returned. Local upload received = " + checked);
  const result = JSON.parse(stdout.slice(start, stdout.lastIndexOf("}") + 1));
  const asset = result.data.resultData.runData["Validate Buffer asset"][0].data.main[0][0].json;
  assert.equal(asset.status, "ready");
  assert.equal(asset.size, bytes.length);
  assert.ok(live || checked);
  if (!live) {
    const output = result.data.resultData.runData["Record Buffer result"][0].data.main[0][0].json;
    assert.equal(submissions, 1);
    assert.equal(polls, 1);
    assert.deepEqual(output, { row_number: 2, status: "posted", instagram_media_id: "post-1", posted_at: "2026-12-17T12:00:00Z" });
    console.log("Mock delivery verified. One submission, one status check, row 2 marked posted.");
  }
  console.log(live ? "Buffer verified" : "Local upload verified", asset.type, asset.status, asset.size, "bytes");
} catch (error) {
  const detail = [error.message, error.stderr, error.stdout].filter(Boolean).join("\n");
  const safe = detail.replaceAll(process.env.BUFFER_API_KEY || "local-test", "[redacted]")
    .replace(/Bearer [^\s"]+/gi, "Bearer [redacted]").replace(/[A-Za-z0-9+/]{100,}={0,2}/g, "[data]");
  console.error(safe.slice(0, 1600));
  process.exitCode = 1;
} finally {
  receiver?.close();
  await rm(folder, { recursive: true, force: true });
}
