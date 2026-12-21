import { execFileSync } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const STRICT = process.argv.includes("--strict");
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SECRET_PATTERNS = [
  { label: "Otari API key", regex: new RegExp("otk_" + "v1_(?:eu_)?[A-Za-z0-9_-]{8,}") },
  { label: "OpenAI API key", regex: new RegExp("sk-" + "(?:proj-)?[A-Za-z0-9]{20,}") },
  { label: "Anthropic API key", regex: new RegExp("sk-ant-" + "[A-Za-z0-9_-]{16,}") },
];

const TEXT_EXTENSIONS = new Set([
  ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx",
  ".json", ".hocon", ".md", ".txt", ".yml", ".yaml",
  ".html", ".css", ".toml", ".env",
]);

let passes = 0, warns = 0, failures = 0;
function pass(m) { passes++; console.log(`PASS  ${m}`); }
function warn(m) { warns++; console.warn(`WARN  ${m}`); }
function fail(m) { failures++; console.error(`FAIL  ${m}`); }

async function exists(p) { try { await access(p); return true; } catch { return false; } }

function getTrackedFiles() {
  const raw = execFileSync("git", ["ls-files", "-z"], { cwd: repoRoot });
  return raw.toString("utf8").split("\0").filter(Boolean);
}

async function checkTrackedFilesAndSecrets() {
  const files = getTrackedFiles();
  let forbiddenPaths = 0, secretHits = 0;

  for (const rel of files) {
    const norm = rel.replaceAll("\\", "/");
    if (norm.startsWith("logs/") || norm.endsWith(".jsonl")) {
      fail(`Tracked runtime log file must be removed from git: ${norm}`);
      forbiddenPaths += 1;
    }
    const base = path.posix.basename(norm);
    if ((base === ".env" || base.startsWith(".env.")) && base !== ".env.example") {
      fail(`Tracked environment file must be removed from git: ${norm}`);
      forbiddenPaths += 1;
    }
    if (norm.startsWith("external/")) continue;

    const ext = path.posix.extname(norm).toLowerCase();
    if (!TEXT_EXTENSIONS.has(ext) && base !== "_headers") continue;

    const abs = path.join(repoRoot, rel);
    if (!(await exists(abs))) continue;
    const buf = await readFile(abs);
    if (buf.length > 1024 * 1024 || buf.includes(0)) continue;
    const text = buf.toString("utf8");

    for (const pattern of SECRET_PATTERNS) {
      if (pattern.regex.test(text)) {
        fail(`Possible ${pattern.label} found in tracked file: ${norm}`);
        secretHits += 1;
      }
    }
  }

  if (forbiddenPaths === 0) pass("No tracked logs/, *.jsonl, or .env files");
  if (secretHits === 0) pass(`No leaked API key patterns across ${files.length} tracked files`);
}

async function checkSupplierBridgeHeaders() {
  const candidates = [
    "deploy/alpha/_headers",
    "deploy/alpha/vercel.json",
    "deploy/beta/_headers",
    "deploy/beta/vercel.json",
    "apps/wholesaler/dist/alpha/_headers",
    "apps/wholesaler/dist/alpha/vercel.json",
    "apps/wholesaler/dist/beta/_headers",
    "apps/wholesaler/dist/beta/vercel.json",
  ];
  let checked = 0;
  for (const rel of candidates) {
    const abs = path.join(repoRoot, rel);
    if (!(await exists(abs))) continue;
    checked += 1;
    const text = await readFile(abs, "utf8");
    if (/x-frame-options\s*[:"]+\s*(deny|sameorigin)/i.test(text)) {
      fail(`${rel} sets X-Frame-Options DENY/SAMEORIGIN and will block Kirana's bridge iframe`);
    } else {
      pass(`${rel} permits cross-origin bridge framing safely`);
    }
  }
  if (checked === 0) warn("No supplier _headers/vercel.json generated yet (run generate-hosting-configs.mjs before HTTPS deploy)");
}

async function checkSubmissionDocs() {
  const required = ["README.md", "docs/PROTOCOL_COMPLIANCE.md"];
  for (const rel of required) {
    const abs = path.join(repoRoot, rel);
    if (!(await exists(abs))) { fail(`Missing submission document: ${rel}`); continue; }
    pass(`Present: ${rel}`);
    const text = await readFile(abs, "utf8");
    const pendingMarkers = [];
    if (/\bTBD\b/.test(text)) pendingMarkers.push("TBD");
    if (text.includes("example.com")) pendingMarkers.push("example.com");
    if (pendingMarkers.length > 0) {
      const msg = `${rel} still contains unresolved marker(s): ${pendingMarkers.join(", ")}`;
      if (STRICT) fail(msg);
      else warn(`${msg} (treated as error under --strict)`);
    }
  }
}

async function main() {
  console.log(`Pre-Submission Audit (${STRICT ? "strict" : "standard"})\n`);
  await checkTrackedFilesAndSecrets();
  await checkSupplierBridgeHeaders();
  await checkSubmissionDocs();
  console.log(`\nSummary: ${passes} passed, ${warns} warnings, ${failures} failed.`);
  process.exit(failures > 0 ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
