import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../lib/auth";
import { getAdminSession } from "../../../../lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const admin = await getAdminSession(request);
    if (!admin) {
      return NextResponse.json({ error: "Admin session expired." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    }

    // Counts only existing account records. No wallet or game totals are
    // displayed until their underlying reporting queries are implemented.
    const result = await getPool().query(
      `SELECT
         COUNT(*) FILTER (WHERE account_type = 'PLAYER')::int AS total_players,
         COUNT(*) FILTER (WHERE account_type = 'PLAYER' AND status = 'ACTIVE')::int AS active_players,
         COUNT(*) FILTER (WHERE account_type = 'ADMIN')::int AS total_admins
       FROM identity.accounts`
    );

    const row = result.rows[0];
    return NextResponse.json(
      {
        totalPlayers: Number(row.total_players || 0),
        activePlayers: Number(row.active_players || 0),
        totalAdmins: Number(row.total_admins || 0)
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Admin overview failed:", (error as { code?: string }).code || "database_error");
    return NextResponse.json({ error: "Dashboard data is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
