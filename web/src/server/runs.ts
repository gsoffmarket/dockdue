import { createHmac } from "node:crypto";
import { erc20Abi, type Hex } from "viem";
import { aevum, core, deployment, tusd8Domain, TUSD8 } from "@/lib/aevum";
import { controlledPolicy } from "@/lib/terms";
import { sql } from "./db";
import { env } from "./env";
import { createOperator, type Operator, type Step } from "./operator";
import { decodeSettlement } from "@/lib/settlement";

/// Live runs: a visitor takes one pre-funded agreement from the pool and watches it settle.
///
/// The pool exists so the judge path never waits on funding. One run at a time is allowed, which keeps
/// the demo operator's nonces simple and the budget predictable. Runs are rows; money and evidence are
/// read from the chain. A run abandoned mid-way is finished by the server on the next request, so its
/// reserve never sits locked until the timeout.

export type RunStatus = "pooled" | "claimed" | "arrived" | "departed" | "settled" | "held" | "failed";
export type StepName = "fund" | "scope" | "arrival" | "departure" | "candidate" | "settle" | "recycle" | "revoke" | "manual" | "dispute" | "resolve";

export interface RunRow {
  id: string;
  public_id: string;
  scenario: string;
  agreement_id: Hex;
  status: RunStatus;
  claimed_at: Date | null;
  arrived_at_chain: Date | null;
  departed_at_chain: Date | null;
  finished_at: Date | null;
  payout_micros: string | null;
  refund_micros: string | null;
}

export interface StepRow {
  step: StepName;
  tx_hash: Hex;
  block_number: string;
  gas_used: string;
  submitted_at: Date;
  confirmed_at: Date;
}

/// RunRefusal is an expected reason a run cannot start. The API maps each to a status code.
export type RunRefusal = "busy" | "visitor_limit" | "daily_limit" | "pool_empty";

const ACTIVE_RUN_TIMEOUT_MS = 3 * 60_000;

let cachedOperator: Operator | undefined;

export function operator(): Operator {
  if (cachedOperator) return cachedOperator;
  const e = env();
  cachedOperator = createOperator({
    chain: aevum,
    rpcUrl: e.AEVUM_RPC_URL,
    core: core().address,
    token: TUSD8,
    tokenDomain: tusd8Domain,
    keys: e.keys,
    grantId: deployment.agent?.grantId,
  });
  return cachedOperator;
}

/// visitorHash identifies a visitor for the daily limit without storing their IP. It is keyed with a
/// server secret because a plain hash of an IPv4 address can be reversed by trying all 2^32 of them,
/// and it includes the UTC date so the same visitor cannot be linked across days.
export function visitorHash(secret: string, ip: string, now: Date): string {
  return createHmac("sha256", secret).update(`${now.toISOString().slice(0, 10)}:${ip}`).digest("hex");
}

async function recordStep(runId: string, step: StepName, s: Step) {
  await sql()`
    insert into run_steps (run_id, step, tx_hash, block_number, gas_used, submitted_at, confirmed_at)
    values (${runId}, ${step}, ${s.hash.toLowerCase()}, ${s.block.toString()}, ${s.gasUsed.toString()},
            ${new Date(s.submittedAtMs)}, ${new Date(s.confirmedAtMs)})`;
}

/// claim hands the visitor the oldest pooled agreement, or says why it cannot.
export async function claim(visitor: string): Promise<RunRow | RunRefusal> {
  const e = env();
  const db = sql();
  return db.begin(async (tx) => {
    // Serialise claims so two visitors cannot both pass the one-active-run check.
    await tx`select pg_advisory_xact_lock(4400501)`;
    const [active] = await tx<{ n: number }[]>`
      select count(*)::int as n from runs
      where status in ('claimed', 'arrived', 'departed') and claimed_at > now() - ${`${ACTIVE_RUN_TIMEOUT_MS} milliseconds`}::interval`;
    if (active.n > 0) return "busy";
    const [today] = await tx<{ total: number; mine: number }[]>`
      select count(*)::int as total, count(*) filter (where visitor_hash = ${visitor})::int as mine
      from runs where scenario = 'live' and claimed_at > now() - interval '1 day'`;
    if (today.mine >= e.LIVE_RUNS_PER_VISITOR_PER_DAY) return "visitor_limit";
    if (today.total >= e.LIVE_RUNS_PER_DAY) return "daily_limit";
    const [run] = await tx<RunRow[]>`
      update runs set status = 'claimed', claimed_at = now(), visitor_hash = ${visitor}
      where id = (select id from runs where status = 'pooled' and opens_at <= now() order by id limit 1 for update skip locked)
      returning *`;
    return run ?? "pool_empty";
  });
}

