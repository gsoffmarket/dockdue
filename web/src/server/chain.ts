import { createPublicClient, http, type Hex } from "viem";
import { aevum, core } from "@/lib/aevum";
import { dockDueAbi } from "@/lib/abi";

/// Public reads for the stop page. They need no keys, so they work wherever the site runs;
/// AEVUM_RPC_URL points them at a local fork during development.

const client = createPublicClient({ chain: aevum, transport: http(process.env.AEVUM_RPC_URL, { timeout: 8_000 }) });

const AGREEMENT_ID = /^0x[0-9a-fA-F]{64}$/;

/// parseAgreementId returns the id if the path segment is a 32-byte hex string.
export function parseAgreementId(segment: string): Hex | undefined {
  return AGREEMENT_ID.test(segment) ? (segment as Hex) : undefined;
}

/// readStop returns the agreement's terms, state and recorded times, or undefined if it was never funded.
export async function readStop(id: Hex) {
  const address = core().address;
  const [terms, state, preview] = await Promise.all([
    client.readContract({ address, abi: dockDueAbi, functionName: "getTerms", args: [id] }),
    client.readContract({ address, abi: dockDueAbi, functionName: "getState", args: [id] }),
    client.readContract({ address, abi: dockDueAbi, functionName: "preview", args: [id] }),
  ]);
  if (state.status === 0) return undefined;
  const facts = await client.readContract({ address, abi: dockDueAbi, functionName: "getFacts", args: [id, state.revision] });
  return { terms, state, facts, preview: { reason: preview[0], payoutMicros: preview[1] } };
}

export type Stop = NonNullable<Awaited<ReturnType<typeof readStop>>>;
