import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { getPool } from "./auth";

export type AdminSession = {
  accountId: string;
  publicId: string;
  mobile: string;
  roleCode: "MAIN_ADMIN" | "ADMIN";
  sessionId: string;
};

export async function getAdminSession(request: NextRequest): Promise<AdminSession | null> {
  const token = request.cookies.get("wt_session")?.value;
  if (!token || token.length > 200) return null;

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const result = await getPool().query(
    `SELECT a.id AS account_id, a.public_id, c.mobile_e164,
            ar.role_code, s.id AS session_id
     FROM identity.user_sessions s
     JOIN identity.accounts a ON a.id = s.account_id
     JOIN identity.account_contacts c ON c.account_id = a.id
     JOIN identity.account_roles ar ON ar.account_id = a.id
       AND ar.role_code IN ('MAIN_ADMIN','ADMIN')
     JOIN identity.admin_profiles ap ON ap.account_id = a.id
       AND ap.role_code = ar.role_code
     WHERE s.session_token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > now()
       AND a.account_type = 'ADMIN'
       AND a.status = 'ACTIVE'
     ORDER BY CASE ar.role_code WHEN 'MAIN_ADMIN' THEN 0 ELSE 1 END
     LIMIT 1`,
    [tokenHash]
  );

  const row = result.rows[0];
  if (!row) return null;

  await getPool().query(
    `UPDATE identity.user_sessions SET last_seen_at = now() WHERE id = $1`,
    [row.session_id]
  );

  return {
    accountId: row.account_id,
    publicId: row.public_id,
    mobile: row.mobile_e164,
    roleCode: row.role_code,
    sessionId: row.session_id
  };
}
