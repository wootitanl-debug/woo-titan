import {NextRequest,NextResponse} from "next/server";
import {getAdminSession} from "../../../../lib/admin-auth";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function GET(req:NextRequest){try{const a=await getAdminSession(req);if(!a)return NextResponse.json({authenticated:false},{headers:{"Cache-Control":"no-store"}});return NextResponse.json({authenticated:true,admin:{id:a.publicId,username:a.username,role:a.roleCode}},{headers:{"Cache-Control":"no-store"}});}catch(e){console.error("Admin session lookup failed:",(e as {code?:string}).code||"database_error");return NextResponse.json({authenticated:false,error:"Admin session unavailable."},{status:503,headers:{"Cache-Control":"no-store"}});}}
