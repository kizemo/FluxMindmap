import { defineConfig } from 'vite'

// Tauri drives the dev server on a fixed port; it must not fall back to another
// one, otherwise the WebView points at nothing.
export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  build: {
    // WebView2 here is Chromium 158, so no downlevelling is needed and vite's
    // oxc pipeline can handle everything without an extra esbuild install.
    target: 'esnext',
    minify: 'oxc',
    sourcemap: false,
  },
})