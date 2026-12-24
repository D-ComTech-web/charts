import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageDir = path.join(root, "node_modules", "lightweight-charts");
const packageJsonPath = path.join(packageDir, "package.json");
const productionEntry = path.join(packageDir, "dist", "lightweight-charts.production.mjs");

if (!fs.existsSync(packageJsonPath) || !fs.existsSync(productionEntry)) {
  console.error("[verify-engine] lightweight-charts is not installed. Run `pnpm install` before building.");
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
if (pkg.name !== "lightweight-charts") {
  console.error(`[verify-engine] unexpected package at node_modules/lightweight-charts (name=${pkg.name}).`);
  process.exit(1);
}
if (typeof pkg.version !== "string" || !/^5\./.test(pkg.version)) {
  console.error(`[verify-engine] expected Lightweight Charts v5.x from the registry, found ${pkg.version}.`);
  process.exit(1);
}

console.log(`[verify-engine] lightweight-charts ${pkg.version} (registry package) is installed and ready.`);
