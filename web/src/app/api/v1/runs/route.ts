import { after } from "next/server";
import { clientIp, failure, json, problem } from "@/server/http";
import { env } from "@/server/env";
import { claim, finishAbandoned, visitorHash } from "@/server/runs";
import { runView } from "@/server/view";

export const maxDuration = 60;

const refusals = {
  busy: [409, "Another live stop is running", "Watch it settle, or start yours in about a minute."],
  visitor_limit: [429, "You have used today's live stops", "The recorded runs below are real and verifiable."],
  daily_limit: [429, "Live runs are paused", "Live runs are paused. The recorded runs below are real and verifiable."],
  pool_empty: [503, "No funded stop is ready", "A new stop is being funded. Try again in a minute."],
} as const;

/// POST /api/v1/runs claims a pre-funded agreement for a live stop.
export async function POST(request: Request) {
  after(() => finishAbandoned().catch(() => undefined));
  try {
    const run = await claim(visitorHash(env().VISITOR_HASH_SECRET, clientIp(request), new Date()));
    if (typeof run === "string") {
      const [status, title, detail] = refusals[run];
      return problem(status, run, title, detail, status === 429 || status === 409 ? { "retry-after": "60" } : {});
    }
    return json(runView(run, []), 201);
  } catch (error) {
    return failure(error, "claim run");
  }
}
