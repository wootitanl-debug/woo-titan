import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual
} from "node:crypto";
import { Pool, type PoolClient } from "pg";

const DERIVATION_VERSION = "wt-weighted-hmac-sha256-v1";
const COMMITMENT_ALGORITHM = "SHA-256";
const MODULUS = 10_000;

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

function encryptionKey(): Buffer {
  const encoded = requiredEnv("WINGO_SEED_ENCRYPTION_KEY");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32 || key.toString("base64").replace(/=+$/, "") !== encoded.replace(/=+$/, "")) {
    throw new Error("WINGO_SEED_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  }
  return key;
}

function encryptSeed(seed: Buffer, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(seed), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${ciphertext.toString("base64")}`;
}

function toBasisPoints(value: string): number {
  const parsed = Number(value);
  const basisPoints = Math.round(parsed * 100);
  if (!Number.isFinite(parsed) || parsed <= 0 || Math.abs(parsed * 100 - basisPoints) > 1e-7) {
    throw new Error(`Invalid probability percentage: ${value}`);
  }
  return basisPoints;
}

function getWeights(row: Record<string, unknown>): number[] {
  const weights = Array.from({ length: 10 }, (_, digit) => toBasisPoints(String(row[`p${digit}`])));
  if (weights.reduce((sum, weight) => sum + weight, 0) !== MODULUS) {
    throw new Error("Active WinGo probabilities must add up to exactly 100.00%.");
  }
  return weights;
}

function deriveBucket(seed: Buffer): number {
  // Rejection sampling avoids modulo bias while keeping the result reproducible.
  const limit = Math.floor(0x1_0000_0000 / MODULUS) * MODULUS;
  for (let counter = 0; counter < 10_000; counter += 1) {
    const digest = createHmac("sha256", seed)
      .update("WOO-TITAN-WINGO-RESULT-v1:")
      .update(String(counter))
      .digest();
    const sample = digest.readUInt32BE(0);
    if (sample < limit) return sample % MODULUS;
  }
  throw new Error("Could not derive an unbiased result bucket.");
}

function deriveNumber(seed: Buffer, weights: number[]): number {
  const bucket = deriveBucket(seed);
  let cumulative = 0;
  for (let digit = 0; digit < weights.length; digit += 1) {
    cumulative += weights[digit];
    if (bucket < cumulative) return digit;
  }
  throw new Error("Probability weights did not cover the result bucket.");
}

function resultAttributes(number: number): { color: "GREEN" | "RED"; size: "BIG" | "SMALL"; colors: string[] } {
  if (number === 0) return { color: "RED", size: "SMALL", colors: ["RED", "VIOLET"] };
  if (number === 5) return { color: "GREEN", size: "BIG", colors: ["GREEN", "VIOLET"] };
  if (number % 2 === 1) return { color: "GREEN", size: number >= 5 ? "BIG" : "SMALL", colors: ["GREEN"] };
  return { color: "RED", size: number >= 5 ? "BIG" : "SMALL", colors: ["RED"] };
}

async function inTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function getActiveProbability(client: PoolClient): Promise<{ id: string; weights: number[] }> {
  const result = await client.query(
    `SELECT id::text AS id, p0, p1, p2, p3, p4, p5, p6, p7, p8, p9
       FROM game.wingo_outcome_probability_versions
      WHERE effective_from <= now()
        AND (effective_until IS NULL OR effective_until > now())
      ORDER BY effective_from DESC, id DESC
      LIMIT 1
      FOR SHARE`
  );
  if (!result.rows.length) throw new Error("No active WinGo probability version is configured.");
  return { id: String(result.rows[0].id), weights: getWeights(result.rows[0]) };
}

type SchedulerMode = {
  id: number;
  mode_code: string;
  duration_seconds: number;
  is_enabled: boolean;
  betting_window_seconds: number;
  draw_wait_seconds: number;
  schedule_enabled: boolean;
  days_of_week: number[];
  start_time: string;
  end_time: string;
  timezone: string;
};

const SCHEDULER_LOOKAHEAD_PERIODS = 3;
const SCHEDULER_ADVISORY_LOCK_ID = 78123001;

function schedulerPeriodId(startMs: number): string {
  // Period IDs are calendar timestamps in India Standard Time (UTC+05:30).
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date(startMs));
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? "00";
  return `${value("year")}${value("month")}${value("day")}${value("hour")}${value("minute")}${value("second")}`;
}

function isWithinOperatingSchedule(mode: SchedulerMode, startMs: number): boolean {
  if (!mode.schedule_enabled) return true;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: mode.timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date(startMs));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? "";
  const weekdays: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const localTime = `${part("hour")}:${part("minute")}`;
  const allDays = mode.days_of_week.length === 7 &&
    [0, 1, 2, 3, 4, 5, 6].every(day => mode.days_of_week.includes(day));
  const endTime = mode.start_time.slice(0, 5) === "00:00" &&
    mode.end_time.slice(0, 5) === "23:59" && allDays
      ? "24:00"
      : mode.end_time.slice(0, 5);
  return mode.days_of_week.includes(weekdays[part("weekday")]) &&
    localTime >= mode.start_time.slice(0, 5) && localTime < endTime;
}

async function createScheduledRounds(pool: Pool): Promise<number> {
  return inTransaction(pool, async client => {
    const lock = await client.query(
      "SELECT pg_try_advisory_xact_lock($1::bigint) AS locked",
      [SCHEDULER_ADVISORY_LOCK_ID]
    );
    if (!lock.rows[0]?.locked) return 0;

    const settings = await client.query(
      `SELECT setting_value FROM game.game_settings WHERE setting_key = 'rounds_enabled' LIMIT 1`
    );
    const roundsEnabled = settings.rows.length === 0 ||
      settings.rows[0].setting_value === true || settings.rows[0].setting_value === "true";
    if (!roundsEnabled) return 0;

    const modesResult = await client.query(
      `SELECT gm.id, gm.mode_code, gm.duration_seconds, gm.is_enabled,
              COALESCE(gms.betting_window_seconds, gm.betting_window_seconds,
                       GREATEST(gm.duration_seconds - 5, 1)) AS betting_window_seconds,
              COALESCE(gms.draw_wait_seconds, 5) AS draw_wait_seconds,
              COALESCE(s.is_enabled, true) AS schedule_enabled,
              COALESCE(s.days_of_week, ARRAY[0,1,2,3,4,5,6]::smallint[]) AS days_of_week,
              COALESCE(to_char(s.start_time, 'HH24:MI'), '00:00') AS start_time,
              COALESCE(to_char(s.end_time, 'HH24:MI'), '23:59') AS end_time,
              COALESCE(s.timezone, 'Asia/Kolkata') AS timezone
         FROM game.game_modes gm
         LEFT JOIN game.game_mode_settings gms ON gms.game_mode_id = gm.id
         LEFT JOIN game.game_mode_schedules s ON s.game_mode_id = gm.id
        WHERE gm.is_enabled = true
        ORDER BY gm.duration_seconds, gm.id`
    );

    const now = Date.now();
    let created = 0;
    for (const row of modesResult.rows) {
      const mode: SchedulerMode = {
        id: Number(row.id),
        mode_code: String(row.mode_code),
        duration_seconds: Number(row.duration_seconds),
        is_enabled: row.is_enabled === true,
        betting_window_seconds: Number(row.betting_window_seconds),
        draw_wait_seconds: Number(row.draw_wait_seconds),
        schedule_enabled: row.schedule_enabled === true,
        days_of_week: (row.days_of_week as number[]).map(Number),
        start_time: String(row.start_time),
        end_time: String(row.end_time),
        timezone: String(row.timezone)
      };
      const durationMs = mode.duration_seconds * 1000;
      const bettingWindow = mode.betting_window_seconds;
      const drawWait = mode.draw_wait_seconds;
      if (!Number.isInteger(mode.duration_seconds) || durationMs <= 0 ||
          !Number.isInteger(bettingWindow) || bettingWindow <= 0 ||
          !Number.isInteger(drawWait) || drawWait <= 0 ||
          bettingWindow + drawWait > mode.duration_seconds) {
        console.error(`[wingo-scheduler] skipped ${mode.mode_code}: invalid round timing`);
        continue;
      }

      // Create the current period when its betting window is still open.
      // This prevents the public feed from presenting the next future period
      // as the current round (which produces oversized countdowns and closed
      // betting controls). Seed commitment still runs immediately after round
      // creation and always happens before betting closes.
      const firstStart = Math.floor(now / durationMs) * durationMs;
      for (let index = 0; index < SCHEDULER_LOOKAHEAD_PERIODS; index += 1) {
        const startMs = firstStart + index * durationMs;
        if (startMs + bettingWindow * 1000 <= now) continue;
        if (!isWithinOperatingSchedule(mode, startMs)) continue;
        const opensAt = new Date(startMs);
        const closesAt = new Date(startMs + bettingWindow * 1000);
        const drawAt = new Date(startMs + (bettingWindow + drawWait) * 1000);
        const period = schedulerPeriodId(startMs);
        const inserted = await client.query(
          `INSERT INTO game.game_rounds
             (game_mode_id, period_id, status, scheduled_at, betting_opens_at, betting_closes_at, draw_at)
           VALUES ($1, $2, 'SCHEDULED', $3, $3, $4, $5)
           ON CONFLICT (game_mode_id, period_id) DO NOTHING
           RETURNING id`,
          [mode.id, period, opensAt, closesAt, drawAt]
        );
        if (!inserted.rowCount) continue;
        await client.query(
          `INSERT INTO game.game_round_events
             (round_id, event_type, old_status, new_status, actor_type, reason, event_data)
           VALUES ($1, 'ROUND_SCHEDULED', NULL, 'SCHEDULED', 'SYSTEM',
                   'Automatically created by in-app WinGo scheduler', $2::jsonb)`,
          [inserted.rows[0].id, JSON.stringify({
            mode_code: mode.mode_code,
            period_id: period,
            duration_seconds: mode.duration_seconds,
            betting_window_seconds: bettingWindow,
            draw_wait_seconds: drawWait,
            timezone: mode.timezone,
            scheduler_version: "wt-in-app-round-scheduler-v1"
          })]
        );
        created += 1;
        console.info(`[wingo-scheduler] created mode=${mode.mode_code} period=${period}`);
      }
    }
    if (created) console.info(`[wingo-scheduler] cycle created=${created}`);
    return created;
  });
}

async function commitSeeds(pool: Pool, key: Buffer): Promise<number> {
  return inTransaction(pool, async client => {
    const rounds = await client.query(
      `SELECT r.id, r.period_id, gm.mode_code
         FROM game.game_rounds r
         JOIN game.game_modes gm ON gm.id = r.game_mode_id
        WHERE r.status IN ('SCHEDULED','BETTING_OPEN')
          AND r.betting_closes_at > now()
          AND NOT EXISTS (SELECT 1 FROM game.game_round_seeds s WHERE s.round_id = r.id)
        ORDER BY r.betting_closes_at, r.id
        LIMIT 50
        FOR UPDATE OF r SKIP LOCKED`
    );
    if (!rounds.rows.length) return 0;

    const probability = await getActiveProbability(client);
    let committed = 0;
    for (const round of rounds.rows) {
      const seed = randomBytes(32);
      const commitment = createHash("sha256").update(seed).digest("hex");
      await client.query(
        `INSERT INTO game.game_round_seeds
           (round_id, commitment_algorithm, commitment_hash, encrypted_seed)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (round_id) DO NOTHING`,
        [round.id, COMMITMENT_ALGORITHM, commitment, encryptSeed(seed, key)]
      );
      const inserted = await client.query(
        `SELECT 1 FROM game.game_round_seeds WHERE round_id = $1 AND commitment_hash = $2`,
        [round.id, commitment]
      );
      if (!inserted.rowCount) continue;
      await client.query(
        `INSERT INTO game.game_round_events
           (round_id, event_type, actor_type, reason, event_data)
         VALUES ($1, 'RESULT_SEED_COMMITTED', 'WORKER', 'Pre-round fairness commitment', $2::jsonb)`,
        [round.id, JSON.stringify({
          commitment_hash: commitment,
          commitment_algorithm: COMMITMENT_ALGORITHM,
          probability_version_id: probability.id,
          weights_basis_points: probability.weights,
          derivation_version: DERIVATION_VERSION
        })]
      );
      committed += 1;
      console.info(`[worker] seed committed mode=${round.mode_code} period=${round.period_id}`);
    }
    return committed;
  });
}

/**
 * Cancel rounds that passed their draw time without a generated result.
 * A short grace period avoids treating normal scheduler jitter as downtime.
 * Accepted stakes are refunded by refundSuspendedRounds() before the round
 * is finally marked CANCELLED. Rounds with no accepted bets are cancelled
 * immediately. This prevents wake-up recovery from publishing stale results.
 */
const MISSED_ROUND_GRACE_SECONDS = 15;

async function cancelMissedRounds(pool: Pool, graceSeconds = MISSED_ROUND_GRACE_SECONDS): Promise<number> {
  return inTransaction(pool, async client => {
    const missed = await client.query(
      `SELECT r.id, r.period_id, r.status,
              EXISTS (
                SELECT 1 FROM game.bets b
                 WHERE b.round_id = r.id AND b.status = 'ACCEPTED'
              ) AS has_accepted_bets
         FROM game.game_rounds r
        WHERE r.status IN ('SCHEDULED','BETTING_OPEN','BETTING_CLOSED','DRAWING')
          AND r.draw_at <= clock_timestamp() - ($1::int * interval '1 second')
          AND NOT EXISTS (
            SELECT 1 FROM game.game_round_results gr WHERE gr.round_id = r.id
          )
        ORDER BY r.draw_at, r.id
        LIMIT 100
        FOR UPDATE OF r SKIP LOCKED`,
      [graceSeconds]
    );

    for (const round of missed.rows) {
      if (round.has_accepted_bets) {
        await client.query(
          `UPDATE game.game_rounds
              SET status = 'SUSPENDED'
            WHERE id = $1`,
          [round.id]
        );
        await client.query(
          `INSERT INTO game.game_round_events
             (round_id, event_type, old_status, new_status, actor_type, reason, event_data)
           VALUES ($1, 'ROUND_SUSPENDED', $2, 'SUSPENDED', 'WORKER',
                   'Round expired during service downtime; accepted bets will be refunded', $3::jsonb)`,
          [round.id, round.status, JSON.stringify({ period_id: round.period_id, refund_reason: 'SYSTEM_INTERRUPTION' })]
        );
      } else {
        await client.query(
          `UPDATE game.game_rounds
              SET status = 'CANCELLED',
                  cancellation_reason = 'SYSTEM_INTERRUPTION: Round expired during service downtime'
            WHERE id = $1`,
          [round.id]
        );
        await client.query(
          `INSERT INTO game.game_round_events
             (round_id, event_type, old_status, new_status, actor_type, reason, event_data)
           VALUES ($1, 'ROUND_CANCELLED', $2, 'CANCELLED', 'WORKER',
                   'Round expired during service downtime; no accepted bets required refund', $3::jsonb)`,
          [round.id, round.status, JSON.stringify({ period_id: round.period_id, refund_reason: 'SYSTEM_INTERRUPTION' })]
        );
      }
    }
    if (missed.rows.length) {
      console.warn(`[wingo-engine] cancelled missed rounds=${missed.rows.length} grace_seconds=${graceSeconds}`);
    }
    return missed.rows.length;
  });
}

async function advanceRoundStatuses(pool: Pool): Promise<number> {
  return inTransaction(pool, async client => {
    const opened = await client.query(
      `WITH changed AS (
         UPDATE game.game_rounds
            SET status = 'BETTING_OPEN'
          WHERE status = 'SCHEDULED' AND betting_opens_at <= now() AND betting_closes_at > now()
          RETURNING id
       )
       INSERT INTO game.game_round_events (round_id,event_type,old_status,new_status,actor_type,reason)
       SELECT id,'ROUND_BETTING_OPENED','SCHEDULED','BETTING_OPEN','WORKER','Scheduled opening time reached' FROM changed`
    );
    const closed = await client.query(
      `WITH changed AS (
         UPDATE game.game_rounds
            SET status = 'BETTING_CLOSED'
          WHERE status IN ('SCHEDULED','BETTING_OPEN') AND betting_closes_at <= now()
          RETURNING id
       )
       INSERT INTO game.game_round_events (round_id,event_type,old_status,new_status,actor_type,reason)
       SELECT id,'ROUND_BETTING_CLOSED',NULL,'BETTING_CLOSED','WORKER','Betting close time reached' FROM changed`
    );
    return (opened.rowCount || 0) + (closed.rowCount || 0);
  });
}

async function generateDueResults(pool: Pool, key: Buffer): Promise<number> {
  return inTransaction(pool, async client => {
    const due = await client.query(
      `SELECT r.id, r.period_id, r.status, gm.mode_code,
              s.commitment_hash, s.encrypted_seed,
              ev.event_data AS commitment_data
         FROM game.game_rounds r
         JOIN game.game_modes gm ON gm.id = r.game_mode_id
         LEFT JOIN game.game_round_seeds s ON s.round_id = r.id
         LEFT JOIN LATERAL (
           SELECT event_data FROM game.game_round_events
            WHERE round_id = r.id AND event_type = 'RESULT_SEED_COMMITTED'
            ORDER BY created_at DESC LIMIT 1
         ) ev ON true
        WHERE r.status IN ('BETTING_CLOSED','DRAWING')
          AND r.draw_at <= now()
          AND NOT EXISTS (SELECT 1 FROM game.game_round_results gr WHERE gr.round_id = r.id)
        ORDER BY r.draw_at, r.id
        LIMIT 25
        FOR UPDATE OF r SKIP LOCKED`
    );
    let generated = 0;
    for (const round of due.rows) {
      let seed: Buffer | null = null;
      let weights: number[] | null = null;
      let number: number | null = null;
      let attributes: ReturnType<typeof resultAttributes> | null = null;
      let probabilityVersionId: unknown = null;
      let failureReason: string | null = null;

      // Validate/decrypt this round independently. A bad seed or snapshot must
      // not abort the transaction and block unrelated due rounds in this batch.
      try {
        if (!round.encrypted_seed || !round.commitment_hash || !round.commitment_data) {
          throw new Error("Missing pre-close seed commitment or probability snapshot.");
        }
        const parts = String(round.encrypted_seed).split(":");
        if (parts.length !== 4 || parts[0] !== "v1") {
          throw new Error("Unsupported encrypted seed format.");
        }
        const iv = Buffer.from(parts[1], "base64");
        const tag = Buffer.from(parts[2], "base64");
        const ciphertext = Buffer.from(parts[3], "base64");
        if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
          throw new Error("Encrypted seed payload is malformed.");
        }
        const decryptor = createDecipheriv("aes-256-gcm", key, iv);
        decryptor.setAuthTag(tag);
        seed = Buffer.concat([decryptor.update(ciphertext), decryptor.final()]);
        if (seed.length !== 32) throw new Error("Decrypted seed has an invalid length.");

        const actualCommitment = createHash("sha256").update(seed).digest();
        const expectedCommitment = Buffer.from(String(round.commitment_hash), "hex");
        if (actualCommitment.length !== expectedCommitment.length || !timingSafeEqual(actualCommitment, expectedCommitment)) {
          throw new Error("Seed commitment validation failed.");
        }

        const commitmentData = round.commitment_data as { weights_basis_points?: unknown; probability_version_id?: unknown };
        if (!Array.isArray(commitmentData.weights_basis_points) || commitmentData.weights_basis_points.length !== 10) {
          throw new Error("Invalid committed probability snapshot.");
        }
        weights = commitmentData.weights_basis_points.map(Number);
        if (weights.some(weight => !Number.isInteger(weight) || weight <= 0) || weights.reduce((a, b) => a + b, 0) !== MODULUS) {
          throw new Error("Invalid committed probability weights.");
        }
        probabilityVersionId = commitmentData.probability_version_id ?? null;
        number = deriveNumber(seed, weights);
        attributes = resultAttributes(number);
      } catch (error) {
        failureReason = error instanceof Error ? error.message : "Unknown seed or fairness validation error.";
      }

      if (failureReason) {
        await client.query(
          `UPDATE game.game_rounds SET status = 'SUSPENDED' WHERE id = $1`, [round.id]
        );
        await client.query(
          `INSERT INTO game.game_fairness_verifications
             (round_id, verification_status, commitment_valid, derivation_valid,
              verification_details, verified_at, verifier_version)
           VALUES ($1,'FAILED',false,false,$2::jsonb,now(),$3)`,
          [round.id, JSON.stringify({ reason: failureReason }), DERIVATION_VERSION]
        );
        await client.query(
          `INSERT INTO game.game_round_events (round_id,event_type,old_status,new_status,actor_type,reason,event_data)
           VALUES ($1,'ROUND_SUSPENDED',$2,'SUSPENDED','WORKER','Fairness validation failed; result was not generated',$3::jsonb)`,
          [round.id, round.status, JSON.stringify({ reason: failureReason })]
        );
        console.error(`[worker] suspended round after fairness validation failure mode=${round.mode_code} period=${round.period_id}: ${failureReason}`);
        continue;
      }

      // These values are populated together by the validation block above.
      if (!seed || !weights || number === null || !attributes) {
        throw new Error(`Internal worker validation state error for round ${round.id}`);
      }
      const commitmentHash = String(round.commitment_hash);
      await client.query(`UPDATE game.game_rounds SET status = 'DRAWING' WHERE id = $1`, [round.id]);
      await client.query(
        `INSERT INTO game.game_round_results
           (round_id,result_number,result_color,result_size,derivation_version,generated_at,finalized_at,result_payload)
         VALUES ($1,$2,$3,$4,$5,now(),now(),$6::jsonb)
         ON CONFLICT (round_id) DO NOTHING`,
        [round.id, number, attributes.color, attributes.size, DERIVATION_VERSION, JSON.stringify({
          colors: attributes.colors,
          probability_version_id: probabilityVersionId,
          weights_basis_points: weights,
          bucket: deriveBucket(seed),
          commitment_hash: commitmentHash,
          commitment_algorithm: COMMITMENT_ALGORITHM
        })]
      );
      await client.query(
        `UPDATE game.game_round_seeds SET revealed_seed = $2, revealed_at = now() WHERE round_id = $1`,
        [round.id, seed.toString("hex")]
      );
      await client.query(
        `INSERT INTO game.game_fairness_verifications
           (round_id,verification_status,commitment_valid,derivation_valid,verification_details,verified_at,verifier_version)
         VALUES ($1,'PASSED',true,true,$2::jsonb,now(),$3)`,
        [round.id, JSON.stringify({ result_number: number, probability_version_id: probabilityVersionId,
          commitment_hash: commitmentHash, derivation_version: DERIVATION_VERSION }), DERIVATION_VERSION]
      );
      await client.query(
        `INSERT INTO game.game_round_events (round_id,event_type,old_status,new_status,actor_type,reason,event_data)
         VALUES ($1,'RESULT_FINALIZED',$3,'DRAWING','WORKER','Deterministic weighted result generated and seed revealed',$2::jsonb)`,
        [round.id, JSON.stringify({ result_number: number, commitment_hash: commitmentHash }), round.status]
      );
      generated += 1;
      console.info(`[worker] result finalized mode=${round.mode_code} period=${round.period_id} result=${number}`);
    }
    return generated;
  });
}


async function settleDueRounds(pool: Pool): Promise<number> {
  return inTransaction(pool, async client => {
    const due = await client.query(
      `SELECT r.id, r.period_id, gr.result_number
         FROM game.game_rounds r
         JOIN game.game_round_results gr ON gr.round_id = r.id
         JOIN LATERAL (
           SELECT fv.verification_status, fv.commitment_valid, fv.derivation_valid
             FROM game.game_fairness_verifications fv
            WHERE fv.round_id = r.id
            ORDER BY fv.created_at DESC LIMIT 1
         ) verification ON true
        WHERE r.status = 'DRAWING'
          AND gr.finalized_at IS NOT NULL
          AND verification.verification_status = 'PASSED'
          AND verification.commitment_valid = true
          AND verification.derivation_valid = true
          AND r.draw_at <= now()
        ORDER BY r.draw_at, r.id
        LIMIT 25
        FOR UPDATE OF r SKIP LOCKED`
    );
    let settledRounds = 0;

    for (const round of due.rows) {
      await client.query("SAVEPOINT settle_one_round");
      try {
        const systemAccounts = await client.query(
          `SELECT account_code, id FROM finance.accounting_accounts
            WHERE account_code IN ('SYSTEM-WINGO-BET-ESCROW','SYSTEM-WINGO-GAME-REVENUE','SYSTEM-WINGO-PAYOUT-EXPENSE')
              AND account_scope = 'SYSTEM' AND is_active = true`
        );
        const systemIds = Object.fromEntries(systemAccounts.rows.map(row => [row.account_code, row.id])) as Record<string, string>;
        const escrowId = systemIds['SYSTEM-WINGO-BET-ESCROW'];
        const revenueId = systemIds['SYSTEM-WINGO-GAME-REVENUE'];
        const expenseId = systemIds['SYSTEM-WINGO-PAYOUT-EXPENSE'];
        if (!escrowId || !revenueId || !expenseId) {
          throw new Error('WinGo settlement system ledger accounts are not provisioned. Apply migration 024.');
        }

        const bets = await client.query(
          `SELECT b.id, b.player_account_id, b.status, b.stake_ledger_transaction_id
             FROM game.bets b
            WHERE b.round_id = $1 AND b.status = 'ACCEPTED'
            ORDER BY b.id
            FOR UPDATE`, [round.id]
        );

        for (const bet of bets.rows) {
          if (!bet.stake_ledger_transaction_id) {
            throw new Error(`Accepted bet ${bet.id} has no posted stake ledger transaction; refusing to settle unbacked stake.`);
          }
          const postedStake = await client.query(
            `SELECT 1 FROM finance.ledger_transactions
              WHERE id = $1 AND status = 'POSTED' AND transaction_type = 'BET_STAKE'`,
            [bet.stake_ledger_transaction_id]
          );
          if (!postedStake.rowCount) {
            throw new Error(`Accepted bet ${bet.id} does not have a posted BET_STAKE transaction.`);
          }

          const playerAccount = await client.query(
            `SELECT aa.id
               FROM finance.wallets w
               JOIN finance.accounting_accounts aa ON aa.wallet_id = w.id
              WHERE w.owner_account_id = $1 AND w.wallet_type = 'PLAYER' AND w.status = 'ACTIVE'
                AND aa.account_scope = 'PLAYER' AND aa.account_class = 'PLAYABLE' AND aa.is_active = true
              FOR UPDATE OF w`, [bet.player_account_id]
          );
          const playableId = playerAccount.rows[0]?.id;
          if (!playableId) throw new Error(`Player ${bet.player_account_id} has no active PLAYABLE ledger account.`);

          const selections = await client.query(
            `SELECT bs.id, bs.selection_type, bs.selection_code, bs.stake_units,
                    bs.contract_units, ps.payout_multiplier::text AS payout_multiplier
               FROM game.bet_selections bs
               LEFT JOIN game.bet_selection_payout_snapshots ps
                 ON ps.bet_selection_id = bs.id AND ps.result_number = $2
              WHERE bs.bet_id = $1
              ORDER BY bs.id`, [bet.id, round.result_number]
          );
          if (!selections.rows.length) throw new Error(`Accepted bet ${bet.id} has no selections.`);

          let betWon = false;
          for (const selection of selections.rows) {
            const contractUnits = Number(selection.contract_units);
            const stakeUnits = Number(selection.stake_units);
            if (!Number.isSafeInteger(contractUnits) || contractUnits < 0 ||
                !Number.isSafeInteger(stakeUnits) || stakeUnits <= 0) {
              throw new Error(`Bet selection ${selection.id} contains invalid BC units.`);
            }
            const multiplier = selection.payout_multiplier === null ? null : Number(selection.payout_multiplier);
            const won = multiplier !== null;
            const payoutUnits = won ? Math.round(contractUnits * multiplier) : 0;
            if (!Number.isSafeInteger(payoutUnits) || payoutUnits < 0) {
              throw new Error(`Bet selection ${selection.id} payout is outside the supported BC range.`);
            }

            const transactionType = won ? 'WINNING_PAYOUT' : 'LOSING_SETTLEMENT';
            const description = won
              ? `WinGo winning payout for round ${round.period_id}`
              : `WinGo losing settlement for round ${round.period_id}`;
            const tx = await client.query(
              `INSERT INTO finance.ledger_transactions
                 (transaction_type, status, description, reference_type, reference_id, reason)
               VALUES ($1, 'DRAFT', $2, 'BET_SELECTION', $3, $4)
               RETURNING id`,
              [transactionType, description, selection.id, `Round ${round.period_id}; result ${round.result_number}`]
            );
            const transactionId = tx.rows[0].id;
            const entries: Array<{ line: number; account: string; side: 'DEBIT' | 'CREDIT'; amount: number }> = [];
            if (contractUnits > 0) {
              entries.push({ line: entries.length + 1, account: escrowId, side: 'DEBIT', amount: contractUnits });
            }
            if (won) {
              if (payoutUnits > contractUnits) {
                entries.push({ line: entries.length + 1, account: expenseId, side: 'DEBIT', amount: payoutUnits - contractUnits });
              } else if (contractUnits > payoutUnits) {
                entries.push({ line: entries.length + 1, account: revenueId, side: 'CREDIT', amount: contractUnits - payoutUnits });
              }
              if (payoutUnits > 0) {
                entries.push({ line: entries.length + 1, account: playableId, side: 'CREDIT', amount: payoutUnits });
              }
              betWon = true;
            } else if (contractUnits > 0) {
              entries.push({ line: entries.length + 1, account: revenueId, side: 'CREDIT', amount: contractUnits });
            }
            if (entries.length < 2) throw new Error(`Settlement for selection ${selection.id} has no balanced ledger entries.`);
            for (const entry of entries) {
              await client.query(
                `INSERT INTO finance.ledger_entries
                   (transaction_id, line_number, accounting_account_id, entry_side, amount_units)
                 VALUES ($1, $2, $3, $4, $5)`,
                [transactionId, entry.line, entry.account, entry.side, entry.amount]
              );
            }
            await client.query(`SELECT finance.post_ledger_transaction($1)`, [transactionId]);
            await client.query(
              `INSERT INTO game.bet_settlements
                 (bet_selection_id, round_id, outcome, stake_units, payout_units, ledger_transaction_id, settlement_version)
               VALUES ($1, $2, $3, $4, $5, $6, 'wt-ledger-settlement-v1')`,
              [selection.id, round.id, won ? 'WON' : 'LOST', stakeUnits, payoutUnits, transactionId]
            );
          }

          const finalBetStatus = betWon ? 'WON' : 'LOST';
          await client.query(
            `UPDATE game.bets SET status = $2, settled_at = now()
              WHERE id = $1 AND status = 'ACCEPTED'`, [bet.id, finalBetStatus]
          );
          await client.query(
            `INSERT INTO game.bet_status_history
               (bet_id, old_status, new_status, changed_by_type, reason)
             VALUES ($1, 'ACCEPTED', $2, 'WORKER', 'Automatic WinGo result settlement')`,
            [bet.id, finalBetStatus]
          );
        }

        const remaining = await client.query(
          `SELECT count(*)::int AS count FROM game.bets WHERE round_id = $1 AND status = 'ACCEPTED'`, [round.id]
        );
        if (Number(remaining.rows[0].count) !== 0) {
          throw new Error(`Round ${round.period_id} still has unsettled accepted bets.`);
        }
        await client.query(
          `UPDATE game.game_rounds
              SET status = 'SETTLED', published_at = COALESCE(published_at, clock_timestamp())
            WHERE id = $1 AND status = 'DRAWING'`, [round.id]
        );
        await client.query(
          `INSERT INTO game.game_round_events
             (round_id, event_type, old_status, new_status, actor_type, reason, event_data)
           VALUES ($1, 'ROUND_SETTLED_AND_PUBLISHED', 'DRAWING', 'SETTLED', 'WORKER',
                   'All accepted bets were settled with posted ledger transactions', $2::jsonb)`,
          [round.id, JSON.stringify({ result_number: Number(round.result_number), settled_bets: bets.rowCount || 0 })]
        );
        settledRounds += 1;
        console.info(`[worker] round settled and published period=${round.period_id} bets=${bets.rowCount || 0}`);
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT settle_one_round");
        console.error(
          `[worker] round settlement failed period=${round.period_id}; other due rounds will continue:`,
          error instanceof Error ? error.message : String(error)
        );
      } finally {
        await client.query("RELEASE SAVEPOINT settle_one_round");
      }
    }
    return settledRounds;
  });
}


async function refundSuspendedRounds(pool: Pool): Promise<number> {
  return inTransaction(pool, async client => {
    const due = await client.query(
      `SELECT r.id, r.period_id,
              CASE WHEN EXISTS (
                SELECT 1 FROM game.game_fairness_verifications fv
                 WHERE fv.round_id = r.id AND fv.verification_status = 'FAILED'
              ) THEN 'FAIRNESS_FAILURE' ELSE 'SYSTEM_INTERRUPTION' END AS refund_reason
         FROM game.game_rounds r
        WHERE r.status = 'SUSPENDED'
          AND EXISTS (SELECT 1 FROM game.game_round_events e
                       WHERE e.round_id = r.id AND e.event_type = 'ROUND_SUSPENDED'
                         AND e.actor_type = 'WORKER')
          AND EXISTS (SELECT 1 FROM game.bets b WHERE b.round_id = r.id AND b.status = 'ACCEPTED')
        ORDER BY r.draw_at, r.id
        LIMIT 1
        FOR UPDATE OF r SKIP LOCKED`
    );
    let refundedRounds = 0;
    for (const round of due.rows) {
      const system = await client.query(
        `SELECT account_code, id FROM finance.accounting_accounts
          WHERE account_scope = 'SYSTEM' AND is_active = true
            AND account_code IN ('SYSTEM-WINGO-BET-ESCROW','SYSTEM-WINGO-GAME-REVENUE')`
      );
      const accounts = Object.fromEntries(system.rows.map(row => [row.account_code, row.id])) as Record<string, string>;
      if (!accounts['SYSTEM-WINGO-BET-ESCROW'] || !accounts['SYSTEM-WINGO-GAME-REVENUE']) {
        throw new Error('WinGo refund system ledger accounts are not provisioned. Apply migration 024.');
      }
      const bets = await client.query(
        `SELECT b.id, b.player_account_id, b.total_stake_units, b.total_fee_units,
                b.stake_ledger_transaction_id
           FROM game.bets b
          WHERE b.round_id = $1 AND b.status = 'ACCEPTED'
          ORDER BY b.id
          FOR UPDATE OF b`, [round.id]
      );
      for (const bet of bets.rows) {
        if (!bet.stake_ledger_transaction_id) throw new Error(`Cannot refund unbacked bet ${bet.id}.`);
        const stakeTx = await client.query(
          `SELECT 1 FROM finance.ledger_transactions WHERE id = $1 AND status = 'POSTED' AND transaction_type = 'BET_STAKE'`,
          [bet.stake_ledger_transaction_id]
        );
        if (!stakeTx.rowCount) throw new Error(`Cannot refund bet ${bet.id} without its posted stake transaction.`);
        const wallet = await client.query(
          `SELECT aa.id FROM finance.wallets w
             JOIN finance.accounting_accounts aa ON aa.wallet_id = w.id
            WHERE w.owner_account_id = $1 AND w.wallet_type = 'PLAYER' AND w.status = 'ACTIVE'
              AND aa.account_scope = 'PLAYER' AND aa.account_class = 'PLAYABLE' AND aa.is_active = true
            FOR UPDATE OF w`, [bet.player_account_id]
        );
        const playableId = wallet.rows[0]?.id;
        if (!playableId) throw new Error(`Cannot refund player ${bet.player_account_id}; playable account is unavailable.`);
        const selectionTotals = await client.query(
          `SELECT COALESCE(SUM(contract_units), 0)::bigint AS contract_units
             FROM game.bet_selections WHERE bet_id = $1`, [bet.id]
        );
        const contractUnits = Number(selectionTotals.rows[0].contract_units);
        const feeUnits = Number(bet.total_fee_units);
        const stakeUnits = Number(bet.total_stake_units);
        if (![contractUnits, feeUnits, stakeUnits].every(Number.isSafeInteger) || contractUnits + feeUnits !== stakeUnits) {
          throw new Error(`Bet ${bet.id} has inconsistent stake accounting; refusing refund.`);
        }
        const tx = await client.query(
          `INSERT INTO finance.ledger_transactions
             (transaction_type, status, description, reference_type, reference_id, reason)
           VALUES ('BET_REFUND', 'DRAFT', $1, 'BET', $2, $3) RETURNING id`,
          [`WinGo refund for suspended round ${round.period_id}`, bet.id, round.refund_reason]
        );
        const transactionId = tx.rows[0].id;
        const entries = [
          { line: 1, account: accounts['SYSTEM-WINGO-BET-ESCROW'], side: 'DEBIT', amount: contractUnits },
          ...(feeUnits > 0 ? [{ line: 2, account: accounts['SYSTEM-WINGO-GAME-REVENUE'], side: 'DEBIT', amount: feeUnits }] : []),
          { line: feeUnits > 0 ? 3 : 2, account: playableId, side: 'CREDIT', amount: stakeUnits }
        ];
        for (const entry of entries) {
          if (entry.amount <= 0) continue;
          await client.query(
            `INSERT INTO finance.ledger_entries
               (transaction_id, line_number, accounting_account_id, entry_side, amount_units)
             VALUES ($1, $2, $3, $4, $5)`,
            [transactionId, entry.line, entry.account, entry.side, entry.amount]
          );
        }
        await client.query(`SELECT finance.post_ledger_transaction($1)`, [transactionId]);
        await client.query(
          `INSERT INTO game.bet_refunds
             (bet_id, refund_reason, explanation, refund_units, ledger_transaction_id)
           VALUES ($1, $2, $3, $4, $5)`,
          [bet.id, round.refund_reason, `Automatic full-stake refund because round ${round.period_id} was suspended by the trusted worker.`, stakeUnits, transactionId]
        );
        await client.query(
          `UPDATE game.bets SET status = 'REFUNDED', settled_at = now()
            WHERE id = $1 AND status = 'ACCEPTED'`, [bet.id]
        );
        await client.query(
          `INSERT INTO game.bet_status_history
             (bet_id, old_status, new_status, changed_by_type, reason)
           VALUES ($1, 'ACCEPTED', 'REFUNDED', 'WORKER', $2)`,
          [bet.id, `Automatic ${round.refund_reason} refund`]
        );
      }
      await client.query(
        `UPDATE game.game_rounds
            SET status = 'CANCELLED',
                cancellation_reason = 'SYSTEM_INTERRUPTION: Round expired during service downtime; all accepted bets refunded'
          WHERE id = $1 AND status = 'SUSPENDED'`,
        [round.id]
      );
      await client.query(
        `INSERT INTO game.game_round_events
           (round_id, event_type, old_status, new_status, actor_type, reason, event_data)
         VALUES ($1, 'ROUND_BETS_REFUNDED', 'SUSPENDED', 'CANCELLED', 'WORKER',
                 'All accepted stakes were returned and the missed round was cancelled', $2::jsonb)`,
        [round.id, JSON.stringify({ refund_reason: round.refund_reason, refunded_bets: bets.rowCount || 0 })]
      );
      refundedRounds += 1;
      console.warn(`[worker] suspended round bets refunded period=${round.period_id} bets=${bets.rowCount || 0}`);
    }
    return refundedRounds;
  });
}


/**
 * Run one idempotent WinGo processing cycle inside the existing web service.
 * Database row locks and SKIP LOCKED protect concurrent page/API requests.
 */
export async function runWingoCycle(pool: Pool, options: { startupRecovery?: boolean } = {}): Promise<{
  created: number;
  committed: number;
  transitions: number;
  generated: number;
  settled: number;
  refunded: number;
  cancelled: number;
}> {
  const key = encryptionKey();
  const created = await createScheduledRounds(pool);
  // On the first successful cycle after process startup, every round whose
  // draw time has already passed expired while this process was unavailable.
  // Cancel those rounds before result generation so wake-up never publishes
  // stale outcomes. Normal live cycles retain the short jitter grace period.
  const cancelled = await cancelMissedRounds(
    pool,
    options.startupRecovery ? 0 : MISSED_ROUND_GRACE_SECONDS
  );
  const committed = await commitSeeds(pool, key);
  const transitions = await advanceRoundStatuses(pool);
  const generated = await generateDueResults(pool, key);
  const settled = await settleDueRounds(pool);
  const refunded = await refundSuspendedRounds(pool);
  if (created || committed || transitions || generated || settled || refunded || cancelled) {
    console.info(`[wingo-engine] cycle created=${created} cancelled=${cancelled} committed=${committed} transitions=${transitions} generated=${generated} settled=${settled} refunded=${refunded}`);
  }
  return { created, cancelled, committed, transitions, generated, settled, refunded };
}
