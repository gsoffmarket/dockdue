import Link from "next/link";
import { copy } from "@/copy";
import { HeroScenes } from "@/components/hero-scenes";
import { SettlementsTable } from "@/components/settlements-table";
import { ATRI_URL } from "@/lib/links";
import { liveSettlements, stagedSettlements } from "@/server/proof-data";

export const revalidate = 30;

const l = copy.landing;

export default async function Landing() {
  const live = await liveSettlements(5);
  const latest = [...live, ...stagedSettlements()].slice(0, 5);

  return (
    <>
      <div className="aurora overflow-x-clip">
        <section className="mx-auto grid max-w-[1200px] items-center gap-14 px-5 pb-24 pt-12 md:px-8 md:pt-20 lg:grid-cols-2 lg:gap-12">
          <div>
            <ul className="flex flex-wrap gap-2">
              {l.badges.map((badge) => (
                <li key={badge} className="badge">
                  {badge}
                </li>
              ))}
            </ul>
            <h1 className="display mt-6 text-[44px] sm:text-[56px] lg:text-[64px]">
              <span className="sm:block">{l.titleLead}</span>{" "}
              <span className="underline decoration-lilac decoration-dotted decoration-2 underline-offset-[10px]">{l.titleEmphasis}</span>
            </h1>
            <p className="body mt-6 max-w-[500px] text-[17px] leading-relaxed">{l.body}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/proof#live" className="btn btn-solid">
                {l.primary}
              </Link>
              <Link href="/#how" className="btn btn-ghost">
                {l.secondary}
              </Link>
            </div>
            <p className="muted mt-6 text-[13px]">{copy.brand.testnet}</p>
          </div>
          <HeroScenes />
        </section>
      </div>

      <section aria-labelledby="problem" className="border-t border-edge">
        <div className="mx-auto max-w-[1200px] px-5 py-24 md:px-8 md:py-32">
          <h2 id="problem" className="display text-[64px] sm:text-[96px] lg:text-[125px]">
            {l.problemFigure}
          </h2>
          <p className="body mt-8 max-w-[560px] text-[19px] leading-relaxed">
            {l.problemBody}{" "}
            <a href={ATRI_URL} target="_blank" rel="noreferrer" className="link text-quartz">
              {l.problemSource}
              <span className="sr-only"> {copy.footer.external}</span>
            </a>
          </p>
        </div>
      </section>

      <section id="how" aria-labelledby="how-title" className="border-t border-edge">
        <div className="mx-auto max-w-[1200px] px-5 py-24 md:px-8">
          <h2 id="how-title" className="heading text-[40px] md:text-[61px]">
            {l.howTitle}
          </h2>
          <ol className="mt-16 grid gap-px overflow-hidden rounded-card border border-edge bg-edge sm:grid-cols-2 lg:grid-cols-4">
            {l.steps.map(([title, text], i) => (
              <li key={title} className="bg-abyss p-8">
                <span className="display block text-[80px] text-mist tabular" aria-hidden>
                  {i + 1}
                </span>
                <h3 className="mt-8 text-[21px] leading-tight">{title}</h3>
                <p className="body mt-3 text-[15px] leading-relaxed">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="agent-title" className="border-t border-edge">
        <div className="mx-auto max-w-[1200px] px-5 py-24 md:px-8">
          <h2 id="agent-title" className="heading max-w-[16ch] text-[40px] md:text-[61px]">
            {l.agentTitle}
          </h2>
          <div className="mt-16 grid border-t border-sapphire md:grid-cols-2">
            <div className="pt-6 md:pr-12">
              <h3 className="label">{l.agentCan}</h3>
              <ul className="mt-6 space-y-5 text-[21px] leading-snug">
                {l.can.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            <div className="mt-12 border-t border-sapphire pt-6 md:mt-0 md:border-l md:border-t-0 md:border-l-edge md:pl-12">
              <h3 className="label">{l.agentCannot}</h3>
              <ul className="mt-6 space-y-5 text-[21px] leading-snug text-mist">
                {l.cannot.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="proof-title" className="border-t border-edge">
        <div className="mx-auto max-w-[1200px] px-5 py-24 md:px-8">
          <div className="flex flex-col justify-between gap-8 md:flex-row md:items-end">
            <h2 id="proof-title" className="heading max-w-[14ch] text-[40px] md:text-[61px]">
              {l.proofTitle}
            </h2>
            <Link href="/proof" className="btn btn-ghost self-start md:self-auto">
              {l.proofButton}
            </Link>
          </div>
          <div className="mt-12">
            <SettlementsTable rows={latest} />
          </div>
          <p className="muted mt-6 text-[14px]">{l.proofCaveat}</p>
        </div>
      </section>

      <section aria-labelledby="close-title" className="border-t border-edge">
        <div className="mx-auto max-w-[1200px] px-5 py-28 text-center md:px-8">
          <h2 id="close-title" className="display mx-auto max-w-[14ch] text-[48px] md:text-[80px]">
            {l.closeTitle}
          </h2>
          <Link href="/proof#live" className="btn btn-solid mt-12">
            {l.primary}
          </Link>
        </div>
      </section>
    </>
  );
}
