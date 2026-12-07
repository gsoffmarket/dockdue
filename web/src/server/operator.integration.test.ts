import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestClient, createWalletClient, defineChain, http, publicActions, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { createOperator, type Operator, type RoleName } from "./operator";
import { decodeSettlement } from "@/lib/settlement";

// Runs the operator end to end against a real EVM: anvil on the Shanghai hardfork with the contract
// built in this commit, and the tUSD8 and identity-registry test doubles from contracts/test/Fixtures.sol.
// The only thing simulated is the clock, which anvil moves forward instead of waiting.

const PORT = 8547;
const RPC = `http://127.0.0.1:${PORT}`;
const local = defineChain({
  id: 31337,
  name: "anvil",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});

// Anvil's published default accounts. They are public test keys and only ever used against local anvil.
const ANVIL_KEYS: Hex[] = [
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
  "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba",
  "0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e",
  "0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356",
];
const ROLES: RoleName[] = ["payer", "carrier", "driver", "facility", "agent", "relayer", "resolver"];

function artifact(path: string) {
  const json = JSON.parse(readFileSync(new URL(`../../../contracts/out/${path}`, import.meta.url), "utf8"));
  return { abi: json.abi, bytecode: json.bytecode.object as Hex };
}

let anvil: ChildProcess;
let op: Operator;
let token: Address;
let grantId: Hex;
const test = createTestClient({ chain: local, mode: "anvil", transport: http(RPC) }).extend(publicActions);

async function waitForAnvil() {
  for (let i = 0; i < 50; i++) {
    try {
      await test.getChainId();
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error(`anvil did not start on ${RPC}: is Foundry installed?`);
}

async function elapse(seconds: number) {
  await test.increaseTime({ seconds });
  await test.mine({ blocks: 1 });
}

beforeAll(async () => {
  anvil = spawn("anvil", ["--port", String(PORT), "--hardfork", "shanghai", "--silent"], { stdio: "ignore" });
  await waitForAnvil();

  const deployer = createWalletClient({ account: privateKeyToAccount(ANVIL_KEYS[0]), chain: local, transport: http(RPC) }).extend(publicActions);
  const deploy = async (name: string, args: unknown[] = []) => {
    const { abi, bytecode } = artifact(name);
    const hash = await deployer.deployContract({ abi, bytecode, args });
    return (await deployer.waitForTransactionReceipt({ hash })).contractAddress!;
  };
  token = await deploy("Fixtures.sol/TestUSD8.json");
  const registry = await deploy("Fixtures.sol/TestIdentityRegistry.json");
  const core = await deploy("DockDueSettlement.sol/DockDueSettlement.json", [token, registry]);

  const keys = Object.fromEntries(ROLES.map((role, i) => [role, ANVIL_KEYS[i + 1]])) as Record<RoleName, Hex>;
  const payer = privateKeyToAccount(keys.payer).address;
  const agent = privateKeyToAccount(keys.agent).address;
  const write = async (address: Address, abi: unknown, functionName: string, args: unknown[]) => {
    const hash = await deployer.writeContract({ address, abi: abi as never, functionName: functionName as never, args: args as never });
    await deployer.waitForTransactionReceipt({ hash });
  };
  const fixtures = artifact("Fixtures.sol/TestUSD8.json").abi;
  await write(token, fixtures, "mint", [payer, 100_000_000n]);
  await write(registry, artifact("Fixtures.sol/TestIdentityRegistry.json").abi, "register", [agent]);

  const base = {
    chain: local,
    rpcUrl: RPC,
    core,
    token,
    tokenDomain: { name: "tUSD8", version: "2", chainId: local.id, verifyingContract: token },
    keys,
  };
  op = createOperator(base);

  // The payer grants the agent a mandate over agreements it funds below.
  const opening = await op.draftControlledTerms(op.addressOf("carrier"), op.addressOf("carrier"));
  const firstId = (await op.fund(opening, await op.signAcceptance("carrier", opening))).id;
  const now = await op.chainTime();
  const granted = await op.send("payer", "grantAgent", [agent, 1n, 2_000_000n, 20_000_000n, now, now + 86_400n, [firstId]]);
  const receipt = await test.getTransactionReceipt({ hash: granted.hash });
  grantId = receipt.logs[0].topics[1] as Hex;
  op = createOperator({ ...base, grantId });
}, 60_000);

afterAll(() => {
  anvil?.kill();
});

async function fundedStop() {
  const terms = await op.draftControlledTerms(op.addressOf("carrier"), op.addressOf("carrier"));
  const { id } = await op.fund(terms, await op.signAcceptance("carrier", terms));
  await op.send("payer", "addGrantScope", [grantId, [id]]);
  await elapse(121); // the arrival window opens two minutes after funding
  return { id, terms };
}

describe("live stop", () => {
  it("pays 1 tUSD8 for ten payable seconds and returns the rest", async () => {
    const { id } = await fundedStop();
    const arrival = await op.recordArrival(id);
    await elapse(20);
    const departure = await op.recordDeparture(id);
    expect(departure.at - arrival.at).toBeGreaterThanOrEqual(20n);
    await op.recordCandidate(id);

    const step = await op.agentSettle(id);
    const settlement = decodeSettlement(await test.getTransactionReceipt({ hash: step.hash }), op.domain.verifyingContract, token);

    const waited = departure.at - arrival.at;
    const expected = waited >= 30n ? 2_000_000n : (waited - 10n) * 100_000n; // 360 tUSD8/h = 0.1 per second
    expect(settlement.payoutMicros).toBe(expected);
    expect(settlement.payoutMicros + settlement.refundMicros).toBe(2_000_000n);
    expect(settlement.transfers.map((t) => t.amountMicros).sort()).toEqual([settlement.refundMicros, settlement.payoutMicros].filter((a) => a > 0n).sort());
  });

  it("holds the reserve when driver and facility arrival times disagree", async () => {
    const { id } = await fundedStop();
    await elapse(300);
    await op.recordArrival(id, 0, 200n); // facility says 200 s earlier; tolerance is 120 s
    await elapse(20);
    await op.recordDeparture(id);

    const { preview, state } = await op.readAgreement(id);
    expect(preview.reason).toBe(2); // REASON_CONFLICT
    expect(state.reserve).toBe(2_000_000n);
    await expect(op.recordCandidate(id)).rejects.toThrow(/EvidenceIncomplete/);
  });

  it("refuses the agent after revocation while the carrier can still settle", async () => {
    const { id } = await fundedStop();
    await op.recordArrival(id);
    await elapse(20);
    await op.recordDeparture(id);
    await op.recordCandidate(id);
    await op.send("payer", "revokeAgent", [grantId]);

    const attempt = await op.simulateAgentSettle(id, grantId);
    expect(attempt).toEqual({ ok: false, error: "GrantInactive" });

    const manual = await op.send("carrier", "settleManual", [id, 0]);
    const settlement = decodeSettlement(await test.getTransactionReceipt({ hash: manual.hash }), op.domain.verifyingContract, token);
    expect(settlement.payoutMicros).toBeGreaterThan(0n);
  });
});

