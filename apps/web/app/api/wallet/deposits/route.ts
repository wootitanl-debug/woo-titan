import { NextRequest, NextResponse } from "next/server";
import { getPool, hashSessionToken, hasSameOrigin, consumeRateLimit, requestRateKey } from "../../../../lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };
const ALLOWED_AMOUNTS = new Set([100, 200, 500, 1000, 5000]);
const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;

type PlayerSession = { account_id: string; wallet_id: string };

async function getPlayerSession(request: NextRequest): Promise<PlayerSession | null> {
  const token = request.cookies.get("wt_session")?.value;
  if (!token || token.length > 200) return null;
  const result = await getPool().query(
    `SELECT a.id AS account_id, w.id AS wallet_id
       FROM identity.user_sessions s
       JOIN identity.accounts a ON a.id = s.account_id
       JOIN identity.account_roles ar ON ar.account_id = a.id AND ar.role_code = 'PLAYER'
       JOIN finance.wallets w ON w.owner_account_id = a.id AND w.wallet_type = 'PLAYER'
      WHERE s.session_token_hash = $1
        AND s.revoked_at IS NULL AND s.expires_at > now()
        AND a.account_type = 'PLAYER' AND a.status = 'ACTIVE'
        AND w.status = 'ACTIVE'
      LIMIT 1`,
    [hashSessionToken(token)]
  );
  return result.rows[0] || null;
}

function validImageSignature(bytes: Buffer, contentType: string): boolean {
  if (contentType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (contentType === "image/png") return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (contentType === "image/webp") return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  return false;
}

async function clearExpiredScreenshots(): Promise<void> {
  // Expired binary data is cleared whenever this endpoint is used; request history is retained.
  await getPool().query(
    `UPDATE finance.deposit_requests
        SET screenshot_data = NULL,
            screenshot_content_type = NULL,
            screenshot_filename = NULL,
            screenshot_expires_at = NULL,
            screenshot_storage_key = NULL
      WHERE screenshot_data IS NOT NULL AND screenshot_expires_at <= now()`
  );
}

export async function GET(request: NextRequest) {
  try {
    const player = await getPlayerSession(request);
    if (!player) return NextResponse.json({ authenticated: false, error: "Please log in to view deposit requests." }, { status: 401, headers: noStore });
    await clearExpiredScreenshots();
    const result = await getPool().query(
      `SELECT id, amount_inr, reference_id, status, submitted_at, reviewed_at, review_reason,
              (screenshot_data IS NOT NULL AND screenshot_expires_at > now()) AS has_screenshot
         FROM finance.deposit_requests
        WHERE player_account_id = $1
        ORDER BY submitted_at DESC
        LIMIT 50`,
      [player.account_id]
    );
    return NextResponse.json({ authenticated: true, requests: result.rows }, { headers: noStore });
  } catch (error) {
    console.error("Player deposit history lookup failed:", (error as { code?: string }).code || "database_error");
    return NextResponse.json({ error: "Deposit requests are temporarily unavailable." }, { status: 503, headers: noStore });
  }
}

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Request origin could not be verified." }, { status: 403, headers: noStore });
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_SCREENSHOT_BYTES + 64 * 1024) {
    return NextResponse.json({ error: "The upload is too large. Screenshot limit is 5 MB." }, { status: 413, headers: noStore });
  }

  try {
    const player = await getPlayerSession(request);
    if (!player) return NextResponse.json({ authenticated: false, error: "Please log in before submitting a deposit request." }, { status: 401, headers: noStore });
    const settings = await getPool().query(`SELECT deposits_enabled, qr_image_data IS NOT NULL AS has_qr FROM finance.deposit_payment_settings WHERE settings_id=1`);
    if (!settings.rows[0]?.deposits_enabled || !settings.rows[0]?.has_qr) return NextResponse.json({ error: "Deposits are currently unavailable. Please check again later." }, { status: 403, headers: noStore });
    const rate = consumeRateLimit(`player-deposit:${player.account_id}:${requestRateKey(request)}`, 8, 60_000);
    if (!rate.allowed) return NextResponse.json({ error: "Too many deposit attempts. Please wait and try again." }, { status: 429, headers: { ...noStore, "Retry-After": String(rate.retryAfterSeconds) } });

    const form = await request.formData();
    const amount = Number(form.get("amountInr"));
    const referenceId = typeof form.get("referenceId") === "string" ? String(form.get("referenceId")).trim() : "";
    if (!ALLOWED_AMOUNTS.has(amount)) return NextResponse.json({ error: "Choose one of the available deposit amounts." }, { status: 400, headers: noStore });
    if (referenceId.length < 4 || referenceId.length > 100 || !/[A-Za-z0-9]/.test(referenceId)) return NextResponse.json({ error: "Enter a valid payment reference ID / UTR (4–100 characters)." }, { status: 400, headers: noStore });

    const upload = form.get("screenshot");
    let imageBytes: Buffer | null = null;
    let imageType: string | null = null;
    let imageName: string | null = null;
    if (upload instanceof File && upload.size > 0) {
      if (upload.size > MAX_SCREENSHOT_BYTES) return NextResponse.json({ error: "Screenshot must be 5 MB or smaller." }, { status: 400, headers: noStore });
      if (!["image/jpeg", "image/png", "image/webp"].includes(upload.type)) return NextResponse.json({ error: "Use a JPG, PNG or WEBP screenshot." }, { status: 400, headers: noStore });
      imageBytes = Buffer.from(await upload.arrayBuffer());
      if (!validImageSignature(imageBytes, upload.type)) return NextResponse.json({ error: "The uploaded file is not a valid supported image." }, { status: 400, headers: noStore });
      imageType = upload.type;
      imageName = upload.name.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 180) || "payment-screenshot";
    }

    await clearExpiredScreenshots();
    const result = await getPool().query(
      `INSERT INTO finance.deposit_requests
         (player_account_id, wallet_id, amount_inr, reference_id,
          screenshot_data, screenshot_content_type, screenshot_filename, screenshot_expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7,
               CASE WHEN $5::bytea IS NULL THEN NULL ELSE now() + interval '7 days' END)
       RETURNING id, amount_inr, reference_id, status, submitted_at,
                 (screenshot_data IS NOT NULL) AS has_screenshot`,
      [player.account_id, player.wallet_id, amount, referenceId, imageBytes, imageType, imageName]
    );
    return NextResponse.json({ success: true, request: result.rows[0] }, { status: 201, headers: noStore });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "23505") return NextResponse.json({ error: "This reference ID / UTR has already been submitted. Each reference can be used only once." }, { status: 409, headers: noStore });
    if (code === "23503") return NextResponse.json({ error: "Your active player wallet could not be found. Please sign in again." }, { status: 409, headers: noStore });
    console.error("Player deposit submission failed:", code || (error instanceof Error ? error.message : "database_error"));
    return NextResponse.json({ error: "The deposit request could not be saved. Please try again." }, { status: 503, headers: noStore });
  }
}
