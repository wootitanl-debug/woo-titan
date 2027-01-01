import { NextRequest, NextResponse } from "next/server";
import {
  consumeRateLimit,
  getPool,
  hasSameOrigin,
  requestRateKey
} from "../../../../../lib/auth";
import { getAdminSession } from "../../../../../lib/admin-auth";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{id:string}>};

export async function GET(req:NextRequest,ctx:Context){
 try{
  const admin=await getAdminSession(req);if(!admin)return NextResponse.json({error:"Admin session expired."},{status:401});
  const {id}=await ctx.params;
  const pool=getPool();
  const p=await pool.query(
   `SELECT a.id,a.public_id,a.status,a.created_at,a.updated_at,
           pp.display_name,pp.referral_code,c.mobile_e164,c.verified_at,
           COALESCE(wb.balance_units,0)::text AS balance_units
    FROM identity.accounts a
    JOIN identity.account_roles ar ON ar.account_id=a.id AND ar.role_code='PLAYER'
    LEFT JOIN identity.player_profiles pp ON pp.account_id=a.id
    LEFT JOIN identity.account_contacts c ON c.account_id=a.id
    LEFT JOIN LATERAL (
      SELECT SUM(s.balance_units)::bigint AS balance_units
      FROM finance.wallets w JOIN finance.accounting_accounts aa ON aa.wallet_id=w.id AND aa.account_class='PLAYABLE'
      JOIN finance.wallet_balance_snapshots s ON s.accounting_account_id=aa.id
      WHERE w.owner_account_id=a.id AND w.wallet_type='PLAYER'
    ) wb ON true
    WHERE a.public_id=$1 AND a.account_type='PLAYER' LIMIT 1`,[id]);
  if(!p.rowCount)return NextResponse.json({error:"Player not found."},{status:404});
  const accountId=p.rows[0].id;
  const [bets,transactions,logins,notes,statusHistory]=await Promise.all([
   pool.query(`SELECT b.id,b.total_stake_units::text,b.status,b.accepted_at,b.settled_at,r.period_id,gm.display_name AS game_mode
     FROM game.bets b JOIN game.game_rounds r ON r.id=b.round_id JOIN game.game_modes gm ON gm.id=r.game_mode_id
     WHERE b.player_account_id=$1 ORDER BY b.accepted_at DESC LIMIT 20`,[accountId]),
   pool.query(`SELECT lt.id,lt.posting_number::text,lt.transaction_type,lt.description,lt.posted_at,
     SUM(CASE WHEN le.entry_side=aa.normal_balance_side THEN le.amount_units ELSE -le.amount_units END)::text AS change_units
     FROM finance.wallets w JOIN finance.accounting_accounts aa ON aa.wallet_id=w.id AND aa.account_class='PLAYABLE'
     JOIN finance.ledger_entries le ON le.accounting_account_id=aa.id
     JOIN finance.ledger_transactions lt ON lt.id=le.transaction_id
     WHERE w.owner_account_id=$1 AND w.wallet_type='PLAYER' AND lt.status='POSTED'
     GROUP BY lt.id ORDER BY lt.posting_number DESC LIMIT 20`,[accountId]),
   pool.query(`SELECT occurred_at,success,failure_reason_code,source_ip FROM identity.login_history WHERE account_id=$1 ORDER BY occurred_at DESC LIMIT 20`,[accountId]),
   pool.query(`SELECT id,note_text,created_at,created_by FROM operations.admin_player_notes WHERE player_account_id=$1 ORDER BY created_at DESC LIMIT 50`,[accountId]),
   pool.query(`SELECT old_status,new_status,reason,changed_at,changed_by FROM identity.account_status_history WHERE account_id=$1 ORDER BY changed_at DESC LIMIT 20`,[accountId])
  ]);
  return NextResponse.json({player:p.rows[0],bets:bets.rows,transactions:transactions.rows,logins:logins.rows,notes:notes.rows,statusHistory:statusHistory.rows},{headers:{"Cache-Control":"no-store"}});
 }catch(e){
  console.error("Admin player detail failed:",(e as {code?:string}).code||"database_error");
  return NextResponse.json({error:"Player details are temporarily unavailable."},{status:503});
 }
}

