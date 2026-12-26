// Production start for a host such as Render: one public port, the API stays private behind the site.
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "web");
const apiPort = process.env.API_PORT || "8000"; // must match API_URL at build time

const children = [];
function stop(code) {
  for (const c of children) c.kill();
  process.exit(code);
}
function launch(cmd, args, cwd) {
  const c = spawn(cmd, args, { cwd, stdio: "inherit" });
  c.on("error", (error) => { console.error(error.message); stop(1); });
  c.on("exit", (code) => stop(code ?? 1)); // the host restarts the service
  children.push(c);
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

launch(process.env.PYTHON || "python3", ["-m", "uvicorn", "api.main:app", "--host", "127.0.0.1", "--port", apiPort], root);
for (let i = 0; !(await fetch(`http://127.0.0.1:${apiPort}/api/health`).then((r) => r.ok, () => false)); i++) {
  if (i === 240) { console.error("The API did not start within two minutes."); stop(1); }
  await new Promise((done) => setTimeout(done, 500));
}
launch(process.execPath, [join(web, "node_modules", "next", "dist", "bin", "next"), "start", "-H", "0.0.0.0", "-p", process.env.PORT || "10000"], web);
