import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const { HOST, PORT } = process.env;
if (!HOST || !PORT) {
  throw new Error("Set HOST and PORT in frontend/.env.");
}

const [command, ...args] = process.argv.slice(2);
const next = fileURLToPath(import.meta.resolve("next/dist/bin/next"));
const result = spawnSync(
  process.execPath,
  [next, command, "--hostname", HOST, ...args],
  { stdio: "inherit" },
);

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
