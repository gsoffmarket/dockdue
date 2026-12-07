import { after } from "next/server";
import { failure, json, problem } from "@/server/http";
import { advance, findRun, recycle, refillPool } from "@/server/runs";
import { runView } from "@/server/view";

export const maxDuration = 60;

const STEPS = { arrival: "arrival", departure: "departure", settlement: "settle" } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/// POST /api/v1/runs/:id/{arrival|departure|settlement} moves a live stop one step on chain.
/// Repeating a step that already happened returns the run unchanged.
export async function POST(_request: Request, ctx: RouteContext<"/api/v1/runs/[id]/[step]">) {
  const { id, step } = await ctx.params;
  if (!UUID.test(id) || !(step in STEPS)) return problem(404, "run_not_found", "No such step", "Check the link and try again.");
  try {
    const found = await findRun(id);
    if (!found) return problem(404, "run_not_found", "No such run", "Check the link and try again.");
    const run = await advance(found.run, STEPS[step as keyof typeof STEPS]);
    if (run.status === "settled") {
      after(async () => {
        await recycle(run).catch(() => undefined);
        await refillPool().catch(() => undefined);
      });
    }
    const latest = await findRun(id);
    return json(runView(latest!.run, latest!.steps));
  } catch (error) {
    return failure(error, `run ${step}`);
  }
}
