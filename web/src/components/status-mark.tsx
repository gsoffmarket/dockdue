import { copy } from "@/copy";

export type Tone = "paid" | "waiting" | "held" | "neutral";

/// StatusMark pairs every state with a word and a shape, so colour is never the only signal:
/// filled dot for paid, ring for waiting, square for held.
export function StatusMark({ tone, label, onBone = false }: { tone: Tone; label: string; onBone?: boolean }) {
  const color = {
    paid: onBone ? "text-paid-ink" : "text-paid",
    waiting: onBone ? "text-waiting-ink" : "text-waiting",
    held: onBone ? "text-held-ink" : "text-held",
    neutral: onBone ? "text-obsidian/60" : "text-bone/60",
  }[tone];
  const shape = {
    paid: "rounded-full bg-current",
    waiting: "rounded-full border-[1.5px] border-current",
    held: "bg-current",
    neutral: "rounded-full border-[1.5px] border-current",
  }[tone];
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap ${color}`}>
      <span aria-hidden className={`inline-block h-2 w-2 ${shape}`} />
      <span>{label}</span>
    </span>
  );
}

/// scenarioTone maps a recorded outcome to its status tone and label.
export function scenarioMark(scenario: string): { tone: Tone; label: string } {
  switch (scenario) {
    case "held":
      return { tone: "held", label: copy.scenario.held };
    case "zero":
      return { tone: "neutral", label: copy.scenario.zero };
    case "revoked":
      return { tone: "paid", label: copy.scenario.revoked };
    case "resolved":
      return { tone: "paid", label: copy.scenario.resolved };
    case "live":
      return { tone: "paid", label: copy.scenario.live };
    default:
      return { tone: "paid", label: copy.scenario.paid };
  }
}

const CONFLICT = 2;

/// stopMark maps the contract's Status enum, plus the preview reason for a funded stop, to a mark.
/// A funded stop whose evidence conflicts is shown as held: no amount can be recorded until it is amended.
export function stopMark(status: number, previewReason: number): { tone: Tone; label: string } {
  const s = copy.status;
  switch (status) {
    case 1:
      return previewReason === CONFLICT ? { tone: "held", label: s.held } : { tone: "waiting", label: s.funded };
    case 2:
      return { tone: "waiting", label: s.candidate };
    case 3:
      return { tone: "held", label: s.disputed };
    case 4:
      return { tone: "paid", label: s.paid };
    case 5:
      return { tone: "neutral", label: s.zero };
    case 6:
      return { tone: "paid", label: s.resolved };
    case 7:
      return { tone: "neutral", label: s.cancelled };
    default:
      return { tone: "neutral", label: s.timeout };
  }
}
