import { decodeEventLog, erc20Abi, type Address, type TransactionReceipt } from "viem";
import { dockDueAbi } from "./abi";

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
