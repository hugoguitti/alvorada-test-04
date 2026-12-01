import { defineConfig } from "@playwright/test";
import config from "./playwright.config";

export default defineConfig(config, {
  timeout: 90_000,
  use: {
    headless: false,
    viewport: null,
    launchOptions: { args: ["--start-maximized"], slowMo: 1_500 },
  },
});
