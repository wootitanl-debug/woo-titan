import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../lib/auth";
import { getAdminSession } from "../../../../lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    if (!(await getAdminSession(request))) return NextResponse.json({ error: "Admin session expired." }, { status: 401 });
    const q = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 80);
    const status = (request.nextUrl.searchParams.get("status") || "ALL").toUpperCase();
    const mode = (request.nextUrl.searchParams.get("mode") || "ALL").toUpperCase();
    if (!["ALL", "ACCEPTED", "SETTLED", "WON", "LOST", "REFUNDED", "CANCELLED"].includes(status) ||
        !["ALL", "30S", "1M", "3M", "5M"].includes(mode)) {
      return NextResponse.json({ error: "Invalid bet filter." }, { status: 400 });
    }
    const pool = getPool();
    const [summary, bets] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS total_bets,
        COUNT(*) FILTER (WHERE b.status='ACCEPTED')::int AS open_bets,
        COALESCE(SUM(b.total_stake_units),0)::text AS total_stake_units,
        COALESCE(SUM(b.total_fee_units),0)::text AS total_fee_units,
        COALESCE(SUM(b.total_contract_units),0)::text AS total_contract_units
        FROM game.bets b JOIN game.game_rounds r ON r.id=b.round_id
        JOIN game.game_modes gm ON gm.id=r.game_mode_id
        WHERE b.accepted_at >= now()-interval '24 hours' AND ($1='ALL' OR gm.mode_code=$1)`, [mode]),
      pool.query(`SELECT b.id,b.total_stake_units::text,b.total_fee_units::text,b.total_contract_units::text,
          b.status,b.accepted_at,b.settled_at,r.period_id,gm.mode_code,gm.display_name,
          a.public_id,COALESCE(NULLIF(pp.display_name,''),'Player') AS display_name,c.mobile_e164,
          COALESCE(sel.items,'[]'::json) AS selections
        FROM game.bets b
        JOIN game.game_rounds r ON r.id=b.round_id
        JOIN game.game_modes gm ON gm.id=r.game_mode_id
        JOIN identity.accounts a ON a.id=b.player_account_id
        LEFT JOIN identity.player_profiles pp ON pp.account_id=a.id
        LEFT JOIN identity.account_contacts c ON c.account_id=a.id
        LEFT JOIN LATERAL (
          SELECT json_agg(json_build_object('type',bs.selection_type,'code',bs.selection_code,
            'stakeUnits',bs.stake_units::text,'feeUnits',bs.service_fee_units::text,
            'contractUnits',bs.contract_units::text) ORDER BY bs.created_at) AS items
          FROM game.bet_selections bs WHERE bs.bet_id=b.id
        ) sel ON true
        WHERE ($1='ALL' OR b.status=$1) AND ($2='ALL' OR gm.mode_code=$2)
          AND ($3='' OR b.id::text ILIKE '%'||$3||'%' OR r.period_id ILIKE '%'||$3||'%'
            OR a.public_id ILIKE '%'||$3||'%' OR c.mobile_e164 ILIKE '%'||$3||'%')
        ORDER BY b.accepted_at DESC LIMIT 100`, [status, mode, q])
    ]);
    return NextResponse.json({ summary: summary.rows[0], bets: bets.rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("Admin bet monitoring load failed:", (e as { code?: string }).code || "database_error");
    return NextResponse.json({ error: "Bet records are temporarily unavailable." }, { status: 503 });
  }
}
