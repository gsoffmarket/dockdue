import type { RunRow, StepRow } from "./runs";

/// RunView is the public shape of a run. It carries no visitor data.
export function runView(run: RunRow, steps: StepRow[]) {
  return {
    id: run.public_id,
    scenario: run.scenario,
    status: run.status,
    agreementId: run.agreement_id,
    arrivedAt: run.arrived_at_chain?.toISOString() ?? null,
    departedAt: run.departed_at_chain?.toISOString() ?? null,
    finishedAt: run.finished_at?.toISOString() ?? null,
    payoutMicros: run.payout_micros,
    refundMicros: run.refund_micros,
    steps: steps.map((s) => ({
      step: s.step,
      txHash: s.tx_hash,
      block: s.block_number,
      gasUsed: s.gas_used,
      submittedAt: s.submitted_at.toISOString(),
      confirmedAt: s.confirmed_at.toISOString(),
      confirmMs: s.confirmed_at.getTime() - s.submitted_at.getTime(),
    })),
  };
}

export type RunView = ReturnType<typeof runView>;
