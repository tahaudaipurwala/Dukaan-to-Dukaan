import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const out = { write: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--write") out.write = true;
    else if (a === "--dry-run") out.write = false;
    else if (a === "--retailer") out.retailer = argv[++i];
    else if (a === "--alpha") out.alpha = argv[++i];
    else if (a === "--beta") out.beta = argv[++i];
  }
  return out;
}

function validateOrigin(label, raw) {
  if (!raw) throw new Error(`Missing --${label} <https://host>`);
  const parsed = new URL(raw);
  if (parsed.protocol !== "https:") throw new Error(`--${label} must use https:// (got ${raw})`);
  if (parsed.pathname !== "/" || parsed.search || parsed.hash) {
    throw new Error(`--${label} must be a bare origin with no path/query/hash (got ${raw})`);
  }
  return parsed.origin;
}

async function patchFile(relPath, replacements, write) {
  const abs = path.join(repoRoot, relPath);
  let text = await readFile(abs, "utf8");
  let changed = 0;
  for (const [from, to] of replacements) {
    if (text.includes(to) && !text.includes(from)) { console.log(`SKIP  ${relPath} (already updated for ${to})`); continue; }
    if (!text.includes(from)) throw new Error(`Expected pattern not found in ${relPath}: ${from}`);
    text = text.replaceAll(from, to);
    changed += 1;
  }
  if (write && changed > 0) { await writeFile(abs, text, "utf8"); console.log(`WRITE ${relPath} (${changed} replacements)`); }
  else console.log(`DRY   ${relPath} (${changed} replacements planned)`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const retailer = validateOrigin("retailer", args.retailer);
  const alpha = validateOrigin("alpha", args.alpha);
  const beta = validateOrigin("beta", args.beta);

  const retailerHost = new URL(retailer).host;
  const alphaHost = new URL(alpha).host;
  const betaHost = new URL(beta).host;

  const hosts = new Set([new URL(retailer).hostname, new URL(alpha).hostname, new URL(beta).hostname]);
  if (hosts.size !== 3) throw new Error("All 3 HTTPS origins must use distinct hostnames for cookie isolation.");

  // Supplier bridge callers must list the retailer's HTTPS origin
  await patchFile(
    "apps/wholesaler/agentic/shared/bridge/bridge-actions.js",
    [["http://127.0.0.1:4173", retailer]],
    args.write
  );

  // Retailer manifest allowed_peers must list HTTPS supplier origins
  await patchFile(
    "apps/retail-shop/agentic/agent-manifest.json",
    [["http://localhost:4174", alpha], ["http://[::1]:4175", beta]],
    args.write
  );

  // Retailer HOCON link_labels + partner tool URLs
  await patchFile(
    "apps/retail-shop/agentic/kirana_retailer.hocon",
    [
      ["http://localhost:4174/wholesaler_alpha", `${alpha}/wholesaler_alpha`],
      ["http://[::1]:4175/wholesaler_beta", `${beta}/wholesaler_beta`],
    ],
    args.write
  );

  // Retailer service directory (page links shown in UI + PO receipts)
  await patchFile(
    "apps/retail-shop/src/retailerService.ts",
    [
      ["http://localhost:4174/wholesaler_alpha", `${alpha}/wholesaler_alpha`],
      ["http://[::1]:4175/wholesaler_beta", `${beta}/wholesaler_beta`],
      ["http://localhost:4174/", `${alpha}/`],
      ["http://[::1]:4175/", `${beta}/`],
    ],
    args.write
  );

  // Wholesaler manifests' supplierOrigin is an identity field, not an allowlist — leave as localhost by default.
  // If you want each supplier to report its own HTTPS origin in the manifest, add patchFile calls here
  // (wholesaler_alpha.agent-manifest.json / wholesaler_beta.agent-manifest.json), but note that
  // supplierOrigin is only used for display in the demo. Not required for cross-origin conformance.

  // Wholesaler bridge fallback requesterOrigin + LocalActionWorkbench defaults
  await patchFile(
    "apps/wholesaler/src/agent/bridge-core-entry.ts",
    [["http://127.0.0.1:4173", retailer]],
    args.write
  );
  await patchFile(
    "apps/wholesaler/src/components/LocalActionWorkbench.tsx",
    [["http://127.0.0.1:4173", retailer]],
    args.write
  );

  // UI mesh & fallback host labels
  await patchFile(
    "apps/retail-shop/src/App.tsx",
    [
      ["'localhost:4174'", `'${alphaHost}'`],
      ["'[::1]:4175'", `'${betaHost}'`],
    ],
    args.write
  );
  for (const spatialRel of [
    "apps/retail-shop/src/spatial/initSpatial.ts",
    "apps/wholesaler/src/spatial/initSpatial.ts",
  ]) {
    await patchFile(
      spatialRel,
      [
        ["'127.0.0.1:4173'", `'${retailerHost}'`],
        ["'Peer Beta: [::1]:4175'", `'Peer Beta: ${betaHost}'`],
        ["'Peer Alpha: localhost:4174'", `'Peer Alpha: ${alphaHost}'`],
      ],
      args.write
    );
  }

  // Root audit:oaw caller allowlist flags
  await patchFile(
    "package.json",
    [["--caller http://127.0.0.1:4173", `--caller ${retailer}`]],
    args.write
  );

  if (!args.write) {
    console.log("\nDry run complete. Re-run with --write, then run npm run agent:build && npm run agent:build:retail-shop && npm run verify:phase6.");
  }
}

main().catch((err) => { console.error(`ERROR: ${err.message}`); process.exit(1); });
