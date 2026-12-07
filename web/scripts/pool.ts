// Keeps the live-run pool funded and finishes runs visitors abandoned. Safe to run any time; the
// hosted app does the same after each settlement.
//   pnpm --filter web exec tsx --env-file=.env.local scripts/pool.ts
import { finishAbandoned, refillPool } from "../src/server/runs";
import { sql } from "../src/server/db";

await finishAbandoned();
await refillPool();
const pool = await sql()<{ status: string; n: number }[]>`select status, count(*)::int as n from runs group by status order by status`;
for (const row of pool) console.log(`${row.status.padEnd(9)} ${row.n}`);
await sql().end();
