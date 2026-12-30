import { Pool, type PoolClient } from "pg";

const POLL_INTERVAL_MS = Number(process.env.WINGO_SCHEDULER_POLL_INTERVAL_MS || 1000);
const LOOKAHEAD_PERIODS = 3;
const ADVISORY_LOCK_ID = 78123001;

type ModeRow = {
  id: number; mode_code: string; duration_seconds: number; is_enabled: boolean;
  betting_window_seconds: number | null; draw_wait_seconds: number;
  schedule_enabled: boolean; days_of_week: number[]; start_time: string;
  end_time: string; timezone: string;
};

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
}
function isEnabled(value: unknown): boolean { return value === true || value === "true"; }
function periodId(startMs: number): string {
  // Keep period IDs aligned to the Kolkata game calendar, not the host timezone.
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date(startMs));
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? "00";
  return `${value("year")}${value("month")}${value("day")}${value("hour")}${value("minute")}${value("second")}`;
}
function isWithinOperatingSchedule(mode: ModeRow, startMs: number): boolean {
  if (!mode.schedule_enabled) return true;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: mode.timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date(startMs));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(x => x.type === type)?.value ?? "";
  const weekdays: Record<string, number> = {Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6};
  const localTime = `${part("hour")}:${part("minute")}`;
  // The database's all-day default is 00:00–23:59. Treat that exact
  // seven-day configuration as midnight-to-midnight so 30-second modes
  // do not lose the final minute of every day. Explicit narrower windows
  // retain their configured exclusive end time.
  const allDays = mode.days_of_week.length === 7 &&
    [0,1,2,3,4,5,6].every(day => mode.days_of_week.includes(day));
  const endTime = mode.start_time.slice(0,5) === "00:00" &&
    mode.end_time.slice(0,5) === "23:59" && allDays
      ? "24:00"
      : mode.end_time.slice(0,5);
  return mode.days_of_week.includes(weekdays[part("weekday")]) &&
    localTime >= mode.start_time.slice(0,5) &&
    localTime < endTime;
}
async function loadModes(client: PoolClient): Promise<ModeRow[]> {
  const settings = await client.query(
    `SELECT setting_value FROM game.game_settings WHERE setting_key='rounds_enabled' LIMIT 1`
  );
  if (settings.rows.length && !isEnabled(settings.rows[0].setting_value)) return [];
  const result = await client.query(
    `SELECT gm.id,gm.mode_code,gm.duration_seconds,gm.is_enabled,
       COALESCE(gms.betting_window_seconds,gm.betting_window_seconds,GREATEST(gm.duration_seconds-5,1)) AS betting_window_seconds,
       COALESCE(gms.draw_wait_seconds,5) AS draw_wait_seconds,
       COALESCE(s.is_enabled,true) AS schedule_enabled,
       COALESCE(s.days_of_week,ARRAY[0,1,2,3,4,5,6]::smallint[]) AS days_of_week,
       COALESCE(to_char(s.start_time,'HH24:MI'),'00:00') AS start_time,
       COALESCE(to_char(s.end_time,'HH24:MI'),'23:59') AS end_time,
       COALESCE(s.timezone,'Asia/Kolkata') AS timezone
     FROM game.game_modes gm
     LEFT JOIN game.game_mode_settings gms ON gms.game_mode_id=gm.id
     LEFT JOIN game.game_mode_schedules s ON s.game_mode_id=gm.id
     WHERE gm.is_enabled=true ORDER BY gm.duration_seconds,gm.id`
  );
  return result.rows.map(row => ({
    ...row, id:Number(row.id), duration_seconds:Number(row.duration_seconds),
    betting_window_seconds:Number(row.betting_window_seconds),
    draw_wait_seconds:Number(row.draw_wait_seconds),
    days_of_week:(row.days_of_week as number[]).map(Number)
  })) as ModeRow[];
}
async function createRounds(pool: Pool): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const lock = await client.query("SELECT pg_try_advisory_xact_lock($1::bigint) AS locked",[ADVISORY_LOCK_ID]);
    if (!lock.rows[0]?.locked) { await client.query("COMMIT"); return 0; }
    const modes = await loadModes(client);
    const now = Date.now();
    let created = 0;
    for (const mode of modes) {
      const durationMs = mode.duration_seconds*1000;
      const bettingWindow = Number(mode.betting_window_seconds);
      const drawWait = mode.draw_wait_seconds;
      if (!Number.isInteger(bettingWindow)||bettingWindow<=0||!Number.isInteger(drawWait)||
          drawWait<=0||bettingWindow+drawWait>mode.duration_seconds) {
        console.error(`[scheduler] skipped ${mode.mode_code}: invalid round timing`);
        continue;
      }
      // Only create future periods. The result worker must commit the seed
      // before betting opens; creating the current period could expose a
      // betting window before that commitment has been stored.
      const firstStart = (Math.floor(now/durationMs)+1)*durationMs;
      for (let index=0; index<LOOKAHEAD_PERIODS; index++) {
        const startMs = firstStart+index*durationMs;
        if (!isWithinOperatingSchedule(mode,startMs)) continue;
        const opensAt = new Date(startMs);
        const closesAt = new Date(startMs+bettingWindow*1000);
        const drawAt = new Date(startMs+(bettingWindow+drawWait)*1000);
        const id = periodId(startMs);
        const inserted = await client.query(
          `INSERT INTO game.game_rounds
            (game_mode_id,period_id,status,scheduled_at,betting_opens_at,betting_closes_at,draw_at)
           VALUES($1,$2,'SCHEDULED',$3,$3,$4,$5)
           ON CONFLICT(game_mode_id,period_id) DO NOTHING RETURNING id`,
          [mode.id,id,opensAt,closesAt,drawAt]
        );
        if (!inserted.rowCount) continue;
        await client.query(
          `INSERT INTO game.game_round_events
            (round_id,event_type,old_status,new_status,actor_type,reason,event_data)
           VALUES($1,'ROUND_SCHEDULED',NULL,'SCHEDULED','SYSTEM',
             'Automatically created by WinGo round scheduler',$2::jsonb)`,
          [inserted.rows[0].id,JSON.stringify({
            mode_code:mode.mode_code,period_id:id,duration_seconds:mode.duration_seconds,
            betting_window_seconds:bettingWindow,draw_wait_seconds:drawWait,
            timezone:mode.timezone,scheduler_version:"wt-round-scheduler-v1"
          })]
        );
        created++;
        console.info(`[scheduler] created mode=${mode.mode_code} period=${id}`);
      }
    }
    await client.query("COMMIT");
    return created;
  } catch(error) {
    await client.query("ROLLBACK").catch(()=>undefined);
    throw error;
  } finally { client.release(); }
}
async function main(): Promise<void> {
  const databaseUrl = requiredEnv("DATABASE_URL");
  if (!Number.isInteger(POLL_INTERVAL_MS)||POLL_INTERVAL_MS<250||POLL_INTERVAL_MS>30000)
    throw new Error("WINGO_SCHEDULER_POLL_INTERVAL_MS must be between 250 and 30000.");
  const pool = new Pool({
    connectionString:databaseUrl,max:3,idleTimeoutMillis:30000,connectionTimeoutMillis:10000,
    ...(process.env.NODE_ENV==="production"?{ssl:{rejectUnauthorized:false}}:{})
  });
  let stopping = false;
  process.on("SIGINT",()=>{stopping=true;});
  process.on("SIGTERM",()=>{stopping=true;});
  console.info("[scheduler] Woo Titan WinGo round scheduler started.");
  try {
    while(!stopping) {
      try {
        const created = await createRounds(pool);
        if(created) console.info(`[scheduler] cycle created=${created}`);
      } catch(error) {
        console.error("[scheduler] cycle failed:",error instanceof Error?error.message:"unknown error");
      }
      await new Promise(resolve=>setTimeout(resolve,POLL_INTERVAL_MS));
    }
  } finally { await pool.end(); console.info("[scheduler] stopped cleanly."); }
}
main().catch(error=>{
  console.error("[scheduler] fatal startup error:",error instanceof Error?error.message:"unknown error");
  process.exitCode=1;
});
