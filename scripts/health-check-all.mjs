import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const LIVE = process.argv.includes("--live");
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const NODES = [
  { id: "retailer", name: "Kirana Retailer Hub", srcDir: path.join(repoRoot, "apps", "retail-shop", "src"), distDir: path.join(repoRoot, "apps", "retail-shop", "dist"), network: "kirana_retailer", origin: "http://127.0.0.1:4173", isSupplier: false },
  { id: "alpha", name: "Wholesaler Alpha", srcDir: path.join(repoRoot, "apps", "wholesaler", "src"), distDir: path.join(repoRoot, "apps", "wholesaler", "dist", "alpha"), network: "wholesaler_alpha", origin: "http://localhost:4174", isSupplier: true },
  { id: "beta", name: "Wholesaler Beta", srcDir: path.join(repoRoot, "apps", "wholesaler", "src"), distDir: path.join(repoRoot, "apps", "wholesaler", "dist", "beta"), network: "wholesaler_beta", origin: "http://[::1]:4175", isSupplier: true },
];

const EXPECTED_QUOTE_KEYS = ["quoteId", "deliveryMode", "etaHours", "expiresAtIso", "isComplete", "subtotalPaise", "discountPaise", "deliveryFeePaise", "totalPaise", "lines"];

let passes = 0, warns = 0, fails = 0;
function pass(m) { passes++; console.log(`PASS  ${m}`); }
function warn(m) { warns++; console.warn(`WARN  ${m}`); }
function fail(m) { fails++; console.error(`FAIL  ${m}`); }

async function exists(p) { try { await access(p); return true; } catch { return false; } }
async function readTextFiles(dir) {
  if (!(await exists(dir))) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const out = [];
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await readTextFiles(full)));
    else if (/\.(ts|tsx|js|jsx|css|html)$/i.test(e.name)) out.push({ path: full, text: await readFile(full, "utf8") });
  }
  return out;
}

async function checkFrontendWiring(node) {
  console.log(`\n--- Frontend & UI check: ${node.name} (${node.id}) ---`);
  const indexPath = path.join(node.distDir, "index.html");
  if (!(await exists(indexPath))) { fail(`[${node.id}] Missing ${path.relative(repoRoot, indexPath)} - run build first`); return; }
  const indexHtml = await readFile(indexPath, "utf8");
  const srcFiles = await readTextFiles(node.srcDir);
  const combinedSrc = srcFiles.map((f) => f.text).join("\n");

  const extScripts = indexHtml.match(/<script[^>]+src=["']https?:\/\/[^"']+["']/gi) ?? [];
  const extLinks = indexHtml.match(/<link[^>]+href=["']https?:\/\/[^"']+["']/gi) ?? [];
  if (extScripts.length > 0 || extLinks.length > 0) fail(`[${node.id}] External script/link detected: ${[...extScripts, ...extLinks].join(", ")}`);
  else pass(`[${node.id}] Zero external third-party scripts or stylesheets in dist/index.html`);

  if (await exists(path.join(node.distDir, "site.js"))) pass(`[${node.id}] dist/site.js present`);
  else fail(`[${node.id}] dist/site.js missing`);

  const refsSiteJsInHtml = /site\.js/.test(indexHtml);
  const refsSiteJsInSrc = /site\.js/.test(combinedSrc);
  if (refsSiteJsInHtml || refsSiteJsInSrc) pass(`[${node.id}] site.js referenced in ${refsSiteJsInHtml ? "index.html" : "src/"}`);
  else fail(`[${node.id}] site.js is NEVER loaded - chat UI will not mount`);

  const hasAgentApp = indexHtml.includes('id="agent-app"') || combinedSrc.includes('id="agent-app"');
  const hasChatSlot = indexHtml.includes('data-ns-slot="chat"') || combinedSrc.includes('data-ns-slot="chat"');
  if (hasAgentApp && hasChatSlot) pass(`[${node.id}] #agent-app and data-ns-slot="chat" present`);
  else fail(`[${node.id}] Missing #agent-app (${hasAgentApp}) or data-ns-slot="chat" (${hasChatSlot})`);

  const globalKey = node.isSupplier ? "__DUKAAN_WHOLESALER_PAGE__" : "__DUKAAN_RETAILER_PAGE__";
  if (combinedSrc.includes(globalKey)) pass(`[${node.id}] src/ registers ${globalKey}`);
  else fail(`[${node.id}] src/ never registers ${globalKey} - site-actions.js will throw`);

  const cssFiles = srcFiles.filter((f) => f.path.endsWith(".css"));
  const hasAssistantCss = (await exists(path.join(node.distDir, "assistant.css"))) || indexHtml.includes("assistant.css") || combinedSrc.includes("assistant.css");
  if (cssFiles.length > 0) pass(`[${node.id}] ${cssFiles.length} stylesheet(s) in src/ (${cssFiles.map((c) => path.basename(c.path)).join(", ")})`);
  else warn(`[${node.id}] No .css file in src/`);
  if (hasAssistantCss) pass(`[${node.id}] assistant.css wired/present`);
  else warn(`[${node.id}] assistant.css not found`);
}

