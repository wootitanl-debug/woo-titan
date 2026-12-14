import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, getPool, hasSameOrigin } from "../../../../lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "Request could not be verified." }, { status: 403 });
  }

  const response = NextResponse.json({ success: true });
  response.headers.set("Cache-Control", "no-store");

  const token = request.cookies.get("wt_session")?.value;
  if (token && token.length <= 200) {
    const tokenHash = createHash("sha256").update(token).digest("hex");
    try {
      await getPool().query(
        `UPDATE identity.user_sessions
         SET revoked_at = COALESCE(revoked_at, now())
         WHERE session_token_hash = $1 AND revoked_at IS NULL`,
        [tokenHash]
      );
    } catch (error) {
      console.error("Woo Titan logout failed:", (error as { code?: string }).code || "database_error");
      return NextResponse.json({ error: "Could not safely end this session. Please try again." }, { status: 503 });
    }
  }

  clearSessionCookie(response);
  return response;
}
