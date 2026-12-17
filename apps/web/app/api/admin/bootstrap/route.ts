import { timingSafeEqual } from "node:crypto";
import { NextRequest,NextResponse } from "next/server";
import { getPool,hasSameOrigin,hashPassword,insertSession,setSessionCookie } from "../../../../lib/auth";
export const runtime="nodejs";export const dynamic="force-dynamic";
type Body={bootstrapKey?:unknown;username?:unknown;password?:unknown};
function match(a:string,b:string){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
export async function POST(req:NextRequest){
 if(!hasSameOrigin(req))return NextResponse.json({error:"Request could not be verified."},{status:403});
 const expected=process.env.WOO_TITAN_ADMIN_BOOTSTRAP_KEY;
 if(!expected||expected.length<32)return NextResponse.json({error:"Admin credential reset is not enabled. Configure the one-time setup key first."},{status:503});
 const b=await req.json().catch(()=>null) as Body|null;
 if(!b||typeof b.bootstrapKey!=="string"||typeof b.username!=="string"||typeof b.password!=="string")return NextResponse.json({error:"Enter the setup key, username and password."},{status:400});
 if(!match(b.bootstrapKey,expected))return NextResponse.json({error:"Setup key is incorrect."},{status:403});
 const username=b.username.trim().toLowerCase();
 if(!/^[a-z][a-z0-9_]{2,23}$/.test(username)||b.password.length<12||b.password.length>128)return NextResponse.json({error:"Username must be 3–24 characters, start with a letter, and use lowercase letters, numbers or underscores. Password must be at least 12 characters."},{status:400});
 const client=await getPool().connect();
 try{
  await client.query("BEGIN");
  const found=await client.query(`SELECT ap.account_id FROM identity.admin_profiles ap JOIN identity.accounts a ON a.id=ap.account_id WHERE ap.is_main_admin=true AND a.account_type='ADMIN' FOR UPDATE OF ap,a`);
  if(!found.rowCount){await client.query("ROLLBACK");return NextResponse.json({error:"No existing Main Admin found. This reset will not create a replacement account."},{status:409});}
  const id=found.rows[0].account_id,hash=await hashPassword(b.password);
  await client.query("UPDATE identity.admin_profiles SET username=$2 WHERE account_id=$1",[id,username]);
  await client.query("UPDATE identity.account_credentials SET password_hash=$2,password_changed_at=now(),must_change_password=false WHERE account_id=$1",[id,hash]);
  await client.query("UPDATE identity.user_sessions SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL",[id]);
  const token=await insertSession(client,id,req);
  await client.query(`INSERT INTO security.audit_logs(actor_account_id,actor_type,action_key,target_type,target_id,outcome,reason,user_agent,metadata)
   VALUES($1,'MAIN_ADMIN','MAIN_ADMIN_CREDENTIALS_RESET','ACCOUNT',$1,'SUCCESS','Protected one-time credential reset; existing account retained',$2,jsonb_build_object('username',$3,'sessions_revoked',true))`,
   [id,req.headers.get("user-agent")?.slice(0,512)||null,username]);
  await client.query("COMMIT");
  const res=NextResponse.json({success:true,admin:{username,role:"MAIN_ADMIN"}});res.headers.set("Cache-Control","no-store");setSessionCookie(res,token);return res;
 }catch(e){await client.query("ROLLBACK").catch(()=>{});const code=(e as {code?:string}).code;if(code==="23505")return NextResponse.json({error:"That username is already in use. Choose another."},{status:409});console.error("Admin reset failed:",code||"database_error");return NextResponse.json({error:"Admin credentials could not be reset. Existing records were retained."},{status:503});}
 finally{client.release();}
}
