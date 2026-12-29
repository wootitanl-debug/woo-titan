import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { getPool } from "./auth";
export type AdminSession = { accountId:string; publicId:string; username:string; mobile:string; roleCode:"MAIN_ADMIN"|"ADMIN"; sessionId:string };
export async function getAdminSession(request:NextRequest):Promise<AdminSession|null>{
 const token=request.cookies.get("wt_session")?.value;if(!token||token.length>200)return null;
 const hash=createHash("sha256").update(token).digest("hex");
 const r=await getPool().query(`SELECT a.id account_id,a.public_id,c.mobile_e164,ap.username,ar.role_code,s.id session_id
 FROM identity.user_sessions s JOIN identity.accounts a ON a.id=s.account_id
 JOIN identity.account_contacts c ON c.account_id=a.id
 JOIN identity.account_roles ar ON ar.account_id=a.id AND ar.role_code IN ('MAIN_ADMIN','ADMIN')
 JOIN identity.admin_profiles ap ON ap.account_id=a.id AND ap.role_code=ar.role_code
 WHERE s.session_token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND s.last_seen_at > now() - interval '15 minutes' AND s.created_at > now() - interval '12 hours'
 AND a.account_type='ADMIN' AND a.status='ACTIVE' AND ap.username IS NOT NULL
 ORDER BY CASE ar.role_code WHEN 'MAIN_ADMIN' THEN 0 ELSE 1 END LIMIT 1`,[hash]);
 const x=r.rows[0];if(!x)return null;
 await getPool().query("UPDATE identity.user_sessions SET last_seen_at=now(), expires_at=LEAST(created_at + interval '12 hours', now() + interval '15 minutes') WHERE id=$1",[x.session_id]);
 return {accountId:x.account_id,publicId:x.public_id,username:x.username,mobile:x.mobile_e164,roleCode:x.role_code,sessionId:x.session_id};
}
