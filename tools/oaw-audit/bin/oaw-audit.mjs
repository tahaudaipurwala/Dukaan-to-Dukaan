#!/usr/bin/env node
import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SCHEMA_ALLOWLIST = new Set([
  "type", "properties", "required", "additionalProperties", "items", "enum",
  "minimum", "maximum", "minLength", "maxLength", "minItems", "maxItems",
  "format", "title", "description", "default",
]);

function parseArgs(argv) {
  const opts = { dir: null, caller: null, expectNoBridge: false, json: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--dir" || a === "-d") opts.dir = argv[++i];
    else if (a === "--caller") opts.caller = argv[++i];
    else if (a === "--expect-no-bridge") opts.expectNoBridge = true;
    else if (a === "--json") opts.json = true;
  }
  return opts;
}

function printHelp() {
  console.log(`oaw-audit — Open Agentic Web static bundle auditor (Node.js 22+)

Usage:
  node tools/oaw-audit/bin/oaw-audit.mjs --dir <dist-folder> [options]

Options:
  --dir, -d <path>     Path to a built agentified website folder (required)
  --caller <origin>    Verify supplier bridge callerOrigins includes this exact origin
  --expect-no-bridge   Fail if bridge/bridge-actions.js exists (for private buyer hubs)
  --json               Emit machine-readable JSON report for CI
  --help, -h           Show this help text

Exit codes:
  0  No failures (warnings allowed)
  1  One or more audit checks failed`);
}

