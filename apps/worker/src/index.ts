import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual
} from "node:crypto";
import { Pool, type PoolClient } from "pg";

const POLL_INTERVAL_MS = Number(process.env.WINGO_WORKER_POLL_INTERVAL_MS || 1000);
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

async function main(): Promise<void> {
  const databaseUrl = requiredEnv("DATABASE_URL");
  const key = encryptionKey();
  if (!Number.isInteger(POLL_INTERVAL_MS) || POLL_INTERVAL_MS < 250 || POLL_INTERVAL_MS > 30_000) {
    throw new Error("WINGO_WORKER_POLL_INTERVAL_MS must be between 250 and 30000.");
  }
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ...(process.env.NODE_ENV === "production" ? { ssl: { rejectUnauthorized: false } } : {})
  });
  let stopping = false;
  process.on("SIGINT", () => { stopping = true; });
  process.on("SIGTERM", () => { stopping = true; });
  console.info("[worker] Woo Titan WinGo trusted result worker started.");
  try {
    while (!stopping) {
      try {
        const committed = await commitSeeds(pool, key);
        const transitions = await advanceRoundStatuses(pool);
        const generated = await generateDueResults(pool, key);
        if (committed || transitions || generated) {
          console.info(`[worker] cycle committed=${committed} transitions=${transitions} generated=${generated}`);
        }
      } catch (error) {
        console.error("[worker] cycle failed:", error instanceof Error ? error.message : "unknown error");
      }
      await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
    }
  } finally {
    await pool.end();
    console.info("[worker] stopped cleanly.");
  }
}

main().catch(error => {
  console.error("[worker] fatal startup error:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
