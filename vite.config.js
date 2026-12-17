import { defineConfig } from "vite";

// Page source lives in ui/, the built page in dist/ (loaded by app.py).
// Relative asset paths, because pywebview serves dist/ from a local server root.
export default defineConfig({
  root: "ui",
  base: "./",
  // The page loads from disk, so one ~525 kB bundle (mostly ECharts) is fine.
  build: { outDir: "../dist", emptyOutDir: true, chunkSizeWarningLimit: 1000 },
  server: { port: 5173, strictPort: true },
});
