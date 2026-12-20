import { NextRequest, NextResponse } from "next/server";
import { getPool, hasSameOrigin, consumeRateLimit, requestRateKey } from "../../../../lib/auth";
import { getAdminSession } from "../../../../lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };
const AMOUNTS = [100, 200, 500, 1000, 5000];
const MAX_QR_BYTES = 2 * 1024 * 1024;

function validImage(bytes: Buffer, type: string): boolean {
  if (type === "image/jpeg") return bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (type === "image/png") return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (type === "image/webp") return bytes.length >= 12 && bytes.toString("ascii",0,4) === "RIFF" && bytes.toString("ascii",8,12) === "WEBP";
  return false;
}
function amountValue(value: FormDataEntryValue | null): number | null {
  const n = Number(value);
  return AMOUNTS.includes(n) ? n : null;
}

export async function GET(request: NextRequest) {
  const admin = await getAdminSession(request).catch(() => null);
  if (!admin) return NextResponse.json({ error: "Admin session expired." }, { status: 401, headers: noStore });
  try {
    const r = await getPool().query(
      `SELECT amount_inr, is_enabled, qr_filename, updated_at
         FROM finance.deposit_payment_qrs ORDER BY amount_inr`
    );
    const byAmount = new Map(r.rows.map((x: {amount_inr:number;is_enabled:boolean;qr_filename:string;updated_at:string}) => [Number(x.amount_inr), x]));
    return NextResponse.json({
      amounts: AMOUNTS.map(amount => {
        const x = byAmount.get(amount);
        return { amount, hasQr: Boolean(x), enabled: Boolean(x?.is_enabled), filename: x?.qr_filename || null, updatedAt: x?.updated_at || null };
      })
    }, { headers: noStore });
  } catch (error) {
    console.error("Admin multi-QR settings lookup failed:", (error as {code?:string}).code || "database_error");
    return NextResponse.json({ error: "Deposit QR settings are temporarily unavailable. Run migration 023 first." }, { status: 503, headers: noStore });
  }
}

export async function POST(request: NextRequest) {
  const admin = await getAdminSession(request).catch(() => null);
  if (!admin) return NextResponse.json({ error: "Admin session expired." }, { status: 401, headers: noStore });
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Request origin could not be verified." }, { status: 403, headers: noStore });
  const rate = consumeRateLimit(`admin-deposit-settings:${admin.accountId}:${requestRateKey(request)}`, 30, 60_000);
  if (!rate.allowed) return NextResponse.json({ error: "Too many settings changes. Please wait and try again." }, { status: 429, headers: { ...noStore, "Retry-After": String(rate.retryAfterSeconds) } });
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_QR_BYTES + 64 * 1024) return NextResponse.json({ error: "QR upload is too large. Maximum size is 2 MB." }, { status: 413, headers: noStore });
  try {
    const form = await request.formData();
    const action = String(form.get("action") || "");
    const amount = amountValue(form.get("amount"));
    if (!amount) return NextResponse.json({ error: "Choose a valid deposit amount." }, { status: 400, headers: noStore });

    if (action === "upload") {
      const file = form.get("qr");
      if (!(file instanceof File) || file.size < 1 || file.size > MAX_QR_BYTES) return NextResponse.json({ error: "Choose a QR image up to 2 MB." }, { status: 400, headers: noStore });
      if (!["image/jpeg","image/png","image/webp"].includes(file.type)) return NextResponse.json({ error: "Use a JPG, PNG or WEBP QR image." }, { status: 400, headers: noStore });
      const bytes = Buffer.from(await file.arrayBuffer());
      if (!validImage(bytes, file.type)) return NextResponse.json({ error: "The uploaded file is not a valid supported image." }, { status: 400, headers: noStore });
      const filename = file.name.replace(/[\\/\u0000-\u001f]/g, "_").slice(0,180) || `payment-qr-${amount}`;
      await getPool().query(
        `INSERT INTO finance.deposit_payment_qrs (amount_inr, qr_image_data, qr_content_type, qr_filename, is_enabled, updated_at, updated_by_account_id)
         VALUES ($1,$2,$3,$4,false,now(),$5)
         ON CONFLICT (amount_inr) DO UPDATE SET qr_image_data=EXCLUDED.qr_image_data, qr_content_type=EXCLUDED.qr_content_type,
           qr_filename=EXCLUDED.qr_filename, is_enabled=false, updated_at=now(), updated_by_account_id=EXCLUDED.updated_by_account_id`,
        [amount,bytes,file.type,filename,admin.accountId]
      );
      return NextResponse.json({ success: true, message: `₹${amount.toLocaleString("en-IN")} QR uploaded. Enable it separately when ready.` }, { headers: noStore });
    }
    if (action === "toggle") {
      const enabled = String(form.get("enabled")) === "true";
      if (enabled) {
        const r = await getPool().query(
          `UPDATE finance.deposit_payment_qrs SET is_enabled=true, updated_at=now(), updated_by_account_id=$2
            WHERE amount_inr=$1 AND qr_image_data IS NOT NULL RETURNING amount_inr`, [amount,admin.accountId]
        );
        if (!r.rowCount) return NextResponse.json({ error: "Upload this amount's QR before enabling it." }, { status: 409, headers: noStore });
      } else {
        await getPool().query(`UPDATE finance.deposit_payment_qrs SET is_enabled=false, updated_at=now(), updated_by_account_id=$2 WHERE amount_inr=$1`, [amount,admin.accountId]);
      }
      return NextResponse.json({ success: true, enabled }, { headers: noStore });
    }
    if (action === "clear") {
      await getPool().query(`DELETE FROM finance.deposit_payment_qrs WHERE amount_inr=$1`, [amount]);
      return NextResponse.json({ success: true }, { headers: noStore });
    }
    return NextResponse.json({ error: "Unknown settings action." }, { status: 400, headers: noStore });
  } catch (error) {
    console.error("Admin multi-QR update failed:", (error as {code?:string}).code || "database_error");
    return NextResponse.json({ error: "Deposit QR settings could not be updated. Confirm migration 023 has run." }, { status: 503, headers: noStore });
  }
}
