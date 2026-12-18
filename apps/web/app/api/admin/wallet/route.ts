import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPool, hasSameOrigin, consumeRateLimit, requestRateKey } from "../../../../lib/auth";
import { getAdminSession } from "../../../../lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  try {
    const admin = await getAdminSession(request);
    if (!admin) {
      return NextResponse.json({ error: "Admin session expired." }, { status: 401, headers: noStore });
    }

    const q = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 80);
    const pool = getPool();
    const [summary, wallets, transactions] = await Promise.all([
      pool.query(
        `SELECT
           COUNT(DISTINCT w.id)::int AS wallet_count,
           COUNT(DISTINCT w.owner_account_id)::int AS player_count,
           COALESCE(SUM(s.balance_units) FILTER (WHERE aa.account_class = 'PLAYABLE'), 0)::text AS playable_units,
           COALESCE(SUM(s.balance_units) FILTER (WHERE aa.account_class = 'WITHDRAWABLE'), 0)::text AS withdrawable_units,
           COALESCE(SUM(s.balance_units) FILTER (WHERE aa.account_class = 'WAGERING_LOCKED'), 0)::text AS wagering_locked_units,
           COALESCE(SUM(s.balance_units) FILTER (WHERE aa.account_class = 'WITHDRAWAL_RESERVED'), 0)::text AS withdrawal_reserved_units
         FROM finance.wallets w
         LEFT JOIN finance.accounting_accounts aa ON aa.wallet_id = w.id AND aa.is_active = true
         LEFT JOIN finance.wallet_balance_snapshots s ON s.accounting_account_id = aa.id
         WHERE w.wallet_type = 'PLAYER'`
      ),
      pool.query(
        `SELECT w.id AS wallet_id, w.status AS wallet_status, w.created_at,
                a.public_id, a.status AS account_status,
                COALESCE(NULLIF(pp.display_name, ''), 'Player') AS display_name,
                c.mobile_e164,
                COALESCE(SUM(s.balance_units) FILTER (WHERE aa.account_class = 'PLAYABLE'), 0)::text AS playable_units,
                COALESCE(SUM(s.balance_units) FILTER (WHERE aa.account_class = 'WITHDRAWABLE'), 0)::text AS withdrawable_units,
                COALESCE(SUM(s.balance_units) FILTER (WHERE aa.account_class = 'WAGERING_LOCKED'), 0)::text AS wagering_locked_units,
                COALESCE(SUM(s.balance_units) FILTER (WHERE aa.account_class = 'WITHDRAWAL_RESERVED'), 0)::text AS withdrawal_reserved_units
         FROM finance.wallets w
         JOIN identity.accounts a ON a.id = w.owner_account_id
         LEFT JOIN identity.player_profiles pp ON pp.account_id = a.id
         LEFT JOIN identity.account_contacts c ON c.account_id = a.id
         LEFT JOIN finance.accounting_accounts aa ON aa.wallet_id = w.id AND aa.is_active = true
         LEFT JOIN finance.wallet_balance_snapshots s ON s.accounting_account_id = aa.id
         WHERE w.wallet_type = 'PLAYER'
           AND ($1 = '' OR a.public_id ILIKE '%' || $1 || '%' OR c.mobile_e164 ILIKE '%' || $1 || '%' OR COALESCE(pp.display_name, '') ILIKE '%' || $1 || '%')
         GROUP BY w.id, w.status, w.created_at, a.public_id, a.status, pp.display_name, c.mobile_e164
         ORDER BY w.created_at DESC
         LIMIT 100`, [q]
      ),
      pool.query(
        `SELECT lt.id, lt.posting_number::text AS posting_number,
                lt.transaction_type, COALESCE(NULLIF(lt.description, ''), lt.transaction_type) AS description,
                lt.reason, lt.reference_type, lt.reference_id, lt.posted_at,
                a.public_id, COALESCE(NULLIF(pp.display_name, ''), 'Player') AS display_name,
                SUM(CASE WHEN le.entry_side = aa.normal_balance_side THEN le.amount_units ELSE -le.amount_units END)::text AS change_units
         FROM finance.ledger_transactions lt
         JOIN finance.ledger_entries le ON le.transaction_id = lt.id
         JOIN finance.accounting_accounts aa ON aa.id = le.accounting_account_id
         JOIN finance.wallets w ON w.id = aa.wallet_id AND w.wallet_type = 'PLAYER'
         JOIN identity.accounts a ON a.id = w.owner_account_id
         LEFT JOIN identity.player_profiles pp ON pp.account_id = a.id
         WHERE lt.status = 'POSTED' AND lt.posted_at IS NOT NULL
         GROUP BY lt.id, lt.posting_number, lt.transaction_type, lt.description, lt.reason,
                  lt.reference_type, lt.reference_id, lt.posted_at, a.public_id, pp.display_name
         ORDER BY lt.posting_number DESC
         LIMIT 100`
      )
    ]);

    return NextResponse.json({
      summary: summary.rows[0],
      wallets: wallets.rows,
      transactions: transactions.rows
    }, { headers: noStore });
  } catch (error) {
    console.error("Admin wallet overview failed:", (error as { code?: string }).code || "database_error");
    return NextResponse.json({ error: "Wallet records are temporarily unavailable." }, { status: 503, headers: noStore });
  }
}

