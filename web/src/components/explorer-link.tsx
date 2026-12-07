import { copy } from "@/copy";
import { explorer } from "@/lib/aevum";
import { shortHex } from "@/lib/format";

/// AddressLink and TxLink open an Aevum explorer page in a new tab and say so to screen readers.

export function AddressLink({ address }: { address: string }) {
  return (
    <a href={explorer.address(address)} target="_blank" rel="noreferrer" className="link font-mono text-[13px]">
      {shortHex(address)}
      <span className="sr-only"> {copy.footer.external}</span>
    </a>
  );
}

export function TxLink({ hash }: { hash: string }) {
  return (
    <a href={explorer.tx(hash)} target="_blank" rel="noreferrer" className="link font-mono text-[13px]">
      {shortHex(hash)} <span aria-hidden>↗</span>
      <span className="sr-only">{copy.footer.external}</span>
    </a>
  );
}
