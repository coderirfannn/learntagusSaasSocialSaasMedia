import { drizzle } from "drizzle-orm/node-postgres";
import pg, { type PoolConfig } from "pg";
import * as schema from "./schema";

const { Pool } = pg;

const rawConnectionString = (
  process.env["SUPABASE_POOLER_URI"] ||
  process.env["SUPABASE_POSTGRES_URI"] ||
  process.env["SUPABASE_DB_URL"] ||
  process.env["DATABASE_URL"] ||
  ""
).trim();

if (!rawConnectionString) {
  throw new Error(
    "SUPABASE_POOLER_URI or SUPABASE_POSTGRES_URI (or DATABASE_URL) must be set to connect to PostgreSQL.",
  );
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function buildPoolConfig(raw: string): PoolConfig {
  const isServerless = Boolean(
    process.env["VERCEL"] || process.env["AWS_LAMBDA_FUNCTION_NAME"],
  );
  const poolTuning: Partial<PoolConfig> = {
    max: isServerless ? 2 : 5,
    idleTimeoutMillis: isServerless ? 5_000 : 30_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: isServerless,
  };

  const isSupabaseRemote =
    raw.includes("supabase.co") ||
    raw.includes("supabase.com") ||
    raw.includes("pooler.supabase.com");

  const ssl = isSupabaseRemote ? { rejectUnauthorized: false } : undefined;

  const protoIdx = raw.indexOf("://");
  const lastAt = raw.lastIndexOf("@");

  if (protoIdx !== -1 && lastAt > protoIdx) {
    const authPart = raw.slice(protoIdx + 3, lastAt);
    const rest = raw.slice(lastAt + 1);
    const colonIdx = authPart.indexOf(":");

    let user =
      colonIdx !== -1
        ? decodeURIComponentSafe(authPart.slice(0, colonIdx))
        : decodeURIComponentSafe(authPart);
    const password =
      colonIdx !== -1
        ? decodeURIComponentSafe(authPart.slice(colonIdx + 1))
        : undefined;

    const queryIdx = rest.indexOf("?");
    const hostPathPart = queryIdx !== -1 ? rest.slice(0, queryIdx) : rest;
    const slashIdx = hostPathPart.indexOf("/");
    const hostPort =
      slashIdx !== -1 ? hostPathPart.slice(0, slashIdx) : hostPathPart;
    const database =
      slashIdx !== -1 ? hostPathPart.slice(slashIdx + 1) || "postgres" : "postgres";

    const portColonIdx = hostPort.lastIndexOf(":");
    let host =
      portColonIdx !== -1 ? hostPort.slice(0, portColonIdx) : hostPort;
    let port =
      portColonIdx !== -1 ? Number(hostPort.slice(portColonIdx + 1)) : 5432;
    if (Number.isNaN(port)) port = 5432;

    // Supabase direct hosts (db.<ref>.supabase.co) are IPv6-only.
    // When SUPABASE_POOLER_HOST is set, route via IPv4 pooler automatically.
    const poolerHost = process.env["SUPABASE_POOLER_HOST"]?.trim();
    const directMatch = host.match(/^db\.([a-z0-9]+)\.supabase\.co$/i);
    if (directMatch && poolerHost) {
      const ref = directMatch[1]!;
      host = poolerHost;
      if (!user.includes(".")) {
        user = `${user}.${ref}`;
      }
    }

    // Serverless functions (Vercel) must use Supabase Transaction Mode (6543)
    // instead of Session Mode (5432, pool_size=15) to avoid EMAXCONNSESSION.
    if (isServerless && host.includes("pooler.supabase.com") && port === 5432) {
      port = 6543;
    }

    return {
      host,
      port,
      user,
      password,
      database,
      ssl,
      ...poolTuning,
    };
  }

  return {
    connectionString: raw,
    ssl,
    ...poolTuning,
  };
}

export const pool = new Pool(buildPoolConfig(rawConnectionString));
export const db = drizzle(pool, { schema });

export * from "./schema";
