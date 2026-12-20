import { NextRequest, NextResponse } from "next/server";
import { getPool, hashSessionToken } from "../../../../lib/auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const token = request.cookies.get("wt_session")?.value;
  if (!token || token.length > 200) return NextResponse.json({ authenticated: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  try {
    const auth = await getPool().query(`SELECT 1 FROM identity.user_sessions s JOIN identity.accounts a ON a.id=s.account_id JOIN identity.account_roles ar ON ar.account_id=a.id AND ar.role_code='PLAYER' WHERE s.session_token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND a.account_type='PLAYER' AND a.status='ACTIVE' LIMIT 1`, [hashSessionToken(token)]);
    if (!auth.rowCount) return NextResponse.json({ authenticated: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
    const r = await getPool().query(`SELECT deposits_enabled, qr_image_data IS NOT NULL AS has_qr FROM finance.deposit_payment_settings WHERE settings_id=1`);
    const x = r.rows[0]; const enabled = Boolean(x?.deposits_enabled && x?.has_qr);
    return NextResponse.json({ authenticated: true, depositsEnabled: enabled, hasQr: enabled }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Deposit settings are temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
