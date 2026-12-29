import { createHash, randomBytes, randomInt } from "node:crypto";
import argon2 from "argon2";
import { Pool, type PoolClient } from "pg";
import type { NextRequest, NextResponse } from "next/server";

export const PLAYER_IDLE_TTL_SECONDS = 30 * 60;
export const PLAYER_MAX_TTL_SECONDS = 60 * 60 * 24 * 7;
export const ADMIN_IDLE_TTL_SECONDS = 15 * 60;
export const ADMIN_MAX_TTL_SECONDS = 60 * 60 * 12;

type GlobalWithPool = typeof globalThis & { __wooTitanAuthPool?: Pool };
const globalWithPool = globalThis as GlobalWithPool;

export function getPool(): Pool {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured.");
  }
  if (!globalWithPool.__wooTitanAuthPool) {
    globalWithPool.__wooTitanAuthPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ...(process.env.NODE_ENV === "production"
        ? { ssl: { rejectUnauthorized: false } }
        : {})
    });
  }
  return globalWithPool.__wooTitanAuthPool;
}

export function normalizeMobile(value: string): string | null {
  const compact = value.trim().replace(/[\s().-]/g, "");
  let normalized = compact;

  if (/^[6-9]\d{9}$/.test(compact)) {
    normalized = `+91${compact}`;
  } else if (/^91[6-9]\d{9}$/.test(compact)) {
    normalized = `+${compact}`;
  }

  return /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null;
}

export function makePublicId(): string {
  return String(randomInt(10_000_000, 99_999_999));
}

export function makeReferralCode(): string {
  return randomBytes(5).toString("hex").toUpperCase();
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1
  });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function insertSession(
  client: PoolClient,
  accountId: string,
  request: NextRequest,
  accountType: "PLAYER" | "ADMIN" = "PLAYER"
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const ttl = accountType === "ADMIN" ? ADMIN_IDLE_TTL_SECONDS : PLAYER_IDLE_TTL_SECONDS;
  const expiresAt = new Date(Date.now() + ttl * 1000);
  const userAgent = request.headers.get("user-agent")?.slice(0, 512) || null;

  await client.query(
    `INSERT INTO identity.user_sessions
      (account_id, session_token_hash, expires_at, user_agent)
     VALUES ($1, $2, $3, $4)`,
    [accountId, tokenHash, expiresAt, userAgent]
  );

  return token;
}

export function setSessionCookie(response: NextResponse, token: string, accountType: "PLAYER" | "ADMIN" = "PLAYER"): void {
  const maxAge = accountType === "ADMIN" ? ADMIN_MAX_TTL_SECONDS : PLAYER_MAX_TTL_SECONDS;
  response.cookies.set("wt_session", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set("wt_session", "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    expires: new Date(0)
  });
}

/**
 * Check the browser Origin against the public host seen by the reverse proxy.
 * On Render, request.url can reflect an internal/proxied URL, so comparing it
 * directly with Origin can reject legitimate same-origin browser requests.
 * Render's forwarded host/protocol headers describe the public request.
 */
export function hasSameOrigin(request: NextRequest): boolean {
  const originHeader = request.headers.get("origin");
  if (!originHeader || originHeader === "null") return false;

  try {
    const origin = new URL(originHeader);
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const host = forwardedHost || request.headers.get("host");
    if (!host) return false;

    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const expectedProtocol = forwardedProto
      ? `${forwardedProto.replace(/:$/, "")}:`
      : new URL(request.url).protocol;

    return origin.host.toLowerCase() === host.toLowerCase() &&
      origin.protocol === expectedProtocol;
  } catch {
    return false;
  }
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function consumeRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  let bucket = rateBuckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(key, bucket);
  }

  bucket.count += 1;

  if (rateBuckets.size > 2_000) {
    for (const [entryKey, entry] of rateBuckets) {
      if (entry.resetAt <= now) rateBuckets.delete(entryKey);
    }
  }

  return {
    allowed: bucket.count <= limit,
    retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
  };
}

export function requestRateKey(request: NextRequest): string {
  const ip =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  return ip.slice(0, 100);
}
