import { join } from "node:path";
import { python, run, setup, web } from "./setup.mjs";

setup();
run(python, ["-m", "pytest", "-q", "api"]);
run(process.execPath, [join(web, "node_modules", "typescript", "bin", "tsc"), "--noEmit"], web);
