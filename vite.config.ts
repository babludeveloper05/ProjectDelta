import tailwindcss from '@tailwindcss/vite';
import solid from '@solidjs/vite-plugin';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';

export const ALIASES = {
  '@/lib': fileURLToPath(new URL('./src/lib', import.meta.url)),
  '@/components': fileURLToPath(new URL('./src/components', import.meta.url)),
  '@': fileURLToPath(new URL('./src', import.meta.url)),
} as const;

export default defineConfig(() => {
  return {
    base: process.env.GITHUB_ACTIONS ? '/Hui-hui/' : '/',
    plugins: [
      solid(),
      tailwindcss(),
      // Bundles sql.js's sql-wasm.wasm as a lazy base64 JS chunk so browser-local
      // SQLite never relies on an HTTP /sql-wasm.wasm request (avoids proxy/subpath
      // 4xx failures and "wasm streaming compile failed" errors).
      {
        name: 'sql-wasm-base64',
        resolveId(id: string) {
          if (id === 'virtual:sql-wasm-base64') return '\0virtual:sql-wasm-base64'
          return null
        },
        load(id: string) {
          if (id !== '\0virtual:sql-wasm-base64') return null
          const wasmPath = fileURLToPath(
            new URL('./node_modules/sql.js/dist/sql-wasm.wasm', import.meta.url),
          )
          const b64 = fs.readFileSync(wasmPath).toString('base64')
          return `export default ${JSON.stringify(b64)};`
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: Object.entries(ALIASES).map(([find, replacement]) => ({
        find,
        replacement,
      })),
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    build: {
      target: 'es2023',
      sourcemap: true,
      outDir: 'dist',
    },
  };
});
