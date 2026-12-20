import { NextRequest, NextResponse } from "next/server";
import { getPool, hashSessionToken } from "../../../../../lib/auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const token = request.cookies.get("wt_session")?.value;
  if (!token || token.length > 200) return new NextResponse("Unauthorized", { status: 401, headers: { "Cache-Control": "no-store" } });
  try {
    const r = await getPool().query(`SELECT d.qr_image_data,d.qr_content_type FROM identity.user_sessions s JOIN identity.accounts a ON a.id=s.account_id JOIN identity.account_roles ar ON ar.account_id=a.id AND ar.role_code='PLAYER' JOIN finance.deposit_payment_settings d ON d.settings_id=1 AND d.deposits_enabled=true AND d.qr_image_data IS NOT NULL WHERE s.session_token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND a.account_type='PLAYER' AND a.status='ACTIVE' LIMIT 1`, [hashSessionToken(token)]);
    if (!r.rows[0]) return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    return new NextResponse(r.rows[0].qr_image_data, { headers: { "Content-Type": r.rows[0].qr_content_type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch { return new NextResponse("Unavailable", { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
