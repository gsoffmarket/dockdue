import Link from "next/link";
import { copy } from "@/copy";
import { Receipt } from "@/components/receipt";
import { SettlementsTable } from "@/components/settlements-table";
import { ATRI_URL } from "@/lib/links";
import { latestPaid, liveSettlements, stagedSettlements } from "@/server/proof-data";

export const revalidate = 30;

const l = copy.landing;

export default async function Landing() {
  const [hero, live] = await Promise.all([latestPaid(), liveSettlements(5)]);
  const latest = [...live, ...stagedSettlements()].slice(0, 5);

  return (
    <>
      <div className="overflow-x-clip">
        <section className="mx-auto grid max-w-[1200px] items-center gap-14 px-5 pb-24 pt-10 md:px-8 md:pt-16 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-7">
            <p className="label">{l.eyebrow}</p>
            <h1 className="display mt-6 max-w-[11ch] text-[52px] sm:text-[72px] lg:text-[92px]">{l.title}</h1>
            <p className="body mt-8 max-w-[520px] text-[17px] leading-relaxed md:text-[19px]">{l.body}</p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link href="/proof#live" className="btn btn-solid">
                {l.primary}
              </Link>
              <Link href="/#how" className="btn btn-ghost">
                {l.secondary}
              </Link>
            </div>
            <p className="muted mt-8 text-[14px]">{copy.brand.testnet}</p>
          </div>
          <div className="relative lg:col-span-5">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-10 -top-16 h-72 w-72 rounded-full opacity-60 blur-3xl md:h-96 md:w-96"
              style={{ background: "radial-gradient(circle at 30% 30%, #feed7a 0%, #ff8400 45%, #df91f7 80%, transparent 100%)" }}
            />
            <div className="relative">
              {hero ? <Receipt row={hero} caption={l.heroCaption} /> : <p className="card-bone p-9 text-[17px]">{l.heroEmpty}</p>}
            </div>
          </div>
        </section>
      </div>

      <section aria-labelledby="problem" className="border-t border-char">
        <div className="mx-auto max-w-[1200px] px-5 py-24 md:px-8 md:py-32">
          <h2 id="problem" className="display text-[64px] sm:text-[96px] lg:text-[125px]">
            {l.problemFigure}
          </h2>
          <p className="body mt-8 max-w-[560px] text-[19px] leading-relaxed">
            {l.problemBody}{" "}
            <a href={ATRI_URL} target="_blank" rel="noreferrer" className="link text-bone">
              {l.problemSource}
              <span className="sr-only"> {copy.footer.external}</span>
            </a>
          </p>
        </div>
      </section>

      <section id="how" aria-labelledby="how-title" className="scroll-mt-8 border-t border-char">
        <div className="mx-auto max-w-[1200px] px-5 py-24 md:px-8">
          <h2 id="how-title" className="heading text-[40px] md:text-[61px]">
            {l.howTitle}
          </h2>
          <ol className="mt-16 grid gap-px overflow-hidden rounded-card border border-char bg-char sm:grid-cols-2 lg:grid-cols-4">
            {l.steps.map(([title, text], i) => (
              <li key={title} className="bg-obsidian p-8">
                <span className="display block text-[80px] text-bone/90 tabular" aria-hidden>
                  {i + 1}
                </span>
                <h3 className="mt-8 text-[21px] leading-tight">{title}</h3>
                <p className="body mt-3 text-[15px] leading-relaxed">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="agent-title" className="border-t border-char">
        <div className="mx-auto max-w-[1200px] px-5 py-24 md:px-8">
          <h2 id="agent-title" className="heading max-w-[16ch] text-[40px] md:text-[61px]">
            {l.agentTitle}
          </h2>
          <div className="mt-16 grid border-t border-bone/30 md:grid-cols-2">
            <div className="pt-6 md:pr-12">
              <h3 className="label">{l.agentCan}</h3>
              <ul className="mt-6 space-y-5 text-[21px] leading-snug">
                {l.can.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            <div className="mt-12 border-t border-bone/30 pt-6 md:mt-0 md:border-l md:border-t-0 md:border-l-char md:pl-12">
              <h3 className="label">{l.agentCannot}</h3>
              <ul className="mt-6 space-y-5 text-[21px] leading-snug text-bone/80">
                {l.cannot.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="proof-title" className="border-t border-char">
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

      <section aria-labelledby="close-title" className="border-t border-char">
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
