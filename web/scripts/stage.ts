// Deploys DockDue to Aevum and records the pre-staged judge scenarios with real transactions.
//
//   pnpm --filter web exec tsx --env-file=$HOME/.config/dockdue/aevum-keys.env scripts/stage.ts [step]
//
// Steps run in order and each is skipped when deployments/aevum.json already records it, so the
// script can be re-run after a failure. Every key it uses is a labelled demo operator key.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import {
  createPublicClient,
  createWalletClient,
  erc20Abi,
  http,
  keccak256,
  parseAbi,
  parseEther,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { aevum, IDENTITY_REGISTRY, TUSD8, tusd8Domain, type Deployment } from "../src/lib/aevum";
import { resolutionTypes } from "../src/lib/terms";
import { createOperator, type Operator, type RoleName, type Step } from "../src/server/operator";
import { decodeSettlement } from "../src/lib/settlement";

// STAGE_DIR and AEVUM_RPC_URL let a rehearsal run against a local fork of Aevum without touching the
// committed manifest. Unset, they point at the real testnet and deployments/.
const STAGE_DIR = new URL(process.env.STAGE_DIR ? `file://${process.env.STAGE_DIR}/` : "../../deployments/", import.meta.url);
const MANIFEST = new URL("aevum.json", STAGE_DIR);
const RUNS = new URL("aevum-runs.json", STAGE_DIR);
const RPC_URL = process.env.AEVUM_RPC_URL ?? aevum.rpcUrls.default.http[0];
const ROLES: RoleName[] = ["payer", "carrier", "driver", "facility", "agent", "relayer", "resolver"];
const registryAbi = parseAbi([
  "function register(string tokenURI) returns (uint256)",
  "function ownerOf(uint256) view returns (address)",
  "function getAgentWallet(uint256) view returns (address)",
  "function tokenURI(uint256) view returns (string)",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
]);

function key(name: string): Hex {
  const value = process.env[`${name}_PRIVATE_KEY`];
  if (!value || !/^0x[0-9a-fA-F]{64}$/.test(value)) throw new Error(`${name}_PRIVATE_KEY is missing: pass --env-file with the demo keys`);
  return value as Hex;
}

const keys = Object.fromEntries(ROLES.map((role) => [role, key(role.toUpperCase())])) as Record<RoleName, Hex>;
const deployerKey = key("DEPLOYER");
const transport = http(RPC_URL, { timeout: 20_000, retryCount: 3 });
const client = createPublicClient({ chain: aevum, transport });
const manifest = JSON.parse(readFileSync(MANIFEST, "utf8")) as Deployment;

interface StagedStep extends Omit<Step, "block" | "gasUsed"> {
  step: string;
  block: string;
  gasUsed: string;
}
interface StagedRun {
  scenario: "paid" | "held" | "revoked" | "zero" | "resolved";
  agreementId: Hex;
  steps: StagedStep[];
  payoutMicros?: string;
  refundMicros?: string;
  simulation?: { call: string; result: string };
  recordedAt: string;
}
const runs: StagedRun[] = (() => {
  try {
    return JSON.parse(readFileSync(RUNS, "utf8")).runs;
  } catch {
    return [];
  }
})();

function save() {
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(RUNS, `${JSON.stringify({ chainId: 44005, runs }, null, 2)}\n`);
}

