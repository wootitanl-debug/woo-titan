import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../lib/auth";
import { getAdminSession } from "../../../../lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  try {
    const admin = await getAdminSession(request);
    if (!admin) return NextResponse.json({ error: "Admin session expired." }, { status: 401, headers: noStore });
    const q = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 80);
    const status = (request.nextUrl.searchParams.get("status") || "ALL").toUpperCase();
    if (!["ALL", "PENDING", "APPROVED", "REJECTED"].includes(status)) return NextResponse.json({ error: "Invalid status filter." }, { status: 400, headers: noStore });
    const result = await getPool().query(
      `SELECT d.id, d.amount_inr, d.reference_id, d.status, d.submitted_at,
              d.reviewed_at, d.review_reason,
              (d.screenshot_data IS NOT NULL AND d.screenshot_expires_at > now()) AS has_screenshot,
              a.public_id AS player_public_id,
              COALESCE(NULLIF(pp.display_name, ''), 'Player') AS player_name,
              c.mobile_e164
         FROM finance.deposit_requests d
         JOIN identity.accounts a ON a.id = d.player_account_id
         LEFT JOIN identity.player_profiles pp ON pp.account_id = a.id
         LEFT JOIN identity.account_contacts c ON c.account_id = a.id
        WHERE ($1 = 'ALL' OR d.status = $1)
          AND ($2 = '' OR a.public_id ILIKE '%' || $2 || '%'
               OR d.reference_id ILIKE '%' || $2 || '%'
               OR COALESCE(pp.display_name, '') ILIKE '%' || $2 || '%')
        ORDER BY CASE WHEN d.status = 'PENDING' THEN 0 ELSE 1 END, d.submitted_at DESC
        LIMIT 200`, [status, q]
    );
    const counts = await getPool().query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending,
              COUNT(*) FILTER (WHERE status = 'APPROVED')::int AS approved,
              COUNT(*) FILTER (WHERE status = 'REJECTED')::int AS rejected
         FROM finance.deposit_requests`
    );
    return NextResponse.json({ requests: result.rows, counts: counts.rows[0] }, { headers: noStore });
  } catch (error) {
    console.error("Admin deposit list failed:", (error as { code?: string }).code || "database_error");
    return NextResponse.json({ error: "Deposit records are temporarily unavailable." }, { status: 503, headers: noStore });
  }
}
