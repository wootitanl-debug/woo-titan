import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../../../lib/auth";
import { getAdminSession } from "../../../../../../lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await getAdminSession(request);
    if (!admin) return NextResponse.json({ error: "Admin session expired." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    const { id } = await context.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: "Invalid deposit request." }, { status: 400 });
    const result = await getPool().query(
      `SELECT screenshot_data, screenshot_content_type, screenshot_filename
         FROM finance.deposit_requests
        WHERE id = $1 AND screenshot_data IS NOT NULL AND screenshot_expires_at > now()`, [id]
    );
    const row = result.rows[0];
    if (!row) return NextResponse.json({ error: "Screenshot is unavailable or has expired." }, { status: 404, headers: { "Cache-Control": "no-store" } });
    return new NextResponse(row.screenshot_data, {
      headers: {
        "Content-Type": row.screenshot_content_type,
        "Content-Disposition": `inline; filename="${String(row.screenshot_filename || "payment-screenshot").replace(/[\"\\\r\n]/g, "_")}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    console.error("Admin deposit screenshot lookup failed:", (error as { code?: string }).code || "database_error");
    return NextResponse.json({ error: "Screenshot could not be loaded." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