type AdjustmentBody = {
  playerPublicId?: unknown;
  direction?: unknown;
  amountUnits?: unknown;
  reason?: unknown;
  idempotencyKey?: unknown;
};

export async function POST(request: NextRequest) {
  const admin = await getAdminSession(request).catch(() => null);
  if (!admin) {
    return NextResponse.json({ error: "Admin session expired." }, { status: 401, headers: noStore });
  }
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin could not be verified." }, { status: 403, headers: noStore });
  }

  const rate = consumeRateLimit(`admin-wallet-adjust:${admin.accountId}:${requestRateKey(request)}`, 12, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many adjustment attempts. Please wait and try again." }, {
      status: 429, headers: { ...noStore, "Retry-After": String(rate.retryAfterSeconds) }
    });
  }

  let body: AdjustmentBody;
  try {
    body = await request.json() as AdjustmentBody;
  } catch {
    return NextResponse.json({ error: "A valid JSON request is required." }, { status: 400, headers: noStore });
  }

  const playerPublicId = typeof body.playerPublicId === "string" ? body.playerPublicId.trim() : "";
  const direction = body.direction;
  const amountUnits = body.amountUnits;
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";

  if (!/^\d{8}$/.test(playerPublicId)) {
    return NextResponse.json({ error: "Enter a valid 8-digit player ID." }, { status: 400, headers: noStore });
  }
  if (direction !== "CREDIT" && direction !== "DEBIT") {
    return NextResponse.json({ error: "Adjustment direction must be CREDIT or DEBIT." }, { status: 400, headers: noStore });
  }
  if (typeof amountUnits !== "number" || !Number.isSafeInteger(amountUnits) || amountUnits <= 0 || amountUnits > 9_000_000_000_000_000) {
    return NextResponse.json({ error: "Amount must be a positive whole number of BC units." }, { status: 400, headers: noStore });
  }
  if (reason.length < 8 || reason.length > 500) {
    return NextResponse.json({ error: "Enter an adjustment reason between 8 and 500 characters." }, { status: 400, headers: noStore });
  }
  if (!UUID_RE.test(idempotencyKey)) {
    return NextResponse.json({ error: "A valid unique request key is required." }, { status: 400, headers: noStore });
  }

  const fingerprint = createHash("sha256").update(JSON.stringify({ playerPublicId, direction, amountUnits, reason })).digest("hex");
  const operationScope = "ADMIN_WALLET_BC_ADJUSTMENT_V1";
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `INSERT INTO finance.idempotency_records
         (operation_scope, idempotency_key, request_fingerprint, status)
       VALUES ($1, $2, $3, 'IN_PROGRESS')
       ON CONFLICT (operation_scope, idempotency_key) DO NOTHING`,
      [operationScope, idempotencyKey, fingerprint]
    );

    const idemResult = await client.query(
      `SELECT id, request_fingerprint, status, transaction_id
       FROM finance.idempotency_records
       WHERE operation_scope = $1 AND idempotency_key = $2
       FOR UPDATE`,
      [operationScope, idempotencyKey]
    );
    const idem = idemResult.rows[0];
    if (!idem) throw new Error("idempotency_record_unavailable");
    if (idem.request_fingerprint !== fingerprint) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "This request key was already used for a different adjustment." }, { status: 409, headers: noStore });
    }
    if (idem.status === "COMPLETED" && idem.transaction_id) {
      const existing = await client.query(
        `SELECT id, posting_number::text AS posting_number, posted_at
         FROM finance.ledger_transactions WHERE id = $1 AND status = 'POSTED'`,
        [idem.transaction_id]
      );
      await client.query("COMMIT");
      return NextResponse.json({ success: true, replayed: true, transaction: existing.rows[0] }, { headers: noStore });
    }
    if (idem.status !== "IN_PROGRESS") {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "This adjustment request cannot be reused. Start a new request." }, { status: 409, headers: noStore });
    }

    const player = await client.query(
      `SELECT w.id AS wallet_id, w.status AS wallet_status,
              a.id AS player_account_id, a.status AS player_status,
              aa.id AS playable_account_id
       FROM identity.accounts a
       JOIN finance.wallets w ON w.owner_account_id = a.id AND w.wallet_type = 'PLAYER'
       JOIN finance.accounting_accounts aa ON aa.wallet_id = w.id
         AND aa.account_class = 'PLAYABLE' AND aa.account_scope = 'PLAYER' AND aa.is_active = true
       WHERE a.public_id = $1 AND a.account_type = 'PLAYER'
       FOR UPDATE OF a, w, aa`,
      [playerPublicId]
    );
    const target = player.rows[0];
    if (!target) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Player or active playable wallet account was not found." }, { status: 404, headers: noStore });
    }
    if (target.player_status !== "ACTIVE" || target.wallet_status !== "ACTIVE") {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "This player wallet is not active. No adjustment was made." }, { status: 409, headers: noStore });
    }

    const systemCodes = direction === "CREDIT"
      ? ["SYSTEM-ADMIN-BC-ISSUANCE-EXPENSE"]
      : ["SYSTEM-ADMIN-BC-ADJUSTMENT-CONTROL"];
    const systemResult = await client.query(
      `SELECT id, account_code, is_active
       FROM finance.accounting_accounts
       WHERE account_code = $1 AND account_scope = 'SYSTEM'
       FOR UPDATE`,
      [systemCodes[0]]
    );
    const systemAccount = systemResult.rows[0];
    if (!systemAccount?.is_active) throw new Error("required_system_account_unavailable");

    const txResult = await client.query(
      `INSERT INTO finance.ledger_transactions
         (transaction_type, status, description, reference_type, reference_id, initiated_by, reason)
       VALUES ($1, 'DRAFT', $2, 'ADMIN_BC_ADJUSTMENT', $3, $4, $5)
       RETURNING id`,
      [direction === "CREDIT" ? "ADMIN_MANUAL_CREDIT" : "ADMIN_MANUAL_DEBIT",
       direction === "CREDIT" ? "Admin manual BC credit" : "Admin manual BC debit",
       playerPublicId, admin.accountId, reason]
    );
    const transactionId = txResult.rows[0].id as string;

    const entries = direction === "CREDIT"
      ? [
          { accountId: systemAccount.id, side: "DEBIT" },
          { accountId: target.playable_account_id, side: "CREDIT" }
        ]
      : [
          { accountId: target.playable_account_id, side: "DEBIT" },
          { accountId: systemAccount.id, side: "CREDIT" }
        ];

    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      await client.query(
        `INSERT INTO finance.ledger_entries
           (transaction_id, line_number, accounting_account_id, entry_side, amount_units)
         VALUES ($1, $2, $3, $4, $5)`,
        [transactionId, index + 1, entry.accountId, entry.side, amountUnits]
      );
    }

    const posting = await client.query(
      "SELECT finance.post_ledger_transaction($1)::text AS posting_number",
      [transactionId]
    );
    await client.query(
      `UPDATE finance.idempotency_records
       SET status = 'COMPLETED', transaction_id = $1, completed_at = now()
       WHERE id = $2`,
      [transactionId, idem.id]
    );

    await client.query("COMMIT");
    return NextResponse.json({
      success: true,
      replayed: false,
      transaction: { id: transactionId, posting_number: posting.rows[0].posting_number }
    }, { status: 201, headers: noStore });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    const code = (error as { code?: string }).code;
    const message = error instanceof Error ? error.message : "";
    if (message.includes("Posting would make wallet accounting balance negative")) {
      return NextResponse.json({ error: "Insufficient playable BC balance. No debit was posted." }, { status: 409, headers: noStore });
    }
    if (message === "required_system_account_unavailable") {
      return NextResponse.json({ error: "The required system ledger account is unavailable. No adjustment was posted." }, { status: 503, headers: noStore });
    }
    console.error("Admin BC adjustment failed:", code || message || "database_error");
    return NextResponse.json({ error: "The adjustment could not be posted. No wallet balance was changed." }, { status: 503, headers: noStore });
  } finally {
    client.release();
  }
}
