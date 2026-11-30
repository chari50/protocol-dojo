import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: "http://localhost:4173/",
    trace: "off",
  },
  projects: [
    { name: "phone", testIgnore: /a11y/, use: { ...devices["Pixel 7"], browserName: "chromium" } },
    {
      name: "desktop",
      testIgnore: /a11y/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    // e2e/a11y.spec.ts sets its own sizes (320px, 200% text, reduced motion) and colour schemes.
    { name: "a11y", testMatch: /a11y\.spec\.ts/, use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "npm run build && npm run preview",
    url: "http://localhost:4173/",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
