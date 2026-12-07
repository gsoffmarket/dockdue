// Rebuild-and-compare proof that the contract on Aevum is the code in this commit.
//
//   cd contracts && forge build && cd .. && pnpm verify:bytecode
//
// It reads the runtime bytecode Foundry built from contracts/src, fetches eth_getCode for the address in
// deployments/aevum.json, and compares them byte for byte. The only bytes allowed to differ are the
// immutables, and each must hold exactly the value this deployment implies: tUSD8, the identity
// registry, and OpenZeppelin EIP712's cached chain id, contract address, name hash, version hash and
// domain separator. The build has no metadata hash, so there is nothing else to strip.
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, encodeAbiParameters, http, keccak256, toHex, type Hex } from "viem";
import { aevum, IDENTITY_REGISTRY, TUSD8 } from "../src/lib/aevum";

const root = new URL("../../", import.meta.url);
const manifestUrl = new URL("deployments/aevum.json", root);
const manifest = JSON.parse(readFileSync(manifestUrl, "utf8"));
if (!manifest.core) throw new Error("deployments/aevum.json has no core address: deploy first");

const artifact = JSON.parse(readFileSync(new URL("contracts/out/DockDueSettlement.sol/DockDueSettlement.json", root), "utf8"));
const built = Buffer.from((artifact.deployedBytecode.object as string).slice(2), "hex");
const immutables = Object.values(artifact.deployedBytecode.immutableReferences as Record<string, { start: number; length: number }[]>).flat();

const client = createPublicClient({ chain: aevum, transport: http(process.env.AEVUM_RPC_URL ?? aevum.rpcUrls.default.http[0]) });
const live = Buffer.from(((await client.getCode({ address: manifest.core.address })) ?? "0x").slice(2), "hex");

const word = (hex: Hex) => hex.toLowerCase().slice(2).padStart(64, "0");
const nameHash = keccak256(toHex("DockDue"));
const versionHash = keccak256(toHex("1"));
const domainSeparator = keccak256(
  encodeAbiParameters(
    [{ type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }, { type: "uint256" }, { type: "address" }],
    [keccak256(toHex("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)")), nameHash, versionHash, BigInt(aevum.id), manifest.core.address],
  ),
);
// OpenZeppelin ShortStrings packs a short name into one word: the bytes left-aligned, the length in the last byte.
const shortString = (text: string) => (Buffer.from(text).toString("hex").padEnd(62, "0") + text.length.toString(16).padStart(2, "0")) as string;
const allowed = new Set([
  ...[TUSD8, IDENTITY_REGISTRY, manifest.core.address, toHex(aevum.id), nameHash, versionHash, domainSeparator].map(word),
  shortString("DockDue"),
  shortString("1"),
]);
const problems: string[] = [];
if (live.length !== built.length) problems.push(`length differs: built ${built.length} bytes, deployed ${live.length} bytes`);
const masked = Buffer.from(built);
for (const { start, length } of immutables) {
  const value = live.subarray(start, start + length).toString("hex");
  if (!allowed.has(value)) problems.push(`immutable at byte ${start} holds 0x${value}, which this deployment does not imply`);
  live.copy(masked, start, start, start + length);
}
if (problems.length === 0 && !masked.equals(live)) problems.push("code outside the immutables differs from the build");

const liveHash = keccak256(`0x${live.toString("hex")}` as Hex);
console.log(`DockDueSettlement ${manifest.core.address}`);
console.log(`  deployed runtime keccak256 ${liveHash}`);
console.log(`  compared ${built.length} bytes, ${immutables.length} immutable slots`);
if (problems.length) {
  for (const problem of problems) console.log(`  ${problem}`);
  console.log("MISMATCH");
  process.exit(1);
}
console.log("MATCH");

// --record stores the verified hash so /proof can re-check the live code from the browser.
if (process.argv.includes("--record")) {
  manifest.core.runtimeCodeHash = liveHash;
  manifest.core.verifiedFromSource = true;
  writeFileSync(manifestUrl, `${JSON.stringify(manifest, null, 2)}\n`);
}
