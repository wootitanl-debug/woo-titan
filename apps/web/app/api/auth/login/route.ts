import { NextRequest, NextResponse } from "next/server";
import {
  consumeRateLimit,
  getPool,
  hasSameOrigin,
  insertSession,
  normalizeMobile,
  requestRateKey,
  setSessionCookie,
  verifyPassword
} from "../../../../lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type LoginBody = { mobile?: unknown; password?: unknown };

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Request could not be verified." }, { status: 403 });
  }

  const rate = consumeRateLimit(`login:${requestRateKey(request)}`, 10, 15 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait before trying again." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const body = (await request.json().catch(() => null)) as LoginBody | null;
  if (!body || typeof body.mobile !== "string" || typeof body.password !== "string") {
    return NextResponse.json({ error: "Enter your mobile number and password." }, { status: 400 });
  }

  const mobile = normalizeMobile(body.mobile);
  if (!mobile || body.password.length < 1 || body.password.length > 128) {
    return NextResponse.json({ error: "Mobile number or password is incorrect." }, { status: 401 });
  }

  const pool = getPool();
  const accountResult = await pool.query(
    `SELECT a.id, a.public_id, a.status, a.created_at, c.mobile_e164, cr.password_hash
     FROM identity.accounts a
     JOIN identity.account_contacts c ON c.account_id = a.id
     JOIN identity.account_credentials cr ON cr.account_id = a.id
     JOIN identity.account_roles ar ON ar.account_id = a.id AND ar.role_code = 'PLAYER'
     WHERE c.mobile_e164 = $1 AND a.account_type = 'PLAYER'
     LIMIT 1`,
    [mobile]
  );

  const account = accountResult.rows[0];
  const passwordValid = account
    ? await verifyPassword(account.password_hash, body.password)
    : false;

  if (!account || !passwordValid) {
    if (account) {
      await pool.query(
        `INSERT INTO identity.login_history
          (account_id, success, user_agent, failure_reason_code)
         VALUES ($1, false, $2, 'INVALID_CREDENTIALS')`,
        [account.id, request.headers.get("user-agent")?.slice(0, 512) || null]
      ).catch(() => undefined);
    }
    return NextResponse.json(
      { error: "Mobile number or password is incorrect." },
      { status: 401 }
    );
  }

  if (account.status !== "ACTIVE") {
    await pool.query(
      `INSERT INTO identity.login_history
        (account_id, success, user_agent, failure_reason_code)
       VALUES ($1, false, $2, 'ACCOUNT_UNAVAILABLE')`,
      [account.id, request.headers.get("user-agent")?.slice(0, 512) || null]
    ).catch(() => undefined);
    return NextResponse.json(
      { error: "This account is currently unavailable. Please contact support." },
      { status: 403 }
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const current = await client.query(
      `SELECT status FROM identity.accounts WHERE id = $1 FOR UPDATE`,
      [account.id]
    );
    if (current.rows[0]?.status !== "ACTIVE") {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "This account is currently unavailable. Please contact support." },
        { status: 403 }
      );
    }

    const sessionToken = await insertSession(client, account.id, request);
    await client.query(
      `INSERT INTO identity.login_history (account_id, success, user_agent)
       VALUES ($1, true, $2)`,
      [account.id, request.headers.get("user-agent")?.slice(0, 512) || null]
    );
    await client.query(
      `INSERT INTO security.audit_logs
        (actor_account_id, actor_type, action_key, target_type, target_id, outcome, reason)
       VALUES ($1, 'PLAYER', 'PLAYER_LOGIN', 'ACCOUNT', $1, 'SUCCESS', 'Password login')`,
      [account.id]
    );
    await client.query("COMMIT");

    const response = NextResponse.json({
      success: true,
      player: {
        id: account.public_id,
        phoneNumber: account.mobile_e164,
        createdAt: account.created_at
      }
    });
    response.headers.set("Cache-Control", "no-store");
    setSessionCookie(response, sessionToken);
    return response;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("Woo Titan login failed:", (error as { code?: string }).code || "database_error");
    return NextResponse.json({ error: "Login is temporarily unavailable." }, { status: 503 });
  } finally {
    client.release();
  }
}
