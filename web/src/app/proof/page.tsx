import type { Metadata } from "next";
import Link from "next/link";
import { copy } from "@/copy";
import { AddressLink } from "@/components/explorer-link";
import { BytecodeCheck } from "@/components/bytecode-check";
import { LiveRun } from "@/components/live-run";
import { SettlementsTable } from "@/components/settlements-table";
import { scenarioMark, StatusMark, type Tone } from "@/components/status-mark";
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
        <h1 className="display text-[44px] md:text-[64px]">{p.title}</h1>
        <p className="body mt-6 max-w-[560px] text-[17px] leading-relaxed">{p.intro}</p>

        <dl className="card mt-12 grid gap-6 p-6 sm:grid-cols-2 lg:grid-cols-5">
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

      <section id="live">
        <LiveRun />
      </section>

      <section aria-labelledby="staged" className="reveal mt-24">
        <h2 id="staged" className="heading text-[28px] md:text-[36px]">
          {p.staged}
        </h2>
        <p className="body mt-3 max-w-[560px] text-[15px]">{p.stagedIntro}</p>
        {stagedRuns.length === 0 && <p className="card body mt-10 p-6 text-[15px]">{p.stagedEmpty}</p>}
        <ul className="card mt-10 px-6 empty:hidden">
          {stagedRuns.map((run) => (
            <li key={run.agreementId} className="grid gap-4 border-b border-seam last:border-b-0 py-6 md:grid-cols-12">
              <div className="md:col-span-3">
                <StatusMark {...scenarioMark(run.scenario)} />
                <Link href={`/stops/${run.agreementId}`} className="link mt-2 block font-mono text-[13px]">
                  {shortHex(run.agreementId)}
                </Link>
              </div>
              <p className="body text-[15px] leading-relaxed md:col-span-5">
                {copy.scenarioNote[run.scenario]}
                {run.simulation && <span className="mt-2 block font-mono text-[12px] text-ash">Simulation: {run.simulation.result}</span>}
              </p>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[12px] md:col-span-4 md:justify-end">
                {run.steps.map((s) => (
                  <li key={s.hash}>
                    <a href={explorer.tx(s.hash)} target="_blank" rel="noreferrer" className="link text-ash">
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

      <section aria-labelledby="latest" className="reveal mt-24">
        <h2 id="latest" className="heading text-[28px] md:text-[36px]">
          {copy.landing.proofTitle}
        </h2>
        <div className="card mt-10 px-6 py-2">
          <SettlementsTable rows={[...live, ...staged.filter((row) => row.closeTx)]} />
        </div>
      </section>

      <section aria-labelledby="measured" className="reveal mt-24 grid gap-12 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <h2 id="measured" className="heading text-[28px] md:text-[36px]">
            {p.measured}
          </h2>
          <p className="body mt-3 text-[15px]">{confirmMs.length ? m.sample(confirmMs.length) : m.none}</p>
        </div>
        <dl className="card grid grid-cols-2 gap-6 p-6 sm:grid-cols-3 lg:col-span-8">
          <Fact label={m.transactions}>
            <span className="heading text-[28px] tabular">{confirmMs.length}</span>
          </Fact>
          <Fact label={m.settlements}>
            <span className="heading text-[28px] tabular">{settled}</span>
          </Fact>
          <Fact label={m.p50}>
            <span className="heading text-[28px] tabular">{seconds(median(confirmMs))}</span>
          </Fact>
          <Fact label={m.max}>
            <span className="heading text-[28px] tabular">{seconds(confirmMs.length ? Math.max(...confirmMs) : null)}</span>
          </Fact>
          <Fact label={m.gas}>
            <span className="heading text-[28px] tabular">{settleGas.length ? median(settleGas)!.toLocaleString("en-US") : "-"}</span>
          </Fact>
        </dl>
      </section>

      <section aria-labelledby="observed" className="reveal mt-24">
        <h2 id="observed" className="heading text-[28px] md:text-[36px]">
          {p.observed}
        </h2>
        <ul className="card mt-10 px-6">
          {p.observedRows.map((row) => (
            <li key={row.claim} className="grid gap-2 border-b border-seam last:border-b-0 py-5 md:grid-cols-12 md:gap-6">
              <span className="md:col-span-3">
                <StatusMark {...observedMark(row.evidence)} />
              </span>
              <span className="text-[17px] md:col-span-4">{row.claim}</span>
              <span className="body text-[15px] md:col-span-5">{row.how}</span>
            </li>
          ))}
        </ul>
        <div className="mt-10 max-w-[720px] border-l border-line pl-6">
          <p className="text-[15px]">{p.keysLabel}</p>
          <p className="body mt-2 text-[15px] leading-relaxed">{p.keysNote}</p>
          {deployment.roles && (
            <ul className="mt-4 grid gap-x-8 gap-y-1 font-mono text-[12px] text-ash sm:grid-cols-2">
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

type Evidence = (typeof p.observedRows)[number]["evidence"];

/// observedMark marks a claim observed only when its evidence is in the deployment record or a recorded
/// run, so the page cannot say more than the chain shows. A claim with no evidence key was never built.
function observedMark(evidence: Evidence): { tone: Tone; label: string } {
  if (evidence === null) return { tone: "neutral", label: p.notObservedMark };
  const present =
    evidence === "core" ? deployment.core !== null
    : evidence === "agent" ? deployment.agent !== null
    : evidence === "fund" ? stagedRuns.some((run) => run.steps.some((s) => s.step === "fund"))
    : stagedRuns.some((run) => run.scenario === evidence);
  return present ? { tone: "paid", label: p.observedMark } : { tone: "waiting", label: p.pendingMark };
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="label">{label}</dt>
      <dd className="mt-2 text-[15px]">{children}</dd>
    </div>
  );
}
