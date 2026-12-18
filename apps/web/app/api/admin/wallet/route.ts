import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../lib/auth";
import { getAdminSession } from "../../../../lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const admin = await getAdminSession(request);
    if (!admin) {
      return NextResponse.json({ error: "Admin session expired." }, { status: 401, headers: { "Cache-Control": "no-store" } });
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
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Admin wallet overview failed:", (error as { code?: string }).code || "database_error");
    return NextResponse.json({ error: "Wallet records are temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
