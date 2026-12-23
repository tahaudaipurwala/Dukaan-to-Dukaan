import { createHash } from "node:crypto";
import { access, readFile, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const LIVE_MODE = process.argv.includes("--live");
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const refRoot = path.join(repoRoot, "external", "agentic-web-reference");
const skillRoot = path.join(refRoot, "skills", "agentify-website");
const refRuntimeDir = path.join(skillRoot, "runtime");

const SITES = [
  {
    id: "retailer",
    distDir: path.join(repoRoot, "apps", "retail-shop", "dist"),
    network: "kirana_retailer",
    defaultOrigin: "https://d2d-kirana-hub.netlify.app",
    expectBridgeActions: false,
    expectedIrreversible: ["approve_purchase_order"],
    uiAssets: ["site.js", "assistant-section.html", "assistant.css"],
  },
  {
    id: "alpha",
    distDir: path.join(repoRoot, "apps", "wholesaler", "dist", "alpha"),
    network: "wholesaler_alpha",
    defaultOrigin: "https://d2d-wholesaler-alpha.netlify.app",
    expectBridgeActions: true,
    expectedIrreversible: ["reserve_order"],
    uiAssets: ["site.js", "assistant-section.html", "assistant.css", "bridge-core.js"],
  },
  {
    id: "beta",
    distDir: path.join(repoRoot, "apps", "wholesaler", "dist", "beta"),
    network: "wholesaler_beta",
    defaultOrigin: "https://d2d-wholesaler-beta.netlify.app",
    expectBridgeActions: true,
    expectedIrreversible: ["reserve_order"],
    uiAssets: ["site.js", "assistant-section.html", "assistant.css", "bridge-core.js"],
  },
];

const SCHEMA_ALLOWLIST = new Set([
  "type", "properties", "required", "additionalProperties", "items", "enum",
  "minimum", "maximum", "minLength", "maxLength", "minItems", "maxItems",
  "format", "title", "description", "default",
]);

const ALLOWED_BRIDGE_NAMES = new Set([
  "get_catalogue", "check_availability", "generate_bulk_quote", "evaluate_counter_offer", "reserve_order"]);

let failures = 0;
let passes = 0;

function pass(msg) { passes++; console.log(`PASS  ${msg}`); }
function fail(msg) { failures++; console.error(`FAIL  ${msg}`); }
function warn(msg) { console.warn(`WARN  ${msg}`); }

async function exists(p) { try { await access(p); return true; } catch { return false; } }
async function readJson(p) { return JSON.parse(await readFile(p, "utf8")); }
async function hashFile(p) { const buf = await readFile(p); return createHash("sha256").update(buf).digest("hex"); }
async function walkRelative(dir, base = dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) files.push(...(await walkRelative(full, base)));
    else if (e.isFile()) files.push(path.relative(base, full));
  }
  return files.sort();
}

function validateSchema(schema, label, depth = 0) {
  if (depth > 8) { fail(`${label}: inputSchema exceeds max depth 8`); return; }
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    fail(`${label}: schema node must be an object`); return;
  }
  for (const key of Object.keys(schema)) {
    if (!SCHEMA_ALLOWLIST.has(key) && !key.startsWith("x-")) {
      fail(`${label}: disallowed JSON Schema keyword "${key}"`);
    }
  }
  if (schema.format !== undefined && schema.format !== "date" && schema.format !== "email") {
    fail(`${label}: disallowed format "${schema.format}"`);
  }
  if (schema.type === "object" && schema.properties) {
    if (schema.additionalProperties !== false) fail(`${label}: object schema should set additionalProperties: false`);
    for (const [prop, child] of Object.entries(schema.properties)) {
      validateSchema(child, `${label}.properties.${prop}`, depth + 1);
    }
  }
  if (schema.type === "array" && schema.items) {
    validateSchema(schema.items, `${label}.items`, depth + 1);
  }
}

function validateJsonOutput(label, value) {
  if (value === undefined) { fail(`${label}: returned undefined`); return; }
  const encoded = JSON.stringify(value);
  if (encoded === undefined) { fail(`${label}: result is not JSON-serializable`); return; }
  const bytes = Buffer.byteLength(encoded, "utf8");
  if (bytes > 65536) { fail(`${label}: output size ${bytes} bytes exceeds 64 KB cap`); return; }
  pass(`${label}: valid JSON output (${bytes} bytes)`);
}

