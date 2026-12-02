import "./env.server";
import { PrismaClient } from "@prisma/client";

declare global {
  // eslint-disable-next-line no-var
  var prismaGlobal: PrismaClient | undefined;
}

const rawDatabaseUrl = process.env.DATABASE_URL?.trim() || "";
const isLocalDbOnVercel =
  Boolean(process.env.VERCEL) &&
  (rawDatabaseUrl.includes("@localhost") || rawDatabaseUrl.includes("@127.0.0.1"));
const hasDatabaseUrl = Boolean(rawDatabaseUrl) && !isLocalDbOnVercel;

function getRawClient(): PrismaClient | null {
  if (!hasDatabaseUrl) return null;
  try {
    if (process.env.NODE_ENV !== "production") {
      if (!global.prismaGlobal) {
        global.prismaGlobal = new PrismaClient();
      }
      return global.prismaGlobal;
    }
    if (!global.prismaGlobal) {
      global.prismaGlobal = new PrismaClient();
    }
    return global.prismaGlobal;
  } catch (err) {
    console.warn("[db] Failed to initialize PrismaClient:", (err as Error).message);
    return null;
  }
}

function defaultForMethod(method: string): unknown {
  switch (method) {
    case "findMany":
    case "groupBy":
      return [];
    case "count":
      return 0;
    case "findUnique":
    case "findFirst":
      return null;
    case "deleteMany":
    case "updateMany":
      return { count: 0 };
    default:
      return null;
  }
}

// When no database is configured (for example a preview build), reads return
// empty results so pages still render. When a database IS configured, every
// call goes straight to Prisma: errors are thrown (so jobs retry and alert)
// and the original lazy Prisma promises are returned, which keeps
// db.$transaction([...]) atomic.
function createModelProxy(modelName: string) {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (typeof prop !== "string") return undefined;
        return (...args: unknown[]) => {
          const client = getRawClient() as Record<string, Record<string, (...a: unknown[]) => unknown>> | null;
          if (!client) return Promise.resolve(defaultForMethod(prop));
          const delegate = client[modelName];
          if (!delegate || typeof delegate[prop] !== "function") {
            throw new Error(`[db] Unknown model or method: ${modelName}.${prop}. Run prisma generate.`);
          }
          return delegate[prop](...args);
        };
      },
    },
  );
}

const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    if (prop === "then") return undefined;
    if (typeof prop === "string" && prop.startsWith("$")) {
      const client = getRawClient() as unknown as Record<string, unknown> | null;
      if (!client) {
        if (prop === "$queryRaw" || prop === "$queryRawUnsafe") return async () => [];
        if (prop === "$transaction") return async (arg: unknown) => (Array.isArray(arg) ? [] : null);
        return async () => undefined;
      }
      const member = client[prop];
      return typeof member === "function" ? (member as (...a: unknown[]) => unknown).bind(client) : member;
    }
    if (typeof prop === "string") {
      return createModelProxy(prop);
    }
    return undefined;
  },
});

export default prisma;
/**
 * Sessions of the private L-Beauty Order Bridge app (model MarketplaceSession).
 * Same shape as the public app's Session table.
 */
export function marketplaceSessions() {
  return (prisma as unknown as { marketplaceSession: typeof prisma.session }).marketplaceSession;
}
