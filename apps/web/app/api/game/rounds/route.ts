import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../lib/auth";
import { runWingoCycle } from "../../../../lib/wingo-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_MODES = ["30S", "1M", "3M", "5M"] as const;
let lastEngineRunAt = 0;
let engineRunInFlight: Promise<unknown> | null = null;

async function tickEngine(pool: ReturnType<typeof getPool>) {
  const now = Date.now();
  if (engineRunInFlight) return engineRunInFlight;
  if (now - lastEngineRunAt < 900) return;
  lastEngineRunAt = now;
  engineRunInFlight = runWingoCycle(pool).finally(() => {
    engineRunInFlight = null;
  });
  return engineRunInFlight;
}

/**
 * Public, read-only game feed.
 *
 * The current-round query exposes only the pre-round commitment hash. The
 * revealed seed and result payload are returned exclusively for rounds that
 * have been published and settled. Encrypted seeds are never selected.
 */
export async function GET(request: NextRequest) {
  const requestedMode = (request.nextUrl.searchParams.get("mode") || "ALL").toUpperCase();

  if (requestedMode !== "ALL" && !ALLOWED_MODES.includes(requestedMode as (typeof ALLOWED_MODES)[number])) {
    return NextResponse.json(
      { error: "Invalid game mode." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const pool = getPool();
    // Player polling keeps rounds moving without a separately billed worker.
    // Keep feed reads available even if the engine has a configuration/processing error.
    try {
      await tickEngine(pool);
    } catch (engineError) {
      console.error(
        "WinGo engine tick failed:",
        engineError instanceof Error ? engineError.message : String(engineError)
      );
    }
    const [modesResult, currentResult, historyResult] = await Promise.all([
      pool.query(
        `SELECT mode_code, display_name, duration_seconds, betting_window_seconds, is_enabled
           FROM game.game_modes
          WHERE ($1 = 'ALL' OR mode_code = $1)
          ORDER BY duration_seconds`,
        [requestedMode]
      ),
      pool.query(
        `SELECT DISTINCT ON (gm.mode_code)
                gm.mode_code,
                r.id,
                r.period_id,
                r.status,
                r.scheduled_at,
                r.betting_opens_at,
                r.betting_closes_at,
                r.draw_at,
                seed.commitment_algorithm,
                seed.commitment_hash,
                seed.committed_at
           FROM game.game_modes gm
           JOIN game.game_rounds r ON r.game_mode_id = gm.id
           LEFT JOIN game.game_round_seeds seed ON seed.round_id = r.id
          WHERE gm.is_enabled = true
            AND ($1 = 'ALL' OR gm.mode_code = $1)
            AND r.status IN ('SCHEDULED', 'BETTING_OPEN', 'BETTING_CLOSED', 'DRAWING')
            AND (
              (r.scheduled_at <= now() AND r.draw_at > now())
              OR (r.status = 'SCHEDULED' AND r.scheduled_at > now())
              OR (r.status IN ('BETTING_CLOSED','DRAWING') AND r.draw_at >= now() - interval '15 seconds')
            )
          ORDER BY gm.mode_code,
                   CASE
                     WHEN r.scheduled_at <= now() AND r.draw_at > now() THEN 0
                     WHEN r.status = 'SCHEDULED' AND r.scheduled_at > now() THEN 1
                     ELSE 2
                   END,
                   CASE
                     WHEN r.period_id = to_char(r.scheduled_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISS') THEN 0
                     ELSE 1
                   END,
                   CASE WHEN r.scheduled_at <= now() THEN r.scheduled_at END DESC,
                   r.scheduled_at ASC,
                   r.id DESC`,
        [requestedMode]
      ),
      pool.query(
        `WITH published AS (
           SELECT
             gm.mode_code,
             r.period_id,
             r.published_at,
             r.draw_at,
             gr.result_number,
             gr.result_color,
             gr.result_size,
             gr.derivation_version,
             gr.result_payload,
             seed.commitment_algorithm,
             seed.commitment_hash,
             seed.revealed_seed,
             seed.committed_at,
             seed.revealed_at,
             verification.verification_status,
             verification.commitment_valid,
             verification.derivation_valid,
             verification.verified_at,
             ROW_NUMBER() OVER (
               PARTITION BY gm.mode_code
               ORDER BY r.published_at DESC, r.id DESC
             ) AS position
           FROM game.game_rounds r
           JOIN game.game_modes gm ON gm.id = r.game_mode_id
           JOIN game.game_round_results gr ON gr.round_id = r.id
           LEFT JOIN game.game_round_seeds seed ON seed.round_id = r.id
           LEFT JOIN LATERAL (
             SELECT fv.verification_status, fv.commitment_valid,
                    fv.derivation_valid, fv.verified_at
               FROM game.game_fairness_verifications fv
              WHERE fv.round_id = r.id
              ORDER BY fv.created_at DESC
              LIMIT 1
           ) verification ON true
          WHERE r.status = 'SETTLED'
            AND r.published_at IS NOT NULL
            AND ($1 = 'ALL' OR gm.mode_code = $1)
         )
         SELECT mode_code, period_id, published_at, draw_at,
                result_number, result_color, result_size, derivation_version,
                result_payload, commitment_algorithm, commitment_hash,
                revealed_seed, committed_at, revealed_at,
                verification_status, commitment_valid, derivation_valid, verified_at
           FROM published
          WHERE position <= 20
          ORDER BY mode_code, published_at DESC`,
        [requestedMode]
      )
    ]);

    const currentByMode = new Map(
      currentResult.rows.map((round: Record<string, unknown>) => [round.mode_code, round])
    );
    const historyByMode = new Map<string, Record<string, unknown>[]>();
    for (const result of historyResult.rows as Record<string, unknown>[]) {
      const modeCode = String(result.mode_code);
      const entries = historyByMode.get(modeCode) || [];
      entries.push(result);
      historyByMode.set(modeCode, entries);
    }

    return NextResponse.json(
      {
        modes: modesResult.rows.map((mode: Record<string, unknown>) => ({
          ...mode,
          currentRound: currentByMode.get(mode.mode_code) || null,
          recentResults: historyByMode.get(String(mode.mode_code)) || []
        })),
        serverTime: new Date().toISOString()
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error(
      "Public game feed lookup failed:",
      error instanceof Error ? error.message : String(error),
      "code:",
      (error as { code?: string } | null)?.code || "none"
    );
    return NextResponse.json(
      { error: "Game information is temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
