import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../../lib/auth";
import { getAdminSession } from "../../../../../lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    if (!(await getAdminSession(request))) {
      return NextResponse.json({ error: "Admin session expired." }, { status: 401 });
    }
    const pool = getPool();
    const [probabilities, rounds, audit] = await Promise.all([
      pool.query(
        `SELECT id::text AS id, p0::text, p1::text, p2::text, p3::text, p4::text,
                p5::text, p6::text, p7::text, p8::text, p9::text,
                effective_from, effective_until
           FROM game.wingo_outcome_probability_versions
          WHERE effective_from <= now()
            AND (effective_until IS NULL OR effective_until > now())
          ORDER BY effective_from DESC, id DESC
          LIMIT 1`
      ),
      pool.query(
        `SELECT r.id::text, r.period_id, r.status, r.scheduled_at,
                r.betting_opens_at, r.betting_closes_at, r.draw_at,
                gm.mode_code, gm.display_name,
                s.commitment_algorithm, s.commitment_hash, s.committed_at,
                committed.event_data AS commitment_snapshot
           FROM game.game_rounds r
           JOIN game.game_modes gm ON gm.id = r.game_mode_id
           LEFT JOIN game.game_round_seeds s ON s.round_id = r.id
           LEFT JOIN LATERAL (
             SELECT event_data FROM game.game_round_events
              WHERE round_id = r.id AND event_type = 'RESULT_SEED_COMMITTED'
              ORDER BY created_at DESC LIMIT 1
           ) committed ON true
          WHERE r.status IN ('SCHEDULED', 'BETTING_OPEN', 'BETTING_CLOSED', 'DRAWING')
            AND r.draw_at >= now() - interval '10 minutes'
          ORDER BY r.betting_closes_at ASC, r.scheduled_at ASC
          LIMIT 20`
      ),
      pool.query(
        `SELECT e.id::text, e.event_type, e.actor_type, e.reason, e.event_data, e.created_at,
                r.period_id, gm.mode_code
           FROM game.game_round_events e
           JOIN game.game_rounds r ON r.id = e.round_id
           JOIN game.game_modes gm ON gm.id = r.game_mode_id
          WHERE e.event_type IN ('RESULT_SEED_COMMITTED', 'RESULT_FINALIZED', 'ROUND_SUSPENDED')
          ORDER BY e.created_at DESC LIMIT 50`
      )
    ]);
    const active = probabilities.rows[0] || null;
    const weights = active ? Array.from({ length: 10 }, (_, digit) => Number(active[`p${digit}`])) : [];
    if (active && (weights.some(value => !Number.isFinite(value) || value <= 0) ||
        Math.round(weights.reduce((sum, value) => sum + value, 0) * 100) !== 10000)) {
      return NextResponse.json({ error: "Active probability configuration is invalid; please investigate." }, { status: 503 });
    }
    return NextResponse.json({
      probability: active ? {
        id: active.id, percentages: weights,
        effectiveFrom: active.effective_from, effectiveUntil: active.effective_until
      } : null,
      rounds: rounds.rows,
      audit: audit.rows,
      policy: "Outcome overrides are not available. The trusted worker derives each result from its committed random seed and the probability snapshot recorded before betting closes."
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Admin WinGo fairness control load failed:", (error as { code?: string }).code || "database_error");
    return NextResponse.json(
      { error: "Probability and fairness records are temporarily unavailable." }, { status: 503 }
    );
  }
}
