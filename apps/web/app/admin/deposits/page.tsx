"use client";
import { useCallback, useEffect, useState } from "react";
import "../admin.css";

type Deposit = { id: string; amount_inr: number; reference_id: string; status: "PENDING" | "APPROVED" | "REJECTED"; submitted_at: string; reviewed_at: string | null; review_reason: string | null; has_screenshot: boolean; player_public_id: string; player_name: string; mobile_e164: string | null };
type Counts = { total: number; pending: number; approved: number; rejected: number };
const money = (v: number) => `₹${Number(v).toLocaleString("en-IN")}`;
const date = (v: string | null) => v ? new Date(v).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";

export default function AdminDepositsPage() {
  const [rows, setRows] = useState<Deposit[]>([]);
  const [counts, setCounts] = useState<Counts>({ total: 0, pending: 0, approved: 0, rejected: 0 });
  const [q, setQ] = useState(""); const [status, setStatus] = useState("ALL");
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [selected, setSelected] = useState<Deposit | null>(null);
  const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<Array<{amount:number;hasQr:boolean;enabled:boolean;filename:string|null}>>([]);
  const [qrAmount, setQrAmount] = useState(100);
  const [qrFile, setQrFile] = useState<File|null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState("");
  const currentQr = settings.find(x => x.amount === qrAmount);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ q, status });
      const response = await fetch(`/api/admin/deposits?${params.toString()}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load deposit requests.");
      setRows(Array.isArray(data.requests) ? data.requests : []);
      setCounts(data.counts || { total: 0, pending: 0, approved: 0, rejected: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load deposit requests.");
      setRows([]);
      setCounts({ total: 0, pending: 0, approved: 0, rejected: 0 });
    } finally {
      setLoading(false);
    }
  }, [q, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadSettings = async () => {
    const response = await fetch("/api/admin/deposit-settings", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to load QR settings.");
    setSettings(Array.isArray(data.amounts) ? data.amounts : []);
  };
  async function openSettings() {
    setSettingsOpen(true); setSettingsNotice(""); setQrFile(null);
    try { await loadSettings(); } catch (e) { setSettingsNotice(e instanceof Error ? e.message : "Unable to load settings."); }
  }
  async function qrAction(action: "upload" | "toggle" | "clear", enabled?: boolean) {
    if (settingsBusy) return;
    if (action === "upload" && !qrFile) return;
    setSettingsBusy(true); setSettingsNotice("");
    try {
      const form = new FormData(); form.set("action", action); form.set("amount", String(qrAmount));
      if (action === "upload" && qrFile) form.set("qr", qrFile);
      if (action === "toggle") form.set("enabled", String(enabled));
      const r = await fetch("/api/admin/deposit-settings", { method: "POST", body: form });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || "Could not update QR settings.");
      setQrFile(null); await loadSettings();
      setSettingsNotice(action === "upload" ? `QR for ${money(qrAmount)} uploaded. Enable it when ready.` : action === "clear" ? `QR for ${money(qrAmount)} removed.` : `QR for ${money(qrAmount)} ${enabled ? "enabled" : "disabled"}.`);
    } catch (e) { setSettingsNotice(e instanceof Error ? e.message : "QR settings could not be updated."); }
    finally { setSettingsBusy(false); }
  }


  async function review(action: "APPROVE" | "REJECT") {
    if (!selected || busy) return;
    if (action === "REJECT" && reason.trim().length < 3) { setNotice("Enter a rejection reason (at least 3 characters)."); return; }
    const prompt = action === "APPROVE" ? `Approve ${money(selected.amount_inr)} and credit ${selected.amount_inr} BC to this player's wallet?` : "Reject this deposit request?";
    if (!window.confirm(prompt)) return;
    setBusy(true); setNotice("");
    try {
      const response = await fetch(`/api/admin/deposits/${selected.id}/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, reason: reason.trim() }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Review failed.");
      setNotice(action === "APPROVE" ? `Approved. ${data.bcCredited} BC credited through the ledger.` : "Deposit request rejected.");
      setSelected({ ...selected, status: action === "APPROVE" ? "APPROVED" : "REJECTED", reviewed_at: new Date().toISOString(), review_reason: reason.trim() || null });
      await load();
    } catch (e) { setNotice(e instanceof Error ? e.message : "Review failed."); }
    finally { setBusy(false); }
  }

  return <main className="wt-admin"><section className="wt-admin-main">
    <header className="wt-admin-topbar"><a href="/admin" className="wt-admin-breadcrumb">‹ ADMIN CONSOLE <span>/</span> <b>DEPOSIT MANAGEMENT</b></a><a href="/admin" className="wt-admin-outline-button" style={{ width: "auto", textDecoration: "none" }}>Dashboard</a></header>
    <div className="wt-admin-content">
      <div className="wt-admin-heading-row"><div><p className="wt-admin-eyebrow">FINANCE OPERATIONS</p><h1>Deposit Management</h1><p className="wt-admin-subtitle">Review player-submitted deposit requests and payment evidence.</p></div><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="wt-admin-outline-button" style={{ width: "auto" }} onClick={() => void openSettings()}>▦ Payment QR Settings</button><button className="wt-admin-outline-button" style={{ width: "auto" }} onClick={() => void load()}>↻ Refresh</button></div></div>
      {error && <div className="wt-admin-notice" role="alert">{error}</div>}
      <div className="wt-admin-stats deposit-stats">
        {([["Total requests", counts.total, "All submitted requests"], ["Pending review", counts.pending, "Awaiting admin action"], ["Approved", counts.approved, "Reviewed requests"], ["Rejected", counts.rejected, "Declined requests"]] as const).map(([label, value, sub]) => <article className="wt-admin-stat" key={label}><div className="wt-admin-stat-top"><span>{label}</span></div><strong>{value.toLocaleString("en-IN")}</strong><small>{sub}</small></article>)}
      </div>
      <section className="wt-admin-panel">
        <div className="wt-admin-panel-heading"><div><h2>Player deposit requests</h2><p>Search by player ID, player name or payment reference / UTR.</p></div><span className="wt-admin-role-pill">REVIEW ENABLED · STAGE 3C</span></div>
        <div className="deposit-toolbar"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search player ID, name or UTR…" aria-label="Search deposits"/><select value={status} onChange={e => setStatus(e.target.value)} aria-label="Filter by status"><option value="ALL">All statuses</option><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option></select><button onClick={() => void load()}>Search</button></div>
        {loading ? <p className="deposit-empty">Loading deposit requests…</p> : rows.length === 0 ? <p className="deposit-empty">No deposit requests match these filters.</p> : <div className="deposit-list">{rows.map(d => <button className="deposit-row" key={d.id} onClick={() => { setSelected(d); setReason(""); setNotice(""); }}><span className="deposit-row-main"><b>{money(d.amount_inr)}</b><small>{d.player_name} · ID {d.player_public_id}</small><small>UTR: {d.reference_id}</small></span><span className="deposit-row-side"><i className={`deposit-status ${d.status.toLowerCase()}`}>{d.status}</i><small>{date(d.submitted_at)}</small><small>{d.has_screenshot ? "▣ Screenshot" : "No screenshot"}</small></span></button>)}</div>}
        <p className="deposit-limit-note">Showing up to 200 matching requests. Approval credits BC at ₹1 = 1 BC through a balanced, auditable double-entry ledger. Each request can be reviewed only once.</p>
      </section>
      <p className="wt-admin-footer">WOO TITAN <span>•</span> DEPOSIT REVIEW · AUDITABLE RECORDS</p>
    </div>
  </section>
  {settingsOpen && <div className="deposit-modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !settingsBusy) setSettingsOpen(false); }}><section className="deposit-modal settings-modal" role="dialog" aria-modal="true" aria-labelledby="deposit-settings-title">
    <button className="deposit-modal-close" onClick={() => !settingsBusy && setSettingsOpen(false)} aria-label="Close" disabled={settingsBusy}>×</button>
    <p className="wt-admin-eyebrow">PLAYER PAYMENT CONFIGURATION · MULTIPLE QR</p><h2 id="deposit-settings-title">Payment QR Settings</h2>
    <p className="settings-file-hint">Manage a separate QR for each fixed deposit amount. Uploading a replacement disables that amount until you enable it again.</p>
    <div className="multi-qr-amounts">{[100,200,500,1000,5000].map(amount => { const item=settings.find(x=>x.amount===amount); return <button type="button" key={amount} className={qrAmount===amount?"active":""} onClick={()=>{setQrAmount(amount);setQrFile(null);setSettingsNotice("");}}>₹{amount.toLocaleString("en-IN")}<small>{item?.enabled?"ENABLED":item?.hasQr?"DISABLED":"NO QR"}</small></button>; })}</div>
    <div className="settings-status"><span>{money(qrAmount)} PAYMENT QR</span><b className={currentQr?.enabled?"enabled":"disabled"}>{currentQr?.enabled?"ENABLED":currentQr?.hasQr?"DISABLED":"NOT UPLOADED"}</b></div>
    {currentQr?.hasQr ? <div className="settings-preview"><img src={`/api/admin/deposit-settings/qr?amount=${qrAmount}&v=${encodeURIComponent(currentQr.filename||"current")}`} alt={`Payment QR for ${money(qrAmount)}`}/><p>QR for {money(qrAmount)} · {currentQr.filename}</p></div> : <div className="deposit-no-evidence">No QR uploaded for {money(qrAmount)} yet.</div>}
    <label className="settings-file-label" htmlFor="admin-payment-qr">{currentQr?.hasQr?"REPLACE THIS AMOUNT'S QR":"UPLOAD THIS AMOUNT'S QR"}</label>
    <input id="admin-payment-qr" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setQrFile(e.target.files?.[0]||null)}/>
    <p className="settings-file-hint">JPG, PNG or WEBP · Maximum 2 MB. Stored in the Neon database.</p>
    {qrFile && <p className="settings-selected-file">Selected: {qrFile.name}</p>}
    <div className="settings-actions"><button disabled={!qrFile||settingsBusy} onClick={()=>void qrAction("upload")}>{settingsBusy?"Please wait…":"Save this QR"}</button><button disabled={!currentQr?.hasQr||settingsBusy} onClick={()=>void qrAction("toggle",!currentQr?.enabled)}>{currentQr?.enabled?"Disable this QR":"Enable this QR"}</button>{currentQr?.hasQr&&<button className="settings-clear" disabled={settingsBusy} onClick={()=>{if(window.confirm(`Remove the QR for ${money(qrAmount)}?`)) void qrAction("clear");}}>Remove this QR</button>}</div>
    {settingsNotice && <div className="deposit-action-notice" role="status">{settingsNotice}</div>}
    <p className="settings-warning">Players can submit only amounts with an enabled matching QR. This displays payment details only; it does not process or verify payments automatically.</p>
    <button className="deposit-modal-done" onClick={()=>setSettingsOpen(false)} disabled={settingsBusy}>Close settings</button>
  </section></div>}
  {selected && <div className="deposit-modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !busy) setSelected(null); }}><section className="deposit-modal" role="dialog" aria-modal="true" aria-labelledby="deposit-modal-title">
    <button className="deposit-modal-close" onClick={() => !busy && setSelected(null)} aria-label="Close" disabled={busy}>×</button>
    <p className="wt-admin-eyebrow">DEPOSIT REQUEST DETAILS</p><h2 id="deposit-modal-title">{money(selected.amount_inr)}</h2><span className={`deposit-status ${selected.status.toLowerCase()}`}>{selected.status}</span>
    <div className="deposit-detail-grid"><div><small>PLAYER</small><b>{selected.player_name}</b><span>ID {selected.player_public_id}</span></div><div><small>MOBILE</small><b>{selected.mobile_e164 || "Not available"}</b></div><div><small>REFERENCE / UTR</small><b className="break-all">{selected.reference_id}</b></div><div><small>SUBMITTED</small><b>{date(selected.submitted_at)}</b></div><div><small>REVIEWED</small><b>{date(selected.reviewed_at)}</b></div><div><small>REVIEW STATUS</small><b>{selected.status}</b></div></div>
    {selected.review_reason && <div className="deposit-review-reason"><small>ADMIN REVIEW REASON</small><p>{selected.review_reason}</p></div>}
    {selected.has_screenshot ? <div className="deposit-evidence"><small>PAYMENT SCREENSHOT · TEMPORARY</small><img src={`/api/admin/deposits/${selected.id}/screenshot`} alt="Player payment screenshot"/><p>Screenshot availability is limited to its stored expiry period (up to seven days after submission).</p></div> : <div className="deposit-no-evidence">No screenshot is currently available. It may not have been uploaded or may have expired.</div>}
    {selected.status === "PENDING" ? <div className="deposit-review-actions"><label htmlFor="deposit-review-reason">Review note {`(required for rejection)`}</label><textarea id="deposit-review-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} placeholder="Enter rejection reason, or an optional approval note…"/><p>Approval credits <b>{selected.amount_inr} BC</b> to the player's playable wallet.</p><div><button className="deposit-reject" disabled={busy || reason.trim().length < 3} onClick={() => void review("REJECT")}>{busy ? "Please wait…" : "Reject request"}</button><button className="deposit-approve" disabled={busy} onClick={() => void review("APPROVE")}>{busy ? "Please wait…" : `Approve · Credit ${selected.amount_inr} BC`}</button></div></div> : null}
    {notice && <div className="deposit-action-notice" role="status">{notice}</div>}
    <button className="deposit-modal-done" onClick={() => setSelected(null)} disabled={busy}>Close details</button>
  </section></div>}
  <style jsx>{`
    .multi-qr-amounts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:14px 0}.multi-qr-amounts button{min-height:49px;padding:7px;border:1px solid #514a3c;border-radius:8px;background:#171717;color:#eee;font-size:11px;font-weight:800}.multi-qr-amounts button.active{border-color:#d7b35f;background:#302719;color:#f0d28c}.multi-qr-amounts small{display:block;margin-top:4px;font-size:7px;letter-spacing:.6px;color:#aaa}.settings-status{display:flex;align-items:center;justify-content:space-between;margin:14px 0;padding:11px;border:1px solid #383838;border-radius:9px;background:#191919;color:#aaa;font-size:9px;letter-spacing:.8px}.settings-status b{padding:5px 8px;border-radius:20px;font-size:8px}.settings-status .enabled{background:#153324;color:#7ad6a2}.settings-status .disabled{background:#3a2020;color:#ed9999}.settings-preview{margin:12px 0;padding:12px;border:1px solid #3a352a;border-radius:10px;background:#191919;text-align:center}.settings-preview img{display:block;width:min(100%,280px);max-height:280px;object-fit:contain;margin:auto;background:#fff;border-radius:8px}.settings-preview p,.settings-file-hint,.settings-warning{font-size:9px;line-height:1.5;color:#aaa}.settings-file-label{display:block;margin:16px 0 7px;color:#d9c28e;font-size:9px;font-weight:800;letter-spacing:.8px}.settings-modal input[type=file]{width:100%;color:#ddd;font-size:10px}.settings-file-hint{margin:7px 0}.settings-selected-file{font-size:9px;color:#e8c875;overflow-wrap:anywhere}.settings-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}.settings-actions button{min-height:40px;padding:8px;border:1px solid #806a3d;border-radius:8px;background:#382d1c;color:#f0d28c;font-size:9px;font-weight:800}.settings-actions button:disabled{opacity:.45}.settings-actions .settings-clear{grid-column:1/-1;border-color:#854747;background:#351d1d;color:#f0aaaa}.settings-warning{padding:10px;border:1px solid #493d27;border-radius:8px;background:#1b1915}.deposit-stats{margin-bottom:18px}.deposit-toolbar{display:grid;grid-template-columns:1fr 170px auto;gap:9px;margin:16px 0}.deposit-toolbar input,.deposit-toolbar select{min-width:0;background:#111;border:1px solid #414141;border-radius:8px;color:#eee;padding:11px;font-size:10px}.deposit-toolbar button,.deposit-modal-done{border:1px solid #806a3d;background:#382d1c;color:#f0d28c;border-radius:8px;padding:0 17px;font-size:10px;font-weight:800}.deposit-list{display:grid;gap:8px}.deposit-row{width:100%;display:flex;justify-content:space-between;align-items:center;gap:12px;text-align:left;padding:13px;border:1px solid #383838;border-radius:10px;background:#151515;color:#eee;cursor:pointer}.deposit-row:hover{border-color:#806a3d}.deposit-row-main,.deposit-row-side{display:flex;flex-direction:column;gap:5px;min-width:0}.deposit-row-main>b{font:800 16px Manrope;color:#f0d28c}.deposit-row-main small,.deposit-row-side small{font-size:9px;color:#999;overflow-wrap:anywhere}.deposit-row-side{align-items:flex-end;flex-shrink:0}.deposit-status{display:inline-flex;width:max-content;padding:5px 8px;border-radius:20px;font-size:8px;font-weight:900;letter-spacing:.7px;font-style:normal}.deposit-status.pending{background:#3a301c;color:#e9c978}.deposit-status.approved{background:#153324;color:#7ad6a2}.deposit-status.rejected{background:#3a2020;color:#ed9999}.deposit-empty{padding:22px 4px;color:#aaa;font-size:11px}.deposit-limit-note{margin:13px 0 0;color:#858078;font-size:9px;line-height:1.55}.deposit-modal-backdrop{position:fixed;inset:0;z-index:100;display:grid;place-items:center;padding:16px;background:#000c;backdrop-filter:blur(5px)}.deposit-modal{position:relative;width:min(100%,560px);max-height:90dvh;overflow:auto;padding:22px;border:1px solid #806a3d;border-radius:16px;background:linear-gradient(145deg,#242424,#151515);box-shadow:0 22px 80px #000b}.deposit-modal-close{position:absolute;right:13px;top:10px;border:0;background:transparent;color:#c9c2b5;font-size:27px;cursor:pointer}.deposit-modal h2{margin:0 0 10px;font:800 26px Manrope;color:#f0d28c}.deposit-detail-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:18px 0}.deposit-detail-grid>div{display:flex;flex-direction:column;gap:5px;padding:11px;border:1px solid #353535;border-radius:9px;background:#181818;min-width:0}.deposit-detail-grid small,.deposit-review-reason small,.deposit-evidence>small{font-size:8px;letter-spacing:1px;color:#a58d5b;font-weight:800}.deposit-detail-grid b{font-size:10px;color:#eee;overflow-wrap:anywhere}.deposit-detail-grid span{font-size:9px;color:#999}.break-all{word-break:break-all}.deposit-review-reason,.deposit-no-evidence{padding:12px;border:1px solid #3a352a;border-radius:9px;background:#1b1915;margin:12px 0}.deposit-review-reason p{font-size:10px;color:#d5c7a5;line-height:1.5;margin:7px 0 0;white-space:pre-wrap}.deposit-evidence{margin:16px 0;padding:12px;border:1px solid #3a352a;border-radius:10px;background:#191919}.deposit-evidence img{display:block;width:100%;max-height:420px;object-fit:contain;margin-top:10px;border-radius:7px;background:#fff}.deposit-evidence p,.deposit-no-evidence{font-size:9px;line-height:1.5;color:#aaa}.deposit-modal-done{width:100%;min-height:42px;margin-top:10px}.deposit-modal-done:hover{filter:brightness(1.15)}.deposit-review-actions{margin:15px 0;padding:13px;border:1px solid #51442b;border-radius:10px;background:#191712}.deposit-review-actions label{display:block;margin-bottom:7px;color:#d9c28e;font-size:10px;font-weight:800}.deposit-review-actions textarea{display:block;width:100%;min-height:76px;resize:vertical;padding:10px;border:1px solid #484033;border-radius:8px;background:#101010;color:#eee;font:11px inherit}.deposit-review-actions>p{font-size:9px;color:#aaa;margin:9px 0}.deposit-review-actions>p b{color:#f0d28c}.deposit-review-actions>div{display:grid;grid-template-columns:1fr 1.4fr;gap:8px}.deposit-review-actions button{min-height:40px;border-radius:8px;font-size:10px;font-weight:800;cursor:pointer}.deposit-review-actions button:disabled{opacity:.45;cursor:not-allowed}.deposit-reject{border:1px solid #854747;background:#351d1d;color:#f0aaaa}.deposit-approve{border:1px solid #806a3d;background:#382d1c;color:#f0d28c}.deposit-action-notice{padding:10px;border:1px solid #625332;border-radius:8px;background:#211d14;color:#e7d29e;font-size:10px;line-height:1.5;margin:10px 0}@media(max-width:600px){.deposit-toolbar{grid-template-columns:1fr 1fr}.deposit-toolbar input{grid-column:1/-1}.deposit-toolbar button{min-height:38px}.deposit-modal{padding:18px}.deposit-detail-grid{gap:8px}.deposit-row-main>b{font-size:14px}.deposit-review-actions>div{grid-template-columns:1fr}}
  `}</style>
  </main>;
}
