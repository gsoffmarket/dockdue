import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeAbiParameters,
  erc20Abi,
  http,
  keccak256,
  parseSignature,
  toHex,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { dockDueAbi } from "@/lib/abi";
import {
  acceptTypes,
  agreementId,
  controlledPolicy,
  dockDueDomain,
  dockEventTypes,
  EventType,
  fundingNonce,
  receiveWithAuthorizationTypes,
  Role,
  type Terms,
} from "@/lib/terms";

/// The operator drives a stop on chain with the demo operator keys: one key per role, each labelled
/// "Demo operator keys" wherever it appears. It is the only server code that signs or sends anything.
///
/// Design. Every action is a plain function over an explicit config, so the same code runs the hosted
/// judge path, the staging script and the local anvil integration test. Nothing here decides an
/// amount: amounts come from the signed terms and the contract computes the payout itself.

export type RoleName = "payer" | "carrier" | "driver" | "facility" | "agent" | "relayer" | "resolver";

export interface OperatorConfig {
  chain: Chain;
  rpcUrl: string;
  core: Address;
  token: Address;
  tokenDomain: { name: string; version: string; chainId: number; verifyingContract: Address };
  keys: Record<RoleName, Hex>;
  grantId?: Hex;
}

/// Step records one confirmed transaction with the timings shown on the receipt.
export interface Step {
  hash: Hex;
  block: bigint;
  gasUsed: bigint;
  submittedAtMs: number;
  confirmedAtMs: number;
}

export type Operator = ReturnType<typeof createOperator>;

const RECEIPT_TIMEOUT_MS = 90_000;

