import solid from "@solidjs/vite-plugin";
import tailwind from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";

// The page's source is in ui/. The build goes to dist/, which the Python app loads.
export default defineConfig({
  root: "ui",
  base: "./", // relative paths, because pywebview serves dist/ from a local server
  plugins: [solid(), tailwind()],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: "chrome120", // the page only ever runs in WebView2, which updates itself
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 700, // ECharts and three.js; both load from disk
  },
  server: { port: 5173, strictPort: true },
  test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] },
});
