import { NextRequest, NextResponse } from "next/server";
import { getPool, hasSameOrigin, consumeRateLimit, requestRateKey } from "../../../../lib/auth";
import { getAdminSession } from "../../../../lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };
const MAX_QR_BYTES = 2 * 1024 * 1024;
function validImage(bytes: Buffer, type: string): boolean {
  if (type === "image/jpeg") return bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (type === "image/png") return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (type === "image/webp") return bytes.length >= 12 && bytes.toString("ascii",0,4) === "RIFF" && bytes.toString("ascii",8,12) === "WEBP";
  return false;
}
export async function GET(request: NextRequest) {
  const admin = await getAdminSession(request).catch(() => null);
  if (!admin) return NextResponse.json({ error: "Admin session expired." }, { status: 401, headers: noStore });
  try {
    const r = await getPool().query(`SELECT deposits_enabled, qr_image_data IS NOT NULL AS has_qr, qr_content_type, qr_filename, updated_at FROM finance.deposit_payment_settings WHERE settings_id=1`);
    const x = r.rows[0];
    return NextResponse.json({ depositsEnabled: Boolean(x?.deposits_enabled), hasQr: Boolean(x?.has_qr), qrContentType: x?.qr_content_type || null, qrFilename: x?.qr_filename || null, updatedAt: x?.updated_at || null }, { headers: noStore });
  } catch (error) {
    console.error("Admin deposit settings lookup failed:", (error as {code?:string}).code || "database_error");
    return NextResponse.json({ error: "Deposit settings are temporarily unavailable." }, { status: 503, headers: noStore });
  }
}
export async function POST(request: NextRequest) {
  const admin = await getAdminSession(request).catch(() => null);
  if (!admin) return NextResponse.json({ error: "Admin session expired." }, { status: 401, headers: noStore });
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Request origin could not be verified." }, { status: 403, headers: noStore });
  const rate = consumeRateLimit(`admin-deposit-settings:${admin.accountId}:${requestRateKey(request)}`, 12, 60_000);
  if (!rate.allowed) return NextResponse.json({ error: "Too many settings changes. Please wait and try again." }, { status: 429, headers: { ...noStore, "Retry-After": String(rate.retryAfterSeconds) } });
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_QR_BYTES + 64 * 1024) return NextResponse.json({ error: "QR upload is too large. Maximum size is 2 MB." }, { status: 413, headers: noStore });
  try {
    const form = await request.formData();
    const action = String(form.get("action") || "");
    if (action === "upload") {
      const file = form.get("qr");
      if (!(file instanceof File) || file.size < 1 || file.size > MAX_QR_BYTES) return NextResponse.json({ error: "Choose a QR image up to 2 MB." }, { status: 400, headers: noStore });
      if (!["image/jpeg","image/png","image/webp"].includes(file.type)) return NextResponse.json({ error: "Use a JPG, PNG or WEBP QR image." }, { status: 400, headers: noStore });
      const bytes = Buffer.from(await file.arrayBuffer());
      if (!validImage(bytes, file.type)) return NextResponse.json({ error: "The uploaded file is not a valid supported image." }, { status: 400, headers: noStore });
      const filename = file.name.replace(/[\\/\u0000-\u001f]/g, "_").slice(0,180) || "payment-qr";
      await getPool().query(`UPDATE finance.deposit_payment_settings SET qr_image_data=$1, qr_content_type=$2, qr_filename=$3, updated_at=now(), updated_by_account_id=$4 WHERE settings_id=1`, [bytes,file.type,filename,admin.accountId]);
      return NextResponse.json({ success: true, message: "Payment QR uploaded." }, { headers: noStore });
    }
    if (action === "toggle") {
      const enabled = String(form.get("enabled")) === "true";
      if (enabled) {
        const r = await getPool().query(`UPDATE finance.deposit_payment_settings SET deposits_enabled=true, updated_at=now(), updated_by_account_id=$1 WHERE settings_id=1 AND qr_image_data IS NOT NULL RETURNING deposits_enabled`, [admin.accountId]);
        if (!r.rowCount) return NextResponse.json({ error: "Upload a payment QR before enabling deposits." }, { status: 409, headers: noStore });
      } else {
        await getPool().query(`UPDATE finance.deposit_payment_settings SET deposits_enabled=false, updated_at=now(), updated_by_account_id=$1 WHERE settings_id=1`, [admin.accountId]);
      }
      return NextResponse.json({ success: true, depositsEnabled: enabled }, { headers: noStore });
    }
    if (action === "clear") {
      await getPool().query(`UPDATE finance.deposit_payment_settings SET deposits_enabled=false, qr_image_data=NULL, qr_content_type=NULL, qr_filename=NULL, updated_at=now(), updated_by_account_id=$1 WHERE settings_id=1`, [admin.accountId]);
      return NextResponse.json({ success: true }, { headers: noStore });
    }
    return NextResponse.json({ error: "Unknown settings action." }, { status: 400, headers: noStore });
  } catch (error) {
    console.error("Admin deposit settings update failed:", (error as {code?:string}).code || "database_error");
    return NextResponse.json({ error: "Deposit settings could not be updated." }, { status: 503, headers: noStore });
  }
}
