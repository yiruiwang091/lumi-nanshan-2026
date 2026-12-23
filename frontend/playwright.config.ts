import { defineConfig, devices } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const python =
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python";
export default defineConfig({
  testDir: "./tests",
  timeout: 45000,
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:8001",
    ...devices["Desktop Chrome"],
    channel: "chrome",
    trace: "retain-on-failure",
    launchOptions: {
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
      ],
    },
  },
  webServer: {
    command:
      python + " -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8001",
    cwd: root,
    env: { LUMI_DEMO_MODE: "true" },
    url: "http://127.0.0.1:8001/health",
    timeout: 20000,
    reuseExistingServer: false,
  },
});
