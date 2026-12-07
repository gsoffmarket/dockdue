import Link from "next/link";
import { copy } from "@/copy";
import { DetentionMeter } from "@/components/detention-meter";
import { HeroScenes } from "@/components/hero-scenes";
import { SettlementsTable } from "@/components/settlements-table";
import { StepFlow } from "@/components/step-flow";
import { ATRI_URL } from "@/lib/links";
import { liveSettlements, stagedSettlements } from "@/server/proof-data";

export const revalidate = 30;

const l = copy.landing;

// The step pulse eases in and out over 2.4 s, so it reaches the four step dots at uneven times; these offsets
// light each dot as the pulse passes it on the four-column layout. Change them with the travel duration.
const STEP_GLOW_FIRST_MS = 440;
const STEP_GLOW_GAP_MS = 260;

export default async function Landing() {
  const live = await liveSettlements(5);
  const latest = [...live, ...stagedSettlements()].slice(0, 5);

  return (
    <>
      <div className="spotlight overflow-x-clip">
        <section className="mx-auto flex max-w-[1200px] flex-col items-center px-5 pb-28 pt-16 text-center md:px-8 md:pt-24">
          <ul className="enter flex flex-wrap justify-center gap-2">
            {l.badges.map((badge) => (
              <li key={badge} className="badge">
                {badge}
              </li>
            ))}
          </ul>
          <h1 className="display mt-7 text-[48px] sm:text-[72px] lg:text-[88px]">
            <span className="enter-line">
              <span className="sheen text-balance" style={delay(80)}>
                {l.titleLead}
              </span>
            </span>{" "}
            <span className="enter-line">
              <span className="sheen text-balance" style={delay(160)}>
                {l.titleEmphasis}
              </span>
            </span>
          </h1>
          <p className="body enter mt-7 max-w-[540px] text-[18px] leading-relaxed" style={delay(420)}>
            {l.body}
          </p>
          <div className="enter mt-9 flex flex-wrap justify-center gap-3" style={delay(480)}>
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
          <div className="mt-16 w-full max-w-[1080px] text-left md:mt-20">
            <DetentionMeter />
          </div>
        </section>
      </div>

      <section aria-labelledby="problem" className="spotlight spotlight-centre overflow-x-clip">
        <div className="reveal mx-auto flex max-w-[1200px] flex-col items-center px-5 py-28 text-center md:px-8 md:py-40">
          <p className="label">{l.problemLabel}</p>
          <h2 id="problem" className="display sheen mt-6 pb-2 text-[64px] sm:text-[96px] lg:text-[128px]">
            {l.problemFigure}
          </h2>
          <p className="body mt-6 max-w-[560px] text-[18px] leading-relaxed md:text-[20px]">
            {l.problemBody}{" "}
            <a href={ATRI_URL} target="_blank" rel="noreferrer" className="link text-quartz">
              {l.problemSource}
              <span className="sr-only"> {copy.footer.external}</span>
            </a>
          </p>
        </div>
      </section>

      <section id="how" aria-labelledby="how-title" className="reveal mx-auto max-w-[1200px] px-5 py-24 md:px-8">
        <h2 id="how-title" className="heading text-[36px] md:text-[48px]">
          {l.howTitle}
        </h2>
        <StepFlow className="relative isolate mt-14 grid gap-10 lg:grid-cols-4 lg:gap-8">
          <span aria-hidden className="absolute bottom-2 left-[4px] top-2 -z-10 w-px bg-lilac/25 lg:hidden" />
          <span aria-hidden className="absolute inset-x-0 top-[4px] -z-10 hidden h-px overflow-hidden bg-lilac/25 lg:block">
            <span className="flow-pulse block h-full w-1/4 bg-[linear-gradient(90deg,transparent,var(--color-lilac),transparent)]" style={{ transform: "translateX(-100%)" }} />
          </span>
          {l.steps.map(([title, text, when], i) => (
            <li key={title} className="relative pl-8 lg:pl-0">
              <span aria-hidden className="flow-step absolute left-0 top-0 block h-[9px] w-[9px] rounded-full bg-lilac lg:static" style={delay(STEP_GLOW_FIRST_MS + i * STEP_GLOW_GAP_MS)} />
              <p className="text-[13px] text-ash lg:mt-6">{when}</p>
              <h3 className="heading mt-2 text-[24px]">{title}</h3>
              <p className="body mt-2 max-w-[34ch] text-[15px] leading-relaxed">{text}</p>
            </li>
          ))}
        </StepFlow>
      </section>

      <section aria-labelledby="dev-title" className="reveal mx-auto max-w-[1200px] overflow-x-clip px-5 py-20 md:px-8">
        <p className="label">{l.devLabel}</p>
        <h2 id="dev-title" className="heading mt-3 text-[36px] md:text-[48px]">
          {l.devTitle}
        </h2>
        <p className="body mt-4 max-w-[480px] text-[17px]">{l.devBody}</p>
        <div className="mt-10 max-w-[760px]">
          <HeroScenes />
        </div>
      </section>

      <section aria-labelledby="agent-title" className="reveal mx-auto max-w-[1200px] px-5 py-20 md:px-8">
        <p className="label">{l.agentLabel}</p>
        <h2 id="agent-title" className="heading mt-3 max-w-[18ch] text-[36px] md:text-[48px]">
          {l.agentTitle}
        </h2>
        <div className="mt-12 grid items-start gap-12 md:grid-cols-2 md:gap-8">
          <div className="md:pt-8">
            <h3 className="label">{l.agentCan}</h3>
            <AgentList lines={l.can} marker="rounded-full bg-lilac" />
          </div>
          <div className="card-highlight p-8">
            <h3 className="label">{l.agentCannot}</h3>
            <AgentList lines={l.cannot} marker="border-[1.5px] border-mist" />
            <p className="muted mt-8 border-t border-line pt-5 text-[14px] leading-relaxed">{l.cannotNote}</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="proof-title" className="reveal mx-auto max-w-[1200px] px-5 py-20 md:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <h2 id="proof-title" className="heading max-w-[16ch] text-[36px] md:text-[48px]">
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

      <div className="spotlight">
        <section aria-labelledby="close-title" className="reveal mx-auto max-w-[1200px] px-5 py-32 text-center md:px-8">
          <h2 id="close-title" className="display sheen mx-auto max-w-[16ch] text-[44px] md:text-[64px]">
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

function AgentList({ lines, marker }: { lines: readonly string[]; marker: string }) {
  return (
    <ul className="mt-6 space-y-4 text-[19px] leading-snug">
      {lines.map((line) => (
        <li key={line} className="flex items-baseline gap-3">
          <span aria-hidden className={`inline-block h-2 w-2 shrink-0 -translate-y-0.5 ${marker}`} />
          {line}
        </li>
      ))}
    </ul>
  );
}
