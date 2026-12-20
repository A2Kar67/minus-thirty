import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const web = join(root, "web");
export const win = process.platform === "win32";
export const python = join(root, ".venv", win ? "Scripts/python.exe" : "bin/python");
export const npmCli = process.env.npm_execpath;

export function run(cmd, args, cwd = root) {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`Failed: ${cmd} ${args.join(" ")}`);
    process.exit(r.status ?? 1);
  }
}

function findPython() {
  const tries = win ? [["py", "-3.12"], ["py", "-3.13"], ["py", "-3.11"], ["python"]] : [["python3"], ["python"]];
  const check = "import sys; sys.exit(sys.version_info < (3, 11))";
  for (const [cmd, ...pre] of tries) {
    if (spawnSync(cmd, [...pre, "-c", check], { stdio: "ignore" }).status === 0) return [cmd, pre];
  }
  console.error("Python 3.11 or newer is required: https://www.python.org/downloads/");
  process.exit(1);
}

// Reinstall only when the dependency file changed.
function once(stamp, source, install) {
  const hash = createHash("sha256").update(readFileSync(source)).digest("hex");
  if (existsSync(stamp) && readFileSync(stamp, "utf8") === hash) return;
  install();
  writeFileSync(stamp, hash);
}

export function setup() {
  if (!npmCli) {
    console.error("Run this with npm: npm start");
    process.exit(1);
  }
  if (!existsSync(python)) {
    const [cmd, pre] = findPython();
    run(cmd, [...pre, "-m", "venv", ".venv"]);
  }
  once(join(root, ".venv", ".deps"), join(root, "api", "requirements.txt"), () =>
    run(python, ["-m", "pip", "install", "-q", "--disable-pip-version-check", "-r", "api/requirements.txt"]));
  once(join(web, "node_modules", ".deps"), join(web, "package-lock.json"), () =>
    run(process.execPath, [npmCli, "ci", "--no-audit", "--no-fund"], web));
}
