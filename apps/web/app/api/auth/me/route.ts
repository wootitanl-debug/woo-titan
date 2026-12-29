import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const token = request.cookies.get("wt_session")?.value;
  if (!token || token.length > 200) {
    return NextResponse.json({ authenticated: false }, { headers: { "Cache-Control": "no-store" } });
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");
  try {
    const result = await getPool().query(
      `SELECT a.id, a.public_id, a.status, a.created_at, c.mobile_e164,
              COALESCE(wbs.balance_units, 0)::text AS balance_units,
              s.id AS session_id
       FROM identity.user_sessions s
       JOIN identity.accounts a ON a.id = s.account_id
       JOIN identity.account_contacts c ON c.account_id = a.id
       JOIN identity.account_roles ar ON ar.account_id = a.id AND ar.role_code = 'PLAYER'
       LEFT JOIN finance.wallets w
         ON w.owner_account_id = a.id AND w.wallet_type = 'PLAYER'
       LEFT JOIN finance.accounting_accounts aa
         ON aa.wallet_id = w.id AND aa.account_class = 'PLAYABLE'
       LEFT JOIN finance.wallet_balance_snapshots wbs
         ON wbs.accounting_account_id = aa.id
       WHERE s.session_token_hash = $1
         AND s.revoked_at IS NULL
         AND s.expires_at > now()
         AND s.last_seen_at > now() - interval '30 minutes'
         AND s.created_at > now() - interval '7 days'
         AND a.account_type = 'PLAYER'
       LIMIT 1`,
      [tokenHash]
    );

    const player = result.rows[0];
    if (!player || player.status !== "ACTIVE") {
      return NextResponse.json(
        { authenticated: false },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    await getPool().query(
      `UPDATE identity.user_sessions SET last_seen_at = now(),
         expires_at = LEAST(created_at + interval '7 days', now() + interval '30 minutes') WHERE id = $1`,
      [player.session_id]
    );

    return NextResponse.json(
      {
        authenticated: true,
        player: {
          id: player.public_id,
          phoneNumber: player.mobile_e164,
          createdAt: player.created_at,
          balanceBC: Number(player.balance_units || 0)
        }
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Woo Titan session lookup failed:", (error as { code?: string }).code || "database_error");
    return NextResponse.json(
      { authenticated: false, error: "Account details are temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
