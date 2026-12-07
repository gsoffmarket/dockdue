import { defineChain, parseAbi, type AbiEvent, type Address, type GetLogsReturnType, type Hex, type PublicClient } from "viem";
import manifest from "../../../deployments/aevum.json";

/// Aevum testnet differs from Ethereum in ways that shape this code:
///  - Shanghai EVM: no MCOPY, TSTORE or blob opcodes (checked by tools/check-shanghai.mjs).
///  - eth_getLogs covers at most 1,000 blocks per call, so logs are read in chunks.
///  - No WebSocket RPC: everything polls over HTTPS.
///  - Transactions are sent as legacy (type 0), like QDay's own faucet.
export const aevum = defineChain({
  id: 44005,
  name: "QDay Aevum Testnet",
  nativeCurrency: { name: "Test QDAY", symbol: "tQDAY", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc-test.qday.info"] } },
  blockExplorers: { default: { name: "Aevum Explorer", url: "https://explorer-test.qday.info" } },
  contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } },
  testnet: true,
});

export const TUSD8 = "0x456569838f1d43009A91ebA4263147Afd7233483" as const satisfies Address;
export const TUSD8_DECIMALS = 6;
export const IDENTITY_REGISTRY = "0xF45E7f39Caba1d2055f613970575a7e7069636Be" as const satisfies Address;
export const MAX_LOG_RANGE = 1000n;

/// identityRegistryAbi is the part of QDay's AgentIdentity registry (ERC-8004 style, ERC-721 based)
/// DockDue uses. QDay publishes no ABI for it; these selectors were confirmed against the deployed code.
export const identityRegistryAbi = parseAbi([
  "function register(string tokenURI) returns (uint256)",
  "function ownerOf(uint256) view returns (address)",
  "function getAgentWallet(uint256) view returns (address)",
  "function tokenURI(uint256) view returns (string)",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
]);

/// Deployment is the public record of what is live on Aevum, written by the deploy step.
export interface Deployment {
  chainId: number;
  commit: string;
  compiler: { solc: string; evmVersion: string; optimizerRuns: number; viaIR: boolean };
  core: { address: Address; deployTx: Hex; block: number; runtimeCodeHash: Hex } | null;
  agent: { address: Address; agentId: number; registerTx: Hex; grantId: Hex } | null;
  roles: Record<"payer" | "carrier" | "driver" | "facility" | "resolver" | "relayer", Address> | null;
}

export const deployment = manifest as Deployment;

/// core returns the live contract or throws, for code paths that cannot run before deployment.
export function core(): NonNullable<Deployment["core"]> {
  if (!deployment.core) throw new Error("DockDueSettlement is not deployed yet: run the deploy step and commit deployments/aevum.json");
  return deployment.core;
}

export const explorer = {
  tx: (hash: string) => `https://explorer-test.qday.info/tx/${hash}`,
  address: (address: string) => `https://explorer-test.qday.info/address/${address}`,
  block: (block: number | bigint) => `https://explorer-test.qday.info/block/${block}`,
};

export const tusd8Domain = {
  name: "tUSD8",
  version: "2",
  chainId: aevum.id,
  verifyingContract: TUSD8,
} as const;

/// getLogsChunked reads logs over any range in requests of at most 1,000 blocks, one after another.
/// Adapted from packages/aevum/src/logs.ts in Aevum Starter Kit (MIT, Copyright (c) 2026 PQA Labs).
export async function getLogsChunked<E extends AbiEvent>(
  client: PublicClient,
  args: { address: Address; event: E; args?: Record<string, unknown>; fromBlock: bigint; toBlock?: bigint },
): Promise<GetLogsReturnType<E>> {
  const end = args.toBlock ?? (await client.getBlockNumber());
  const logs: unknown[] = [];
  for (let start = args.fromBlock; start <= end; start += MAX_LOG_RANGE) {
    const stop = start + MAX_LOG_RANGE - 1n > end ? end : start + MAX_LOG_RANGE - 1n;
    logs.push(
      ...(await client.getLogs({ address: args.address, event: args.event, args: args.args, fromBlock: start, toBlock: stop } as never)),
    );
  }
  return logs as GetLogsReturnType<E>;
}
