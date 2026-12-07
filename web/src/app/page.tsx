import Link from "next/link";
import { copy } from "@/copy";
import { DetentionMeter } from "@/components/detention-meter";
import { HeroScenes } from "@/components/hero-scenes";
import { SettlementsTable } from "@/components/settlements-table";
import { ATRI_URL } from "@/lib/links";
import { liveSettlements, stagedSettlements } from "@/server/proof-data";

export const revalidate = 30;

const l = copy.landing;

// The step pulse eases in and out over 2.4 s, so it reaches the four badges at uneven times; these offsets
// light each badge as the pulse passes it on the four-column layout. Change them with the travel duration.
const STEP_GLOW_FIRST_MS = 440;
const STEP_GLOW_GAP_MS = 260;

export default async function Landing() {
  const live = await liveSettlements(5);
  const latest = [...live, ...stagedSettlements()].slice(0, 5);

  return (
    <>
      <div className="aurora overflow-x-clip">
        <section className="mx-auto grid max-w-[1200px] items-center gap-14 px-5 pb-24 pt-12 md:px-8 md:pt-20 lg:grid-cols-2 lg:gap-12">
          <div>
            <ul className="enter flex flex-wrap gap-2">
              {l.badges.map((badge) => (
                <li key={badge} className="badge">
                  {badge}
                </li>
              ))}
            </ul>
            <h1 className="display mt-6 text-[44px] sm:text-[56px] lg:text-[64px]">
              <span className="enter-line">
                <span style={delay(80)}>{l.titleLead}</span>
              </span>{" "}
              <span className="enter-line">
                <span style={delay(160)} className="underline decoration-lilac decoration-dotted decoration-2 underline-offset-[10px]">
                  {l.titleEmphasis}
                </span>
              </span>
            </h1>
            <p className="body enter mt-6 max-w-[500px] text-[17px] leading-relaxed" style={delay(420)}>
              {l.body}
            </p>
            <div className="enter mt-8 flex flex-wrap gap-3" style={delay(480)}>
              <Link href="/proof#live" className="btn btn-solid">
                {l.primary}
              </Link>
              <Link href="/#how" className="btn btn-ghost">
                {l.secondary}
              </Link>
            </div>
            <p className="muted enter mt-6 text-[13px]" style={delay(540)}>
              {copy.brand.testnet}
            </p>
          </div>
          <DetentionMeter />
        </section>
      </div>

      <section aria-labelledby="problem" className="mx-auto max-w-[1200px] px-5 py-20 md:px-8">
        <div className="card-highlight p-8 md:p-12">
          <p className="label">{l.problemLabel}</p>
          <h2 id="problem" className="display mt-4 text-[48px] md:text-[64px]">
            {l.problemFigure}
          </h2>
          <p className="body mt-4 max-w-[560px] text-[17px] leading-relaxed">
            {l.problemBody}{" "}
            <a href={ATRI_URL} target="_blank" rel="noreferrer" className="link text-quartz">
              {l.problemSource}
              <span className="sr-only"> {copy.footer.external}</span>
            </a>
          </p>
        </div>
      </section>

      <section id="how" aria-labelledby="how-title" className="mx-auto max-w-[1200px] px-5 py-20 md:px-8">
        <p className="label">{l.howLabel}</p>
        <h2 id="how-title" className="heading mt-3 text-[36px] md:text-[48px]">
          {l.howTitle}
        </h2>
        <ol className="flow relative isolate mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <span aria-hidden className="absolute inset-x-0 top-[37px] -z-10 h-px overflow-hidden bg-lilac/25">
            <span className="flow-pulse block h-full w-1/4 bg-[linear-gradient(90deg,transparent,var(--color-lilac),var(--color-rose),transparent)]" style={{ transform: "translateX(-100%)" }} />
          </span>
          {l.steps.map(([title, text], i) => (
            <li key={title} className="card p-6">
              <span className="badge flow-step tabular" style={delay(STEP_GLOW_FIRST_MS + i * STEP_GLOW_GAP_MS)} aria-hidden>
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="heading mt-6 text-[20px]">{title}</h3>
              <p className="body mt-2 text-[15px] leading-relaxed">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="dev-title" className="mx-auto max-w-[1200px] px-5 py-20 md:px-8">
        <p className="label">{l.devLabel}</p>
        <h2 id="dev-title" className="heading mt-3 text-[36px] md:text-[48px]">
          {l.devTitle}
        </h2>
        <p className="body mt-4 max-w-[480px] text-[17px]">{l.devBody}</p>
        <div className="mt-10 max-w-[760px]">
          <HeroScenes />
        </div>
      </section>

      <section aria-labelledby="agent-title" className="mx-auto max-w-[1200px] px-5 py-20 md:px-8">
        <p className="label">{l.agentLabel}</p>
        <h2 id="agent-title" className="heading mt-3 max-w-[18ch] text-[36px] md:text-[48px]">
          {l.agentTitle}
        </h2>
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          <AgentList title={l.agentCan} lines={l.can} marker="rounded-full bg-lilac" />
          <AgentList title={l.agentCannot} lines={l.cannot} marker="border-[1.5px] border-pewter" />
        </div>
      </section>

      <section aria-labelledby="proof-title" className="mx-auto max-w-[1200px] px-5 py-20 md:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <p className="label">{l.proofLabel}</p>
            <h2 id="proof-title" className="heading mt-3 max-w-[16ch] text-[36px] md:text-[48px]">
              {l.proofTitle}
            </h2>
          </div>
          <Link href="/proof" className="btn btn-ghost self-start md:self-auto">
            {l.proofButton}
          </Link>
        </div>
        <div className="card mt-10 px-6 py-2">
          <SettlementsTable rows={latest} />
        </div>
        <p className="muted mt-4 text-[14px]">{l.proofCaveat}</p>
      </section>

      <div className="aurora">
        <section aria-labelledby="close-title" className="mx-auto max-w-[1200px] px-5 py-24 text-center md:px-8">
          <h2 id="close-title" className="display mx-auto max-w-[16ch] text-[40px] md:text-[56px]">
            {l.closeTitle}
          </h2>
          <Link href="/proof#live" className="btn btn-solid mt-10">
            {l.primary}
          </Link>
        </section>
      </div>
    </>
  );
}

/// delay staggers one part of the hero's entrance through the --d custom property the CSS reads.
function delay(ms: number) {
  return { "--d": `${ms}ms` } as React.CSSProperties;
}

function AgentList({ title, lines, marker }: { title: string; lines: readonly string[]; marker: string }) {
  return (
    <div className="card p-6 md:p-8">
      <h3 className="label">{title}</h3>
      <ul className="mt-6 space-y-4 text-[17px] leading-snug">
        {lines.map((line) => (
          <li key={line} className="flex items-baseline gap-3">
            <span aria-hidden className={`inline-block h-2 w-2 shrink-0 -translate-y-0.5 ${marker}`} />
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}
