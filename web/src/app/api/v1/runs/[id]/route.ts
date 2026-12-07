import { failure, json, problem } from "@/server/http";
import { findRun } from "@/server/runs";
import { runView } from "@/server/view";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/// GET /api/v1/runs/:id returns a run and every transaction behind it.
export async function GET(_request: Request, ctx: RouteContext<"/api/v1/runs/[id]">) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return problem(404, "run_not_found", "No such run", "Check the link and try again.");
  try {
    const found = await findRun(id);
    if (!found) return problem(404, "run_not_found", "No such run", "Check the link and try again.");
    return json(runView(found.run, found.steps));
  } catch (error) {
    return failure(error, "read run");
  }
}