export function createOperator(config: OperatorConfig) {
  const transport = http(config.rpcUrl, { timeout: 15_000, retryCount: 2 });
  const client = createPublicClient({ chain: config.chain, transport }) as PublicClient;
  const accounts = Object.fromEntries(
    Object.entries(config.keys).map(([role, key]) => [role, privateKeyToAccount(key)]),
  ) as Record<RoleName, PrivateKeyAccount>;
  const domain = dockDueDomain(config.core, config.chain.id);

  function addressOf(role: RoleName): Address {
    return accounts[role].address;
  }

  /// send simulates first, so a call the contract would reject never costs gas or leaves a reverted tx.
  async function send(role: RoleName, functionName: string, args: readonly unknown[]): Promise<Step> {
    const account = accounts[role];
    const wallet = createWalletClient({ account, chain: config.chain, transport });
    const { request } = await client.simulateContract({
      account,
      address: config.core,
      abi: dockDueAbi,
      functionName: functionName as never,
      args: args as never,
    });
    const submittedAtMs = Date.now();
    const hash = await wallet.writeContract({ ...request, type: "legacy" } as never);
    return confirm(hash, submittedAtMs);
  }

  async function confirm(hash: Hex, submittedAtMs: number): Promise<Step> {
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: RECEIPT_TIMEOUT_MS, pollingInterval: 500 });
    if (receipt.status !== "success") throw new Error(`transaction ${hash} reverted in block ${receipt.blockNumber}`);
    return { hash, block: receipt.blockNumber, gasUsed: receipt.gasUsed, submittedAtMs, confirmedAtMs: Date.now() };
  }

  /// chainTime is the latest block timestamp. Dock events are stamped with it, so the contract never
  /// sees an event from its own future.
  async function chainTime(): Promise<bigint> {
    return (await client.getBlock({ blockTag: "latest" })).timestamp;
  }

  /// draftControlledTerms builds live-run terms the demo payer offers to a carrier.
  async function draftControlledTerms(carrier: Address, beneficiary: Address): Promise<Terms> {
    const now = await chainTime();
    const arrivalOpenAt = now + 120n;
    const arrivalCloseAt = now + 20n * 86_400n;
    return {
      payer: addressOf("payer"),
      carrierSigner: carrier,
      beneficiary,
      refundAddress: addressOf("payer"),
      driverSigner: addressOf("driver"),
      facilitySigner: addressOf("facility"),
      resolver: addressOf("resolver"),
      stopRef: toHex(crypto.getRandomValues(new Uint8Array(32))),
      policyHash: keccak256(toHex("dockdue-controlled-policy-v1")),
      offerNonce: BigInt(toHex(crypto.getRandomValues(new Uint8Array(16)))),
      offerExpiry: arrivalOpenAt,
      appointmentAt: arrivalOpenAt,
      arrivalOpenAt,
      arrivalCloseAt,
      evidenceDeadline: arrivalCloseAt + BigInt(controlledPolicy.maxDwellSec),
      timeoutSplitMicros: 0n,
      ...controlledPolicy,
    };
  }

  function signAcceptance(role: RoleName, terms: Terms): Promise<Hex> {
    return accounts[role].signTypedData({ domain, types: acceptTypes, primaryType: "AcceptTerms", message: { terms } });
  }

  /// fund reserves the cap with the payer's single EIP-3009 signature; the relayer pays the gas.
  async function fund(terms: Terms, carrierSig: Hex): Promise<{ id: Hex; step: Step }> {
    const id = agreementId(terms);
    const onChainId = await client.readContract({ address: config.core, abi: dockDueAbi, functionName: "hashTerms", args: [terms] });
    if (onChainId !== id) throw new Error(`agreement id mismatch: local ${id}, contract ${onChainId}; terms types are out of sync`);

    const validBefore = (await chainTime()) + 600n;
    const signature = await accounts.payer.signTypedData({
      domain: config.tokenDomain,
      types: receiveWithAuthorizationTypes,
      primaryType: "ReceiveWithAuthorization",
      message: {
        from: terms.payer,
        to: config.core,
        value: terms.maxPayoutMicros,
        validAfter: 0n,
        validBefore,
        nonce: fundingNonce(id, terms.offerNonce),
      },
    });
    const { v, r, s } = parseSignature(signature);
    const auth = { validAfter: 0n, validBefore, v: Number(v), r, s };
    const step = await send("relayer", "fundWithAuthorization", [terms, carrierSig, auth]);
    return { id, step };
  }

  async function signEvent(role: "driver" | "facility", id: Hex, eventType: number, occurredAt: bigint, revision: number) {
    const ev = {
      agreementId: id,
      eventType,
      role: role === "driver" ? Role.Driver : Role.Facility,
      occurredAt,
      evidenceHash: keccak256(
        encodeAbiParameters(
          [{ type: "bytes32" }, { type: "uint8" }, { type: "string" }, { type: "uint64" }],
          [id, eventType, role, occurredAt],
        ),
      ),
      revision,
    };
    const signature = await accounts[role].signTypedData({ domain, types: dockEventTypes, primaryType: "DockEvent", message: ev });
    return { ev, signature };
  }

  /// recordEvent has the driver and the facility each sign the same event and relays both signatures.
  /// facilityOffsetSec lets a staged scenario record a facility time that disagrees with the driver.
  async function recordEvent(id: Hex, eventType: number, revision: number, facilityOffsetSec = 0n) {
    const at = await chainTime();
    const events = [
      await signEvent("driver", id, eventType, at, revision),
      await signEvent("facility", id, eventType, at - facilityOffsetSec, revision),
    ];
    const step = await send("relayer", "submitEvidence", [id, events]);
    return { at, step };
  }

  const recordArrival = (id: Hex, revision = 0, facilityOffsetSec = 0n) => recordEvent(id, EventType.Arrival, revision, facilityOffsetSec);
  const recordDeparture = (id: Hex, revision = 0) => recordEvent(id, EventType.Departure, revision);
  const recordCandidate = (id: Hex, revision = 0) => send("relayer", "recordCandidate", [id, revision]);

  function agentSettle(id: Hex, revision = 0): Promise<Step> {
    if (!config.grantId) throw new Error("no agent grant configured: set grantId in deployments/aevum.json");
    return send("agent", "settle", [id, config.grantId, revision]);
  }

  /// simulateAgentSettle runs the agent's call as eth_call only. Used to show a revoked grant failing
  /// without sending a transaction, and labelled "simulation" wherever it is shown.
  async function simulateAgentSettle(id: Hex, grantId: Hex, revision = 0): Promise<{ ok: true } | { ok: false; error: string }> {
    try {
      await client.simulateContract({ account: accounts.agent, address: config.core, abi: dockDueAbi, functionName: "settle", args: [id, grantId, revision] });
      return { ok: true };
    } catch (error) {
      const name = (error as { cause?: { data?: { errorName?: string } } }).cause?.data?.errorName;
      return { ok: false, error: name ?? (error as Error).message.split("\n")[0] };
    }
  }

  /// recycle sends the demo carrier's tUSD8 back to the demo payer, so a small faucet balance can fund
  /// many live runs. It is a separate, labelled transfer and never part of a settlement.
  async function recycle(amount: bigint): Promise<Step> {
    const wallet = createWalletClient({ account: accounts.carrier, chain: config.chain, transport });
    const submittedAtMs = Date.now();
    const hash = await wallet.writeContract({
      address: config.token,
      abi: erc20Abi,
      functionName: "transfer",
      args: [addressOf("payer"), amount],
      type: "legacy",
    } as never);
    return confirm(hash, submittedAtMs);
  }

  async function readAgreement(id: Hex) {
    const [terms, state, preview] = await Promise.all([
      client.readContract({ address: config.core, abi: dockDueAbi, functionName: "getTerms", args: [id] }),
      client.readContract({ address: config.core, abi: dockDueAbi, functionName: "getState", args: [id] }),
      client.readContract({ address: config.core, abi: dockDueAbi, functionName: "preview", args: [id] }),
    ]);
    const facts = await client.readContract({ address: config.core, abi: dockDueAbi, functionName: "getFacts", args: [id, state.revision] });
    return { terms, state, facts, preview: { reason: preview[0], payoutMicros: preview[1] } };
  }

  return {
    client,
    addressOf,
    chainTime,
    draftControlledTerms,
    signAcceptance,
    fund,
    recordArrival,
    recordDeparture,
    recordCandidate,
    agentSettle,
    simulateAgentSettle,
    recycle,
    readAgreement,
    send,
    accounts,
    domain,
  };
}

