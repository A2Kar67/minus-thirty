import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { python, root, run, setup, web, win } from "./setup.mjs";

setup();
const dev = process.argv.includes("--dev");
const next = join(web, "node_modules", "next", "dist", "bin", "next");
if (!dev) run(process.execPath, [next, "build"], web);

const children = [
  spawn(python, ["-m", "uvicorn", "api.main:app", "--host", "127.0.0.1", "--port", "8000"], { cwd: root, stdio: "inherit" }),
  spawn(process.execPath, [next, dev ? "dev" : "start", "-p", "3000"], { cwd: web, stdio: "inherit" }),
];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const c of children) {
    if (c.exitCode !== null) continue;
    if (win) spawnSync("taskkill", ["/pid", String(c.pid), "/t", "/f"], { stdio: "ignore" });
    else c.kill();
  }
  process.exit(code);
}
for (const c of children) c.on("exit", (code) => stop(code ?? 1));
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
console.log("\n  Minus Thirty: http://localhost:3000   (Ctrl+C to stop)\n");
