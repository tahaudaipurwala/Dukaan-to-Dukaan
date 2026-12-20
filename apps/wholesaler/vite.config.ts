import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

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
    plugins: [react()],
    define: {
      'import.meta.env.VITE_SUPPLIER_PROFILE': JSON.stringify(rawProfile),
      'import.meta.env.VITE_SUPPLIER_ORIGIN': JSON.stringify(originOverride),
    },
    server: {
      port,
      strictPort: true,
    },
    preview: {
      port,
      strictPort: true,
    },
    build: {
      outDir: isBeta ? 'dist/beta' : 'dist/alpha',
      emptyOutDir: true,
    },
  };
});
