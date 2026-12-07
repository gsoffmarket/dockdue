"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPublicClient, http, type Hex } from "viem";
import { copy } from "@/copy";
import { aevum, core, deployment, explorer, TUSD8 } from "@/lib/aevum";
import { payout } from "@/lib/detention";
import { amount, clock, seconds, shortHex } from "@/lib/format";
import { decodeSettlement, type Settlement } from "@/lib/settlement";
import { controlledPolicy } from "@/lib/terms";
import type { RunView } from "@/server/view";
import { TxLink } from "./explorer-link";
import { StatusMark } from "./status-mark";

/// LiveRun drives one real stop from the browser. The page advances only when the server returns a
/// confirmed transaction; the clock is derived from the chain time of the signed arrival.

type Phase = "idle" | "claiming" | "arriving" | "waiting" | "departing" | "settling" | "settled";

const AUTO_DEPART_SECONDS = controlledPolicy.freeSeconds + 10;
const r = copy.run;

async function call(path: string, method: "POST" | "GET" = "POST"): Promise<RunView> {
  const response = await fetch(path, { method });
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(body.detail ?? r.networkError), { code: body.code as string });
  return body;
}

export function LiveRun() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [run, setRun] = useState<RunView>();
  const [error, setError] = useState<string>();
  const [now, setNow] = useState(() => Date.now());
  const startedAt = useRef<number>(0);
  const retry = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (phase === "idle" || phase === "settled") return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [phase]);

  const step = useCallback(async (current: RunView, name: "arrival" | "departure" | "settlement", next: Phase, after: Phase) => {
    setPhase(next);
    setError(undefined);
    try {
      const updated = await call(`/api/v1/runs/${current.id}/${name}`);
      setRun(updated);
      setPhase(after);
      return updated;
    } catch (e) {
      setError((e as Error).message);
      retry.current = () => void step(current, name, next, after);
      return undefined;
    }
  }, []);

  const settle = useCallback(
    async (current: RunView) => {
      const departed = await step(current, "departure", "departing", "settling");
      if (departed) await step(departed, "settlement", "settling", "settled");
    },
    [step],
  );

  // Depart once ten detention seconds have run after the free time.
  useEffect(() => {
    if (phase !== "waiting" || !run?.arrivedAt) return;
    if ((now - Date.parse(run.arrivedAt)) / 1000 >= AUTO_DEPART_SECONDS) void settle(run);
  }, [phase, now, run, settle]);

  async function start() {
    startedAt.current = Date.now();
    setPhase("claiming");
    setError(undefined);
    try {
      const claimed = await call("/api/v1/runs");
      setRun(claimed);
      await step(claimed, "arrival", "arriving", "waiting");
    } catch (e) {
      setPhase("idle");
      setError((e as Error).message);
      retry.current = () => void start();
    }
  }

  const arrivedAt = run?.arrivedAt ? BigInt(Math.floor(Date.parse(run.arrivedAt) / 1000)) : undefined;
  const sinceArrival = run?.arrivedAt ? (now - Date.parse(run.arrivedAt)) / 1000 : 0;
  const freeLeft = controlledPolicy.freeSeconds - sinceArrival;
  const owed = arrivedAt !== undefined ? payout({ ...controlledPolicy, appointmentAt: arrivedAt }, arrivedAt, arrivedAt + BigInt(Math.max(0, Math.floor(sinceArrival)))) : 0n;
  const elapsed = startedAt.current ? Math.floor(((phase === "settled" && run?.finishedAt ? Date.parse(run.finishedAt) : now) - startedAt.current) / 1000) : 0;

  return (
    <div className="card p-6 md:p-10">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="max-w-[560px]">
          <h2 className="heading text-[28px] md:text-[36px]">{r.title}</h2>
          <p className="body mt-4 text-[15px] leading-relaxed">{r.intro}</p>
        </div>
        {phase !== "idle" && <p className="muted text-[14px] tabular" aria-live="off">{r.elapsed(elapsed)}</p>}
      </div>

      {phase === "idle" && (
        <>
          <ol className="mt-8 grid gap-4 text-[15px] sm:grid-cols-2 lg:grid-cols-4">
            {r.preview.map((label, i) => (
              <li key={label} className="border-t border-edge pt-4">
                <span className="block text-[13px] text-ash tabular">{String(i + 1).padStart(2, "0")}</span>
                <span className="mt-1 block">{label}</span>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button type="button" onClick={start} disabled={!deployment.core} aria-describedby={deployment.core ? undefined : "run-not-ready"} className="btn btn-solid">
              {r.start}
            </button>
            {!deployment.core && (
              <p id="run-not-ready" className="muted text-[14px]">
                {r.notReady}
              </p>
            )}
          </div>
        </>
      )}

      {phase !== "idle" && (
        <div className="mt-10 grid gap-10 lg:grid-cols-12">
          <ol className="space-y-0 border-t border-edge lg:col-span-7" aria-live="polite">
            <Row done={!!run} active={phase === "claiming"} label={r.starting} tx={run?.steps.find((s) => s.step === "fund")?.txHash} />
            <Row done={!!run?.arrivedAt} active={phase === "arriving"} label={run?.arrivedAt ? r.arrived : r.arriving} tx={run?.steps.find((s) => s.step === "arrival")?.txHash} signers />
            <Row done={!!run?.departedAt} active={phase === "departing"} label={run?.departedAt ? r.departed : r.departing} tx={run?.steps.find((s) => s.step === "candidate")?.txHash} signers />
            <Row done={phase === "settled"} active={phase === "settling"} label={phase === "settling" ? r.submitted : r.settling} tx={run?.steps.find((s) => s.step === "settle")?.txHash} />
          </ol>

          <div className="lg:col-span-5">
            {phase !== "settled" ? (
              <div className="border-t border-edge pt-6">
                <p className="label">{freeLeft > 0 || !run?.arrivedAt ? r.free : r.detention}</p>
                <p className="display mt-3 text-[64px] tabular" aria-live="off">
                  {run?.arrivedAt ? clock(freeLeft > 0 ? freeLeft : -freeLeft) : clock(controlledPolicy.freeSeconds)}
                </p>
                <p className="label mt-6">{r.owed}</p>
                <p className="heading mt-2 text-[28px] text-money tabular">{amount(owed)} tUSD8</p>
              </div>
            ) : (
              run && <SettledReceipt run={run} />
            )}
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="mt-8 flex flex-wrap items-center gap-4 border-t border-edge pt-6">
          <StatusMark tone="held" label={error} />
          <button type="button" onClick={() => retry.current()} className="btn btn-ghost">
            {r.retry}
          </button>
        </div>
      )}
    </div>
  );
}

function Row({ done, active, label, tx, signers = false }: { done: boolean; active: boolean; label: string; tx?: string; signers?: boolean }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b border-edge py-4 text-[15px]">
      <span className="flex items-center gap-3">
        <StatusMark tone={done ? "paid" : active ? "waiting" : "neutral"} label={label} />
        {signers && done && <span className="muted text-[13px]">{copy.proof.keysLabel}</span>}
      </span>
      {tx && (
        <TxLink hash={tx} />
      )}
    </li>
  );
}

function SettledReceipt({ run }: { run: RunView }) {
  const settle = run.steps.find((s) => s.step === "settle");
  const [verified, setVerified] = useState<Settlement | "checking" | Error>();

  async function verify() {
    if (!settle) return;
    setVerified("checking");
    try {
      const client = createPublicClient({ chain: aevum, transport: http() });
      const receipt = await client.getTransactionReceipt({ hash: settle.txHash as Hex });
      setVerified(decodeSettlement(receipt, core().address, TUSD8));
    } catch (e) {
      setVerified(e as Error);
    }
  }

  const rows: [string, string][] = [
    [r.reserved, amount(2_000_000n)],
    [r.toCarrier, amount(run.payoutMicros ? BigInt(run.payoutMicros) : null)],
    [r.returned, amount(run.refundMicros ? BigInt(run.refundMicros) : null)],
    [r.confirmedIn, seconds(settle?.confirmMs)],
  ];
  return (
    <div className="card-highlight p-6">
      <p className="display text-[36px] text-money tabular">{r.paid(amount(run.payoutMicros ? BigInt(run.payoutMicros) : 0n))}</p>
      <dl className="mt-6 border-t border-sapphire">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between border-b border-sapphire py-2.5 text-[15px]">
            <dt className="text-ash">{label}</dt>
            <dd className="tabular">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" onClick={verify} className="btn btn-solid">
          {r.verify}
        </button>
        {settle && (
          <a href={explorer.tx(settle.txHash)} target="_blank" rel="noreferrer" className="btn btn-ghost">
            {r.openExplorer}
            <span className="sr-only"> {copy.footer.external}</span>
          </a>
        )}
        <Link href={`/stops/${run.agreementId}`} className="btn btn-ghost">
          {r.again}
        </Link>
      </div>
      <div aria-live="polite" className="mt-5 text-[14px]">
        {verified === "checking" && <p className="text-ash">{r.verifying}</p>}
        {verified instanceof Error && <StatusMark tone="held" label={r.networkError} />}
        {verified && verified !== "checking" && !(verified instanceof Error) && (
          <div className="space-y-2">
            <StatusMark tone="paid" label={r.verified} />
            <ul className="space-y-1 font-mono text-[12px] text-mist">
              <li>AgreementClosed: paid {amount(verified.payoutMicros)}, returned {amount(verified.refundMicros)}</li>
              {verified.transfers.map((t) => (
                <li key={`${t.to}-${t.amountMicros}`}>
                  tUSD8 Transfer {amount(t.amountMicros)} to {shortHex(t.to)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
