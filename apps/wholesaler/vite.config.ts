import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';


function agentCorsPlugin(): Plugin {
  const applyCors = (
    req: { url?: string; method?: string },
    res: { setHeader: (name: string, value: string) => void; statusCode: number; end: () => void },
    next: () => void,
  ) => {
    const pathname = (req.url ?? "/").split("?")[0] ?? "/";
    if (
      pathname === "/agent-manifest.json" ||
      pathname === "/links.json" ||
      pathname === "/agent-mcp.json" ||
      pathname.endsWith(".network.json") ||
      pathname.endsWith(".hocon") ||
      pathname.startsWith("/.well-known/") ||
      pathname === "/bridge/agent-manifest.json" ||
      pathname === "/bridge/bridge-actions.js"
    ) {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      if (req.method === "OPTIONS") {
        res.statusCode = 204;
        res.end();
        return;
      }
    }
    next();
  };

  return {
    name: "dukaan-agent-cors",
    configureServer(server) {
      server.middlewares.use(applyCors);
    },
    configurePreviewServer(server) {
      server.middlewares.use(applyCors);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const rawProfile =
    process.env.VITE_SUPPLIER_PROFILE ??
    env.VITE_SUPPLIER_PROFILE ??
    (mode === 'beta' ? 'SUPPLIER_BETA' : 'SUPPLIER_ALPHA');

  if (rawProfile !== 'SUPPLIER_ALPHA' && rawProfile !== 'SUPPLIER_BETA') {
    throw new Error(
      `Invalid VITE_SUPPLIER_PROFILE "${rawProfile}". Expected SUPPLIER_ALPHA or SUPPLIER_BETA.`,
    );
  }

  const isBeta = rawProfile === 'SUPPLIER_BETA';
  const port = isBeta ? 4175 : 4174;
  const originOverride = process.env.VITE_SUPPLIER_ORIGIN ?? env.VITE_SUPPLIER_ORIGIN ?? '';

  return {
    plugins: [react(), agentCorsPlugin()],
    define: {
      'import.meta.env.VITE_SUPPLIER_PROFILE': JSON.stringify(rawProfile),
      'import.meta.env.VITE_SUPPLIER_ORIGIN': JSON.stringify(originOverride),
    },
    server: {
      port,
      strictPort: true,
      cors: false,
    },
    preview: {
      port,
      strictPort: true,
      cors: false,
    },
    build: {
      outDir: isBeta ? 'dist/beta' : 'dist/alpha',
      emptyOutDir: true,
    },
  };
});
