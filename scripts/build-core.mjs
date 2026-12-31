// Checks, tests and compiles core/ to web/dungeon.wasm with the pinned Blood compiler.
// Needs BLOOD (default: blood on PATH), BLOOD_CC (clang with wasm32) and BLOOD_WASM_LD (wasm-ld).
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const PINNED = "0.0.28";
const blood = process.env.BLOOD ?? "blood";
const core = fileURLToPath(new URL("../core/", import.meta.url));
const output = fileURLToPath(new URL("../web/dungeon.wasm", import.meta.url));

const version = spawnSync(blood, ["--version"], { encoding: "utf8" });
if (version.error) {
  console.error(`Cannot run ${blood}: ${version.error.message}. Set BLOOD to the Blood ${PINNED} binary (see README).`);
  process.exit(1);
}
if (version.stdout.trim().split(/\s+/)[1] !== PINNED) {
  console.error(`This project pins Blood ${PINNED}, but found: ${version.stdout.trim()}`);
  process.exit(1);
}

const store = mkdtempSync(join(tmpdir(), "dungeon-blood-"));
const run = (...args) => {
  console.log(`> blood ${args.join(" ")}`);
  const { status } = spawnSync(blood, ["--db", store, ...args], { cwd: core, stdio: "inherit" });
  if (status !== 0) throw new Error(`blood ${args[0]} failed`);
};
try {
  run("check");
  run("test", "--engine", "vm");
  run("build", "dungeon.root", "--emit", "cdylib", "--target", "wasm32-unknown-unknown", "--opt", "z", "-o", output);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rmSync(store, { recursive: true, force: true });
}
