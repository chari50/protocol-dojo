import preact from "@preact/preset-vite";
import { defineConfig } from "vitest/config";

// GitHub Pages serves the site from /<repo>/, so assets use relative paths.
export default defineConfig({
  base: "./",
  plugins: [preact()],
  build: { target: "es2022", assetsInlineLimit: 0 },
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "scripts/**/*.test.ts"],
    environment: "node",
  },
});
