import { copy } from "@/copy";
import { explorer } from "@/lib/aevum";
import { amount, seconds, shortHex } from "@/lib/format";
import type { SettlementRow } from "@/server/proof-data";

/// Receipt renders a settlement as a document: hairline rows, amounts right-aligned, the hash in mono.
export function Receipt({ row, caption }: { row: SettlementRow; caption: string }) {
  const rows: [string, string][] = [
    [copy.run.reserved, amount(row.reservedMicros)],
    [copy.run.toCarrier, amount(row.payoutMicros)],
    [copy.run.returned, amount(row.refundMicros)],
    [copy.run.confirmedIn, seconds(row.closeConfirmMs)],
  ];
  return (
    <figure className="card p-7 md:p-9">
      <figcaption className="text-[14px] text-ash">{caption}</figcaption>
      <p className="display mt-6 text-[56px] md:text-[72px] tabular">{amount(row.payoutMicros)}</p>
      <p className="mt-1 text-[15px] text-ash">tUSD8 {copy.run.toCarrier.toLowerCase()}</p>
      <dl className="mt-8 border-t border-edge">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between border-b border-edge py-3 text-[15px]">
            <dt className="text-ash">{label}</dt>
            <dd className="tabular">{value}</dd>
          </div>
        ))}
      </dl>
      {row.closeTx && (
        <a href={explorer.tx(row.closeTx)} target="_blank" rel="noreferrer" className="link mt-5 inline-flex min-h-11 items-center gap-2 font-mono text-[13px] text-mist">
          {shortHex(row.closeTx, 10, 8)} <span aria-hidden>↗</span>
          <span className="sr-only">{copy.footer.external}</span>
        </a>
      )}
    </figure>
  );
}