async function checkCrossNodeDataContract() {
  console.log("\n--- Backend / Data Contract check: Retailer <-> Wholesalers ---");
  const retailerServicePath = path.join(repoRoot, "apps", "retail-shop", "src", "retailerService.ts");
  let retailerSkus = [];
  if (await exists(retailerServicePath)) {
    const text = await readFile(retailerServicePath, "utf8");
    // Match literal SKU-prefixed productIds across the whole file (avoids interface false matches)
    retailerSkus = [...new Set([...text.matchAll(/productId:\s*["'](SKU-[A-Z0-9-]+)["']/g)].map((m) => m[1]))];
    if (retailerSkus.length > 0) pass(`Retailer seed SKUs (${retailerSkus.length}): ${retailerSkus.join(", ")}`);
    else warn("Could not extract productId values from retailerService.ts");
  } else fail("Missing apps/retail-shop/src/retailerService.ts");

  for (const supplier of NODES.filter((n) => n.isSupplier)) {
    const corePath = path.join(supplier.distDir, "bridge-core.js");
    if (!(await exists(corePath))) { fail(`[${supplier.id}] Missing dist/bridge-core.js`); continue; }
    const core = await import(pathToFileURL(corePath).href);
    const ids = core.getCatalogIds?.() ?? [];
    pass(`[${supplier.id}] Supplier catalogue SKUs (${ids.length})`);

    if (retailerSkus.length > 0) {
      const missing = retailerSkus.filter((sku) => !ids.includes(sku));
      if (missing.length === 0) pass(`[${supplier.id}] Every Retailer SKU exists in ${supplier.id} catalogue`);
      else warn(`[${supplier.id}] Retailer SKU(s) not carried by ${supplier.id}: ${missing.join(", ")}`);
    }

    const probeSku = ids[0];
    if (probeSku) {
      const quoteRes = core.previewBulkQuote({ items: [{ productId: probeSku, quantity: 10 }], deliveryMode: "delivery" });
      // Prefer retailerInput if the wholesaler bridge exposes it (Shape-B fix)
      const candidate = quoteRes?.retailerInput && typeof quoteRes.retailerInput === "object"
        ? quoteRes.retailerInput
        : quoteRes?.quote && typeof quoteRes.quote === "object"
          ? quoteRes.quote
          : quoteRes;
      const missingKeys = EXPECTED_QUOTE_KEYS.filter((k) => !(k in (candidate ?? {})));
      if (missingKeys.length === 0) {
        pass(`[${supplier.id}] previewBulkQuote returns Retailer-compatible shape${quoteRes?.retailerInput ? " (via retailerInput)" : ""}`);
      } else {
        warn(`[${supplier.id}] previewBulkQuote missing Retailer field(s): ${missingKeys.join(", ")}`);
      }
    }
  }
}

async function probeUrl(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    return { ok: res.ok, status: res.status, contentType: res.headers.get("content-type") ?? "", xfo: res.headers.get("x-frame-options") ?? "", csp: res.headers.get("content-security-policy") ?? "", acao: res.headers.get("access-control-allow-origin") ?? "" };
  } catch (err) { return { ok: false, status: 0, error: err.message }; }
}

async function checkLiveEndpoints() {
  console.log("\n--- Live HTTP & Cross-Origin Connection Checks ---");
  for (const node of NODES) {
    const endpoints = ["/", "/agent-manifest.json", "/.well-known/nsdeploy.json", "/.well-known/nsdeploy-agent.json", `/${node.network}.network.json`, "/site-actions.js", "/site.js", ...(node.isSupplier ? ["/bridge/action-bridge.html", "/bridge/bridge-actions.js", "/bridge-core.js"] : [])];
    for (const ep of endpoints) {
      const url = `${node.origin}${ep}`;
      const r = await probeUrl(url);
      if (r.ok) {
        if (ep.endsWith(".json") && !r.contentType.includes("json")) warn(`[${node.id}] ${ep} returned ${r.status} but content-type is "${r.contentType}"`);
        else if (node.isSupplier && ep === "/bridge/action-bridge.html" && /deny|sameorigin/i.test(r.xfo)) fail(`[${node.id}] ${ep} sends X-Frame-Options: ${r.xfo} (blocks Kirana iframe!)`);
        else pass(`[${node.id}] ${r.status} ${url}`);
      } else fail(`[${node.id}] UNREACHABLE ${url} (${r.status || r.error})`);
    }
  }
}

async function main() {
  console.log(`Dukaan-to-Dukaan Full Health Check (${LIVE ? "static + live" : "static only"})`);
  for (const node of NODES) await checkFrontendWiring(node);
  await checkCrossNodeDataContract();
  if (LIVE) await checkLiveEndpoints();
  console.log(`\nSummary: ${passes} passed, ${warns} warnings, ${fails} failed.`);
  process.exit(fails > 0 ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });