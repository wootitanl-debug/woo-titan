import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../../lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const token = request.cookies.get("wt_session")?.value;
  if (!token || token.length > 200) {
    return NextResponse.json({ authenticated: false, transactions: [] }, {
      status: 401, headers: { "Cache-Control": "no-store" }
    });
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");
  try {
    const result = await getPool().query(
      `WITH current_player AS (
         SELECT a.id
         FROM identity.user_sessions s
         JOIN identity.accounts a ON a.id = s.account_id
         JOIN identity.account_roles ar
           ON ar.account_id = a.id AND ar.role_code = 'PLAYER'
         WHERE s.session_token_hash = $1
           AND s.revoked_at IS NULL
           AND s.expires_at > now()
           AND a.account_type = 'PLAYER'
           AND a.status = 'ACTIVE'
         LIMIT 1
       ),
       playable_account AS (
         SELECT aa.id, aa.normal_balance_side
         FROM current_player cp
         JOIN finance.wallets w
           ON w.owner_account_id = cp.id
          AND w.wallet_type = 'PLAYER'
          AND w.status = 'ACTIVE'
         JOIN finance.accounting_accounts aa
           ON aa.wallet_id = w.id
          AND aa.account_scope = 'PLAYER'
          AND aa.account_class = 'PLAYABLE'
          AND aa.is_active = true
       )
       SELECT
         lt.posting_number::text AS posting_number,
         lt.transaction_type,
         COALESCE(NULLIF(lt.description, ''), lt.transaction_type) AS description,
         lt.posted_at,
         SUM(
           CASE WHEN le.entry_side = pa.normal_balance_side
                THEN le.amount_units ELSE -le.amount_units END
         )::text AS change_units
       FROM finance.ledger_transactions lt
       JOIN finance.ledger_entries le ON le.transaction_id = lt.id
       JOIN playable_account pa ON pa.id = le.accounting_account_id
       WHERE lt.status = 'POSTED'
         AND lt.posted_at IS NOT NULL
       GROUP BY lt.id, lt.posting_number, lt.transaction_type, lt.description, lt.posted_at
       ORDER BY lt.posting_number DESC
       LIMIT 50`,
      [tokenHash]
    );

    return NextResponse.json(
      { authenticated: true, transactions: result.rows },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error(
      "Woo Titan wallet history lookup failed:",
      (error as { code?: string }).code || "database_error"
    );
    return NextResponse.json(
      { authenticated: false, error: "Transaction history is temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
