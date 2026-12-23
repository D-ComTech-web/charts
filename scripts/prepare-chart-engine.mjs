import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePackage = path.join(root, "lightweight-charts");
const installedPackage = path.join(root, "node_modules", "lightweight-charts");
const sourceDist = path.join(sourcePackage, "dist");
const installedDist = path.join(installedPackage, "dist");

if (!fs.existsSync(path.join(sourceDist, "lightweight-charts.production.mjs"))) {
  throw new Error(`Built Lightweight Charts package not found at ${sourceDist}`);
}
if (!fs.existsSync(installedPackage)) {
  throw new Error(`Installed Lightweight Charts dependency not found at ${installedPackage}`);
}
if (fs.realpathSync(sourcePackage) !== fs.realpathSync(installedPackage)) {
  fs.rmSync(installedDist, { recursive: true, force: true });
  fs.cpSync(sourceDist, installedDist, { recursive: true });
}