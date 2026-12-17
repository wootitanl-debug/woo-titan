import { NextRequest, NextResponse } from "next/server";
import { getPool } from "../../../../../lib/auth";
import { getAdminSession } from "../../../../../lib/admin-auth";
export const runtime="nodejs";
export const dynamic="force-dynamic";

export async function GET(req:NextRequest){
  try{
    const admin=await getAdminSession(req);
    if(!admin)return NextResponse.json({error:"Admin session expired."},{status:401});
    const q=(req.nextUrl.searchParams.get("q")||"").trim().slice(0,80);
    const status=(req.nextUrl.searchParams.get("status")||"ALL").toUpperCase();
    const allowed=["ALL","ACTIVE","TEMPORARILY_SUSPENDED","PERMANENTLY_BLOCKED"];
    if(!allowed.includes(status))return NextResponse.json({error:"Invalid status filter."},{status:400});
    const result=await getPool().query(
      `SELECT a.id, a.public_id, a.status, a.created_at,
              COALESCE(NULLIF(pp.display_name,''),'—') AS display_name,
              c.mobile_e164,
              COALESCE(wb.balance_units,0)::text AS balance_units,
              COALESCE(b.bet_count,0)::int AS bet_count,
              b.last_bet_at
       FROM identity.accounts a
       JOIN identity.account_roles ar ON ar.account_id=a.id AND ar.role_code='PLAYER'
       LEFT JOIN identity.player_profiles pp ON pp.account_id=a.id
       LEFT JOIN identity.account_contacts c ON c.account_id=a.id
       LEFT JOIN LATERAL (
         SELECT SUM(s.balance_units)::bigint AS balance_units
         FROM finance.wallets w
         JOIN finance.accounting_accounts aa ON aa.wallet_id=w.id AND aa.account_class='PLAYABLE'
         JOIN finance.wallet_balance_snapshots s ON s.accounting_account_id=aa.id
         WHERE w.owner_account_id=a.id AND w.wallet_type='PLAYER'
       ) wb ON true
       LEFT JOIN LATERAL (
         SELECT COUNT(*)::int AS bet_count, MAX(accepted_at) AS last_bet_at
         FROM game.bets WHERE player_account_id=a.id
       ) b ON true
       WHERE a.account_type='PLAYER'
         AND ($1='ALL' OR a.status=$1)
         AND ($2='' OR a.public_id ILIKE '%'||$2||'%' OR c.mobile_e164 ILIKE '%'||$2||'%' OR COALESCE(pp.display_name,'') ILIKE '%'||$2||'%')
       ORDER BY a.created_at DESC
       LIMIT 100`,
      [status,q]
    );
    return NextResponse.json({players:result.rows},{headers:{"Cache-Control":"no-store"}});
  }catch(e){
    console.error("Admin player list failed:",(e as {code?:string}).code||"database_error");
    return NextResponse.json({error:"Player records are temporarily unavailable."},{status:503});
  }
}
