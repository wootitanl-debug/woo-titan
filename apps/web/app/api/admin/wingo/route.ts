import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../lib/auth";
import { getAdminSession } from "../../../../lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    if (!(await getAdminSession(request))) return NextResponse.json({ error: "Admin session expired." }, { status: 401 });
    const mode = (request.nextUrl.searchParams.get("mode") || "ALL").toUpperCase();
    const status = (request.nextUrl.searchParams.get("status") || "ALL").toUpperCase();
    if (!["ALL", "30S", "1M", "3M", "5M"].includes(mode) ||
        !["ALL", "SCHEDULED", "BETTING_OPEN", "BETTING_CLOSED", "DRAWING", "SETTLED", "CANCELLED", "SUSPENDED"].includes(status)) {
      return NextResponse.json({ error: "Invalid round filter." }, { status: 400 });
    }
    const pool = getPool();
    const [modes, summary, rounds, controls] = await Promise.all([
      pool.query(`SELECT id,mode_code,display_name,duration_seconds,is_enabled FROM game.game_modes ORDER BY duration_seconds`),
      pool.query(`SELECT COUNT(*)::int AS total_rounds,
        COUNT(*) FILTER (WHERE status='BETTING_OPEN')::int AS betting_open,
        COUNT(*) FILTER (WHERE status IN ('SCHEDULED','BETTING_CLOSED','DRAWING'))::int AS in_progress,
        COUNT(*) FILTER (WHERE status='SETTLED')::int AS settled,
        COUNT(*) FILTER (WHERE status='CANCELLED')::int AS cancelled
        FROM game.game_rounds WHERE scheduled_at >= now()-interval '24 hours'`),
      pool.query(`SELECT r.id,r.period_id,r.status,r.scheduled_at,r.betting_opens_at,r.betting_closes_at,r.draw_at,r.published_at,
          gm.mode_code,gm.display_name,
          COALESCE(b.bet_count,0)::int AS bet_count,
          COALESCE(b.stake_units,0)::text AS stake_units,
          COALESCE(b.accepted_count,0)::int AS accepted_count
        FROM game.game_rounds r
        JOIN game.game_modes gm ON gm.id=r.game_mode_id
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int AS bet_count,
            COUNT(*) FILTER (WHERE status='ACCEPTED')::int AS accepted_count,
            SUM(total_stake_units)::bigint AS stake_units
          FROM game.bets WHERE round_id=r.id
        ) b ON true
        WHERE ($1='ALL' OR gm.mode_code=$1) AND ($2='ALL' OR r.status=$2)
        ORDER BY r.scheduled_at DESC LIMIT 100`, [mode, status]),
      pool.query(`SELECT setting_key,setting_value FROM game.game_settings WHERE setting_key='rounds_enabled'`)
    ]);
    return NextResponse.json({
      modes: modes.rows,
      summary: summary.rows[0],
      rounds: rounds.rows,
      roundsEnabled: controls.rows.length ? controls.rows[0].setting_value === true || controls.rows[0].setting_value === "true" : true,
      schedulerNote: "Round creation and lifecycle transitions require the separate trusted game scheduler. This console displays stored round records only."
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("Admin WinGo operations load failed:", (e as { code?: string }).code || "database_error");
    return NextResponse.json({ error: "WinGo operations are temporarily unavailable." }, { status: 503 });
  }
}
