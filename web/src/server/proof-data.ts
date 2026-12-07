import type { Hex } from "viem";
import staged from "../../../deployments/aevum-runs.json";
import { sql } from "./db";

/// Settlement rows for the landing page and /proof. Staged runs come from the committed snapshot, so
/// the judge path works with the database down; live runs are added when the database answers.

export interface StagedStep {
  step: string;
  hash: Hex;
  block: string;
  gasUsed: string;
  submittedAtMs: number;
  confirmedAtMs: number;
}

export interface StagedRun {
  scenario: string;
  agreementId: Hex;
  steps: StagedStep[];
  payoutMicros?: string;
  refundMicros?: string;
  simulation?: { call: string; result: string };
  recordedAt: string;
}

export interface SettlementRow {
  scenario: string;
  agreementId: Hex;
  reservedMicros: bigint;
  payoutMicros: bigint | null;
  refundMicros: bigint | null;
  closeTx: Hex | null;
  closeConfirmMs: number | null;
  recordedAt: string;
  live: boolean;
}

const CLOSING_STEPS = ["settle", "manual", "resolve"];
const RESERVE = 2_000_000n;

export const stagedRuns = (staged as { runs: StagedRun[] }).runs;

function fromStaged(run: StagedRun): SettlementRow {
  const close = run.steps.find((s) => CLOSING_STEPS.includes(s.step));
  return {
    scenario: run.scenario,
    agreementId: run.agreementId,
    reservedMicros: RESERVE,
    payoutMicros: run.payoutMicros ? BigInt(run.payoutMicros) : null,
    refundMicros: run.refundMicros ? BigInt(run.refundMicros) : null,
    closeTx: close?.hash ?? null,
    closeConfirmMs: close ? close.confirmedAtMs - close.submittedAtMs : null,
    recordedAt: run.recordedAt,
    live: false,
  };
}

/// liveSettlements returns the newest settled live runs, or none if the database is unavailable.
export async function liveSettlements(limit = 5): Promise<SettlementRow[]> {
  if (!process.env.DATABASE_URL) return [];
  try {
    const rows = await sql()<{ agreement_id: Hex; payout_micros: string; refund_micros: string; tx_hash: Hex; submitted_at: Date; confirmed_at: Date; finished_at: Date }[]>`
      select r.agreement_id, r.payout_micros, r.refund_micros, r.finished_at, s.tx_hash, s.submitted_at, s.confirmed_at
      from runs r join run_steps s on s.run_id = r.id and s.step = 'settle'
      where r.status = 'settled' order by r.finished_at desc limit ${limit}`;
    return rows.map((row) => ({
      scenario: "live",
      agreementId: row.agreement_id,
      reservedMicros: RESERVE,
      payoutMicros: BigInt(row.payout_micros),
      refundMicros: BigInt(row.refund_micros),
      closeTx: row.tx_hash,
      closeConfirmMs: row.confirmed_at.getTime() - row.submitted_at.getTime(),
      recordedAt: row.finished_at.toISOString(),
      live: true,
    }));
  } catch {
    return [];
  }
}

export function stagedSettlements(): SettlementRow[] {
  return stagedRuns.map(fromStaged);
}

/// latestPaid is the proof page's headline run: the newest settlement that paid the carrier something.
export async function latestPaid(): Promise<SettlementRow | undefined> {
  const live = await liveSettlements(5);
  return [...live, ...stagedSettlements()].find((row) => row.payoutMicros !== null && row.payoutMicros > 0n);
}

export interface StopTransaction {
  step: string;
  hash: Hex;
  confirmMs: number;
}

/// stopTransactions lists the transactions DockDue sent for one agreement, from the staged snapshot or
/// the live-run log. An agreement funded outside DockDue's demo has none recorded here.
export async function stopTransactions(id: Hex): Promise<{ scenario: string; steps: StopTransaction[] } | undefined> {
  const run = stagedRuns.find((r) => r.agreementId.toLowerCase() === id.toLowerCase());
  if (run) return { scenario: run.scenario, steps: run.steps.map((s) => ({ step: s.step, hash: s.hash, confirmMs: s.confirmedAtMs - s.submittedAtMs })) };
  if (!process.env.DATABASE_URL) return undefined;
  try {
    const rows = await sql()<{ step: string; tx_hash: Hex; submitted_at: Date; confirmed_at: Date }[]>`
      select s.step, s.tx_hash, s.submitted_at, s.confirmed_at
      from runs r join run_steps s on s.run_id = r.id
      where r.agreement_id = ${id.toLowerCase()} order by s.confirmed_at`;
    if (rows.length === 0) return undefined;
    return { scenario: "live", steps: rows.map((row) => ({ step: row.step, hash: row.tx_hash, confirmMs: row.confirmed_at.getTime() - row.submitted_at.getTime() })) };
  } catch {
    return undefined;
  }
}
