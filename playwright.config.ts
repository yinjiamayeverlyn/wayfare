import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  timeout: 180000,
  expect: { timeout: 15000 },
  use: {
    channel: "msedge",
    baseURL: "http://127.0.0.1:5193",
    actionTimeout: 15000,
  },
  webServer: {
    command: process.env.TEST_DIST
      ? "npx vite preview --host 127.0.0.1 --port 5193 --strictPort"
      : "npm run dev -- --host 127.0.0.1 --port 5193 --strictPort",
    url: "http://127.0.0.1:5193",
    timeout: 60000,
  },
});
