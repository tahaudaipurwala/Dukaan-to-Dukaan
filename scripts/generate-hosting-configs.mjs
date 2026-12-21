import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === "--retailer") out.retailer = argv[++i];
    else if (flag === "--alpha") out.alpha = argv[++i];
    else if (flag === "--beta") out.beta = argv[++i];
  }
  return out;
}

function validateOrigin(label, raw) {
  if (!raw) throw new Error(`Missing --${label} <https://host>`);
  const parsed = new URL(raw);
  if (parsed.protocol !== "https:") throw new Error(`--${label} must use https:// (received ${raw})`);
  if (parsed.pathname !== "/" || parsed.search || parsed.hash) throw new Error(`--${label} must be a bare origin (received ${raw})`);
  return parsed.origin;
}

async function exists(p) { try { await access(p); return true; } catch { return false; } }

function buildDiscoveryPaths(network) {
  return [
    "/.well-known/nsdeploy.json",
    "/.well-known/nsdeploy-agent.json",
    "/agent-manifest.json",
    "/agent-mcp.json",
    "/links.json",
    `/${network}.network.json`,
  ];
}

function buildHeadersTxt({ network, isSupplier, retailerOrigin }) {
  const lines = [];
  for (const route of buildDiscoveryPaths(network)) {
    lines.push(route);
    lines.push("  Content-Type: application/json; charset=utf-8");
    lines.push("  Access-Control-Allow-Origin: *");
    lines.push("  Cache-Control: public, max-age=60");
    lines.push("");
  }
  if (isSupplier) {
    lines.push("/bridge/action-bridge.html");
    lines.push(`  Content-Security-Policy: frame-ancestors 'self' ${retailerOrigin}`);
    lines.push("  Cache-Control: public, max-age=60");
    lines.push("");
    lines.push("/bridge/agent-manifest.json");
    lines.push("  Content-Type: application/json; charset=utf-8");
    lines.push("  Access-Control-Allow-Origin: *");
    lines.push("  Cache-Control: public, max-age=60");
    lines.push("");
  } else {
    lines.push("/");
    lines.push("  Content-Security-Policy: frame-ancestors 'none'");
    lines.push("  X-Frame-Options: DENY");
    lines.push("");
    lines.push("/index.html");
    lines.push("  Content-Security-Policy: frame-ancestors 'none'");
    lines.push("  X-Frame-Options: DENY");
    lines.push("");
  }
  lines.push("/*");
  lines.push("  X-Content-Type-Options: nosniff");
  lines.push("  Referrer-Policy: strict-origin-when-cross-origin");
  lines.push("");
  return lines.join("\n");
}

function buildVercelJson({ network, isSupplier, retailerOrigin }) {
  const headers = [];
  for (const route of buildDiscoveryPaths(network)) {
    headers.push({
      source: route,
      headers: [
        { key: "Content-Type", value: "application/json; charset=utf-8" },
        { key: "Access-Control-Allow-Origin", value: "*" },
        { key: "Cache-Control", value: "public, max-age=60" },
      ],
    });
  }
  if (isSupplier) {
    headers.push({
      source: "/bridge/action-bridge.html",
      headers: [
        { key: "Content-Security-Policy", value: `frame-ancestors 'self' ${retailerOrigin}` },
        { key: "Cache-Control", value: "public, max-age=60" },
      ],
    });
    headers.push({
      source: "/bridge/agent-manifest.json",
      headers: [
        { key: "Content-Type", value: "application/json; charset=utf-8" },
        { key: "Access-Control-Allow-Origin", value: "*" },
        { key: "Cache-Control", value: "public, max-age=60" },
      ],
    });
  } else {
    for (const route of ["/", "/index.html"]) {
      headers.push({
        source: route,
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      });
    }
  }
  headers.push({
    source: "/(.*)",
    headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    ],
  });
  return JSON.stringify({ headers }, null, 2) + "\n";
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const retailer = validateOrigin("retailer", args.retailer);
  const alpha = validateOrigin("alpha", args.alpha);
  const beta = validateOrigin("beta", args.beta);

  const hosts = new Set([new URL(retailer).hostname, new URL(alpha).hostname, new URL(beta).hostname]);
  if (hosts.size !== 3) throw new Error("All 3 HTTPS origins must use distinct hostnames to isolate BYOK API-key cookies.");

  const nodes = [
    {
      id: "retailer",
      network: "kirana_retailer",
      isSupplier: false,
      distDir: path.join(repoRoot, "apps", "retail-shop", "dist"),
      deployDir: path.join(repoRoot, "deploy", "retailer"),
    },
    {
      id: "alpha",
      network: "wholesaler_alpha",
      isSupplier: true,
      distDir: path.join(repoRoot, "apps", "wholesaler", "dist", "alpha"),
      deployDir: path.join(repoRoot, "deploy", "alpha"),
    },
    {
      id: "beta",
      network: "wholesaler_beta",
      isSupplier: true,
      distDir: path.join(repoRoot, "apps", "wholesaler", "dist", "beta"),
      deployDir: path.join(repoRoot, "deploy", "beta"),
    },
  ];

  for (const node of nodes) {
    const headersTxt = buildHeadersTxt({ network: node.network, isSupplier: node.isSupplier, retailerOrigin: retailer });
    const vercelJson = buildVercelJson({ network: node.network, isSupplier: node.isSupplier, retailerOrigin: retailer });

    await mkdir(node.deployDir, { recursive: true });
    await writeFile(path.join(node.deployDir, "_headers"), headersTxt, "utf8");
    await writeFile(path.join(node.deployDir, "vercel.json"), vercelJson, "utf8");
    console.log(`WRITE deploy/${node.id}/_headers & vercel.json`);

    if (await exists(node.distDir)) {
      await writeFile(path.join(node.distDir, "_headers"), headersTxt, "utf8");
      await writeFile(path.join(node.distDir, "vercel.json"), vercelJson, "utf8");
      console.log(`COPY  ${path.relative(repoRoot, node.distDir)}/_headers & vercel.json`);
    } else {
      console.warn(`SKIP  ${path.relative(repoRoot, node.distDir)} (build output missing — run agent builds first)`);
    }
  }

  console.log("\nNote: deploy each folder as its own separate static project (three distinct hostnames).");
  console.log("Do not add a blanket SPA rewrite that swallows /.well-known/* or /*.json.");
}

main().catch((err) => { console.error(`ERROR: ${err.message}`); process.exit(1); });
