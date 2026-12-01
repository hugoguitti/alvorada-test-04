import { defineConfig, type PlaywrightTestConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvFile } from "node:process";

const envFile = resolve(__dirname, ".env");
if (existsSync(envFile)) loadEnvFile(envFile);

const baseConfig: PlaywrightTestConfig = {
  testDir: "./tests",
  workers: 1,
  use: {
    baseURL: "",
    browserName: "chromium",
    headless: true,
    trace: "retain-on-failure",
  },
};

const dockerMode = process.env.PLAYWRIGHT_DOCKER === "1";

const config = dockerMode
  ? {
      ...baseConfig,
      use: {
        ...baseConfig.use,
        baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://frontend:3001",
      },
    }
  : (() => {
      const {
        PLAYWRIGHT_HOST: host,
        PLAYWRIGHT_API_PORT: apiPort,
        PLAYWRIGHT_FRONTEND_PORT: frontendPort,
      } = process.env;
      if (!host || !apiPort || !frontendPort) {
        throw new Error(
          "Set PLAYWRIGHT_HOST, PLAYWRIGHT_API_PORT, and PLAYWRIGHT_FRONTEND_PORT in frontend/.env.",
        );
      }

      const apiURL = `http://${host}:${apiPort}`;
      const baseURL = `http://${host}:${frontendPort}`;
      return {
        ...baseConfig,
        use: { ...baseConfig.use, baseURL },
        webServer: [
          {
            name: "NestJS",
            cwd: "../backend",
            command:
              "npm exec -- tsc -p tsconfig.build.json --outDir .playwright-dist --tsBuildInfoFile .playwright-dist/tsconfig.tsbuildinfo && node .playwright-dist/main.js",
            url: `${apiURL}/ledger`,
            env: { HOST: host, PORT: apiPort, FRONTEND_ORIGIN: baseURL },
            reuseExistingServer: false,
          },
          {
            name: "Next.js",
            command: "npm run build && npm start",
            url: baseURL,
            env: {
              HOST: host,
              PORT: frontendPort,
              PLAYWRIGHT_TEST: "1",
              NEXT_PUBLIC_API_URL: apiURL,
              NEXT_TELEMETRY_DISABLED: "1",
            },
            reuseExistingServer: false,
            timeout: 120_000,
          },
        ],
      };
    })();

export default defineConfig(config as PlaywrightTestConfig);
