import { defineConfig } from "@playwright/test";
import fs from "node:fs";
const system = "/usr/bin/google-chrome";
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"], ...(fs.existsSync(system) ? { executablePath: system } : {}) },
  },
  webServer: { command: "python3 -m http.server 4173 --bind 127.0.0.1 -d out", url: "http://127.0.0.1:4173", reuseExistingServer: false },
});