const staged = (step: string, s: Step): StagedStep => ({ ...s, step, block: s.block.toString(), gasUsed: s.gasUsed.toString() });
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function deploy() {
  if (manifest.core) return;
  const artifact = JSON.parse(readFileSync(new URL("../../contracts/out/DockDueSettlement.sol/DockDueSettlement.json", import.meta.url), "utf8"));
  const deployer = createWalletClient({ account: privateKeyToAccount(deployerKey), chain: aevum, transport });
  const hash = await deployer.deployContract({ abi: artifact.abi, bytecode: artifact.bytecode.object, args: [TUSD8, IDENTITY_REGISTRY], type: "legacy" } as never);
  const receipt = await client.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (receipt.status !== "success" || !receipt.contractAddress) throw new Error(`deploy ${hash} failed`);
  const code = await client.getCode({ address: receipt.contractAddress });
  manifest.core = { address: receipt.contractAddress, deployTx: hash, block: Number(receipt.blockNumber), runtimeCodeHash: keccak256(code!) };
  manifest.commit = execSync("git rev-parse HEAD").toString().trim();
  manifest.roles = {
    payer: privateKeyToAccount(keys.payer).address,
    carrier: privateKeyToAccount(keys.carrier).address,
    driver: privateKeyToAccount(keys.driver).address,
    facility: privateKeyToAccount(keys.facility).address,
    resolver: privateKeyToAccount(keys.resolver).address,
    relayer: privateKeyToAccount(keys.relayer).address,
  };
  save();
  console.log(`deployed DockDueSettlement at ${receipt.contractAddress} in block ${receipt.blockNumber}`);
}

/// distributeGas gives each sending role enough tQDAY; signing-only roles (driver, facility, resolver) get none.
async function distributeGas() {
  const deployer = createWalletClient({ account: privateKeyToAccount(deployerKey), chain: aevum, transport });
  const targets: [RoleName, string][] = [["relayer", "0.6"], ["agent", "0.3"], ["payer", "0.3"], ["carrier", "0.3"]];
  for (const [role, amount] of targets) {
    const address = privateKeyToAccount(keys[role]).address;
    if ((await client.getBalance({ address })) >= parseEther(amount) / 2n) continue;
    const hash = await deployer.sendTransaction({ to: address, value: parseEther(amount), type: "legacy" } as never);
    await client.waitForTransactionReceipt({ hash });
    console.log(`sent ${amount} tQDAY to ${role} ${address}`);
  }
}

function operator(grantId?: Hex): Operator {
  return createOperator({ chain: aevum, rpcUrl: RPC_URL, core: manifest.core!.address, token: TUSD8, tokenDomain: tusd8Domain, keys, grantId });
}

async function fundStop(op: Operator) {
  const carrier = op.addressOf("carrier");
  const terms = await op.draftControlledTerms(carrier, carrier);
  const { id, step } = await op.fund(terms, await op.signAcceptance("carrier", terms));
  console.log(`funded ${id} in ${step.hash}`);
  return { id, terms, fundStep: step };
}

async function waitForWindow(op: Operator, opensAt: bigint) {
  while ((await op.chainTime()) < opensAt) await sleep(2_000);
}

/// registerAgent gives the settlement agent an identity in QDay's AgentIdentity registry and grants it
/// a mandate with an empty scope. Agreements are added to the scope as they are funded.
async function registerAgent() {
  if (manifest.agent) return;
  const op = operator();
  const agent = privateKeyToAccount(keys.agent);
  const wallet = createWalletClient({ account: agent, chain: aevum, transport });
  const metadata = {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: "DockDue Settlement Agent",
    description: "Settles funded freight detention agreements on DockDue. It can call settle() only for agreements its payer listed, within per-payment and total caps, until its grant expires. It cannot change who is paid.",
  };
  const uri = `data:application/json;base64,${Buffer.from(JSON.stringify(metadata)).toString("base64")}`;
  const registerTx = await wallet.writeContract({ address: IDENTITY_REGISTRY, abi: registryAbi, functionName: "register", args: [uri], type: "legacy" } as never);
  const receipt = await client.waitForTransactionReceipt({ hash: registerTx });
  const minted = receipt.logs.find((log) => log.address.toLowerCase() === IDENTITY_REGISTRY.toLowerCase() && log.topics.length === 4);
  if (!minted) throw new Error(`register ${registerTx} emitted no Transfer`);
  const agentId = BigInt(minted.topics[3]!);
  const owner = await client.readContract({ address: IDENTITY_REGISTRY, abi: registryAbi, functionName: "ownerOf", args: [agentId] });
  if (owner !== agent.address) throw new Error(`registry reports owner ${owner} for agent ${agentId}, expected ${agent.address}`);
  console.log(`registered agent ${agentId} in ${registerTx}`);

  const now = await op.chainTime();
  const granted = await op.send("payer", "grantAgent", [agent.address, agentId, 2_000_000n, 200_000_000n, now, now + 60n * 86_400n, []]);
  const grantReceipt = await client.getTransactionReceipt({ hash: granted.hash });
  const grantId = grantReceipt.logs.find((log) => log.address.toLowerCase() === manifest.core!.address.toLowerCase())!.topics[1] as Hex;
  manifest.agent = { address: agent.address, agentId: Number(agentId), registerTx, grantId };
  save();
  console.log(`granted agent mandate ${grantId}`);
}

