import {NextRequest,NextResponse} from "next/server";
import {consumeRateLimit,getPool,hasSameOrigin,hashPassword,requestRateKey,verifyPassword} from "../../../../lib/auth";
import {getAdminSession} from "../../../../lib/admin-auth";
export const runtime="nodejs";export const dynamic="force-dynamic";
type Body={username?:unknown;currentPassword?:unknown;newPassword?:unknown};
export async function PATCH(req:NextRequest){
 if(!hasSameOrigin(req))return NextResponse.json({error:"Request could not be verified."},{status:403});
 const rate=consumeRateLimit(`admin-profile:${requestRateKey(req)}`,5,900000);if(!rate.allowed)return NextResponse.json({error:"Too many changes. Please wait."},{status:429});
 const s=await getAdminSession(req);if(!s)return NextResponse.json({error:"Admin session expired. Sign in again."},{status:401});
 const b=await req.json().catch(()=>null) as Body|null;if(!b||typeof b.username!=="string"||typeof b.currentPassword!=="string"||(b.newPassword!==undefined&&typeof b.newPassword!=="string"))return NextResponse.json({error:"Enter username and current password."},{status:400});
 const username=b.username.trim().toLowerCase(),np=typeof b.newPassword==="string"?b.newPassword:"";
 if(!/^[a-z][a-z0-9_]{2,23}$/.test(username))return NextResponse.json({error:"Username must be 3–24 characters, begin with a letter, and use lowercase letters, numbers or underscores."},{status:400});
 if(np&&(np.length<12||np.length>128))return NextResponse.json({error:"New password must be at least 12 characters."},{status:400});
 const c=await getPool().connect();try{await c.query("BEGIN");const q=await c.query("SELECT cr.password_hash FROM identity.account_credentials cr JOIN identity.admin_profiles ap ON ap.account_id=cr.account_id WHERE cr.account_id=$1 FOR UPDATE OF cr,ap",[s.accountId]);
 if(!q.rowCount||!(await verifyPassword(q.rows[0].password_hash,b.currentPassword))){await c.query("ROLLBACK");return NextResponse.json({error:"Current password is incorrect."},{status:401});}
 await c.query("UPDATE identity.admin_profiles SET username=$2 WHERE account_id=$1",[s.accountId,username]);
 if(np){const h=await hashPassword(np);await c.query("UPDATE identity.account_credentials SET password_hash=$2,password_changed_at=now(),must_change_password=false WHERE account_id=$1",[s.accountId,h]);await c.query("UPDATE identity.user_sessions SET revoked_at=now() WHERE account_id=$1 AND id<>$2 AND revoked_at IS NULL",[s.accountId,s.sessionId]);}
 await c.query(`INSERT INTO security.audit_logs(actor_account_id,actor_type,action_key,target_type,target_id,outcome,reason,user_agent,metadata) VALUES($1,$2,'ADMIN_PROFILE_CREDENTIALS_CHANGED','ACCOUNT',$1,'SUCCESS','Admin changed own login credentials',$3,jsonb_build_object('username',$4,'password_changed',$5))`,[s.accountId,s.roleCode,req.headers.get("user-agent")?.slice(0,512)||null,username,Boolean(np)]);
 await c.query("COMMIT");return NextResponse.json({success:true,username},{headers:{"Cache-Control":"no-store"}});
 }catch(e){await c.query("ROLLBACK").catch(()=>{});const code=(e as {code?:string}).code;if(code==="23505")return NextResponse.json({error:"That username is already in use."},{status:409});console.error("Admin profile update failed:",code||"database_error");return NextResponse.json({error:"Admin details could not be updated."},{status:503});}finally{c.release();}
}
