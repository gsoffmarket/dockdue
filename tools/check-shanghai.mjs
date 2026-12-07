#!/usr/bin/env node
// Fails if any contract compiled from contracts/src uses an opcode Aevum (Shanghai EVM) lacks.
// Usage: node tools/check-shanghai.mjs [contracts/out]
//
// Adapted from tools/check-shanghai.mjs in Aevum Starter Kit (MIT, Copyright (c) 2026 PQA Labs,
// https://github.com/qday-io/aevum-starter-kit). Changed: DockDue builds with cbor_metadata = false,
// so there is no trailing metadata to skip and every byte is scanned as code.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const CANCUN_ONLY = { 0x49: "BLOBHASH", 0x4a: "BLOBBASEFEE", 0x5c: "TLOAD", 0x5d: "TSTORE", 0x5e: "MCOPY" };
const outDir = process.argv[2] ?? "contracts/out";

function* artifacts(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* artifacts(path);
    else if (name.endsWith(".json")) yield path;
  }
}

// Walk real instructions, skipping PUSH immediates so data bytes are not mistaken for opcodes.
function cancunOpcodes(hex) {
  const code = Buffer.from(hex.replace(/^0x/, ""), "hex");
  const found = [];
  for (let i = 0; i < code.length; i++) {
    const op = code[i];
    if (CANCUN_ONLY[op]) found.push(`${CANCUN_ONLY[op]} at byte ${i}`);
    if (op >= 0x60 && op <= 0x7f) i += op - 0x5f;
  }
  return found;
}

let checked = 0;
let failed = 0;
for (const file of artifacts(outDir)) {
  const artifact = JSON.parse(readFileSync(file, "utf8"));
  const source = Object.keys(artifact.metadata?.settings?.compilationTarget ?? {})[0] ?? "";
  if (!source.startsWith("src/")) continue;
  for (const [kind, hex] of [
    ["runtime", artifact.deployedBytecode?.object],
    ["creation", artifact.bytecode?.object],
  ]) {
    if (!hex || hex === "0x") continue;
    checked++;
    const found = cancunOpcodes(hex);
    if (found.length) {
      failed++;
      console.error(`FAIL ${source} (${kind}): ${found.join(", ")}`);
    }
  }
}
if (checked === 0) {
  console.error(`no artifacts from src/ in ${outDir}: run forge build first`);
  process.exit(1);
}
if (failed) {
  console.error('these opcodes do not exist on Aevum: set evm_version = "shanghai" in foundry.toml');
  process.exit(1);
}
console.log(`ok ${checked} bytecode blobs are Shanghai-safe`);
