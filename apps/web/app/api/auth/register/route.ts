import { NextRequest, NextResponse } from "next/server";
import {
  consumeRateLimit, getPool, hasSameOrigin, hashPassword, insertSession,
  makePublicId, makeReferralCode, normalizeMobile, requestRateKey, setSessionCookie
} from "../../../../lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RegisterBody = { mobile?: unknown; password?: unknown; confirmPassword?: unknown; acceptedTerms?: unknown };

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Request could not be verified." }, { status: 403 });
  }
  const rate = consumeRateLimit(`register:${requestRateKey(request)}`, 5, 60 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many registration attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }
  const body = (await request.json().catch(() => null)) as RegisterBody | null;
  if (!body || typeof body.mobile !== "string" || typeof body.password !== "string" ||
      typeof body.confirmPassword !== "string") {
    return NextResponse.json({ error: "Complete all required fields." }, { status: 400 });
  }
  const mobile = normalizeMobile(body.mobile);
  if (!mobile) return NextResponse.json({ error: "Enter a valid mobile number, including country code." }, { status: 400 });
  if (body.password.length < 10 || body.password.length > 128) {
    return NextResponse.json({ error: "Password must be between 10 and 128 characters." }, { status: 400 });
  }
  if (body.password !== body.confirmPassword) {
    return NextResponse.json({ error: "Passwords do not match." }, { status: 400 });
  }
  if (body.acceptedTerms !== true) {
    return NextResponse.json({ error: "Please accept the Terms and Conditions to continue." }, { status: 400 });
  }

  const pool = getPool();
  const passwordHash = await hashPassword(body.password);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(
      `SELECT 1 FROM identity.account_contacts WHERE mobile_e164 = $1`, [mobile]);
    if (existing.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "An account with this mobile number already exists." }, { status: 409 });
    }
    let publicId = makePublicId();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const duplicate = await client.query(`SELECT 1 FROM identity.accounts WHERE public_id = $1`, [publicId]);
      if (!duplicate.rowCount) break;
      publicId = makePublicId();
    }
    const inserted = await client.query(
      `INSERT INTO identity.accounts (public_id, account_type, status)
       VALUES ($1, 'PLAYER', 'ACTIVE') RETURNING id, public_id, created_at`, [publicId]);
    const account = inserted.rows[0];
    await client.query(`INSERT INTO identity.account_roles (account_id, role_code) VALUES ($1, 'PLAYER')`, [account.id]);
    await client.query(`INSERT INTO identity.account_credentials (account_id, password_hash) VALUES ($1, $2)`,
      [account.id, passwordHash]);
    await client.query(`INSERT INTO identity.account_contacts (account_id, mobile_e164) VALUES ($1, $2)`,
      [account.id, mobile]);
    await client.query(
      `INSERT INTO identity.player_profiles (account_id, role_code, referral_code)
       VALUES ($1, 'PLAYER', $2)`, [account.id, makeReferralCode()]);

    // Create the empty player wallet and provision its four accounting accounts.
    // This does not credit BC; all four balances start at zero.
    const walletResult = await client.query(
      `INSERT INTO finance.wallets (owner_account_id, wallet_type, status)
       VALUES ($1, 'PLAYER', 'ACTIVE') RETURNING id`, [account.id]);
    const walletId = walletResult.rows[0].id;
    await client.query(
      `SELECT finance.provision_player_wallet_accounts($1::uuid)`, [walletId]);

    const userAgent = request.headers.get("user-agent")?.slice(0, 512) || null;
    await client.query(
      `INSERT INTO identity.login_history (account_id, success, user_agent) VALUES ($1, true, $2)`,
      [account.id, userAgent]);
    await client.query(
      `INSERT INTO security.audit_logs
       (actor_account_id, actor_type, action_key, target_type, target_id, outcome, reason, user_agent)
       VALUES ($1, 'PLAYER', 'PLAYER_REGISTER', 'ACCOUNT', $1, 'SUCCESS',
               'Mobile and password registration', $2)`, [account.id, userAgent]);
    const sessionToken = await insertSession(client, account.id, request);
    await client.query("COMMIT");
    const response = NextResponse.json({
      success: true,
      player: { id: account.public_id, phoneNumber: mobile, createdAt: account.created_at, balanceBC: 0 }
    }, { status: 201 });
    response.headers.set("Cache-Control", "no-store");
    setSessionCookie(response, sessionToken);
    return response;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    const code = (error as { code?: string }).code;
    if (code === "23505") {
      return NextResponse.json({ error: "An account with these details already exists. Please log in." }, { status: 409 });
    }
    console.error("Woo Titan registration failed:", code || "database_error");
    return NextResponse.json({ error: "Registration is temporarily unavailable." }, { status: 503 });
  } finally {
    client.release();
  }
}
