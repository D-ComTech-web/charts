#!/usr/bin/env node
/**
 * Syncs the built chart engine from the Dcom-Tech/lightweight-charts fork
 * checkout into ./lightweight-charts. This is an optional fork workflow: the
 * app itself depends on the published `lightweight-charts` 5.4.0 package, and
 * `pnpm build:engine` copies the fork's built dist into node_modules when you
 * want to run the app against fork changes. `pnpm build` / `pnpm dev` never
 * require the fork toolchain.
 *
 * Usage:
 *   pnpm sync:engine                    # build the fork (build:prod) and sync dist + metadata
 *   pnpm sync:engine -- --skip-build    # copy the existing dist without rebuilding
 *   pnpm sync:engine -- --source <dir>  # build from another checkout of the fork
 *
 * Default source: C:\Users\desmo\Desktop\charts\lightweight-charts
 * (override with LIGHTWEIGHT_CHARTS_DIR). That checkout has the toolchain installed;
 * ./lightweight-charts inside the app holds the fork source.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dest = path.join(root, "lightweight-charts");
const args = process.argv.slice(2);
const skipBuild = args.includes("--skip-build");
const sourceArgIdx = args.indexOf("--source");
const defaultSource = path.resolve(root, "..", "..", "Desktop", "charts", "lightweight-charts");
const source = path.resolve(
  sourceArgIdx >= 0 && args[sourceArgIdx + 1]
    ? args[sourceArgIdx + 1]
    : process.env.LIGHTWEIGHT_CHARTS_DIR || defaultSource,
);

if (!fs.existsSync(path.join(source, "package.json"))) {
  console.error(`[sync-engine] Lightweight Charts fork not found at: ${source}`);
  console.error("Set LIGHTWEIGHT_CHARTS_DIR or pass --source <dir>.");
  process.exit(1);
}
const srcPkg = JSON.parse(fs.readFileSync(path.join(source, "package.json"), "utf8"));
if (srcPkg.name !== "lightweight-charts") {
  console.error(`[sync-engine] ${source} is not the lightweight-charts package (name=${srcPkg.name}).`);
  process.exit(1);
}

function quote(arg) {
  const s = String(arg);
  return /[\s"&|<>^]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s;
}
function run(cmd, cmdArgs, cwd) {
  const line = [cmd, ...cmdArgs.map(quote)].join(" ");
  console.log(`[sync-engine] ${line}`);
  const res = spawnSync(line, { cwd, stdio: "inherit", shell: true });
  if (res.status !== 0) {
    console.error(`[sync-engine] command failed with exit code ${res.status}`);
    process.exit(res.status ?? 1);
  }
}
function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

if (!skipBuild) run("pnpm", ["build:prod"], source);

const srcDist = path.join(source, "dist");
const dstDist = path.join(dest, "dist");
if (!fs.existsSync(srcDist) || !fs.existsSync(path.join(srcDist, "lightweight-charts.production.mjs"))) {
  console.error(`[sync-engine] production dist not found in ${srcDist}. Run without --skip-build.`);
  process.exit(1);
}
fs.rmSync(dstDist, { recursive: true, force: true });
fs.mkdirSync(dstDist, { recursive: true });
for (const file of fs.readdirSync(srcDist)) {
  const stat = fs.statSync(path.join(srcDist, file));
  if (stat.isFile()) copyFile(path.join(srcDist, file), path.join(dstDist, file));
}
for (const file of ["package.json", "LICENSE", "NOTICE", "README.md"]) {
  if (fs.existsSync(path.join(source, file))) copyFile(path.join(source, file), path.join(dest, file));
}

// Optional: sync the editable source tree too, so the local folder stays a full copy of the fork.
for (const dir of ["src", "scripts"]) {
  const from = path.join(source, dir);
  const to = path.join(dest, dir);
  if (fs.existsSync(from)) {
    fs.rmSync(to, { recursive: true, force: true });
    fs.cpSync(from, to, { recursive: true });
  }
}

console.log(`[sync-engine] synced ${source} -> ${dest} (v${srcPkg.version})`);
console.log("[sync-engine] the app imports 'lightweight-charts' from ./lightweight-charts via file: dependency; no reinstall needed.");
