import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import {
  hashPassword,
  verifyPassword,
  newToken,
  hashToken
} from "../lib/auth.js";

console.log("Richard AI Studio smoke tests\n");

for (const file of [
  "server.js",
  "lib/ai.js",
  "lib/auth.js",
  "lib/store.js",
  "public/shared/text.js"
]) {
  const result = spawnSync("node", ["--check", file], {
    encoding: "utf8"
  });
  assert.equal(result.status, 0, `${file} syntax check failed: ${result.stderr}`);
  console.log("PASS syntax:", file);
}

const password = "Richard-Smoke-Test-2026!";
const stored = hashPassword(password);

assert.ok(verifyPassword(password, stored));
assert.equal(verifyPassword("incorrect-password", stored), false);
console.log("PASS password hashing and verification");

const token = newToken();
assert.ok(token.length >= 32);
assert.equal(hashToken(token).length, 64);
assert.notEqual(hashToken(token), token);
console.log("PASS session token generation and hashing");

const schema = await readFile("db/schema.sql", "utf8");
for (const table of [
  "users",
  "sessions",
  "classes",
  "assignments",
  "submissions",
  "messages"
]) {
  assert.match(
    schema,
    new RegExp(`CREATE TABLE IF NOT EXISTS\\s+${table}\\b`, "i"),
    `Missing database table: ${table}`
  );
}
assert.doesNotMatch(schema, /\bDROP\s+(TABLE|DATABASE)\b/i);
console.log("PASS additive database schema checks");


const serverSource = await readFile("server.js", "utf8");
const frontendSource = await readFile("public/index.html", "utf8");
assert.match(serverSource, /const emailOf = req => String\(req\.authEmail/);
assert.doesNotMatch(serverSource, /const emailOf = req => String\(req\.body\?\.email/);
assert.match(serverSource, /"\/api\/ppt-themes"/);
assert.match(frontendSource, /postJSON\('\/api\/register', \{name, email, password\}\)/);
assert.match(frontendSource, /postJSON\('\/api\/login', \{email, password\}\)/);
assert.match(frontendSource, /postJSON\('\/api\/logout', \{\}\)/);
assert.match(frontendSource, /postJSON\('\/api\/auth', \{\}\)/);
console.log("PASS session-based API identity and frontend auth wiring");


const lessonVisualRoute = serverSource.slice(
  serverSource.indexOf('app.post("/api/generate-lesson-visuals"'),
  serverSource.indexOf('// ---------- AI video', serverSource.indexOf('app.post("/api/generate-lesson-visuals"'))
);
assert.match(lessonVisualRoute, /AI\.generateImage\(pictureRequest\(prompt\)\)/);
assert.doesNotMatch(lessonVisualRoute, /fallbackIllustration\(/);
assert.match(lessonVisualRoute, /imageUrl: generated\[index\] \|\| null/);
console.log("PASS lesson visuals use real image generation and never substitute generic placeholders");

const smartRoute = serverSource.slice(
  serverSource.indexOf('app.post("/api/smart-generate"'),
  serverSource.indexOf("// ---------- AI topic suggestions", serverSource.indexOf('app.post("/api/smart-generate"'))
);
assert.match(smartRoute, /AI\\.generateImage\\(pictureRequest\\(job\\.prompt\\)\\)/);
assert.doesNotMatch(smartRoute, /fallbackIllustration\\(/);
assert.match(smartRoute, /job\\.item\\.images = generated\\[index\\] \? \[\\{ prompt: job\\.prompt, imageUrl: generated\\[index\\], kind: "illustration" \\}\\] : \[\\]/);
assert.match(serverSource, /function buildDocx\\(title, content, images = \\[\\]\\)/);
assert.match(serverSource, /new ImageRun\\(/);
assert.match(serverSource, /buildDocx\\(req\\.body\\.title, content, req\\.body\\.images\\)/);
console.log("PASS smart materials generate real illustrations and Word exports embed supplied images");


assert.match(serverSource, /app\.use\("\/downloads", async \(req, res, next\)/);
assert.match(serverSource, /if \(!email\) return res\.status\(401\)\.json\(\{ error: "Please sign in to access this file\." \}\)/);
assert.match(serverSource, /"\/api\/ppt-themes"/);
console.log("PASS private download authorization and public theme metadata");


console.log("\nALL SMOKE TESTS PASSED");
console.log("Note: Live database and authentication API tests are still pending.");
