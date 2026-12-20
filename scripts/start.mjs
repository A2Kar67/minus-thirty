import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { python, root, run, setup, web, win } from "./setup.mjs";

setup();
const dev = process.argv.includes("--dev");
const next = join(web, "node_modules", "next", "dist", "bin", "next");
if (!dev) run(process.execPath, [next, "build"], web);

const children = [];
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
function launch(cmd, args, cwd) {
  const c = spawn(cmd, args, { cwd, stdio: "inherit" });
  c.on("exit", (code) => stop(code ?? 1));
  children.push(c);
}
async function waitFor(url, name) {
  for (let i = 0; i < 120; i++) {
    if (await fetch(url).then((r) => r.ok, () => false)) return;
    await new Promise((done) => setTimeout(done, 500));
  }
  console.error(`${name} did not start within a minute.`);
  stop(1);
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

for (const [port, name] of [[8000, "The API"], [3000, "The site"]]) {
  if (await fetch(`http://127.0.0.1:${port}`).then(() => true, () => false)) {
    console.error(`${name} needs port ${port}, but another program is using it. Close that program and try again.`);
    process.exit(1);
  }
}
// The API comes first, so the site never opens without it.
launch(python, ["-m", "uvicorn", "api.main:app", "--host", "127.0.0.1", "--port", "8000"], root);
await waitFor("http://127.0.0.1:8000/api/health", "The API");
launch(process.execPath, [next, dev ? "dev" : "start", "-p", "3000"], web);
await waitFor("http://127.0.0.1:3000", "The site");
console.log("\n  Minus Thirty: http://localhost:3000   (Ctrl+C to stop)\n");
