import type { Metadata } from "next";
import Link from "next/link";
import { copy } from "@/copy";
import { AddressLink } from "@/components/explorer-link";
import { BytecodeCheck } from "@/components/bytecode-check";
import { LiveRun } from "@/components/live-run";
import { SettlementsTable } from "@/components/settlements-table";
import { scenarioMark, StatusMark } from "@/components/status-mark";
import { deployment, explorer, IDENTITY_REGISTRY } from "@/lib/aevum";
import { seconds, shortHex } from "@/lib/format";
import { GITHUB_URL } from "@/lib/links";
import { latestPaid, liveSettlements, stagedRuns, stagedSettlements } from "@/server/proof-data";

export const metadata: Metadata = { title: "Proof" };
export const revalidate = 15;

const p = copy.proof;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

export default async function ProofPage() {
  const [hero, live] = await Promise.all([latestPaid(), liveSettlements(10)]);
  const staged = stagedSettlements();
  const steps = stagedRuns.flatMap((run) => run.steps);
  const confirmMs = steps.map((s) => s.confirmedAtMs - s.submittedAtMs);
  const settleGas = steps.filter((s) => s.step === "settle").map((s) => Number(s.gasUsed));
  const settled = staged.filter((row) => row.closeTx).length + live.length;
  const m = p.measuredRows;

  return (
    <div className="mx-auto max-w-[1200px] px-5 md:px-8">
      <section className="pb-16 pt-10 md:pt-16">
        <h1 className="display text-[56px] md:text-[96px]">{p.title}</h1>
        <p className="body mt-6 max-w-[560px] text-[17px] leading-relaxed">{p.intro}</p>

        <dl className="mt-14 grid border-t border-char sm:grid-cols-2 lg:grid-cols-5">
          <Fact label={p.facts.chain}>
            <span className="tabular">Aevum testnet · 44005</span>
          </Fact>
          <Fact label={p.facts.contract}>
            {deployment.core ? (
              <AddressLink address={deployment.core.address} />
            ) : (
              <span className="muted">-</span>
            )}
            {deployment.commit && (
              <a href={`${GITHUB_URL}/tree/${deployment.commit}`} target="_blank" rel="noreferrer" className="link muted mt-1 block font-mono text-[12px]">
                {p.facts.commit} {deployment.commit.slice(0, 7)}
                <span className="sr-only"> {copy.footer.external}</span>
              </a>
            )}
          </Fact>
          <Fact label={p.facts.latest}>
            {hero?.closeTx ? (
              <Link href={`/stops/${hero.agreementId}`} className="link tabular">
                {seconds(hero.closeConfirmMs)} to confirm
              </Link>
            ) : (
              <span className="muted">{copy.table.empty}</span>
            )}
          </Fact>
          <Fact label={p.facts.agent}>
            {deployment.agent ? (
              <a href={explorer.tx(deployment.agent.registerTx)} target="_blank" rel="noreferrer" className="link font-mono text-[13px]">
                eip155:44005:{shortHex(IDENTITY_REGISTRY, 4, 4)} #{deployment.agent.agentId}
                <span className="sr-only"> {copy.footer.external}</span>
              </a>
            ) : (
              <span className="muted">-</span>
            )}
          </Fact>
          <Fact label={p.facts.bytecode}>{deployment.core ? <BytecodeCheck /> : <span className="muted">-</span>}</Fact>
        </dl>
      </section>

      <section id="live" className="scroll-mt-8">
        <LiveRun />
      </section>

      <section aria-labelledby="staged" className="mt-24">
        <h2 id="staged" className="heading text-[36px] md:text-[47px]">
          {p.staged}
        </h2>
        <p className="body mt-3 max-w-[560px] text-[15px]">{p.stagedIntro}</p>
        <ul className="mt-10 border-t border-char">
          {stagedRuns.map((run) => (
            <li key={run.agreementId} className="grid gap-4 border-b border-char py-6 md:grid-cols-12">
              <div className="md:col-span-3">
                <StatusMark {...scenarioMark(run.scenario)} />
                <Link href={`/stops/${run.agreementId}`} className="link mt-2 block font-mono text-[13px]">
                  {shortHex(run.agreementId)}
                </Link>
              </div>
              <p className="body text-[15px] leading-relaxed md:col-span-5">
                {copy.scenarioNote[run.scenario]}
                {run.simulation && <span className="mt-2 block font-mono text-[12px] text-bone/60">Simulation: {run.simulation.result}</span>}
              </p>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[12px] md:col-span-4 md:justify-end">
                {run.steps.map((s) => (
                  <li key={s.hash}>
                    <a href={explorer.tx(s.hash)} target="_blank" rel="noreferrer" className="link text-bone/70">
                      {s.step}
                      <span className="sr-only"> transaction {copy.footer.external}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="latest" className="mt-24">
        <h2 id="latest" className="heading text-[36px] md:text-[47px]">
          {copy.landing.proofTitle}
        </h2>
        <div className="mt-10">
          <SettlementsTable rows={[...live, ...staged.filter((row) => row.closeTx)]} />
        </div>
      </section>

      <section aria-labelledby="measured" className="mt-24 grid gap-12 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <h2 id="measured" className="heading text-[36px] md:text-[47px]">
            {p.measured}
          </h2>
          <p className="body mt-3 text-[15px]">{m.sample(confirmMs.length)}</p>
        </div>
        <dl className="grid grid-cols-2 border-t border-char lg:col-span-8">
          <Fact label={m.transactions}>
            <span className="text-[28px] tabular">{confirmMs.length}</span>
          </Fact>
          <Fact label={m.settlements}>
            <span className="text-[28px] tabular">{settled}</span>
          </Fact>
          <Fact label={m.p50}>
            <span className="text-[28px] tabular">{seconds(median(confirmMs))}</span>
          </Fact>
          <Fact label={m.max}>
            <span className="text-[28px] tabular">{seconds(confirmMs.length ? Math.max(...confirmMs) : null)}</span>
          </Fact>
          <Fact label={m.gas}>
            <span className="text-[28px] tabular">{settleGas.length ? median(settleGas)!.toLocaleString("en-US") : "-"}</span>
          </Fact>
        </dl>
      </section>

      <section aria-labelledby="observed" className="mt-24">
        <h2 id="observed" className="heading text-[36px] md:text-[47px]">
          {p.observed}
        </h2>
        <ul className="mt-10 border-t border-char">
          {p.observedRows.map((row) => (
            <li key={row.claim} className="grid gap-2 border-b border-char py-5 md:grid-cols-12 md:gap-6">
              <span className="md:col-span-3">
                <StatusMark tone={row.observed ? "paid" : "neutral"} label={row.observed ? "Observed" : "Not observed"} />
              </span>
              <span className="text-[17px] md:col-span-4">{row.claim}</span>
              <span className="body text-[15px] md:col-span-5">{row.how}</span>
            </li>
          ))}
        </ul>
        <div className="mt-10 max-w-[720px] border-l border-bone/30 pl-6">
          <p className="text-[15px]">{p.keysLabel}</p>
          <p className="body mt-2 text-[15px] leading-relaxed">{p.keysNote}</p>
          {deployment.roles && (
            <ul className="mt-4 grid gap-x-8 gap-y-1 font-mono text-[12px] text-bone/70 sm:grid-cols-2">
              {Object.entries(deployment.roles).map(([role, address]) => (
                <li key={role}>
                  {role.padEnd(9, " ")} {shortHex(address)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-char py-5 pr-6">
      <dt className="label">{label}</dt>
      <dd className="mt-2 text-[15px]">{children}</dd>
    </div>
  );
}
