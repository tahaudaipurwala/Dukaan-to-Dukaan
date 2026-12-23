import { cp, mkdir, access, readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const profile = process.argv[2];
if (profile !== "alpha" && profile !== "beta") {
  console.error("Usage: node scripts/stage-wholesaler-agent.mjs <alpha|beta>");
  process.exit(1);
}

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appDir = path.join(repoRoot, "apps", "wholesaler");
const outDir = path.join(appDir, "dist", profile);
const networkName = `wholesaler_${profile}`;
const refRoot = path.join(repoRoot, "external", "agentic-web-reference", "skills", "agentify-website");
const runtimeSrc = path.join(refRoot, "runtime");
const buildNetworkScript = path.join(refRoot, "scripts", "build_network.mjs");
const profileAgenticDir = path.join(appDir, "agentic", profile);
const sharedAgenticDir = path.join(appDir, "agentic", "shared");

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

console.log(`[stage] Building DOM-free bridge-core.js for ${profile}...`);
await build({
  root: appDir,
  mode: profile,
  configFile: false,
  build: {
    outDir,
    emptyOutDir: false,
    minify: false,
    lib: {
      entry: path.join(appDir, "src", "agent", "bridge-core-entry.ts"),
      formats: ["es"],
      fileName: () => "bridge-core.js",
    },
    rollupOptions: { external: [] },
  },
});

console.log(`[stage] Copying unmodified Cognizant runtime...`);
await cp(runtimeSrc, path.join(outDir, "runtime"), { recursive: true, force: true });

console.log(`[stage] Copying manifests + HOCON...`);
for (const file of ["agent-manifest.json", "links.json", `${networkName}.hocon`]) {
  await cp(path.join(profileAgenticDir, file), path.join(outDir, file), { force: true });
}

console.log(`[stage] Copying site-actions.js + bridge...`);
await cp(path.join(sharedAgenticDir, "site-actions.js"), path.join(outDir, "site-actions.js"), { force: true });
await mkdir(path.join(outDir, "bridge"), { recursive: true });
await cp(
  path.join(sharedAgenticDir, "bridge", "bridge-actions.js"),
  path.join(outDir, "bridge", "bridge-actions.js"),
  { force: true }
);

for (const optional of ["site.js", "assistant-section.html", "assistant.css"]) {
  const src = path.join(sharedAgenticDir, optional);
  if (await exists(src)) {
    await cp(src, path.join(outDir, optional), { force: true });
  }
}
const writeWinSrc = path.join(sharedAgenticDir, "bridge", "write-window.js");
if (await exists(writeWinSrc)) {
  await cp(writeWinSrc, path.join(outDir, "bridge", "write-window.js"), { force: true });
}
const writeWinCssSrc = path.join(sharedAgenticDir, "bridge", "write-window.css");
if (await exists(writeWinCssSrc)) {
  await cp(writeWinCssSrc, path.join(outDir, "bridge", "write-window.css"), { force: true });
}

console.log(`[stage] Running official build_network.mjs --manifest...`);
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
const supplierName = profile === "beta" ? "Wholesaler Beta" : "Wholesaler Alpha";
const sectionHtml = (await readFile(path.join(sharedAgenticDir, "assistant-section.html"), "utf8"))
  .replaceAll("{{SUPPLIER_NAME}}", supplierName);

if (!html.includes("assistant.css")) {
  html = html.replace("</head>", `    <link rel="stylesheet" href="./assistant.css">\n  </head>`);
}
if (!html.includes('id="assistant"')) {
  const injection = `\n    ${sectionHtml.trim()}\n    <script type="module" src="./site.js"></script>`;
  html = html.replace("</body>", `${injection}\n  </body>`);
}
await writeFile(indexHtmlPath, html, "utf8");
console.log(`[stage] Injected assistant section into ${indexHtmlPath}`);

console.log(`\n[stage-wholesaler-agent] Staged ${profile} at ${outDir}`);
