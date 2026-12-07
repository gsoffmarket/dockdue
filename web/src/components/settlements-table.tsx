import Link from "next/link";
import { copy } from "@/copy";
import { amount, seconds, shortHex } from "@/lib/format";
import type { SettlementRow } from "@/server/proof-data";
import { TxLink } from "./explorer-link";
import { scenarioMark, StatusMark } from "./status-mark";

/// SettlementsTable lists real settlements. On narrow screens it scrolls sideways with its headers.
/// The scroller is `relative` so the absolutely positioned sr-only labels inside it are clipped with it
/// instead of widening the page.
export function SettlementsTable({ rows }: { rows: SettlementRow[] }) {
  if (rows.length === 0) return <p className="body py-10">{copy.table.empty}</p>;
  const t = copy.table;
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse text-left text-[15px]">
        <thead>
          <tr className="border-b border-seam">
            {[t.stop, t.scenario, t.reserved, t.paid, t.returned, t.confirmedIn, t.transaction].map((h, i) => (
              <th key={h} scope="col" className={`label py-3 font-normal ${i >= 2 && i <= 5 ? "text-right" : ""} ${i > 0 ? "pl-6" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const mark = scenarioMark(row.scenario);
            return (
              <tr key={`${row.agreementId}-${row.scenario}`} className="border-b border-seam last:border-b-0">
                <td className="py-4">
                  <Link href={`/stops/${row.agreementId}`} className="link font-mono text-[13px]">
                    {shortHex(row.agreementId)}
                  </Link>
                </td>
                <td className="py-4 pl-6">
                  <StatusMark {...mark} />
                </td>
                <td className="py-4 pl-6 text-right tabular">{amount(row.reservedMicros)}</td>
                <td className="py-4 pl-6 text-right text-money tabular">{amount(row.payoutMicros)}</td>
                <td className="py-4 pl-6 text-right tabular">{amount(row.refundMicros)}</td>
                <td className="py-4 pl-6 text-right tabular">{seconds(row.closeConfirmMs)}</td>
                <td className="py-4 pl-6">
                  {row.closeTx ? (
                    <TxLink hash={row.closeTx} />
                  ) : (
                    <span className="muted">-</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
