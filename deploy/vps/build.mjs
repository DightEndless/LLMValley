import { execFileSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { version } from "node:process";
import pkg from "../../package.json" with { type: "json" };

mkdirSync("tmp/vps", { recursive: true });
const out = `tmp/vps/LLM-Valley-${pkg.version}-Server.tar.gz`;
execFileSync("tar", ["-czf", out, "--exclude=src/verify", "--exclude=*.test.ts",
  "--exclude=assets/wardrobe", "--exclude=assets/scene-snapshots",
  "package.json", "package-lock.json", "LICENSE", "src", "client", "assets", "data", "deploy/vps"]);
console.log(out, (statSync(out).size / 1048576).toFixed(1), "MiB", version);
