import postgres from "postgres";
import { env } from "./env";

let client: postgres.Sql | undefined;

/// sql is the one Postgres pool for the process. Neon and local Postgres both speak TCP here.
export function sql(): postgres.Sql {
  client ??= postgres(env().DATABASE_URL, { max: 5, idle_timeout: 20, connect_timeout: 10 });
  return client;
}
