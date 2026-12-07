import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { copy } from "@/copy";
import { AddressLink, TxLink } from "@/components/explorer-link";
import { StatusMark, stopMark } from "@/components/status-mark";
import { deployment } from "@/lib/aevum";
import { amount, seconds, shortHex, span, utc } from "@/lib/format";
import { parseAgreementId, readStop, type Stop } from "@/server/chain";
import { stopTransactions, type StopTransaction } from "@/server/proof-data";

export const metadata: Metadata = { title: "Stop" };
export const revalidate = 10;

const s = copy.stop;
const CLOSED_FROM = 4;

export default async function StopPage({ params }: PageProps<"/stops/[id]">) {
  const id = parseAgreementId((await params).id);
  if (!id) notFound();
  if (!deployment.core) return <Message text={s.notDeployed} />;

  const [stop, recorded] = await Promise.all([readStop(id).catch(() => null), stopTransactions(id)]);
  if (stop === null) return <Message text={s.unreachable} />;
  if (!stop) return <Message text={s.notFound} />;

  const mark = stopMark(stop.state.status, stop.preview.reason);
  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-8 pt-10 md:px-8 md:pt-16">
      <Link href="/proof" className="link muted text-[14px]">
        {s.back}
      </Link>
      <div className="mt-8 flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="label">{s.title}</p>
          <h1 className="display mt-4 font-mono text-[26px] md:text-[40px]">{shortHex(id, 8, 6)}</h1>
        </div>
        <div className="sm:text-right">
          <StatusMark {...mark} />
          <p className="muted mt-2 text-[13px]">{s.readAt}</p>
        </div>
      </div>

      <div className="mt-14 grid gap-14 lg:grid-cols-12 lg:gap-10">
        <div className="space-y-16 lg:col-span-7">
          <Timeline stop={stop} />
          <Terms stop={stop} />
        </div>
        <div className="space-y-16 lg:col-span-5">
          <StopReceipt stop={stop} />
          <Transactions steps={recorded?.steps} />
        </div>
      </div>
    </div>
  );
}

function Timeline({ stop }: { stop: Stop }) {
  const [driverIn, dockIn] = stop.facts;
  const gap = driverIn && dockIn ? (driverIn > dockIn ? driverIn - dockIn : dockIn - driverIn) : null;
  const held = gap !== null && gap > BigInt(stop.terms.timeToleranceSec);
  return (
    <section aria-labelledby="timeline">
      <h2 id="timeline" className="heading text-[32px] md:text-[40px]">
        {s.timeline}
      </h2>
      <p className="body mt-3 max-w-[520px] text-[15px]">{s.timelineNote}</p>
      <ol className="mt-8 border-t border-char">
        {stop.facts.map((at, slot) => (
          <li key={s.slots[slot]} className="flex flex-wrap items-baseline justify-between gap-3 border-b border-char py-4 text-[15px]">
            <StatusMark tone={at ? "paid" : "neutral"} label={s.slots[slot]} />
            <span className={at ? "font-mono text-[13px]" : "muted text-[14px]"}>{at ? utc(at) : s.notSigned}</span>
          </li>
        ))}
      </ol>
      {gap !== null && (
        <p className="mt-5 text-[15px]">
          {held ? (
            <StatusMark tone="held" label={s.held(span(gap), span(stop.terms.timeToleranceSec))} />
          ) : (
            <span className="muted">
              {s.gap} {span(gap)}
            </span>
          )}
        </p>
      )}
    </section>
  );
}

function Terms({ stop }: { stop: Stop }) {
  const t = stop.terms;
  const r = s.rows;
  const rows: [string, React.ReactNode][] = [
    [r.rate, `${amount(t.rateMicrosPerHour)} ${s.perHour}`],
    [r.free, span(t.freeSeconds)],
    [r.window, span(t.billableWindowSeconds)],
    [r.cap, `${amount(t.maxPayoutMicros)} tUSD8`],
    [r.tolerance, span(t.timeToleranceSec)],
    [r.challenge, span(t.challengeSeconds)],
    [r.beneficiary, <AddressLink key="b" address={t.beneficiary} />],
    [r.refund, <AddressLink key="r" address={t.refundAddress} />],
    [r.driver, <AddressLink key="d" address={t.driverSigner} />],
    [r.facility, <AddressLink key="f" address={t.facilitySigner} />],
    [r.resolver, <AddressLink key="x" address={t.resolver} />],
  ];
  return (
    <section aria-labelledby="terms">
      <h2 id="terms" className="heading text-[32px] md:text-[40px]">
        {s.terms}
      </h2>
      <p className="body mt-3 max-w-[520px] text-[15px]">{s.termsNote}</p>
      <dl className="mt-8 border-t border-char">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-wrap items-baseline justify-between gap-3 border-b border-char py-3.5 text-[15px]">
            <dt className="muted">{label}</dt>
            <dd className="tabular">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function StopReceipt({ stop }: { stop: Stop }) {
  const closed = stop.state.status >= CLOSED_FROM;
  const payout = closed ? stop.state.payout : null;
  const refund = closed ? stop.terms.maxPayoutMicros - stop.state.payout : null;
  return (
    <section aria-labelledby="receipt" className="card-bone p-7 md:p-9">
      <h2 id="receipt" className="text-[14px] text-obsidian/60">
        {s.receipt}
      </h2>
      {closed ? (
        <>
          <p className="display mt-6 text-[56px] tabular">{amount(payout)}</p>
          <p className="mt-1 text-[15px] text-obsidian/70">tUSD8 {copy.run.toCarrier.toLowerCase()}</p>
        </>
      ) : (
        <p className="mt-6 text-[17px] leading-relaxed">{s.noReceipt}</p>
      )}
      <dl className="mt-8 border-t border-obsidian/15">
        {(
          [
            [copy.run.reserved, amount(stop.terms.maxPayoutMicros)],
            [copy.run.toCarrier, amount(payout)],
            [copy.run.returned, amount(refund)],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex justify-between border-b border-obsidian/15 py-3 text-[15px]">
            <dt className="text-obsidian/70">{label}</dt>
            <dd className="tabular">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Transactions({ steps }: { steps?: StopTransaction[] }) {
  return (
    <section aria-labelledby="transactions">
      <h2 id="transactions" className="heading text-[32px] md:text-[40px]">
        {s.transactions}
      </h2>
      {steps ? (
        <ol className="mt-8 border-t border-char">
          {steps.map((step) => (
            <li key={step.hash} className="flex flex-wrap items-baseline justify-between gap-3 border-b border-char py-3.5 text-[15px]">
              <span>{s.steps[step.step] ?? step.step}</span>
              <span className="flex items-baseline gap-4">
                <span className="muted text-[13px] tabular">{seconds(step.confirmMs)}</span>
                <TxLink hash={step.hash} />
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="body mt-6 text-[15px] leading-relaxed">{s.noTransactions}</p>
      )}
    </section>
  );
}


function Message({ text }: { text: string }) {
  return (
    <div className="mx-auto max-w-[1200px] px-5 py-24 md:px-8">
      <Link href="/proof" className="link muted text-[14px]">
        {s.back}
      </Link>
      <p className="heading mt-8 max-w-[20ch] text-[32px] md:text-[40px]">{text}</p>
    </div>
  );
}