export async function PATCH(req:NextRequest,ctx:Context){
 const admin=await getAdminSession(req);if(!admin)return NextResponse.json({error:"Admin session expired."},{status:401});
 if(!hasSameOrigin(req))return NextResponse.json({error:"Request could not be verified."},{status:403});
 const rate=consumeRateLimit(`admin-player:${admin.accountId}:${requestRateKey(req)}`,20,60_000);
 if(!rate.allowed)return NextResponse.json({error:"Too many player-management requests. Please wait and try again."},{status:429,headers:{"Retry-After":String(rate.retryAfterSeconds)}});
 const contentLength=Number(req.headers.get("content-length")||0);
 if(contentLength>12_000)return NextResponse.json({error:"Request is too large."},{status:413});
 const {id}=await ctx.params;
 let raw:unknown;
 try{raw=await req.json()}catch{return NextResponse.json({error:"Invalid request."},{status:400});}
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return NextResponse.json({error:"Invalid request."},{status:400});
 const input=raw as Record<string,unknown>;
 if((input.action!==undefined&&typeof input.action!=="string")||(input.reason!==undefined&&typeof input.reason!=="string")||(input.note!==undefined&&typeof input.note!=="string"))return NextResponse.json({error:"Invalid request."},{status:400});
 if(JSON.stringify(raw).length>12_000)return NextResponse.json({error:"Request is too large."},{status:413});
 const body=input as {action?:string;reason?:string;note?:string};
 const pool=getPool();
 const client=await pool.connect();
 try{
  await client.query("BEGIN");
  const found=await client.query(
   `SELECT a.id,a.status FROM identity.accounts a
    JOIN identity.account_roles ar ON ar.account_id=a.id AND ar.role_code='PLAYER'
    WHERE a.public_id=$1 AND a.account_type='PLAYER' FOR UPDATE OF a`,[id]);
  if(!found.rowCount){await client.query("ROLLBACK");return NextResponse.json({error:"Player not found."},{status:404});}
  const accountId=found.rows[0].id;
  if(body.action==="ADD_NOTE"){
   const note=(body.note||"").trim();
   if(!note||note.length>2000){await client.query("ROLLBACK");return NextResponse.json({error:"Enter a note of up to 2,000 characters."},{status:400});}
   await client.query(`INSERT INTO operations.admin_player_notes(player_account_id,note_text,created_by) VALUES($1,$2,$3)`,[accountId,note,admin.accountId]);
   await client.query(`INSERT INTO security.audit_logs(actor_account_id,actor_type,action_key,target_type,target_id,reason,after_state)
    VALUES($1,$2,'PLAYER_NOTE_ADDED','PLAYER',$3,'Internal Admin note',jsonb_build_object('note_length',length($4::text)))`,
    [admin.accountId,admin.roleCode,accountId,note]);
   await client.query("COMMIT");return NextResponse.json({success:true});
  }
  const reason=(body.reason||"").trim();
  if(reason.length<5||reason.length>500){await client.query("ROLLBACK");return NextResponse.json({error:"A reason of 5–500 characters is required."},{status:400});}
  const map:Record<string,string>={SUSPEND:"TEMPORARILY_SUSPENDED",BLOCK:"PERMANENTLY_BLOCKED",REINSTATE:"ACTIVE"};
  const next=body.action?map[body.action]:undefined;
  if(!next){await client.query("ROLLBACK");return NextResponse.json({error:"Invalid player action."},{status:400});}
  const previous=found.rows[0].status;
  if(previous===next){await client.query("ROLLBACK");return NextResponse.json({error:"Player already has this status."},{status:409});}
  await client.query(`UPDATE identity.accounts SET status=$1 WHERE id=$2`,[next,accountId]);
  await client.query(`INSERT INTO identity.account_status_history(account_id,old_status,new_status,reason,changed_by) VALUES($1,$2,$3,$4,$5)`,
   [accountId,previous,next,reason,admin.accountId]);
  const action=body.action==="SUSPEND"?"SUSPEND":body.action==="BLOCK"?"PERMANENT_BLOCK":"REINSTATE";
  await client.query(`INSERT INTO security.account_block_history(account_id,changed_by_account_id,action,previous_status,new_status,reason)
   VALUES($1,$2,$3,$4,$5,$6)`,[accountId,admin.accountId,action,previous,next,reason]);
  await client.query(`INSERT INTO security.audit_logs(actor_account_id,actor_type,action_key,target_type,target_id,reason,before_state,after_state)
   VALUES($1,$2,$3,'PLAYER',$4,$5,jsonb_build_object('status',$6::text),jsonb_build_object('status',$7::text))`,
   [admin.accountId,admin.roleCode,`PLAYER_${action}`,accountId,reason,previous,next]);
  await client.query("COMMIT");return NextResponse.json({success:true,status:next});
 }catch(e){
  await client.query("ROLLBACK");
  console.error("Admin player update failed:",(e as {code?:string}).code||"database_error");
  return NextResponse.json({error:"Player update could not be completed."},{status:503});
 }finally{client.release();}
}
