import { NextRequest,NextResponse } from "next/server";
import { consumeRateLimit,getPool,hasSameOrigin,insertSession,requestRateKey,setSessionCookie,verifyPassword } from "../../../../lib/auth";
export const runtime="nodejs";export const dynamic="force-dynamic";
type Body={username?:unknown;password?:unknown};
export async function POST(req:NextRequest){
 if(!hasSameOrigin(req))return NextResponse.json({error:"Request could not be verified."},{status:403});
 const rate=consumeRateLimit(`admin-login:${requestRateKey(req)}`,6,900000);if(!rate.allowed)return NextResponse.json({error:"Too many Admin login attempts. Please wait."},{status:429,headers:{"Retry-After":String(rate.retryAfterSeconds)}});
 const b=await req.json().catch(()=>null) as Body|null;if(!b||typeof b.username!=="string"||typeof b.password!=="string")return NextResponse.json({error:"Enter your Admin username and password."},{status:400});
 const username=b.username.trim().toLowerCase();if(!/^[a-z][a-z0-9_]{2,23}$/.test(username)||!b.password||b.password.length>128)return NextResponse.json({error:"Admin username or password is incorrect."},{status:401});
 const pool=getPool(),found=await pool.query(`SELECT a.id,a.public_id,a.status,cr.password_hash,ar.role_code,ap.username FROM identity.admin_profiles ap JOIN identity.accounts a ON a.id=ap.account_id JOIN identity.account_credentials cr ON cr.account_id=a.id JOIN identity.account_roles ar ON ar.account_id=a.id AND ar.role_code=ap.role_code WHERE lower(ap.username)=$1 AND a.account_type='ADMIN' LIMIT 1`,[username]);
 const a=found.rows[0],valid=a?await verifyPassword(a.password_hash,b.password):false;
 if(!a||!valid||a.status!=="ACTIVE"){if(a)await pool.query("INSERT INTO security.admin_login_history(admin_account_id,outcome,user_agent,failure_reason) VALUES($1,'FAILURE',$2,'INVALID_CREDENTIALS_OR_INACTIVE')",[a.id,req.headers.get("user-agent")?.slice(0,512)||null]).catch(()=>{});return NextResponse.json({error:"Admin username or password is incorrect."},{status:401});}
 const c=await pool.connect();try{await c.query("BEGIN");const locked=await c.query("SELECT status FROM identity.accounts WHERE id=$1 FOR UPDATE",[a.id]);if(locked.rows[0]?.status!=="ACTIVE"){await c.query("ROLLBACK");return NextResponse.json({error:"This Admin account is unavailable."},{status:403});}
 const token=await insertSession(c,a.id,req,"ADMIN");
 await c.query("INSERT INTO security.admin_login_history(admin_account_id,outcome,user_agent) VALUES($1,'SUCCESS',$2)",[a.id,req.headers.get("user-agent")?.slice(0,512)||null]);
 await c.query(`INSERT INTO security.audit_logs(actor_account_id,actor_type,action_key,target_type,target_id,outcome,reason,user_agent) VALUES($1,$2,'ADMIN_LOGIN','ACCOUNT',$1,'SUCCESS','Admin username and password login',$3)`,[a.id,a.role_code,req.headers.get("user-agent")?.slice(0,512)||null]);
 await c.query("COMMIT");const res=NextResponse.json({success:true,admin:{id:a.public_id,username:a.username,role:a.role_code}});res.headers.set("Cache-Control","no-store");setSessionCookie(res,token,"ADMIN");return res;
 }catch(e){await c.query("ROLLBACK").catch(()=>{});console.error("Admin login failed:",(e as {code?:string}).code||"database_error");return NextResponse.json({error:"Admin login is temporarily unavailable."},{status:503});}finally{c.release();}
}
