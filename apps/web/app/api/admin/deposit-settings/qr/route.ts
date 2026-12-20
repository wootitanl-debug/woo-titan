import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../../lib/auth";
import { getAdminSession } from "../../../../../lib/admin-auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const admin = await getAdminSession(request).catch(() => null);
  if (!admin) return NextResponse.json({ error: "Admin session expired." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  try {
    const r = await getPool().query(`SELECT qr_image_data, qr_content_type FROM finance.deposit_payment_settings WHERE settings_id=1 AND qr_image_data IS NOT NULL`);
    if (!r.rows[0]) return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    return new NextResponse(r.rows[0].qr_image_data, { headers: { "Content-Type": r.rows[0].qr_content_type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch { return NextResponse.json({ error: "QR image unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
