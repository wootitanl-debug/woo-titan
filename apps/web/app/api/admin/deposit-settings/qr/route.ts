import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../../lib/auth";
import { getAdminSession } from "../../../../../lib/admin-auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const admin = await getAdminSession(request).catch(() => null);
  if (!admin) return NextResponse.json({ error: "Admin session expired." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const amount = Number(request.nextUrl.searchParams.get("amount"));
  if (![100,200,500,1000,5000].includes(amount)) return new NextResponse("Invalid amount", { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    const r = await getPool().query(`SELECT qr_image_data, qr_content_type FROM finance.deposit_payment_qrs WHERE amount_inr=$1`, [amount]);
    if (!r.rows[0]) return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    return new NextResponse(r.rows[0].qr_image_data, { headers: { "Content-Type": r.rows[0].qr_content_type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch { return NextResponse.json({ error: "QR image unavailable. Run migration 023 first." }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
