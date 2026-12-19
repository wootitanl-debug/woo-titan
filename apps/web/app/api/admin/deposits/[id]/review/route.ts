import { NextRequest, NextResponse } from "next/server";
import { getPool, hasSameOrigin, consumeRateLimit, requestRateKey } from "../../../../../../lib/auth";
import { getAdminSession } from "../../../../../../lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const admin = await getAdminSession(request).catch(() => null);
  if (!admin) return NextResponse.json({ error: "Admin session expired." }, { status: 401, headers: noStore });
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Request origin could not be verified." }, { status: 403, headers: noStore });
  const rate = consumeRateLimit(`admin-deposit-review:${admin.accountId}:${requestRateKey(request)}`, 10, 60_000);
  if (!rate.allowed) return NextResponse.json({ error: "Too many review attempts. Please wait and try again." }, { status: 429, headers: { ...noStore, "Retry-After": String(rate.retryAfterSeconds) } });

  const { id } = await context.params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid deposit request." }, { status: 400, headers: noStore });
  let body: { action?: unknown; reason?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "A valid JSON request is required." }, { status: 400, headers: noStore }); }
  const action = body.action;
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (action !== "APPROVE" && action !== "REJECT") return NextResponse.json({ error: "Choose approve or reject." }, { status: 400, headers: noStore });
  if (action === "REJECT" && (reason.length < 3 || reason.length > 500)) return NextResponse.json({ error: "Enter a rejection reason between 3 and 500 characters." }, { status: 400, headers: noStore });
  if (action === "APPROVE" && reason.length > 500) return NextResponse.json({ error: "Review note cannot exceed 500 characters." }, { status: 400, headers: noStore });

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query(
      `SELECT d.id, d.player_account_id, d.wallet_id, d.amount_inr, d.status,
              w.status AS wallet_status, a.status AS player_status,
              pa.id AS playable_account_id
         FROM finance.deposit_requests d
         JOIN finance.wallets w ON w.id = d.wallet_id AND w.owner_account_id = d.player_account_id AND w.wallet_type = 'PLAYER'
         JOIN identity.accounts a ON a.id = d.player_account_id AND a.account_type = 'PLAYER'
         LEFT JOIN finance.accounting_accounts pa ON pa.wallet_id = w.id AND pa.account_class = 'PLAYABLE' AND pa.account_scope = 'PLAYER' AND pa.is_active = true
        WHERE d.id = $1
        FOR UPDATE OF d, w, a`, [id]
    );
    const deposit = locked.rows[0];
    if (!deposit) { await client.query("ROLLBACK"); return NextResponse.json({ error: "Deposit request was not found." }, { status: 404, headers: noStore }); }
    if (deposit.status !== "PENDING") { await client.query("ROLLBACK"); return NextResponse.json({ error: `This request has already been ${String(deposit.status).toLowerCase()}. No changes were made.` }, { status: 409, headers: noStore }); }

    let transactionId: string | null = null;
    let postingNumber: string | null = null;
    if (action === "APPROVE") {
      if (deposit.player_status !== "ACTIVE" || deposit.wallet_status !== "ACTIVE" || !deposit.playable_account_id) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "Player wallet or playable ledger account is not active. No BC was credited." }, { status: 409, headers: noStore });
      }
      const system = await client.query(
        `SELECT id FROM finance.accounting_accounts
          WHERE account_code = 'SYSTEM-ADMIN-BC-ISSUANCE-EXPENSE' AND account_scope = 'SYSTEM' AND is_active = true
          FOR UPDATE`
      );
      if (!system.rows[0]) throw new Error("deposit_issuance_account_unavailable");
      const tx = await client.query(
        `INSERT INTO finance.ledger_transactions
          (transaction_type, status, description, reference_type, reference_id, initiated_by, reason)
         VALUES ('DEPOSIT_CREDIT', 'DRAFT', 'Approved player deposit', 'DEPOSIT_REQUEST', $1, $2, $3)
         RETURNING id`, [id, admin.accountId, reason || `Deposit approved: ₹${deposit.amount_inr} = ${deposit.amount_inr} BC`]
      );
      transactionId = tx.rows[0].id;
      await client.query(
        `INSERT INTO finance.ledger_entries (transaction_id, line_number, accounting_account_id, entry_side, amount_units)
         VALUES ($1, 1, $2, 'DEBIT', $4), ($1, 2, $3, 'CREDIT', $4)`,
        [transactionId, system.rows[0].id, deposit.playable_account_id, Number(deposit.amount_inr)]
      );
      const posting = await client.query("SELECT finance.post_ledger_transaction($1)::text AS posting_number", [transactionId]);
      postingNumber = posting.rows[0].posting_number;
    }

    await client.query(
      `UPDATE finance.deposit_requests
          SET status = $2, reviewed_by = $3, reviewed_at = now(), review_reason = $4, ledger_transaction_id = $5
        WHERE id = $1 AND status = 'PENDING'`,
      [id, action === "APPROVE" ? "APPROVED" : "REJECTED", admin.accountId, reason || null, transactionId]
    );
    await client.query("COMMIT");
    return NextResponse.json({ success: true, action, bcCredited: action === "APPROVE" ? Number(deposit.amount_inr) : 0, transaction: transactionId ? { id: transactionId, posting_number: postingNumber } : null }, { status: 200, headers: noStore });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    const message = error instanceof Error ? error.message : "";
    if (message === "deposit_issuance_account_unavailable") return NextResponse.json({ error: "The BC issuance ledger account is unavailable. No BC was credited." }, { status: 503, headers: noStore });
    console.error("Admin deposit review failed:", (error as { code?: string }).code || message || "database_error");
    return NextResponse.json({ error: "The review could not be completed. No wallet balance was changed." }, { status: 503, headers: noStore });
  } finally { client.release(); }
}