export async function findRun(publicId: string): Promise<{ run: RunRow; steps: StepRow[] } | undefined> {
  const [run] = await sql()<RunRow[]>`select * from runs where public_id = ${publicId}`;
  if (!run) return undefined;
  const steps = await sql()<StepRow[]>`
    select step, tx_hash, block_number, gas_used, submitted_at, confirmed_at
    from run_steps where run_id = ${run.id} order by confirmed_at`;
  return { run, steps };
}

/// advance moves a run one step and returns it. Each step only runs from the state before it, so a
/// retried or duplicated request cannot record evidence twice or settle twice.
export async function advance(run: RunRow, step: "arrival" | "departure" | "settle"): Promise<RunRow> {
  const op = operator();
  const id = run.agreement_id;
  if (step === "arrival" && run.status === "claimed") {
    const { at, step: s } = await op.recordArrival(id);
    await recordStep(run.id, "arrival", s);
    return update(run.id, "arrived", { arrived_at_chain: new Date(Number(at) * 1000) });
  }
  if (step === "departure" && run.status === "arrived") {
    const { at, step: s } = await op.recordDeparture(id);
    await recordStep(run.id, "departure", s);
    await recordStep(run.id, "candidate", await op.recordCandidate(id));
    return update(run.id, "departed", { departed_at_chain: new Date(Number(at) * 1000) });
  }
  if (step === "settle" && run.status === "departed") {
    const s = await op.agentSettle(id);
    await recordStep(run.id, "settle", s);
    const receipt = await op.client.getTransactionReceipt({ hash: s.hash });
    const settled = decodeSettlement(receipt, core().address, TUSD8);
    return update(run.id, "settled", {
      finished_at: new Date(s.confirmedAtMs),
      payout_micros: settled.payoutMicros.toString(),
      refund_micros: settled.refundMicros.toString(),
    });
  }
  return run;
}

async function update(runId: string, status: RunStatus, fields: Partial<Record<keyof RunRow, unknown>>): Promise<RunRow> {
  const [row] = await sql()<RunRow[]>`update runs set ${sql()({ status, ...fields } as never)} where id = ${runId} returning *`;
  return row;
}

/// recycle returns what the demo carrier received to the demo payer. Labelled as its own step.
export async function recycle(run: RunRow) {
  if (run.status !== "settled" || !run.payout_micros || run.payout_micros === "0") return;
  const op = operator();
  const balance = await op.client.readContract({ address: TUSD8, abi: erc20Abi, functionName: "balanceOf", args: [op.addressOf("carrier")] });
  const amount = BigInt(run.payout_micros);
  if (balance < amount) return;
  await recordStep(run.id, "recycle", await op.recycle(amount));
}

/// refillPool funds new live-run agreements until the pool is full or the payer runs out of tUSD8.
export async function refillPool() {
  const e = env();
  const op = operator();
  const grantId = deployment.agent?.grantId;
  if (!grantId) throw new Error("no agent grant in deployments/aevum.json: stage the deployment first");
  for (;;) {
    const [{ n }] = await sql()<{ n: number }[]>`select count(*)::int as n from runs where status = 'pooled'`;
    if (n >= e.POOL_SIZE) return;
    const balance = await op.client.readContract({ address: TUSD8, abi: erc20Abi, functionName: "balanceOf", args: [op.addressOf("payer")] });
    if (balance < controlledPolicy.maxPayoutMicros) return;

    const carrier = op.addressOf("carrier");
    const terms = await op.draftControlledTerms(carrier, carrier);
    const { id, step } = await op.fund(terms, await op.signAcceptance("carrier", terms));
    const opensAt = new Date(Number(terms.arrivalOpenAt) * 1000);
    const [run] = await sql()<RunRow[]>`
      insert into runs (scenario, agreement_id, status, opens_at) values ('live', ${id.toLowerCase()}, 'pooled', ${opensAt}) returning *`;
    await recordStep(run.id, "fund", step);
    await recordStep(run.id, "scope", await op.send("payer", "addGrantScope", [grantId, [id]]));
  }
}

/// finishAbandoned completes runs a visitor left mid-way, so their reserves settle instead of waiting
/// weeks for the timeout. A run that never recorded an arrival goes back to the pool untouched.
export async function finishAbandoned() {
  const stale = await sql()<RunRow[]>`
    select * from runs where status in ('claimed', 'arrived', 'departed')
    and claimed_at < now() - ${`${ACTIVE_RUN_TIMEOUT_MS} milliseconds`}::interval order by id limit 3`;
  for (const run of stale) {
    if (run.status === "claimed") {
      await sql()`update runs set status = 'pooled', claimed_at = null, visitor_hash = null where id = ${run.id}`;
      continue;
    }
    try {
      let current = run;
      if (current.status === "arrived") current = await advance(current, "departure");
      current = await advance(current, "settle");
      await recycle(current);
    } catch (error) {
      await sql()`update runs set status = 'failed', error = ${(error as Error).message.slice(0, 500)} where id = ${run.id}`;
    }
  }
}