async function settleScenario(scenario: "paid" | "zero", waitSeconds: number) {
  if (runs.some((run) => run.scenario === scenario)) return;
  const op = operator(manifest.agent!.grantId);
  const { id, terms, fundStep } = await fundStop(op);
  const scope = await op.send("payer", "addGrantScope", [manifest.agent!.grantId, [id]]);
  await waitForWindow(op, terms.arrivalOpenAt);
  const arrival = await op.recordArrival(id);
  await sleep(waitSeconds * 1000);
  while ((await op.chainTime()) < arrival.at + BigInt(waitSeconds)) await sleep(500);
  const departure = await op.recordDeparture(id);
  const candidate = await op.recordCandidate(id);
  const settle = await op.agentSettle(id);
  const settled = decodeSettlement(await client.getTransactionReceipt({ hash: settle.hash }), manifest.core!.address, TUSD8);
  const steps = [staged("fund", fundStep), staged("scope", scope), staged("arrival", arrival.step), staged("departure", departure.step), staged("candidate", candidate), staged("settle", settle)];
  if (settled.payoutMicros > 0n) steps.push(staged("recycle", await op.recycle(settled.payoutMicros)));
  runs.push({ scenario, agreementId: id, steps, payoutMicros: settled.payoutMicros.toString(), refundMicros: settled.refundMicros.toString(), recordedAt: new Date().toISOString() });
  save();
  console.log(`${scenario}: paid ${settled.payoutMicros} refunded ${settled.refundMicros}`);
}

async function heldScenario() {
  if (runs.some((run) => run.scenario === "held")) return;
  const op = operator();
  const { id, terms, fundStep } = await fundStop(op);
  await waitForWindow(op, terms.arrivalOpenAt + 200n);
  const arrival = await op.recordArrival(id, 0, 200n); // the dock's gate log says 200 s earlier; tolerance is 120 s
  await sleep(20_000);
  const departure = await op.recordDeparture(id);
  const { preview } = await op.readAgreement(id);
  if (preview.reason !== 2) throw new Error(`held scenario expected REASON_CONFLICT, contract says ${preview.reason}`);
  runs.push({ scenario: "held", agreementId: id, steps: [staged("fund", fundStep), staged("arrival", arrival.step), staged("departure", departure.step)], recordedAt: new Date().toISOString() });
  save();
  console.log(`held: ${id} stays funded with conflicting arrival times`);
}

