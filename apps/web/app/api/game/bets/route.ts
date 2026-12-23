import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { consumeRateLimit, getPool, hasSameOrigin, requestRateKey } from "../../../../lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type SelectionInput = { type?: unknown; code?: unknown; stakeUnits?: unknown };
type BetBody = { roundId?: unknown; idempotencyKey?: unknown; selections?: unknown };

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: noStore });
}

function normalizeSelection(input: SelectionInput) {
  if (!input || typeof input !== "object") return null;
  const type = typeof input.type === "string" ? input.type.toUpperCase() : "";
  const code = typeof input.code === "string" ? input.code.toUpperCase() : "";
  const stakeUnits = input.stakeUnits;
  if (!Number.isSafeInteger(stakeUnits) || Number(stakeUnits) <= 0) return null;
  if (type === "NUMBER" && /^[0-9]$/.test(code)) return { type, code, stakeUnits: Number(stakeUnits) };
  if (type === "COLOR" && ["GREEN", "RED", "VIOLET"].includes(code)) return { type, code, stakeUnits: Number(stakeUnits) };
  if (type === "SIZE" && ["BIG", "SMALL"].includes(code)) return { type, code, stakeUnits: Number(stakeUnits) };
  return null;
}

export async function GET(request: NextRequest) {
  const token = request.cookies.get("wt_session")?.value;
  if (!token || token.length > 200) return fail("Player session required.", 401);
  const tokenHash = createHash("sha256").update(token).digest("hex");
  try {
    const result = await getPool().query(
      `SELECT b.id, b.status, b.total_stake_units::text, b.total_fee_units::text,
              b.total_contract_units::text, b.accepted_at, b.settled_at,
              r.period_id, gm.mode_code, gr.result_number,
              COALESCE(jsonb_agg(jsonb_build_object(
                'type', bs.selection_type, 'code', bs.selection_code,
                'stake_units', bs.stake_units, 'outcome', st.outcome,
                'payout_units', st.payout_units
              ) ORDER BY bs.created_at) FILTER (WHERE bs.id IS NOT NULL), '[]'::jsonb) AS selections
         FROM identity.user_sessions s
         JOIN identity.accounts a ON a.id = s.account_id
         JOIN identity.account_roles ar ON ar.account_id = a.id AND ar.role_code = 'PLAYER'
         JOIN game.bets b ON b.player_account_id = a.id
         JOIN game.game_rounds r ON r.id = b.round_id
         JOIN game.game_modes gm ON gm.id = r.game_mode_id
         LEFT JOIN game.game_round_results gr ON gr.round_id = r.id
         LEFT JOIN game.bet_selections bs ON bs.bet_id = b.id
         LEFT JOIN game.bet_settlements st ON st.bet_selection_id = bs.id
        WHERE s.session_token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
          AND a.account_type = 'PLAYER' AND a.status = 'ACTIVE'
        GROUP BY b.id, r.period_id, gm.mode_code, gr.result_number
        ORDER BY b.accepted_at DESC LIMIT 50`, [tokenHash]
    );
    return NextResponse.json({ authenticated: true, bets: result.rows }, { headers: noStore });
  } catch (error) {
    console.error("Player bet history lookup failed:", (error as { code?: string }).code || "database_error");
    return fail("Bet history is temporarily unavailable.", 503);
  }
}

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) return fail("Request origin could not be verified.", 403);
  const token = request.cookies.get("wt_session")?.value;
  if (!token || token.length > 200) return fail("Please sign in before placing a bet.", 401);
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const rate = consumeRateLimit(`wingo-bet:${requestRateKey(request)}:${tokenHash.slice(0, 12)}`, 20, 60_000);
  if (!rate.allowed) return NextResponse.json({ error: "Too many bet attempts. Please wait and try again." }, {
    status: 429, headers: { ...noStore, "Retry-After": String(rate.retryAfterSeconds) }
  });

  const body = await request.json().catch(() => null) as BetBody | null;
  if (!body || typeof body.roundId !== "string" || !UUID_RE.test(body.roundId) ||
      typeof body.idempotencyKey !== "string" || body.idempotencyKey.length < 16 || body.idempotencyKey.length > 100 ||
      !Array.isArray(body.selections) || body.selections.length < 1 || body.selections.length > 20) {
    return fail("A valid round, idempotency key, and 1–20 selections are required.", 400);
  }
  const selections = body.selections.map((item) => normalizeSelection(item as SelectionInput));
  if (selections.some(item => item === null)) return fail("One or more selections or stake amounts are invalid.", 400);
  const normalized = selections as Array<{ type: string; code: string; stakeUnits: number }>;
  const unique = new Set(normalized.map(item => `${item.type}:${item.code}`));
  if (unique.size !== normalized.length) return fail("Each selection can appear only once in a bet.", 400);
  const totalStake = normalized.reduce((sum, item) => sum + item.stakeUnits, 0);
  if (!Number.isSafeInteger(totalStake) || totalStake <= 0) return fail("Total stake is invalid.", 400);

  const fingerprint = createHash("sha256").update(JSON.stringify({ roundId: body.roundId, selections: normalized })).digest("hex");
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const playerResult = await client.query(
      `SELECT a.id, a.status
         FROM identity.user_sessions s
         JOIN identity.accounts a ON a.id = s.account_id
         JOIN identity.account_roles ar ON ar.account_id = a.id AND ar.role_code = 'PLAYER'
        WHERE s.session_token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
          AND a.account_type = 'PLAYER'
        LIMIT 1 FOR UPDATE OF a`, [tokenHash]
    );
    const player = playerResult.rows[0];
    if (!player || player.status !== "ACTIVE") {
      await client.query("ROLLBACK");
      return fail("Your player session is invalid or inactive. Please sign in again.", 401);
    }

    const idemInsert = await client.query(
      `INSERT INTO game.bet_idempotency (player_account_id, idempotency_key, request_fingerprint, status)
       VALUES ($1, $2, $3, 'IN_PROGRESS') ON CONFLICT (player_account_id, idempotency_key) DO NOTHING
       RETURNING id`, [player.id, body.idempotencyKey, fingerprint]
    );
    if (!idemInsert.rowCount) {
      const previous = await client.query(
        `SELECT request_fingerprint, status, bet_id FROM game.bet_idempotency
          WHERE player_account_id = $1 AND idempotency_key = $2 FOR UPDATE`, [player.id, body.idempotencyKey]
      );
      const record = previous.rows[0];
      if (!record || record.request_fingerprint !== fingerprint) {
        await client.query("ROLLBACK");
        return fail("This request key was already used for a different bet.", 409);
      }
      if (record.status === "ACCEPTED" && record.bet_id) {
        const priorBet = await client.query(`SELECT id, status, total_stake_units::text FROM game.bets WHERE id = $1`, [record.bet_id]);
        await client.query("COMMIT");
        return NextResponse.json({ success: true, duplicate: true, bet: priorBet.rows[0] }, { headers: noStore });
      }
      await client.query("ROLLBACK");
      return fail("This bet request is already being processed. Please refresh your game.", 409);
    }

    const roundResult = await client.query(
      `SELECT r.id, r.status, r.betting_closes_at, (r.betting_closes_at > now()) AS time_open,
              gm.id AS game_mode_id, gm.mode_code, gm.is_enabled AS mode_enabled
         FROM game.game_rounds r JOIN game.game_modes gm ON gm.id = r.game_mode_id
        WHERE r.id = $1 FOR UPDATE OF r`, [body.roundId]
    );
    const round = roundResult.rows[0];
    if (!round) throw new Error("round_not_found");
    if (round.status !== "BETTING_OPEN" || !round.mode_enabled || !round.time_open) {
      throw new Error("round_not_open");
    }
    const walletResult = await client.query(
      `SELECT w.id AS wallet_id, w.status AS wallet_status, aa.id AS playable_account_id,
              COALESCE(wbs.balance_units, 0)::text AS balance_units
         FROM finance.wallets w
         JOIN finance.accounting_accounts aa ON aa.wallet_id = w.id
           AND aa.account_scope = 'PLAYER' AND aa.account_class = 'PLAYABLE' AND aa.is_active = true
         LEFT JOIN finance.wallet_balance_snapshots wbs ON wbs.accounting_account_id = aa.id
        WHERE w.owner_account_id = $1 AND w.wallet_type = 'PLAYER'
        FOR UPDATE OF w`, [player.id]
    );
    const wallet = walletResult.rows[0];
    if (!wallet || wallet.wallet_status !== "ACTIVE") throw new Error("player_wallet_unavailable");

    const walletFreeze = await client.query(
      `SELECT EXISTS (SELECT 1 FROM finance.wallet_freezes
        WHERE wallet_id = $1 AND released_at IS NULL AND freeze_scope IN ('ALL','BETTING')) AS frozen`,
      [wallet.wallet_id]
    );
    if (walletFreeze.rows[0]?.frozen) throw new Error("wallet_betting_frozen");
    const gameSwitch = await client.query(
      `SELECT setting_value #>> '{}' AS value FROM game.game_settings WHERE setting_key = 'rounds_enabled'`
    );
    if (gameSwitch.rows[0] && gameSwitch.rows[0].value === "false") throw new Error("betting_paused");
    const maintenance = await client.query(
      `SELECT EXISTS (SELECT 1 FROM system.maintenance_events
        WHERE status = 'ACTIVE' AND block_new_bets = true
          AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now())) AS blocked`
    );
    if (maintenance.rows[0]?.blocked) throw new Error("betting_paused");

    const limitsResult = await client.query(
      `SELECT minimum_bet_units, maximum_selection_stake_units, maximum_player_round_stake_units
         FROM game.game_betting_limits
        WHERE (game_mode_id = $1 OR game_mode_id IS NULL)
          AND effective_from <= now() AND (effective_until IS NULL OR effective_until > now())
        ORDER BY (game_mode_id IS NOT NULL) DESC, effective_from DESC LIMIT 1`, [round.game_mode_id]
    );
    const settingsResult = await client.query(
      `SELECT setting_key, setting_value #>> '{}' AS value
         FROM game.game_settings
        WHERE setting_key IN ('minimum_bet_units','maximum_selection_stake_units','maximum_player_round_stake_units','service_fee_percent')`
    );
    const settings = Object.fromEntries(settingsResult.rows.map(row => [row.setting_key, row.value]));
    const limits = limitsResult.rows[0] || {
      minimum_bet_units: settings.minimum_bet_units || "1",
      maximum_selection_stake_units: settings.maximum_selection_stake_units || "10000",
      maximum_player_round_stake_units: settings.maximum_player_round_stake_units || "20000"
    };
    const minStake = Number(limits.minimum_bet_units);
    const maxSelection = Number(limits.maximum_selection_stake_units);
    const maxRound = Number(limits.maximum_player_round_stake_units);
    if (normalized.some(item => item.stakeUnits < minStake || item.stakeUnits > maxSelection) || totalStake > maxRound) {
      throw new Error("bet_limits_exceeded");
    }
    const existingTotal = await client.query(
      `SELECT COALESCE(sum(total_stake_units), 0)::text AS total
         FROM game.bets WHERE player_account_id = $1 AND round_id = $2 AND status = 'ACCEPTED'`, [player.id, round.id]
    );
    if (Number(existingTotal.rows[0].total) + totalStake > maxRound) throw new Error("player_round_limit_exceeded");

    const feeResult = await client.query(
      `SELECT fee_percent::text FROM game.game_service_fees
        WHERE (game_mode_id = $1 OR game_mode_id IS NULL)
          AND effective_from <= now() AND (effective_until IS NULL OR effective_until > now())
        ORDER BY (game_mode_id IS NOT NULL) DESC, effective_from DESC LIMIT 1`, [round.game_mode_id]
    );
    const feePercent = Number(feeResult.rows[0]?.fee_percent ?? settings.service_fee_percent ?? 0);
    if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent >= 100) throw new Error("invalid_fee_configuration");

    const betId = randomUUID();
    let totalFee = 0;
    let totalContract = 0;
    const prepared: Array<{ input: typeof normalized[number]; fee: number; contract: number; rules: Array<{ result: number; multiplier: string; ruleId: string }> }> = [];
    for (const input of normalized) {
      const fee = Math.round(input.stakeUnits * feePercent / 100);
      const contract = input.stakeUnits - fee;
      if (contract <= 0) throw new Error("fee_exceeds_selection");
      const rules = await client.query(
        `SELECT winning_result_number, payout_multiplier::text, id
           FROM game.game_payout_rules
          WHERE selection_type = $1 AND selection_code = $2 AND is_enabled = true
            AND effective_from <= now() AND (effective_until IS NULL OR effective_until > now())
          ORDER BY winning_result_number FOR SHARE`, [input.type, input.code]
      );
      if (!rules.rowCount) throw new Error(`payout_rule_missing:${input.type}:${input.code}`);
      prepared.push({ input, fee, contract, rules: rules.rows.map(row => ({
        result: Number(row.winning_result_number), multiplier: String(row.payout_multiplier), ruleId: String(row.id)
      })) });
      totalFee += fee;
      totalContract += contract;
    }
    const totalBalance = Number(wallet.balance_units);
    if (!Number.isSafeInteger(totalBalance) || totalBalance < totalStake) throw new Error("insufficient_balance");

    await client.query(
      `INSERT INTO game.bets
         (id, player_account_id, round_id, total_stake_units, total_fee_units, total_contract_units, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'ACCEPTED')`,
      [betId, player.id, round.id, totalStake, totalFee, totalContract]
    );
    const selectionIds: string[] = [];
    for (const item of prepared) {
      const inserted = await client.query(
        `INSERT INTO game.bet_selections
           (bet_id, selection_type, selection_code, stake_units, service_fee_units, contract_units)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [betId, item.input.type, item.input.code, item.input.stakeUnits, item.fee, item.contract]
      );
      const selectionId = inserted.rows[0].id as string;
      selectionIds.push(selectionId);
      for (const rule of item.rules) {
        await client.query(
          `INSERT INTO game.bet_selection_payout_snapshots
             (bet_selection_id, result_number, payout_multiplier, source_rule_id)
           VALUES ($1, $2, $3, $4)`, [selectionId, rule.result, rule.multiplier, rule.ruleId]
        );
      }
    }

    const systemAccounts = await client.query(
      `SELECT account_code, id FROM finance.accounting_accounts
        WHERE account_scope = 'SYSTEM' AND is_active = true
          AND account_code IN ('SYSTEM-WINGO-BET-ESCROW','SYSTEM-WINGO-GAME-REVENUE')`
    );
    const systemIds = Object.fromEntries(systemAccounts.rows.map(row => [row.account_code, row.id])) as Record<string, string>;
    if (!systemIds["SYSTEM-WINGO-BET-ESCROW"] || !systemIds["SYSTEM-WINGO-GAME-REVENUE"]) {
      throw new Error("wingo_ledger_accounts_missing");
    }
    const tx = await client.query(
      `INSERT INTO finance.ledger_transactions
         (transaction_type, status, description, reference_type, reference_id, reason)
       VALUES ('BET_STAKE', 'DRAFT', 'WinGo bet stake', 'BET', $1, $2) RETURNING id`,
      [betId, `WinGo ${round.mode_code}; round bet accepted`]
    );
    const txId = tx.rows[0].id as string;
    await client.query(
      `INSERT INTO finance.ledger_entries
         (transaction_id, line_number, accounting_account_id, entry_side, amount_units)
       VALUES ($1, 1, $2, 'DEBIT', $4), ($1, 2, $3, 'CREDIT', $5)`,
      [txId, wallet.playable_account_id, systemIds["SYSTEM-WINGO-BET-ESCROW"], totalContract, totalContract]
    );
    if (totalFee > 0) {
      await client.query(
        `INSERT INTO finance.ledger_entries
           (transaction_id, line_number, accounting_account_id, entry_side, amount_units)
         VALUES ($1, 3, $2, 'CREDIT', $3)`, [txId, systemIds["SYSTEM-WINGO-GAME-REVENUE"], totalFee]
      );
      // The player debit includes the fee, so escrow plus fee revenue equals total stake.
      await client.query(
        `UPDATE finance.ledger_entries SET amount_units = $2 WHERE transaction_id = $1 AND line_number = 1`,
        [txId, totalStake]
      );
    }
    const posting = await client.query(`SELECT finance.post_ledger_transaction($1)::text AS posting_number`, [txId]);
    await client.query(`UPDATE game.bets SET stake_ledger_transaction_id = $2 WHERE id = $1`, [betId, txId]);
    await client.query(
      `INSERT INTO game.bet_status_history (bet_id, old_status, new_status, changed_by_type, reason)
       VALUES ($1, NULL, 'ACCEPTED', 'SYSTEM', 'Player bet accepted and stake posted to ledger')`, [betId]
    );
    await client.query(
      `UPDATE game.bet_idempotency SET bet_id = $3, status = 'ACCEPTED', completed_at = now()
        WHERE player_account_id = $1 AND idempotency_key = $2`, [player.id, body.idempotencyKey, betId]
    );
    await client.query("COMMIT");
    return NextResponse.json({ success: true, bet: { id: betId, status: "ACCEPTED", totalStakeUnits: totalStake,
      totalFeeUnits: totalFee, totalContractUnits: totalContract, postingNumber: posting.rows[0].posting_number,
      selections: selectionIds.length } }, { status: 201, headers: noStore });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    const message = error instanceof Error ? error.message : "";
    const known: Record<string, { text: string; status: number }> = {
      player_wallet_unavailable: { text: "Your playable wallet is unavailable. Please contact support.", status: 409 },
      wallet_betting_frozen: { text: "Betting is disabled for this wallet. Please contact support.", status: 403 },
      round_not_found: { text: "The selected round was not found.", status: 404 },
      round_not_open: { text: "Betting for this round is closed. Choose the next open round.", status: 409 },
      betting_paused: { text: "Betting is temporarily paused.", status: 503 },
      bet_limits_exceeded: { text: "One or more stakes exceed the current betting limits.", status: 400 },
      player_round_limit_exceeded: { text: "Your total stake for this round would exceed the allowed limit.", status: 400 },
      insufficient_balance: { text: "Your playable balance is not enough for this bet.", status: 409 },
      invalid_fee_configuration: { text: "Betting configuration is unavailable. No BC was deducted.", status: 503 },
      fee_exceeds_selection: { text: "The configured fee leaves no valid contract amount.", status: 503 },
      wingo_ledger_accounts_missing: { text: "WinGo accounting is not configured. Apply the settlement migration first.", status: 503 }
    };
    if (known[message]) return fail(known[message].text, known[message].status);
    if (message.startsWith("payout_rule_missing:")) return fail("The payout rule for this selection is not configured.", 503);
    if ((error as { code?: string }).code === "23505") return fail("This bet could not be accepted because a duplicate record was detected.", 409);
    console.error("WinGo bet acceptance failed:", (error as { code?: string }).code || message || "database_error");
    return fail("Your bet could not be accepted. No wallet balance was changed.", 503);
  } finally {
    client.release();
  }
}