/// Settlement is what a closing transaction proves, decoded from its own logs.
export interface Settlement {
  status: number;
  payoutMicros: bigint;
  refundMicros: bigint;
  beneficiary: Address;
  refundAddress: Address;
  transfers: { from: Address; to: Address; amountMicros: bigint }[];
}

/// decodeSettlement reads AgreementClosed and the tUSD8 transfers out of a receipt. It trusts only
/// logs emitted by the core and the token, never fields supplied by a caller.
export function decodeSettlement(receipt: TransactionReceipt, core: Address, token: Address): Settlement {
  let closed: Omit<Settlement, "transfers"> | undefined;
  const transfers: Settlement["transfers"] = [];
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() === core.toLowerCase()) {
      const event = decodeEventLog({ abi: dockDueAbi, data: log.data, topics: log.topics, strict: false });
      if (event.eventName === "AgreementClosed") {
        const a = event.args as { status: number; payout: bigint; refund: bigint; beneficiary: Address; refundAddress: Address };
        closed = { status: a.status, payoutMicros: a.payout, refundMicros: a.refund, beneficiary: a.beneficiary, refundAddress: a.refundAddress };
      }
    } else if (log.address.toLowerCase() === token.toLowerCase()) {
      const event = decodeEventLog({ abi: erc20Abi, data: log.data, topics: log.topics, strict: false });
      if (event.eventName === "Transfer") {
        const a = event.args as { from: Address; to: Address; value: bigint };
        transfers.push({ from: a.from, to: a.to, amountMicros: a.value });
      }
    }
  }
  if (!closed) throw new Error(`transaction ${receipt.transactionHash} did not close an agreement`);
  return { ...closed, transfers };
}
