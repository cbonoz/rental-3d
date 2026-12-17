import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Viewer dev/build config. The CLI reuses this config programmatically and
// overrides `build.outDir` per listing (out/<slug>/).
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: { port: 5173 },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 2000,
  },
});
