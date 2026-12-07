import { hashStruct, keccak256, encodeAbiParameters, type Address, type Hex } from "viem";
import { aevum } from "./aevum";
import type { Policy } from "./detention";

/// Terms mirror the Solidity struct field for field. If you change one, change TERMS_TYPE in
/// contracts/src/DockDueSettlement.sol and termsTypes below in the same commit.
export interface Terms {
  payer: Address;
  carrierSigner: Address;
  beneficiary: Address;
  refundAddress: Address;
  driverSigner: Address;
  facilitySigner: Address;
  resolver: Address;
  stopRef: Hex;
  policyHash: Hex;
  offerNonce: bigint;
  offerExpiry: bigint;
  appointmentAt: bigint;
  arrivalOpenAt: bigint;
  arrivalCloseAt: bigint;
  evidenceDeadline: bigint;
  anchorMode: number;
  roundingMode: number;
  freeSeconds: number;
  billableWindowSeconds: number;
  roundingIncrementSec: number;
  maxDwellSec: number;
  timeToleranceSec: number;
  challengeSeconds: number;
  resolutionWindowSec: number;
  rateMicrosPerHour: bigint;
  maxPayoutMicros: bigint;
  timeoutSplitMicros: bigint;
}

const termsFields = [
  { name: "payer", type: "address" },
  { name: "carrierSigner", type: "address" },
  { name: "beneficiary", type: "address" },
  { name: "refundAddress", type: "address" },
  { name: "driverSigner", type: "address" },
  { name: "facilitySigner", type: "address" },
  { name: "resolver", type: "address" },
  { name: "stopRef", type: "bytes32" },
  { name: "policyHash", type: "bytes32" },
  { name: "offerNonce", type: "uint256" },
  { name: "offerExpiry", type: "uint64" },
  { name: "appointmentAt", type: "uint64" },
  { name: "arrivalOpenAt", type: "uint64" },
  { name: "arrivalCloseAt", type: "uint64" },
  { name: "evidenceDeadline", type: "uint64" },
  { name: "anchorMode", type: "uint8" },
  { name: "roundingMode", type: "uint8" },
  { name: "freeSeconds", type: "uint32" },
  { name: "billableWindowSeconds", type: "uint32" },
  { name: "roundingIncrementSec", type: "uint32" },
  { name: "maxDwellSec", type: "uint32" },
  { name: "timeToleranceSec", type: "uint32" },
  { name: "challengeSeconds", type: "uint32" },
  { name: "resolutionWindowSec", type: "uint32" },
  { name: "rateMicrosPerHour", type: "uint128" },
  { name: "maxPayoutMicros", type: "uint128" },
  { name: "timeoutSplitMicros", type: "uint128" },
] as const;

export const acceptTypes = { AcceptTerms: [{ name: "terms", type: "Terms" }], Terms: termsFields } as const;

export const dockEventTypes = {
  DockEvent: [
    { name: "agreementId", type: "bytes32" },
    { name: "eventType", type: "uint8" },
    { name: "role", type: "uint8" },
    { name: "occurredAt", type: "uint64" },
    { name: "evidenceHash", type: "bytes32" },
    { name: "revision", type: "uint32" },
  ],
} as const;

export const amendmentTypes = {
  EvidenceAmendment: [
    { name: "agreementId", type: "bytes32" },
    { name: "fromRevision", type: "uint32" },
  ],
} as const;

export const cancellationTypes = { Cancellation: [{ name: "agreementId", type: "bytes32" }] } as const;

export const resolutionTypes = {
  Resolution: [
    { name: "agreementId", type: "bytes32" },
    { name: "payoutMicros", type: "uint128" },
    { name: "reasonHash", type: "bytes32" },
    { name: "resolutionDeadline", type: "uint64" },
  ],
} as const;

export const receiveWithAuthorizationTypes = {
  ReceiveWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

export const EventType = { Arrival: 1, Departure: 2 } as const;
export const Role = { Driver: 1, Facility: 2 } as const;

/// On-chain agreement states, in the order of the Solidity enum.
export const Status = [
  "None",
  "Funded",
  "Candidate",
  "Disputed",
  "ClosedPaid",
  "ClosedZero",
  "ClosedResolved",
  "ClosedCancelled",
  "ClosedTimeout",
] as const;
export type StatusName = (typeof Status)[number];

export function dockDueDomain(verifyingContract: Address, chainId: number = aevum.id) {
  return { name: "DockDue", version: "1", chainId, verifyingContract } as const;
}

/// agreementId is the EIP-712 struct hash of the terms, exactly as DockDueSettlement.hashTerms computes it.
export function agreementId(t: Terms): Hex {
  return hashStruct({ data: t, primaryType: "Terms", types: { Terms: termsFields } });
}

/// fundingNonce is the EIP-3009 nonce that binds a payer's token authorization to one agreement.
export function fundingNonce(id: Hex, offerNonce: bigint): Hex {
  return keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [id, offerNonce]));
}

export function policyOf(t: Terms): Policy {
  return {
    anchorMode: t.anchorMode,
    roundingMode: t.roundingMode,
    appointmentAt: t.appointmentAt,
    freeSeconds: t.freeSeconds,
    billableWindowSeconds: t.billableWindowSeconds,
    roundingIncrementSec: t.roundingIncrementSec,
    rateMicrosPerHour: t.rateMicrosPerHour,
    maxPayoutMicros: t.maxPayoutMicros,
  };
}

/// Controlled live-run terms: 360 tUSD8 an hour, 10 seconds free, a 50 second window and a 2 tUSD8 cap,
/// so ten payable seconds pay exactly 1 tUSD8. Short on purpose for a demo; not real trucking rates.
export const controlledPolicy = {
  anchorMode: 0,
  roundingMode: 0,
  freeSeconds: 10,
  billableWindowSeconds: 50,
  roundingIncrementSec: 1,
  rateMicrosPerHour: 360_000_000n,
  maxPayoutMicros: 2_000_000n,
  timeToleranceSec: 120,
  challengeSeconds: 0,
  maxDwellSec: 3600,
  resolutionWindowSec: 86_400,
} as const;
