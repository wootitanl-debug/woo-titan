import { NextRequest, NextResponse } from "next/server";
import { getPool, hasSameOrigin } from "../../../../lib/auth";
import { getAdminSession } from "../../../../lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const KEYS = ["rounds_enabled", "minimum_bet_units", "maximum_selection_stake_units", "maximum_player_round_stake_units"];

export async function GET(request: NextRequest) {
  try {
    if (!(await getAdminSession(request))) return NextResponse.json({ error: "Admin session expired." }, { status: 401 });
    const pool = getPool();
    const [modes, settings] = await Promise.all([
      pool.query(`SELECT gm.id,gm.mode_code,gm.display_name,gm.duration_seconds,gm.is_enabled,
        COALESCE(gms.betting_window_seconds,gm.betting_window_seconds,GREATEST(gm.duration_seconds-5,1)) AS betting_window_seconds,
        COALESCE(gms.draw_wait_seconds,5) AS draw_wait_seconds,
        COALESCE(s.is_enabled,true) AS schedule_enabled,
        COALESCE(to_char(s.start_time,'HH24:MI'),'00:00') AS start_time,
        COALESCE(to_char(s.end_time,'HH24:MI'),'23:59') AS end_time,
        COALESCE(s.days_of_week,ARRAY[0,1,2,3,4,5,6]::smallint[]) AS days_of_week,
        COALESCE(s.timezone,'Asia/Kolkata') AS timezone
        FROM game.game_modes gm
        LEFT JOIN game.game_mode_settings gms ON gms.game_mode_id=gm.id
        LEFT JOIN game.game_mode_schedules s ON s.game_mode_id=gm.id
        ORDER BY gm.duration_seconds,gm.id`),
      pool.query(`SELECT setting_key,setting_value FROM game.game_settings WHERE setting_key=ANY($1::text[])`, [KEYS])
    ]);
    const v: Record<string, unknown> = {};
    for (const row of settings.rows) v[row.setting_key] = row.setting_value;
    const asBool = (x: unknown) => x === true || x === "true";
    return NextResponse.json({ modes: modes.rows, settings: {
      roundsEnabled: v.rounds_enabled === undefined ? true : asBool(v.rounds_enabled),
      minimumBetUnits: Number(v.minimum_bet_units ?? 1),
      maximumSelectionStakeUnits: Number(v.maximum_selection_stake_units ?? 10000),
      maximumPlayerRoundStakeUnits: Number(v.maximum_player_round_stake_units ?? 20000)
    } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("Admin game settings load failed:", (e as { code?: string }).code || "database_error");
    return NextResponse.json({ error: "Game settings are unavailable. Confirm migration 018 has been run." }, { status: 503 });
  }
}

type ModeInput = { id: number; enabled: boolean; bettingWindowSeconds: number; drawWaitSeconds: number; scheduleEnabled: boolean; daysOfWeek: number[]; startTime: string; endTime: string; timezone: string };
type Body = { roundsEnabled: boolean; minimumBetUnits: number; maximumSelectionStakeUnits: number; maximumPlayerRoundStakeUnits: number; modes: ModeInput[] };
const intIn = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && Number(v) >= min && Number(v) <= max;

export async function PATCH(request: NextRequest) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Request could not be verified." }, { status: 403 });
  const admin = await getAdminSession(request);
  if (!admin) return NextResponse.json({ error: "Admin session expired. Sign in again." }, { status: 401 });
  const body = await request.json().catch(() => null) as Body | null;
  if (!body || typeof body.roundsEnabled !== "boolean" ||
      !intIn(body.minimumBetUnits,1,1000000000) || !intIn(body.maximumSelectionStakeUnits,1,1000000000) ||
      !intIn(body.maximumPlayerRoundStakeUnits,1,1000000000) ||
      body.maximumSelectionStakeUnits < body.minimumBetUnits || body.maximumPlayerRoundStakeUnits < body.maximumSelectionStakeUnits ||
      !Array.isArray(body.modes) || body.modes.length !== 4) {
    return NextResponse.json({ error: "Please check the global limits and all four game modes." }, { status: 400 });
  }
  const seen = new Set<number>();
  for (const m of body.modes) {
    if (!m || !intIn(m.id,1,32767) || seen.has(m.id) || typeof m.enabled !== "boolean" || typeof m.scheduleEnabled !== "boolean" ||
        !intIn(m.bettingWindowSeconds,1,3600) || !intIn(m.drawWaitSeconds,1,300) || !Array.isArray(m.daysOfWeek) ||
        m.daysOfWeek.length < 1 || m.daysOfWeek.some(d => !intIn(d,0,6)) || new Set(m.daysOfWeek).size !== m.daysOfWeek.length ||
        typeof m.startTime !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(m.startTime) ||
        typeof m.endTime !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(m.endTime) || m.startTime >= m.endTime ||
        typeof m.timezone !== "string" || m.timezone.length < 1 || m.timezone.length > 80) {
      return NextResponse.json({ error: "One or more game mode settings are invalid." }, { status: 400 });
    }
    try { new Intl.DateTimeFormat("en-US", { timeZone: m.timezone }); }
    catch { return NextResponse.json({ error: `Invalid timezone for game mode ${m.id}.` }, { status: 400 }); }
    seen.add(m.id);
  }

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(`SELECT id,mode_code,duration_seconds FROM game.game_modes ORDER BY id FOR UPDATE`);
    if (existing.rowCount !== 4 || existing.rows.some(r => !seen.has(Number(r.id)))) throw new Error("Expected game modes were not found.");
    const modeRows = new Map<number, typeof existing.rows[number]>(existing.rows.map(r => [Number(r.id),r]));
    for (const m of body.modes) {
      const current = modeRows.get(m.id);
      if (!current || m.bettingWindowSeconds >= Number(current.duration_seconds)) throw new Error(`Betting window must be shorter than the ${current?.mode_code || "game"} duration.`);
    }
    const beforeSettings = await client.query(`SELECT setting_key,setting_value FROM game.game_settings WHERE setting_key=ANY($1::text[])`, [KEYS]);
    const beforeModes = await client.query(`SELECT gm.id,gm.is_enabled,gm.betting_window_seconds,gms.draw_wait_seconds,s.is_enabled schedule_enabled,s.start_time,s.end_time,s.days_of_week,s.timezone FROM game.game_modes gm LEFT JOIN game.game_mode_settings gms ON gms.game_mode_id=gm.id LEFT JOIN game.game_mode_schedules s ON s.game_mode_id=gm.id ORDER BY gm.id`);
    const entries: Array<[string, unknown, string]> = [
      ["rounds_enabled",body.roundsEnabled,"Global round creation switch."],
      ["minimum_bet_units",body.minimumBetUnits,"Minimum stake in BC units."],
      ["maximum_selection_stake_units",body.maximumSelectionStakeUnits,"Maximum stake per selection in BC units."],
      ["maximum_player_round_stake_units",body.maximumPlayerRoundStakeUnits,"Maximum total stake per player per round in BC units."]
    ];
    for (const [key,value,description] of entries) {
      await client.query(`INSERT INTO game.game_settings(setting_key,setting_value,description,is_public,updated_by,updated_at) VALUES($1,$2::jsonb,$3,true,$4,now()) ON CONFLICT(setting_key) DO UPDATE SET setting_value=$2::jsonb,description=$3,updated_by=$4,updated_at=now()`, [key,JSON.stringify(value),description,admin.accountId]);
    }
    for (const m of body.modes) {
      await client.query(`UPDATE game.game_modes SET is_enabled=$2,betting_window_seconds=$3,updated_at=now() WHERE id=$1`, [m.id,m.enabled,m.bettingWindowSeconds]);
      await client.query(`INSERT INTO game.game_mode_settings(game_mode_id,betting_window_seconds,draw_wait_seconds,updated_at,updated_by) VALUES($1,$2,$3,now(),$4) ON CONFLICT(game_mode_id) DO UPDATE SET betting_window_seconds=EXCLUDED.betting_window_seconds,draw_wait_seconds=EXCLUDED.draw_wait_seconds,updated_at=now(),updated_by=EXCLUDED.updated_by`, [m.id,m.bettingWindowSeconds,m.drawWaitSeconds,admin.accountId]);
      await client.query(`INSERT INTO game.game_mode_schedules(game_mode_id,is_enabled,days_of_week,start_time,end_time,timezone,updated_at,updated_by) VALUES($1,$2,$3::smallint[],$4::time,$5::time,$6,now(),$7) ON CONFLICT(game_mode_id) DO UPDATE SET is_enabled=EXCLUDED.is_enabled,days_of_week=EXCLUDED.days_of_week,start_time=EXCLUDED.start_time,end_time=EXCLUDED.end_time,timezone=EXCLUDED.timezone,updated_at=now(),updated_by=EXCLUDED.updated_by`, [m.id,m.scheduleEnabled,m.daysOfWeek,m.startTime,m.endTime,m.timezone,admin.accountId]);
    }
    await client.query(`INSERT INTO security.audit_logs(actor_account_id,actor_type,action_key,target_type,outcome,reason,before_state,after_state,metadata) VALUES($1,$2,'GAME_CONFIGURATION_UPDATED','GAME_CONFIGURATION','SUCCESS','Admin updated game availability, timing, schedules and BC limits',$3::jsonb,$4::jsonb,jsonb_build_object('mode_count',$5::int))`, [admin.accountId,admin.roleCode,JSON.stringify({settings:beforeSettings.rows,modes:beforeModes.rows}),JSON.stringify(body),body.modes.length]);
    await client.query("COMMIT");
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    const code = (e as { code?: string }).code;
    console.error("Admin game settings save failed:", code || (e instanceof Error ? e.message : "database_error"));
    return NextResponse.json({ error: e instanceof Error && e.message.startsWith("Betting window") ? e.message : "Game settings could not be saved. No partial changes were applied." }, { status: 503 });
  } finally { client.release(); }
}