async function exists(p) { try { await access(p); return true; } catch { return false; } }
async function readJson(p) { return JSON.parse(await readFile(p, "utf8")); }

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.dir) { printHelp(); process.exit(opts.help ? 0 : 1); }

  const distDir = path.resolve(opts.dir);
  const findings = [];
  const record = (level, check, message) => findings.push({ level, check, message });

  if (!(await exists(distDir))) { record("FAIL", "dir", `Directory not found: ${distDir}`); return emit(findings, opts.json); }

  const required = [
    "agent-manifest.json", "links.json", "site-actions.js",
    path.join(".well-known", "nsdeploy.json"),
    path.join(".well-known", "nsdeploy-agent.json"),
    path.join("bridge", "action-bridge.html"),
    path.join("bridge", "agent-manifest.json"),
  ];
  for (const rel of required) {
    if (await exists(path.join(distDir, rel))) record("PASS", "artifacts", `Present: ${rel}`);
    else record("FAIL", "artifacts", `Missing required file: ${rel}`);
  }

  const entries = await readdir(distDir);
  const networkJson = entries.find((f) => f.endsWith(".network.json"));
  if (networkJson) record("PASS", "artifacts", `Detected network file: ${networkJson}`);
  else record("FAIL", "artifacts", "No *.network.json found in bundle root");

  const manifestPath = path.join(distDir, "agent-manifest.json");
  if (await exists(manifestPath)) {
    const manifest = await readJson(manifestPath);
    if (manifest.linking?.protocol === "nsdeploy-link/v1") record("PASS", "manifest", "linking.protocol is nsdeploy-link/v1");
    else record("FAIL", "manifest", `Expected linking.protocol nsdeploy-link/v1, got ${manifest.linking?.protocol}`);
    if (manifest.agent_mcp?.protocol === "nsdeploy-agent-mcp/v1") record("PASS", "manifest", "agent_mcp.protocol is nsdeploy-agent-mcp/v1");
    else record("FAIL", "manifest", `Expected agent_mcp.protocol nsdeploy-agent-mcp/v1, got ${manifest.agent_mcp?.protocol}`);
    const baseUrl = manifest.llm_router?.base_url ?? "";
    if (baseUrl.endsWith("/api/v1")) record("PASS", "router", `llm_router.base_url ends with /api/v1 (${baseUrl})`);
    else record("FAIL", "router", `llm_router.base_url should end in /api/v1 (got "${baseUrl}")`);
    const peers = Array.isArray(manifest.allowed_peers) ? manifest.allowed_peers : [];
    const hostnames = new Set();
    for (const p of peers) {
      try { hostnames.add(new URL(p).hostname); } catch { record("FAIL", "peers", `Invalid allowed_peers URL: ${p}`); }
    }
    if (peers.length > 0 && hostnames.size !== peers.length) record("WARN", "peers", "Two allowed_peers share a hostname; distinct hostnames isolate BYOK key cookies");
  }

  const validateSchema = (schema, label, depth = 0) => {
    if (depth > 8) { record("FAIL", "schema", `${label}: depth exceeds 8`); return; }
    if (!schema || typeof schema !== "object" || Array.isArray(schema)) { record("FAIL", "schema", `${label}: schema must be an object`); return; }
    for (const key of Object.keys(schema)) {
      if (!SCHEMA_ALLOWLIST.has(key) && !key.startsWith("x-")) record("FAIL", "schema", `${label}: disallowed keyword "${key}"`);
    }
    if (schema.format !== undefined && schema.format !== "date" && schema.format !== "email") record("FAIL", "schema", `${label}: disallowed format "${schema.format}"`);
    if (schema.type === "object" && schema.properties) {
      if (schema.additionalProperties !== false) record("FAIL", "schema", `${label}: missing additionalProperties: false`);
      for (const [prop, child] of Object.entries(schema.properties)) validateSchema(child, `${label}.${prop}`, depth + 1);
    }
    if (schema.type === "array" && schema.items) validateSchema(schema.items, `${label}[]`, depth + 1);
  };

  const siteActionsPath = path.join(distDir, "site-actions.js");
  if (await exists(siteActionsPath)) {
    try {
      const mod = await import(pathToFileURL(siteActionsPath).href);
      if (typeof mod.registerActions !== "function") record("FAIL", "site-actions", "site-actions.js must export registerActions");
      else {
        const defs = [];
        mod.registerActions({ register: (d) => defs.push(d) });
        for (const d of defs) validateSchema(d.inputSchema, `site:${d.name}`);
        record("PASS", "site-actions", `Validated ${defs.length} local site action schema(s)`);
      }
    } catch (err) { record("FAIL", "site-actions", `Failed to load site-actions.js: ${err.message}`); }
  }

  const bridgePath = path.join(distDir, "bridge", "bridge-actions.js");
  const hasBridge = await exists(bridgePath);
  if (opts.expectNoBridge) {
    if (hasBridge) record("FAIL", "bridge", "bridge/bridge-actions.js exists despite --expect-no-bridge");
    else record("PASS", "bridge", "No cross-origin bridge actions exposed");
  } else if (hasBridge) {
    try {
      const mod = await import(pathToFileURL(bridgePath).href);
      const defs = [];
      mod.registerActions({ register: (d) => defs.push(d) });
      for (const d of defs) {
        if (d.availability !== "bridge") record("FAIL", "bridge", `Bridge action "${d.name}" missing availability: "bridge"`);
        if (!Array.isArray(d.callerOrigins) || d.callerOrigins.length === 0) record("FAIL", "bridge", `Bridge action "${d.name}" has empty callerOrigins`);
        else {
          if (d.callerOrigins.includes("*")) record("WARN", "bridge", `Bridge action "${d.name}" uses wildcard "*" callerOrigins`);
          if (opts.caller && !d.callerOrigins.includes(opts.caller)) record("FAIL", "bridge", `Bridge action "${d.name}" missing caller origin ${opts.caller}`);
        }
        if (d.effect === "irreversible" && !d.confirmsInWindow) record("WARN", "bridge", `Bridge action "${d.name}" is irreversible without confirmsInWindow: true`);
        validateSchema(d.inputSchema, `bridge:${d.name}`);
      }
      record("PASS", "bridge", `Audited ${defs.length} cross-origin bridge action(s)`);
    } catch (err) { record("FAIL", "bridge", `Failed to load bridge-actions.js: ${err.message}`); }
  } else {
    record("PASS", "bridge", "No bridge-actions.js shipped (local-only site)");
  }

  for (const cfg of ["_headers", "vercel.json"]) {
    const abs = path.join(distDir, cfg);
    if (!(await exists(abs))) continue;
    const text = await readFile(abs, "utf8");
    if (!opts.expectNoBridge && hasBridge) {
      if (cfg === "_headers") {
        const bridgeBlock = text.split("/bridge/action-bridge.html")[1]?.split(/\n\s*\n/)[0] ?? "";
        if (/x-frame-options\s*:\s*(deny|sameorigin)/i.test(bridgeBlock)) record("FAIL", "headers", `${cfg} sets X-Frame-Options DENY/SAMEORIGIN on /bridge/action-bridge.html`);
        else record("PASS", "headers", `${cfg} allows framing on /bridge/action-bridge.html`);
      } else {
        const parsed = JSON.parse(text);
        const rule = parsed.headers?.find((r) => r.source === "/bridge/action-bridge.html");
        const blocks = rule?.headers?.some((h) => /^x-frame-options$/i.test(h.key) && /deny|sameorigin/i.test(h.value));
        if (blocks) record("FAIL", "headers", `${cfg} blocks framing on /bridge/action-bridge.html`);
        else record("PASS", "headers", `${cfg} allows framing on /bridge/action-bridge.html`);
      }
    }
    const scriptDirective = text.match(/script-src\s+([^;"\n]+)/i)?.[1] ?? "";
    if (!scriptDirective) record("WARN", "csp", `${cfg} has no explicit script-src directive`);
    else if (/unsafe-inline|unsafe-eval|https?:\/\//i.test(scriptDirective)) record("FAIL", "csp", `${cfg} script-src is too permissive for BYOK cookie safety: "${scriptDirective.trim()}"`);
    else record("PASS", "csp", `${cfg} locks script-src (${scriptDirective.trim()})`);
  }

  emit(findings, opts.json);
}

function emit(findings, asJson) {
  const failed = findings.filter((f) => f.level === "FAIL").length;
  const warned = findings.filter((f) => f.level === "WARN").length;
  const passed = findings.filter((f) => f.level === "PASS").length;
  if (asJson) console.log(JSON.stringify({ passed, warned, failed, findings }, null, 2));
  else {
    for (const f of findings) console.log(`${f.level.padEnd(5)} [${f.check}] ${f.message}`);
    console.log(`\nSummary: ${passed} passed, ${warned} warnings, ${failed} failed.`);
  }
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });