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
    <figure className="card-bone p-7 md:p-9">
      <figcaption className="text-[14px] text-obsidian/60">{caption}</figcaption>
      <p className="display mt-6 text-[56px] md:text-[72px] tabular">{amount(row.payoutMicros)}</p>
      <p className="mt-1 text-[15px] text-obsidian/70">tUSD8 {copy.run.toCarrier.toLowerCase()}</p>
      <dl className="mt-8 border-t border-obsidian/15">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between border-b border-obsidian/15 py-3 text-[15px]">
            <dt className="text-obsidian/70">{label}</dt>
            <dd className="tabular">{value}</dd>
          </div>
        ))}
      </dl>
      {row.closeTx && (
        <a href={explorer.tx(row.closeTx)} target="_blank" rel="noreferrer" className="mt-5 inline-flex min-h-11 items-center gap-2 font-mono text-[13px] text-obsidian/80 underline decoration-obsidian/30 underline-offset-4 hover:decoration-obsidian">
          {shortHex(row.closeTx, 10, 8)} <span aria-hidden>↗</span>
          <span className="sr-only">{copy.footer.external}</span>
        </a>
      )}
    </figure>
  );
}
