import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  getPool, hasSameOrigin, hashPassword, insertSession, makePublicId,
  normalizeMobile, setSessionCookie
} from "../../../../lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = { bootstrapKey?: unknown; mobile?: unknown; password?: unknown };

function safeSecretMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Request could not be verified." }, { status: 403 });
  }

  const expectedKey = process.env.WOO_TITAN_ADMIN_BOOTSTRAP_KEY;
  if (!expectedKey || expectedKey.length < 32) {
    return NextResponse.json(
      { error: "Admin setup is not enabled. Configure the one-time bootstrap key first." },
      { status: 503 }
    );
  }

  const body = (await request.json().catch(() => null)) as Body | null;
  if (!body || typeof body.bootstrapKey !== "string" ||
      typeof body.mobile !== "string" || typeof body.password !== "string") {
    return NextResponse.json({ error: "Enter the setup key, mobile number and password." }, { status: 400 });
  }
  if (!safeSecretMatch(body.bootstrapKey, expectedKey)) {
    return NextResponse.json({ error: "Setup key is incorrect." }, { status: 403 });
  }

  const mobile = normalizeMobile(body.mobile);
  if (!mobile || body.password.length < 12 || body.password.length > 128) {
    return NextResponse.json(
      { error: "Use a valid mobile number and a password of at least 12 characters." },
      { status: 400 }
    );
  }

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(
      `SELECT 1 FROM identity.admin_profiles WHERE is_main_admin = true LIMIT 1`
    );
    if (existing.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Initial Admin setup has already been completed." }, { status: 409 });
    }

    const passwordHash = await hashPassword(body.password);
    const account = await client.query(
      `INSERT INTO identity.accounts (public_id, account_type, status)
       VALUES ($1, 'ADMIN', 'ACTIVE') RETURNING id, public_id`,
      [makePublicId()]
    );
    const accountId = account.rows[0].id;

    await client.query(
      `INSERT INTO identity.account_contacts (account_id, mobile_e164)
       VALUES ($1, $2)`,
      [accountId, mobile]
    );
    await client.query(
      `INSERT INTO identity.account_credentials (account_id, password_hash)
       VALUES ($1, $2)`,
      [accountId, passwordHash]
    );
    await client.query(
      `INSERT INTO identity.account_roles (account_id, role_code)
       VALUES ($1, 'MAIN_ADMIN')`,
      [accountId]
    );
    await client.query(
      `INSERT INTO identity.admin_profiles (account_id, role_code, is_main_admin)
       VALUES ($1, 'MAIN_ADMIN', true)`,
      [accountId]
    );

    const sessionToken = await insertSession(client, accountId, request);
    await client.query(
      `INSERT INTO security.audit_logs
        (actor_account_id, actor_type, action_key, target_type, target_id, outcome, reason, user_agent)
       VALUES ($1, 'MAIN_ADMIN', 'INITIAL_MAIN_ADMIN_CREATED', 'ACCOUNT', $1,
               'SUCCESS', 'One-time protected bootstrap', $2)`,
      [accountId, request.headers.get("user-agent")?.slice(0, 512) || null]
    );
    await client.query("COMMIT");

    const response = NextResponse.json({
      success: true,
      admin: { id: account.rows[0].public_id, role: "MAIN_ADMIN" }
    });
    response.headers.set("Cache-Control", "no-store");
    setSessionCookie(response, sessionToken);
    return response;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    const code = (error as { code?: string }).code;
    if (code === "23505") {
      return NextResponse.json({ error: "This mobile number or Admin setup already exists." }, { status: 409 });
    }
    console.error("Woo Titan Admin bootstrap failed:", code || "database_error");
    return NextResponse.json({ error: "Admin setup could not be completed." }, { status: 503 });
  } finally {
    client.release();
  }
}
