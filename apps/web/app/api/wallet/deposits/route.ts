import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { consumeRateLimit, getPool, hasSameOrigin, requestRateKey } from "../../../../lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function currentPlayer(request: NextRequest) {
  const token = request.cookies.get("wt_session")?.value;
  if (!token || token.length > 200) return null;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const result = await getPool().query(
    `SELECT a.id AS player_account_id, w.id AS wallet_id
     FROM identity.user_sessions s
     JOIN identity.accounts a ON a.id = s.account_id
     JOIN identity.account_roles ar ON ar.account_id = a.id AND ar.role_code = 'PLAYER'
     JOIN finance.wallets w ON w.owner_account_id = a.id AND w.wallet_type = 'PLAYER' AND w.status = 'ACTIVE'
     WHERE s.session_token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
       AND a.account_type = 'PLAYER' AND a.status = 'ACTIVE'
     LIMIT 1`, [tokenHash]
  );
  return result.rows[0] || null;
}

export async function GET(request: NextRequest) {
  try {
    const player = await currentPlayer(request);
    if (!player) return NextResponse.json({ authenticated: false, error: "Please log in again." }, { status: 401 });
    // Opportunistic retention cleanup: expired image bytes are removed while request records remain.
    await getPool().query(
      `UPDATE finance.deposit_requests
       SET screenshot_data = NULL, screenshot_mime_type = NULL, screenshot_expires_at = NULL
       WHERE player_account_id = $1 AND screenshot_expires_at <= now() AND screenshot_data IS NOT NULL`,
      [player.player_account_id]
    );
    const result = await getPool().query(
      `SELECT id, amount_inr, reference_id, status, submitted_at, reviewed_at, review_reason,
              (screenshot_data IS NOT NULL) AS has_screenshot
       FROM finance.deposit_requests
       WHERE player_account_id = $1
       ORDER BY submitted_at DESC LIMIT 50`, [player.player_account_id]
    );
    return NextResponse.json({ authenticated: true, requests: result.rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Deposit request history failed:", (error as { code?: string }).code || "database_error");
    return NextResponse.json({ error: "Deposit requests are temporarily unavailable." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Request could not be verified." }, { status: 403 });
  const rate = consumeRateLimit(`deposit-request:${requestRateKey(request)}`, 10, 60 * 60 * 1000);
  if (!rate.allowed) return NextResponse.json({ error: "Too many deposit requests. Please try again later." }, { status: 429 });

  try {
    const player = await currentPlayer(request);
    if (!player) return NextResponse.json({ authenticated: false, error: "Please log in again." }, { status: 401 });
    const form = await request.formData();
    const amount = Number(form.get("amountInr"));
    const reference = typeof form.get("referenceId") === "string" ? String(form.get("referenceId")).trim() : "";
    const screenshot = form.get("screenshot");
    if (![100, 200, 500, 1000, 5000].includes(amount)) return NextResponse.json({ error: "Choose one of the available deposit amounts." }, { status: 400 });
    if (reference.length < 4 || reference.length > 100) return NextResponse.json({ error: "Reference ID must be 4 to 100 characters." }, { status: 400 });

    let image: Buffer | null = null;
    let mime: string | null = null;
    if (screenshot instanceof File && screenshot.size > 0) {
      if (screenshot.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Screenshot must be 5 MB or smaller." }, { status: 400 });
      if (!["image/jpeg", "image/png", "image/webp"].includes(screenshot.type)) return NextResponse.json({ error: "Use a JPG, PNG or WEBP screenshot." }, { status: 400 });
      image = Buffer.from(await screenshot.arrayBuffer());
      mime = screenshot.type;
    } else if (screenshot && !(screenshot instanceof File)) {
      return NextResponse.json({ error: "Invalid screenshot upload." }, { status: 400 });
    }

    // Clear expired screenshot bytes before accepting another request.
    await getPool().query(
      `UPDATE finance.deposit_requests SET screenshot_data = NULL, screenshot_mime_type = NULL, screenshot_expires_at = NULL
       WHERE screenshot_expires_at <= now() AND screenshot_data IS NOT NULL`
    );
    const inserted = await getPool().query(
      `INSERT INTO finance.deposit_requests
       (player_account_id, wallet_id, amount_inr, reference_id, screenshot_data, screenshot_mime_type, screenshot_expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $5::bytea IS NULL THEN NULL ELSE now() + interval '7 days' END)
       RETURNING id, amount_inr, reference_id, status, submitted_at`,
      [player.player_account_id, player.wallet_id, amount, reference, image, mime]
    );
    return NextResponse.json({ success: true, request: inserted.rows[0] }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "23505") return NextResponse.json({ error: "This reference ID / UTR has already been submitted." }, { status: 409 });
    console.error("Deposit request submission failed:", code || "database_error");
    return NextResponse.json({ error: "Your deposit request could not be submitted. Please try again." }, { status: 503 });
  }
}
