import { NextResponse } from "next/server";

/// problem returns an RFC 9457 problem+json response. Clients branch on `code`, never on `detail`.
export function problem(status: number, code: string, title: string, detail: string, headers: Record<string, string> = {}) {
  return new NextResponse(JSON.stringify({ type: `https://dockdue.app/problems/${code}`, code, title, status, detail }), {
    status,
    headers: { "content-type": "application/problem+json", ...headers },
  });
}

/// json serialises bigint as decimal strings so amounts never pass through floating point.
export function json(body: unknown, status = 200) {
  return new NextResponse(JSON.stringify(body, (_key, value) => (typeof value === "bigint" ? value.toString() : value)), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/// clientIp trusts only the header the hosting platform sets; anything else falls back to one bucket.
export function clientIp(request: Request): string {
  return request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

/// failure logs an unexpected error as one JSON line and returns a reference the visitor can quote.
export function failure(error: unknown, where: string) {
  const reference = crypto.randomUUID().slice(0, 8);
  console.error(JSON.stringify({ level: "error", where, reference, message: (error as Error).message }));
  return problem(502, "chain_unavailable", "The network did not answer", `Your funds are unchanged. Try again, or quote reference ${reference}.`);
}
