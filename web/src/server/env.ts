import { z } from "zod";
import type { Hex } from "viem";
import type { RoleName } from "./operator";

const privateKey = z.string().regex(/^0x[0-9a-fA-F]{64}$/, "must be a 0x-prefixed 32-byte hex private key").transform((key) => key as Hex);

const schema = z.object({
  DATABASE_URL: z.string().url(),
  AEVUM_RPC_URL: z.string().url().default("https://rpc-test.qday.info"),
  PAYER_PRIVATE_KEY: privateKey,
  CARRIER_PRIVATE_KEY: privateKey,
  DRIVER_PRIVATE_KEY: privateKey,
  FACILITY_PRIVATE_KEY: privateKey,
  AGENT_PRIVATE_KEY: privateKey,
  RELAYER_PRIVATE_KEY: privateKey,
  RESOLVER_PRIVATE_KEY: privateKey,
  VISITOR_HASH_SECRET: z.string().min(32, "must be at least 32 characters; generate one with `openssl rand -hex 32`"),
  LIVE_RUNS_PER_DAY: z.coerce.number().int().min(0).max(500).default(40),
  LIVE_RUNS_PER_VISITOR_PER_DAY: z.coerce.number().int().min(0).max(50).default(3),
  POOL_SIZE: z.coerce.number().int().min(1).max(5).default(2),
});

export type Env = z.infer<typeof schema> & { keys: Record<RoleName, Hex> };

let cached: Env | undefined;

/// env parses server configuration once. A missing or malformed value fails the first request loudly
/// rather than letting a signer start with a bad key.
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
    throw new Error(`invalid server environment: ${fields}. See .env.example`);
  }
  const e = parsed.data;
  cached = {
    ...e,
    keys: {
      payer: e.PAYER_PRIVATE_KEY,
      carrier: e.CARRIER_PRIVATE_KEY,
      driver: e.DRIVER_PRIVATE_KEY,
      facility: e.FACILITY_PRIVATE_KEY,
      agent: e.AGENT_PRIVATE_KEY,
      relayer: e.RELAYER_PRIVATE_KEY,
      resolver: e.RESOLVER_PRIVATE_KEY,
    },
  };
  return cached;
}