async function revokedScenario() {
  if (runs.some((run) => run.scenario === "revoked")) return;
  const op = operator();
  const { id, terms, fundStep } = await fundStop(op);
  // A dedicated grant, so revoking it leaves the live-run mandate untouched.
  const now = await op.chainTime();
  const granted = await op.send("payer", "grantAgent", [manifest.agent!.address, BigInt(manifest.agent!.agentId), 2_000_000n, 2_000_000n, now, now + 7n * 86_400n, [id]]);
  const grantId = (await client.getTransactionReceipt({ hash: granted.hash })).logs.find((log) => log.address.toLowerCase() === manifest.core!.address.toLowerCase())!.topics[1] as Hex;
  await waitForWindow(op, terms.arrivalOpenAt);
  const arrival = await op.recordArrival(id);
  await sleep(20_000);
  const departure = await op.recordDeparture(id);
  const candidate = await op.recordCandidate(id);
  const revoke = await op.send("payer", "revokeAgent", [grantId]);
  const attempt = await op.simulateAgentSettle(id, grantId);
  if (attempt.ok) throw new Error("revoked grant still settles in simulation");
  const manual = await op.send("carrier", "settleManual", [id, 0]);
  const settled = decodeSettlement(await client.getTransactionReceipt({ hash: manual.hash }), manifest.core!.address, TUSD8);
  const steps = [staged("fund", fundStep), staged("scope", granted), staged("arrival", arrival.step), staged("departure", departure.step), staged("candidate", candidate), staged("revoke", revoke), staged("manual", manual)];
  if (settled.payoutMicros > 0n) steps.push(staged("recycle", await op.recycle(settled.payoutMicros)));
  runs.push({
    scenario: "revoked",
    agreementId: id,
    steps,
    payoutMicros: settled.payoutMicros.toString(),
    refundMicros: settled.refundMicros.toString(),
    simulation: { call: `settle(${id}, ${grantId}, 0) from the agent, as eth_call after revocation`, result: attempt.error },
    recordedAt: new Date().toISOString(),
  });
  save();
  console.log(`revoked: agent refused (${attempt.error}); carrier settled ${settled.payoutMicros}`);
}

async function resolvedScenario() {
  if (runs.some((run) => run.scenario === "resolved")) return;
  const op = operator();
  const { id, terms, fundStep } = await fundStop(op);
  await waitForWindow(op, terms.arrivalOpenAt + 200n);
  const arrival = await op.recordArrival(id, 0, 200n);
  await sleep(20_000);
  const departure = await op.recordDeparture(id);
  const dispute = await op.send("carrier", "openDispute", [id, keccak256(toHex("arrival times differ by 3m20s"))]);
  const { state } = await op.readAgreement(id);
  const reasonHash = keccak256(toHex("split agreed by phone: 0.5 tUSD8"));
  const message = { agreementId: id, payoutMicros: 500_000n, reasonHash, resolutionDeadline: state.resolutionDeadline };
  const sign = (role: RoleName) => op.accounts[role].signTypedData({ domain: op.domain, types: resolutionTypes, primaryType: "Resolution", message });
  const resolve = await op.send("relayer", "resolve", [id, 500_000n, reasonHash, await sign("payer"), await sign("carrier"), "0x"]);
  const settled = decodeSettlement(await client.getTransactionReceipt({ hash: resolve.hash }), manifest.core!.address, TUSD8);
  const steps = [staged("fund", fundStep), staged("arrival", arrival.step), staged("departure", departure.step), staged("dispute", dispute), staged("resolve", resolve)];
  steps.push(staged("recycle", await op.recycle(settled.payoutMicros)));
  runs.push({ scenario: "resolved", agreementId: id, steps, payoutMicros: settled.payoutMicros.toString(), refundMicros: settled.refundMicros.toString(), recordedAt: new Date().toISOString() });
  save();
  console.log(`resolved: both parties signed 0.5 tUSD8; refunded ${settled.refundMicros}`);
}

async function balances() {
  for (const role of ROLES) {
    const address = privateKeyToAccount(keys[role]).address;
    const [gas, usd8] = await Promise.all([
      client.getBalance({ address }),
      client.readContract({ address: TUSD8, abi: erc20Abi, functionName: "balanceOf", args: [address as Address] }),
    ]);
    console.log(`${role.padEnd(9)} ${address} ${(Number(gas) / 1e18).toFixed(4)} tQDAY ${(Number(usd8) / 1e6).toFixed(6)} tUSD8`);
  }
}

const only = process.argv[2];
const steps: [string, () => Promise<unknown>][] = [
  ["deploy", deploy],
  ["gas", distributeGas],
  ["agent", registerAgent],
  ["paid", () => settleScenario("paid", 20)],
  ["zero", () => settleScenario("zero", 5)],
  ["held", heldScenario],
  ["revoked", revokedScenario],
  ["resolved", resolvedScenario],
  ["balances", balances],
];
for (const [name, run] of steps) {
  if (only && only !== name) continue;
  await run();
}
