import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";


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

export default defineConfig({
  plugins: [react(), agentCorsPlugin()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  server: {
    host: "127.0.0.1",
    port: 4173,
    cors: false,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
    cors: false,
  },
});
