import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "../../../../lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const admin = await getAdminSession(request);
    if (!admin) {
      return NextResponse.json({ authenticated: false }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({
      authenticated: true,
      admin: { id: admin.publicId, mobile: admin.mobile, role: admin.roleCode }
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Woo Titan Admin session lookup failed:", (error as { code?: string }).code || "database_error");
    return NextResponse.json({ authenticated: false, error: "Admin session unavailable." }, {
      status: 503, headers: { "Cache-Control": "no-store" }
    });
  }
}
