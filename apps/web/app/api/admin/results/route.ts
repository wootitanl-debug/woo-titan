import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../lib/auth";
import { getAdminSession } from "../../../../lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    if (!(await getAdminSession(request))) {
      return NextResponse.json({ error: "Admin session expired." }, { status: 401 });
    }

    const params = request.nextUrl.searchParams;
    const mode = (params.get("mode") || "ALL").toUpperCase();
    const status = (params.get("status") || "ALL").toUpperCase();

    const allowedModes = ["ALL", "30S", "1M", "3M", "5M"];
    const allowedStatuses = [
      "ALL", "SCHEDULED", "BETTING_OPEN", "BETTING_CLOSED",
      "DRAWING", "SETTLED", "CANCELLED", "SUSPENDED"
    ];

    if (!allowedModes.includes(mode) || !allowedStatuses.includes(status)) {
      return NextResponse.json({ error: "Invalid results filter." }, { status: 400 });
    }

    const pool = getPool();
    const [summaryResult, roundsResult] = await Promise.all([
      pool.query(
        `SELECT
           COUNT(*)::int AS rounds_24h,
           COUNT(*) FILTER (WHERE r.status = 'SETTLED')::int AS settled_24h,
           COUNT(*) FILTER (WHERE r.status <> 'SETTLED')::int AS pending_24h,
           (SELECT COUNT(*)::int
              FROM game.game_fairness_verifications fv
              JOIN game.game_rounds fr ON fr.id = fv.round_id
             WHERE fv.verification_status = 'FAILED'
               AND fv.created_at >= now() - interval '24 hours') AS failed_verifications_24h,
           COALESCE(SUM(CASE WHEN r.status = 'SETTLED' THEN totals.stake_units ELSE 0 END), 0)::text AS settled_stake_units,
           COALESCE(SUM(CASE WHEN r.status = 'SETTLED' THEN totals.payout_units ELSE 0 END), 0)::text AS payout_units
         FROM game.game_rounds r
         JOIN game.game_modes gm ON gm.id = r.game_mode_id
         LEFT JOIN LATERAL (
           SELECT COALESCE(SUM(bs.stake_units), 0) AS stake_units,
                  COALESCE(SUM(s.payout_units), 0) AS payout_units
             FROM game.bet_selections bs
             JOIN game.bets b ON b.id = bs.bet_id
             LEFT JOIN game.bet_settlements s ON s.bet_selection_id = bs.id
            WHERE b.round_id = r.id
         ) totals ON true
         WHERE r.created_at >= now() - interval '24 hours'
           AND ($1 = 'ALL' OR gm.mode_code = $1)`,
        [mode]
      ),
      pool.query(
        `SELECT
           r.id, r.period_id, r.status, r.scheduled_at, r.draw_at, r.published_at,
           gm.mode_code, gm.display_name,
           gr.result_number, gr.result_color, gr.result_size,
           gr.derivation_version, gr.finalized_at,
           latest_verification.verification_status,
           latest_verification.commitment_valid,
           latest_verification.derivation_valid,
           latest_verification.verified_at,
           COALESCE(totals.settled_selections, 0)::int AS settled_selections,
           COALESCE(totals.winning_selections, 0)::int AS winning_selections,
           COALESCE(totals.stake_units, 0)::text AS stake_units,
           COALESCE(totals.payout_units, 0)::text AS payout_units
         FROM game.game_rounds r
         JOIN game.game_modes gm ON gm.id = r.game_mode_id
         LEFT JOIN game.game_round_results gr ON gr.round_id = r.id
         LEFT JOIN LATERAL (
           SELECT fv.verification_status, fv.commitment_valid,
                  fv.derivation_valid, fv.verified_at
             FROM game.game_fairness_verifications fv
            WHERE fv.round_id = r.id
            ORDER BY fv.created_at DESC
            LIMIT 1
         ) latest_verification ON true
         LEFT JOIN LATERAL (
           SELECT
             COUNT(s.id) AS settled_selections,
             COUNT(s.id) FILTER (WHERE s.outcome = 'WON') AS winning_selections,
             COALESCE(SUM(bs.stake_units), 0) AS stake_units,
             COALESCE(SUM(s.payout_units), 0) AS payout_units
           FROM game.bet_selections bs
           JOIN game.bets b ON b.id = bs.bet_id
           LEFT JOIN game.bet_settlements s ON s.bet_selection_id = bs.id
          WHERE b.round_id = r.id
         ) totals ON true
         WHERE ($1 = 'ALL' OR gm.mode_code = $1)
           AND ($2 = 'ALL' OR r.status = $2)
         ORDER BY r.scheduled_at DESC
         LIMIT 100`,
        [mode, status]
      )
    ]);

    return NextResponse.json(
      {
        summary: summaryResult.rows[0],
        rounds: roundsResult.rows,
        note: "Results and settlement records are read-only audit data. No manual result override or forced settlement is available."
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error(
      "Admin results and settlement load failed:",
      (error as { code?: string }).code || "database_error"
    );
    return NextResponse.json(
      { error: "Results and settlement records are temporarily unavailable." },
      { status: 503 }
    );
  }
}
