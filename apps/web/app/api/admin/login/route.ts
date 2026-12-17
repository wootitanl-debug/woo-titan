import { NextRequest, NextResponse } from "next/server";
import {
  consumeRateLimit, getPool, hasSameOrigin, insertSession, normalizeMobile,
  requestRateKey, setSessionCookie, verifyPassword
} from "../../../../lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = { mobile?: unknown; password?: unknown };

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Request could not be verified." }, { status: 403 });
  }
  const rate = consumeRateLimit(`admin-login:${requestRateKey(request)}`, 6, 15 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many Admin login attempts. Please wait before trying again." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const body = (await request.json().catch(() => null)) as Body | null;
  if (!body || typeof body.mobile !== "string" || typeof body.password !== "string") {
    return NextResponse.json({ error: "Enter your Admin mobile number and password." }, { status: 400 });
  }
  const mobile = normalizeMobile(body.mobile);
  if (!mobile || body.password.length < 1 || body.password.length > 128) {
    return NextResponse.json({ error: "Admin mobile number or password is incorrect." }, { status: 401 });
  }

  const pool = getPool();
  const found = await pool.query(
    `SELECT a.id, a.public_id, a.status, cr.password_hash, ar.role_code
     FROM identity.accounts a
     JOIN identity.account_contacts c ON c.account_id = a.id
     JOIN identity.account_credentials cr ON cr.account_id = a.id
     JOIN identity.account_roles ar ON ar.account_id = a.id
       AND ar.role_code IN ('MAIN_ADMIN','ADMIN')
     JOIN identity.admin_profiles ap ON ap.account_id = a.id AND ap.role_code = ar.role_code
     WHERE c.mobile_e164 = $1 AND a.account_type = 'ADMIN'
     LIMIT 1`,
    [mobile]
  );
  const admin = found.rows[0];
  const valid = admin ? await verifyPassword(admin.password_hash, body.password) : false;

  if (!admin || !valid || admin.status !== "ACTIVE") {
    if (admin) {
      await pool.query(
        `INSERT INTO security.admin_login_history
          (admin_account_id, outcome, user_agent, failure_reason)
         VALUES ($1, 'FAILURE', $2, 'INVALID_CREDENTIALS_OR_INACTIVE')`,
        [admin.id, request.headers.get("user-agent")?.slice(0, 512) || null]
      ).catch(() => undefined);
    }
    return NextResponse.json({ error: "Admin mobile number or password is incorrect." }, { status: 401 });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query(
      `SELECT status FROM identity.accounts WHERE id = $1 FOR UPDATE`,
      [admin.id]
    );
    if (locked.rows[0]?.status !== "ACTIVE") {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "This Admin account is unavailable." }, { status: 403 });
    }

    const token = await insertSession(client, admin.id, request);
    await client.query(
      `INSERT INTO security.admin_login_history
        (admin_account_id, outcome, user_agent)
       VALUES ($1, 'SUCCESS', $2)`,
      [admin.id, request.headers.get("user-agent")?.slice(0, 512) || null]
    );
    await client.query(
      `INSERT INTO security.audit_logs
        (actor_account_id, actor_type, action_key, target_type, target_id, outcome, reason, user_agent)
       VALUES ($1, $2, 'ADMIN_LOGIN', 'ACCOUNT', $1, 'SUCCESS', 'Admin password login', $3)`,
      [admin.id, admin.role_code, request.headers.get("user-agent")?.slice(0, 512) || null]
    );
    await client.query("COMMIT");

    const response = NextResponse.json({
      success: true,
      admin: { id: admin.public_id, role: admin.role_code }
    });
    response.headers.set("Cache-Control", "no-store");
    setSessionCookie(response, token);
    return response;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("Woo Titan Admin login failed:", (error as { code?: string }).code || "database_error");
    return NextResponse.json({ error: "Admin login is temporarily unavailable." }, { status: 503 });
  } finally {
    client.release();
  }
}
