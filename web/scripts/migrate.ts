// Applies web/migrations/*.sql in name order, each once, each in its own transaction.
// Usage: DATABASE_URL=... pnpm --filter web db:migrate
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set: point it at the Postgres database to migrate");

const db = postgres(url, { max: 1, onnotice: () => {} });
await db`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
const applied = new Set((await db<{ name: string }[]>`select name from schema_migrations`).map((row) => row.name));
const dir = new URL("../migrations/", import.meta.url);
for (const name of readdirSync(dir).filter((file) => file.endsWith(".sql")).sort()) {
  if (applied.has(name)) continue;
  await db.begin(async (tx) => {
    await tx.unsafe(readFileSync(new URL(name, dir), "utf8"));
    await tx`insert into schema_migrations (name) values (${name})`;
  });
  console.log(`applied ${name}`);
}
await db.end();
