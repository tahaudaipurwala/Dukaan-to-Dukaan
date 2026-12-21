import { cp, access, readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appDir = path.join(repoRoot, "apps", "retail-shop");
const outDir = path.join(appDir, "dist");
const agenticDir = path.join(appDir, "agentic");
const networkName = "kirana_retailer";
const refRoot = path.join(repoRoot, "external", "agentic-web-reference", "skills", "agentify-website");
const runtimeSrc = path.join(refRoot, "runtime");
const buildNetworkScript = path.join(refRoot, "scripts", "build_network.mjs");

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

console.log("[stage] Copying unmodified Cognizant runtime...");
await cp(runtimeSrc, path.join(outDir, "runtime"), { recursive: true, force: true });

console.log("[stage] Copying manifests + HOCON + site-actions...");
for (const file of ["agent-manifest.json", "links.json", `${networkName}.hocon`, "site-actions.js"]) {
  await cp(path.join(agenticDir, file), path.join(outDir, file), { force: true });
}
for (const optional of ["site.js", "assistant-section.html", "assistant.css"]) {
  const src = path.join(agenticDir, optional);
  if (await exists(src)) {
    await cp(src, path.join(outDir, optional), { force: true });
  }
}

console.log("[stage] Running official build_network.mjs --manifest...");
execFileSync(
  process.execPath,
  [
    buildNetworkScript,
    path.join(outDir, `${networkName}.hocon`),
    "--manifest",
    path.join(outDir, "agent-manifest.json"),
  ],
  { stdio: "inherit" }
);

// Inject assistant UI into the built index.html (Vite never bundles these static files)
const indexHtmlPath = path.join(outDir, "index.html");
let html = await readFile(indexHtmlPath, "utf8");
const sectionSrc = path.join(agenticDir, "assistant-section.html");
if (await exists(sectionSrc)) {
  const sectionHtml = await readFile(sectionSrc, "utf8");
  if (!html.includes("assistant.css")) {
    html = html.replace("</head>", `    <link rel="stylesheet" href="./assistant.css">\n  </head>`);
  }
  if (!html.includes('id="assistant"')) {
    const injection = `\n    ${sectionHtml.trim()}\n    <script type="module" src="./site.js"></script>`;
    html = html.replace("</body>", `${injection}\n  </body>`);
  }
  await writeFile(indexHtmlPath, html, "utf8");
  console.log(`[stage] Injected assistant section into ${indexHtmlPath}`);
}

console.log(`\n[stage-retailer-agent] Staged kirana_retailer at ${outDir}`);