async function checkRuntimeParity(site, refFiles) {
  const siteRuntimeDir = path.join(site.distDir, "runtime");
  if (!(await exists(siteRuntimeDir))) { fail(`[${site.id}] missing dist runtime/ directory`); return; }
  const siteFiles = await walkRelative(siteRuntimeDir);
  if (siteFiles.length !== refFiles.length) {
    fail(`[${site.id}] runtime file count mismatch (site=${siteFiles.length}, ref=${refFiles.length})`);
    return;
  }
  for (const rel of refFiles) {
    const refHash = await hashFile(path.join(refRuntimeDir, rel));
    const sitePath = path.join(siteRuntimeDir, rel);
    if (!(await exists(sitePath))) { fail(`[${site.id}] runtime missing ${rel}`); return; }
    const siteHash = await hashFile(sitePath);
    if (siteHash !== refHash) { fail(`[${site.id}] runtime file modified: ${rel}`); return; }
  }
  pass(`[${site.id}] runtime/ matches upstream reference verbatim (${refFiles.length} files)`);
}

async function checkManifestAndArtifacts(site) {
  const requiredFiles = [
    "agent-manifest.json",
    "links.json",
    `${site.network}.hocon`,
    `${site.network}.network.json`,
    "site-actions.js",
    "agent-mcp.json",
    path.join(".well-known", "nsdeploy.json"),
    path.join(".well-known", "nsdeploy-agent.json"),
    path.join("bridge", "action-bridge.html"),
    path.join("bridge", "agent-manifest.json"),
    ...(site.uiAssets ?? []),
  ];
  for (const rel of requiredFiles) {
    if (await exists(path.join(site.distDir, rel))) pass(`[${site.id}] present: ${rel}`);
    else fail(`[${site.id}] missing required artifact: ${rel}`);
  }

  const manifestPath = path.join(site.distDir, "agent-manifest.json");
  if (!(await exists(manifestPath))) return null;
  const manifest = await readJson(manifestPath);

  if (manifest.linking?.protocol === "nsdeploy-link/v1") pass(`[${site.id}] linking.protocol is nsdeploy-link/v1`);
  else fail(`[${site.id}] unexpected linking.protocol: ${manifest.linking?.protocol}`);

  if (manifest.agent_mcp?.protocol === "nsdeploy-agent-mcp/v1") pass(`[${site.id}] agent_mcp.protocol is nsdeploy-agent-mcp/v1`);
  else fail(`[${site.id}] unexpected agent_mcp.protocol: ${manifest.agent_mcp?.protocol}`);

  const routerUrl = manifest.llm_router?.base_url ?? "";
  if (routerUrl.endsWith("/api/v1")) pass(`[${site.id}] llm_router.base_url ends with /api/v1 (${routerUrl})`);
  else fail(`[${site.id}] llm_router.base_url must end in /api/v1, got "${routerUrl}"`);

  const networkJsonPath = path.join(site.distDir, `${site.network}.network.json`);
  if (await exists(networkJsonPath)) {
    const net = await readJson(networkJsonPath);
    const model = net.llm_config?.model_name;
    if (model === "alibaba/qwen3.8-flash") pass(`[${site.id}] model_name is alibaba/qwen3.8-flash`);
    else warn(`[${site.id}] model_name is "${model}" (upstream default is alibaba/qwen3.8-flash)`);
  }

  try {
    execFileSync(
      process.execPath,
      [
        path.join(skillRoot, "scripts", "build_network.mjs"),
        path.join(site.distDir, `${site.network}.hocon`),
        "--manifest", manifestPath, "--check",
      ],
      { stdio: "pipe" }
    );
    pass(`[${site.id}] build_network.mjs --check passed`);
  } catch (err) {
    fail(`[${site.id}] build_network.mjs --check failed: ${err.stderr?.toString() || err.message}`);
  }
  return manifest;
}

async function checkSiteActions(site, manifest) {
  const siteActionsPath = path.join(site.distDir, "site-actions.js");
  if (!(await exists(siteActionsPath))) return;
  const mod = await import(pathToFileURL(siteActionsPath).href);
  if (typeof mod.registerActions !== "function") { fail(`[${site.id}] site-actions.js does not export registerActions`); return; }
  const registered = [];
  mod.registerActions({ register(def) { registered.push(def); } });

  const agentTools = new Set(manifest?.actions?.agentTools ?? []);
  for (const def of registered) {
    if (!agentTools.has(def.name)) warn(`[${site.id}] registered action "${def.name}" not listed in manifest.actions.agentTools`);
    validateSchema(def.inputSchema, `[${site.id}] site-action:${def.name}`);
  }
  for (const name of site.expectedIrreversible) {
    const found = registered.find((d) => d.name === name);
    if (found?.effect === "irreversible") pass(`[${site.id}] site-action "${name}" is marked effect: "irreversible"`);
    else fail(`[${site.id}] site-action "${name}" must have effect: "irreversible" (got "${found?.effect}")`);
  }
  pass(`[${site.id}] validated ${registered.length} site actions`);
}

async function checkBridgeActions(site, retailerOrigin) {
  const bridgePath = path.join(site.distDir, "bridge", "bridge-actions.js");
  const hasBridgeFile = await exists(bridgePath);

  if (!site.expectBridgeActions) {
    if (hasBridgeFile) fail(`[${site.id}] retailer must not ship bridge/bridge-actions.js (private store data)`);
    else pass(`[${site.id}] no cross-origin bridge-actions.js exposed on retailer`);
    return;
  }

  if (!hasBridgeFile) { fail(`[${site.id}] missing expected bridge/bridge-actions.js`); return; }

  const mod = await import(pathToFileURL(bridgePath).href);
  if (typeof mod.registerActions !== "function") { fail(`[${site.id}] bridge-actions.js does not export registerActions`); return; }
  const registered = [];
  mod.registerActions({ register(def) { registered.push(def); } });

  for (const def of registered) {
    if (!ALLOWED_BRIDGE_NAMES.has(def.name)) fail(`[${site.id}] forbidden action exposed on public bridge: "${def.name}"`);
    if (def.name === "reserve_order") {
      if (def.effect !== "irreversible") fail(`[${site.id}] bridge action "reserve_order" must be effect: "irreversible" (got "${def.effect}")`);
      if (def.confirmsInWindow !== true) fail(`[${site.id}] bridge action "reserve_order" must set confirmsInWindow: true`);
    } else if (def.effect !== "read") {
      fail(`[${site.id}] bridge action "${def.name}" must be effect: "read" (got "${def.effect}")`);
    }
    if (def.availability !== "bridge") fail(`[${site.id}] bridge action "${def.name}" missing availability: "bridge"`);
    if (!Array.isArray(def.callerOrigins) || def.callerOrigins.length === 0) {
      fail(`[${site.id}] bridge action "${def.name}" has empty callerOrigins`);
    } else if (def.callerOrigins.includes("*")) {
      fail(`[${site.id}] bridge action "${def.name}" must not use wildcard "*" callerOrigins`);
    } else if (retailerOrigin && !def.callerOrigins.includes(retailerOrigin)) {
      fail(`[${site.id}] bridge action "${def.name}" callerOrigins missing retailer origin ${retailerOrigin}`);
    }
    validateSchema(def.inputSchema, `[${site.id}] bridge-action:${def.name}`);
  }

  const names = new Set(registered.map((d) => d.name));
  if (names.has("get_order_status")) {
    fail(`[${site.id}] private action "get_order_status" leaked onto bridge`);
  } else {
    const readCount = registered.filter((d) => d.effect === "read").length;
    const writeCount = registered.filter((d) => d.effect === "irreversible" && d.confirmsInWindow === true).length;
    pass(`[${site.id}] bridge exposes ${readCount} read action(s) + ${writeCount} confirmsInWindow write (no get_order_status)`);
  }

  const corePath = path.join(site.distDir, "bridge-core.js");
  if (!(await exists(corePath))) { fail(`[${site.id}] missing compiled bridge-core.js`); return; }
  const core = await import(pathToFileURL(corePath).href);
  const ids = typeof core.getCatalogIds === "function" ? core.getCatalogIds() : [];
  if (!Array.isArray(ids) || ids.length === 0) { fail(`[${site.id}] bridge-core.js getCatalogIds() returned empty list`); return; }
  pass(`[${site.id}] bridge-core.js loaded ${ids.length} SKUs (${ids.slice(0, 3).join(", ")})`);

  validateJsonOutput(`[${site.id}] readCatalogue`, core.readCatalogue({}));

  const probeSku = ids[0];
  const missingResult = core.checkAvailability({
    items: [
      { productId: probeSku, quantity: 1 },
      { productId: "nonexistent-sku-phase6-check", quantity: 5 },
    ],
  });
  validateJsonOutput(`[${site.id}] checkAvailability`, missingResult);
  const missingRow = missingResult?.items?.find((r) => r.productId === "nonexistent-sku-phase6-check");
  if (missingRow?.status === "not_carried") pass(`[${site.id}] checkAvailability flags unknown SKU as not_carried`);
  else fail(`[${site.id}] checkAvailability did not flag unknown SKU as not_carried`);

  validateJsonOutput(`[${site.id}] previewBulkQuote`,
    core.previewBulkQuote({ items: [{ productId: probeSku, quantity: 10 }], deliveryMode: "delivery" }));
  validateJsonOutput(`[${site.id}] previewCounterOffer`,
    core.previewCounterOffer({ items: [{ productId: probeSku, quantity: 10 }], requestedDiscountPp: 2, deliveryMode: "delivery" }));

  const noItems = core.previewCounterOffer({ requestedDiscountPp: 2 });
  if (noItems && noItems.ok === false) pass(`[${site.id}] previewCounterOffer refuses missing items[] gracefully without throwing`);
  else fail(`[${site.id}] previewCounterOffer should return { ok: false } when items[] is omitted`);
}

async function checkGitignore() {
  const gitignorePath = path.join(repoRoot, ".gitignore");
  if (!(await exists(gitignorePath))) { warn(".gitignore not found at repo root"); return; }
  const text = await readFile(gitignorePath, "utf8");
  const hasLogs = /(^|\n)\s*logs\/?(\s|$)/m.test(text) || text.includes("*.jsonl");
  if (hasLogs) pass(".gitignore excludes logs / *.jsonl");
  else fail(".gitignore should ignore logs/ and *.jsonl so request logs never get committed");
}

function runLiveChecks(retailerOrigin, peerUrls) {
  console.log("\n--- Live loopback checks ---");
  const checkPartner = path.join(skillRoot, "scripts", "check_partner.mjs");
  const checkSite = path.join(refRoot, "conformance", "check_site.mjs");

  const targets = [
    { label: "kirana_retailer", url: `${retailerOrigin}/kirana_retailer`, originArg: null },
    ...peerUrls.map((url) => ({ label: url, url, originArg: retailerOrigin })),
  ];

  for (const t of targets) {
    try {
      const args = [checkPartner, t.url];
      if (t.originArg) args.push("--origin", t.originArg);
      execFileSync(process.execPath, args, { stdio: "inherit" });
      pass(`check_partner.mjs passed for ${t.label}`);
    } catch {
      fail(`check_partner.mjs failed for ${t.label}`);
    }
    try {
      execFileSync(process.execPath, [checkSite, t.url, "--local-site"], { stdio: "inherit" });
      pass(`check_site.mjs --local-site passed for ${t.label}`);
    } catch {
      fail(`check_site.mjs --local-site failed for ${t.label}`);
    }
  }
}

async function main() {
  console.log(`Phase 6 Verification (${LIVE_MODE ? "static + live" : "static only"})\n`);

  if (!(await exists(refRuntimeDir))) { fail(`Upstream reference runtime not found at ${refRuntimeDir}`); process.exit(1); }
  const refFiles = await walkRelative(refRuntimeDir);

  await checkGitignore();

  const retailerManifest = await checkManifestAndArtifacts(SITES[0]);
  const retailerOrigin = SITES[0].defaultOrigin;

  const peerOrigins = retailerManifest?.allowed_peers ?? [];
  const hostnames = new Set([new URL(retailerOrigin).hostname]);
  for (const p of peerOrigins) {
    try { hostnames.add(new URL(p).hostname); } catch { fail(`Invalid allowed_peers URL: ${p}`); }
  }
  if (peerOrigins.length === 2 && hostnames.size === 3) {
    pass(`All 3 nodes use distinct hostnames for cookie isolation (${Array.from(hostnames).join(", ")})`);
  } else {
    fail(`Expected 3 distinct hostnames across retailer + allowed_peers, got: ${Array.from(hostnames).join(", ")}`);
  }

  for (const site of SITES) {
    const manifest = site.id === "retailer" ? retailerManifest : await checkManifestAndArtifacts(site);
    await checkRuntimeParity(site, refFiles);
    await checkSiteActions(site, manifest);
    await checkBridgeActions(site, retailerOrigin);
  }

  if (LIVE_MODE) {
    const peerUrls = [
      `${peerOrigins[0] ?? SITES[1].defaultOrigin}/wholesaler_alpha`,
      `${peerOrigins[1] ?? SITES[2].defaultOrigin}/wholesaler_beta`,
    ];
    runLiveChecks(retailerOrigin, peerUrls);
  }

  console.log(`\nSummary: ${passes} passed, ${failures} failed.`);
  process.exit(failures > 0 ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
