"use client";

import Link from "next/link";
import { ChangeEvent, FormEvent, useEffect, useState } from "react";

type Transaction = { posting_number: string; transaction_type: string; description: string; posted_at: string; change_units: string };
type DepositRequest = { id: string; amount_inr: number; reference_id: string; status: "PENDING" | "APPROVED" | "REJECTED"; submitted_at: string; reviewed_at?: string | null; review_reason?: string | null; has_screenshot: boolean };
type Panel = "deposit" | "deposits" | "transactions" | null;
type DepositSettings = { enabledAmounts: number[] };
const AMOUNTS = [100, 200, 500, 1000, 5000];
function labelFor(type: string) {
  const labels: Record<string, string> = { DEPOSIT_CREDIT: "Deposit credit", DEPOSIT_REVERSAL: "Deposit reversal", DEPOSIT_BONUS: "Deposit bonus", ATTENDANCE_BONUS: "Attendance bonus", ADMIN_BONUS: "Bonus credit", BET_STAKE: "Game stake", WINNING_PAYOUT: "Winning payout", LOSING_SETTLEMENT: "Game settlement", BET_REFUND: "Bet refund", SETTLEMENT_REVERSAL: "Settlement reversal", REFERRAL_COMMISSION: "Referral commission", AGENT_COMMISSION: "Agent commission", WITHDRAWAL_RESERVATION: "Withdrawal reserved", WITHDRAWAL_APPROVAL: "Withdrawal completed", WITHDRAWAL_RELEASE: "Withdrawal released", ADMIN_MANUAL_CREDIT: "Account credit", ADMIN_MANUAL_DEBIT: "Account debit", CORRECTION: "Account correction" };
  return labels[type] || type.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}
function formatDate(value: string) { return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }); }

export default function WalletPage() {
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [requests, setRequests] = useState<DepositRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);
  const [amount, setAmount] = useState(100);
  const [reference, setReference] = useState("");
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [depositSettings, setDepositSettings] = useState<DepositSettings>({ enabledAmounts: [] });
  const [settingsLoading, setSettingsLoading] = useState(false);

  async function loadDepositSettings() {
    setSettingsLoading(true);
    try { const response = await fetch("/api/wallet/deposit-settings", { credentials:"same-origin", cache:"no-store" }); const data = await response.json().catch(() => ({})); if (response.ok) { const enabledAmounts = Array.isArray(data.enabledAmounts) ? data.enabledAmounts.map(Number).filter((n:number)=>AMOUNTS.includes(n)) : []; setDepositSettings({ enabledAmounts }); if (enabledAmounts.length && !enabledAmounts.includes(amount)) setAmount(enabledAmounts[0]); } else setDepositSettings({ enabledAmounts: [] }); }
    finally { setSettingsLoading(false); }
  }

  async function refreshBalance() {
    try {
      const response = await fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.authenticated || !data.player) throw new Error(data.error || "Please log in again to refresh your balance.");
      setBalance(Number(data.player.balanceBC ?? 0));
      setMessage("Wallet balance refreshed.");
      setMessageError(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not refresh wallet balance.");
      setMessageError(true);
    }
  }

  async function loadDeposits() {
    const response = await fetch("/api/wallet/deposits", { credentials: "same-origin", cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (response.ok) setRequests(Array.isArray(data.requests) ? data.requests : []);
  }

  useEffect(() => {
    document.body.classList.add("wg-wallet-page");
    let active = true;
    Promise.all([
      fetch("/api/auth/me", { credentials: "same-origin", headers: { Accept: "application/json" } }),
      fetch("/api/wallet/transactions", { credentials: "same-origin", headers: { Accept: "application/json" } }),
      fetch("/api/wallet/deposits", { credentials: "same-origin", cache: "no-store" })
    ]).then(async ([profileResponse, historyResponse, depositResponse]) => {
      const [profile, history, deposits] = await Promise.all([profileResponse.json().catch(() => ({})), historyResponse.json().catch(() => ({})), depositResponse.json().catch(() => ({}))]);
      if (!active) return;
      if (!profileResponse.ok || !profile.authenticated) { setMessage("Please log in to view your wallet."); setMessageError(true); return; }
      setBalance(Number(profile.player?.balanceBC || 0));
      if (historyResponse.ok && history.authenticated) setTransactions(Array.isArray(history.transactions) ? history.transactions : []);
      else { setMessage(history.error || "Transaction history is temporarily unavailable."); setMessageError(true); }
      if (depositResponse.ok) setRequests(Array.isArray(deposits.requests) ? deposits.requests : []);
      else if (depositResponse.status !== 401) { setMessage(deposits.error || "Deposit requests are temporarily unavailable."); setMessageError(true); }
    }).catch(() => { if (active) { setMessage("Wallet information is temporarily unavailable."); setMessageError(true); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; document.body.classList.remove("wg-wallet-page"); };
  }, []);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] || null;
    if (file && file.size > 5 * 1024 * 1024) { setScreenshot(null); setMessage("Screenshot must be 5 MB or smaller."); setMessageError(true); event.target.value = ""; return; }
    if (file && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setScreenshot(null); setMessage("Use a JPG, PNG or WEBP screenshot."); setMessageError(true); event.target.value = ""; return; }
    setScreenshot(file); setMessage(""); setMessageError(false);
  }

  async function submitDeposit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSubmitting(true); setMessage(""); setMessageError(false);
    try {
      const form = new FormData(); form.set("amountInr", String(amount)); form.set("referenceId", reference.trim()); if (screenshot) form.set("screenshot", screenshot);
      const response = await fetch("/api/wallet/deposits", { method: "POST", body: form, credentials: "same-origin" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(data.error || "Deposit request could not be submitted."); setMessageError(true); return; }
      setMessage("Your request has been saved and is pending admin review. No BC has been added yet."); setReference(""); setScreenshot(null);
      const fileInput = document.getElementById("deposit-screenshot") as HTMLInputElement | null; if (fileInput) fileInput.value = "";
      await loadDeposits(); setPanel(null);
    } catch { setMessage("Network error. Please try again."); setMessageError(true); }
    finally { setSubmitting(false); }
  }

  return (
    <main className="wt-app wt-wallet-page">
      <header className="wt-header wallet-header"><Link className="wt-back" href="/profile">‹ <span>Back</span></Link><Link className="wt-brand" href="/"><span className="wt-brand-mark">W</span><span>WOO <b>TITAN</b></span></Link><span className="wallet-header-tag">MY WALLET</span></header>
      <section className="wallet-intro"><p className="wallet-eyebrow">PLAYER FINANCE CENTRE</p><h1>Your wallet,<br /><span>your control.</span></h1><p>Your BetCoin balance and wallet activity, all in one place.</p></section>
      <section className="wallet-balance-card"><div className="wallet-balance-top"><span>AVAILABLE PLAYABLE BALANCE</span><button type="button" className="wallet-live-dot" onClick={refreshBalance} disabled={loading}>↻ REFRESH</button></div><strong>{balance.toLocaleString("en-IN")} <small>BC</small></strong><div className="wallet-balance-bottom"><span>Only posted ledger transactions affect this balance.</span><span className="wallet-coin-mark">W</span></div></section>

      <section className="wallet-actions">
        <button className="wallet-action deposit-action" onClick={() => { setPanel("deposit"); setMessage(""); void loadDepositSettings(); }}><span className="action-icon">＋</span><strong>Deposit</strong><small>Submit a payment request</small><b>OPEN →</b></button>
        <button className="wallet-action" onClick={() => setPanel("deposits")}><span className="action-icon">◷</span><strong>Deposit history</strong><small>Track request status</small><b>{requests.length} REQUESTS →</b></button>
        <button className="wallet-action wide-action" onClick={() => setPanel("transactions")}><span className="action-icon">⌁</span><span className="action-copy"><strong>Transaction history</strong><small>View your latest posted wallet activity</small></span><b>VIEW →</b></button>
      </section>
      <div className="wallet-info"><span>ⓘ</span><p>Deposit requests are reviewed by an administrator. Submitting a request does not add BC to your balance. Never transfer money until the official payment QR is available.</p></div>
      {message && <p role="status" className={`wallet-feedback ${messageError ? "error" : "success"}`}>{message} {message.includes("log in") && <Link href="/login">Log in</Link>}</p>}
      {loading && <p className="wallet-loading">Loading your wallet records…</p>}
      <footer className="wallet-footer">WOO TITAN <span>•</span> SECURE WALLET RECORDS</footer>

      {panel && <div className="wallet-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !submitting) setPanel(null); }}>
        <section className="wallet-modal" role="dialog" aria-modal="true" aria-labelledby="wallet-modal-title">
          <div className="modal-heading"><div><p className="wallet-eyebrow">WOO TITAN WALLET</p><h2 id="wallet-modal-title">{panel === "deposit" ? "New deposit request" : panel === "deposits" ? "Deposit activity" : "Transaction history"}</h2></div><button className="modal-close" aria-label="Close popup" onClick={() => !submitting && setPanel(null)}>×</button></div>
          {panel === "deposit" && <>
            {settingsLoading ? <div className="wallet-qr-notice"><div className="wallet-qr-icon">◌</div><div><strong>Checking payment availability…</strong><p>Please wait while we load the current deposit settings.</p></div></div> : depositSettings.enabledAmounts.includes(amount) ? <div className="wallet-live-qr"><p>OFFICIAL PAYMENT QR · ₹{amount.toLocaleString("en-IN")}</p><img src={`/api/wallet/deposit-settings/qr?amount=${amount}`} alt={`Official payment QR for ₹${amount.toLocaleString("en-IN")}`}/><small>Scan this QR using your payment app. Verify the payee details before sending any payment.</small></div> : <div className="wallet-qr-notice"><div className="wallet-qr-icon">▦</div><div><strong>No deposit amounts are currently available</strong><p>The administrator has not enabled any payment QR. Please do not transfer money. Try again later.</p></div></div>}
            {depositSettings.enabledAmounts.length > 0 && !settingsLoading && <form onSubmit={submitDeposit} className="wallet-deposit-form">
              <div className="wallet-field-label"><span>SELECT DEPOSIT AMOUNT</span><small>INR</small></div>
              <div className="wallet-amount-grid">{AMOUNTS.filter(value => depositSettings.enabledAmounts.includes(value)).map(value => <button type="button" key={value} className={`wallet-amount-option ${amount === value ? "selected" : ""}`} onClick={() => setAmount(value)} aria-pressed={amount === value}><span>₹</span>{value.toLocaleString("en-IN")}{amount === value && <i>✓</i>}</button>)}</div>
              <label className="wallet-input-label" htmlFor="deposit-reference">PAYMENT REFERENCE ID / UTR</label>
              <input id="deposit-reference" className="wallet-text-input" required minLength={4} maxLength={100} value={reference} onChange={e => setReference(e.target.value)} placeholder="Enter your UTR or reference ID" autoComplete="off" />
              <label className="wallet-input-label" htmlFor="deposit-screenshot">PAYMENT SCREENSHOT <small>OPTIONAL</small></label>
              <label className="wallet-upload-box" htmlFor="deposit-screenshot"><span className="wallet-upload-icon">↑</span><span><strong>{screenshot ? screenshot.name : "Tap to upload screenshot"}</strong><small>JPG, PNG or WEBP · Maximum 5 MB</small></span><b>{screenshot ? "READY" : "BROWSE"}</b></label>
              <input id="deposit-screenshot" className="wallet-file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={onFileChange} />
              <button type="submit" className="wallet-submit-button" disabled={submitting}>{submitting ? "SAVING REQUEST…" : "SUBMIT DEPOSIT REQUEST  →"}</button>
            </form>}
            {depositSettings.enabledAmounts.length > 0 && !settingsLoading && <div className="wallet-security-hint"><span>ⓘ</span><p>Reference IDs can only be submitted once across the platform. Screenshots are intended for temporary verification; deposit history is retained.</p></div>}
            {message && <p role="status" className={`wallet-feedback ${messageError ? "error" : "success"}`}>{message}</p>}
          </>}
          {panel === "deposits" && <div className="modal-records">{loading ? <p className="wallet-empty">Loading deposit activity…</p> : requests.length === 0 ? <div className="wallet-empty"><span>◷</span><strong>No deposit requests yet</strong><small>Your submitted requests and their review status will appear here.</small></div> : requests.map(req => <article className="wallet-record" key={req.id}><div className="wallet-record-main"><div><strong>₹{Number(req.amount_inr).toLocaleString("en-IN")}</strong><small>REF: {req.reference_id}</small></div><span className={`wallet-status ${req.status.toLowerCase()}`}>{req.status}</span></div><div className="wallet-record-meta"><span>{formatDate(req.submitted_at)}</span><span>{req.has_screenshot ? "▣ Screenshot attached" : "No screenshot"}</span></div>{req.review_reason && <p className="wallet-review-note">Review note: {req.review_reason}</p>}</article>)}</div>}
          {panel === "transactions" && <div className="modal-records">{loading ? <p className="wallet-empty">Loading wallet history…</p> : transactions.length === 0 ? <div className="wallet-empty"><span>⌁</span><strong>No posted transactions</strong><small>Completed wallet activity will be listed here.</small></div> : transactions.map(tx => { const value = Number(tx.change_units || 0); const positive = value > 0; return <article className="wallet-record" key={tx.posting_number}><div className="wallet-record-main"><div><strong>{labelFor(tx.transaction_type)}</strong><small>{tx.description}</small></div><b className={positive ? "wallet-positive" : value < 0 ? "wallet-negative" : ""}>{positive ? "+" : ""}{value.toLocaleString("en-IN")} BC</b></div><div className="wallet-record-meta"><span>{formatDate(tx.posted_at)}</span><span>POSTING #{tx.posting_number}</span></div></article>; })}</div>}
        </section>
      </div>}
      <style jsx>{`
        .wt-wallet-page{max-width:620px;padding-bottom:35px}.wallet-header{height:64px;border-bottom:1px solid #ffffff10}.wallet-header-tag{font-size:8px;letter-spacing:1.6px;color:#b6aa8e}.wallet-intro{padding:28px 2px 18px}.wallet-eyebrow{margin:0 0 7px;color:#d9b45d;font-size:9px;font-weight:900;letter-spacing:2px}.wallet-intro h1{font:800 clamp(31px,8vw,43px)/1.05 Manrope,sans-serif;letter-spacing:-1.7px;margin:0;color:#f8f5ed}.wallet-intro h1 span{color:#e5bd62}.wallet-intro>p:last-child{color:#a8a49a;font-size:11px;line-height:1.65;margin:11px 0 0}.wallet-balance-card{position:relative;overflow:hidden;padding:19px;border:1px solid #5c4b2b;border-radius:18px;background:radial-gradient(ellipse at 92% 0%,#5a4825 0,transparent 47%),linear-gradient(115deg,#29271f,#171717 75%);box-shadow:0 13px 35px #0005;margin-bottom:17px}.wallet-balance-top,.wallet-balance-bottom{display:flex;align-items:center;justify-content:space-between;gap:10px}.wallet-balance-top>span:first-child{font-size:8px;letter-spacing:1.5px;color:#c6b991;font-weight:800}.wallet-live-dot{padding:5px 8px;border:1px solid #ffffff18;border-radius:20px;background:#ffffff08;font-size:8px;color:#65d29b;letter-spacing:1px;cursor:pointer}.wallet-live-dot:disabled{opacity:.5;cursor:wait}.wallet-balance-card>strong{display:block;margin:13px 0;color:#f4d78b;font:800 clamp(35px,9vw,45px)/1 Manrope,sans-serif}.wallet-balance-card>strong small{font-size:13px}.wallet-balance-bottom{border-top:1px solid #ffffff12;padding-top:11px;color:#9d998f;font-size:9px}.wallet-coin-mark{display:grid;place-items:center;width:28px;height:28px;border-radius:9px;background:linear-gradient(145deg,#f4d78b,#a8792d);color:#21190b;font:900 16px Manrope}.wallet-actions{display:grid;grid-template-columns:1fr 1fr;gap:10px}.wallet-action{display:flex;flex-direction:column;align-items:flex-start;min-height:145px;padding:14px;border:1px solid #494236;border-radius:14px;background:linear-gradient(145deg,#282722,#1c1c1c);color:#eee8dc;text-align:left;cursor:pointer}.wallet-action.deposit-action{border-color:#9a783c;background:radial-gradient(circle at 90% 0%,#57432366,transparent 60%),linear-gradient(145deg,#30291c,#1c1c1c)}.action-icon{display:grid;place-items:center;width:35px;height:35px;margin-bottom:12px;border-radius:10px;background:linear-gradient(145deg,#f4d78b,#b47a20);color:#211708;font-size:21px}.wallet-action strong{font:800 13px Manrope}.wallet-action small{margin-top:5px;color:#a7a095;font-size:9px;line-height:1.4}.wallet-action>b{margin-top:auto;padding-top:12px;color:#e8c875;font-size:8px;letter-spacing:1px}.wide-action{grid-column:1/-1;min-height:76px;display:grid;grid-template-columns:35px 1fr auto;align-items:center;gap:11px}.wide-action .action-icon{margin:0}.action-copy{display:grid;gap:5px}.wide-action>b{margin:0;padding:0}.wallet-info{display:flex;gap:9px;margin-top:13px;padding:12px;border:1px solid #ffffff12;border-radius:11px;background:#222;color:#a7a095}.wallet-info>span{color:#d8b65e}.wallet-info p{margin:0;font-size:9px;line-height:1.55}.wallet-feedback{padding:11px;border-radius:9px;font-size:10px;line-height:1.5;overflow-wrap:anywhere}.wallet-feedback.success{background:#14271f;border:1px solid #28523d;color:#a6e0bd}.wallet-feedback.error{background:#2a1919;border:1px solid #633737;color:#f0b0a8}.wallet-feedback a{color:#f1d58d;text-decoration:underline}.wallet-loading,.wallet-empty{padding:20px 12px;text-align:center;color:#a39e92;font-size:10px}.wallet-footer{text-align:center;padding:20px 0 5px;color:#716c61;font-size:8px;letter-spacing:1.5px}.wallet-footer span{color:#d7b35f;padding:0 5px}
        .wallet-live-qr{margin-bottom:15px;padding:13px;border:1px solid #76603a;border-radius:12px;background:#211d14;text-align:center}.wallet-live-qr>p{margin:0 0 10px;color:#e8c875;font-size:8px;font-weight:900;letter-spacing:1.5px}.wallet-live-qr img{display:block;width:min(100%,260px);max-height:260px;object-fit:contain;margin:auto;padding:8px;border-radius:9px;background:#fff}.wallet-live-qr small{display:block;margin:10px auto 0;max-width:300px;color:#b8ad96;font-size:8px;line-height:1.5}.wallet-modal-backdrop{position:fixed;z-index:1000;inset:0;display:flex;align-items:center;justify-content:center;padding:16px;background:#000c;backdrop-filter:blur(5px)}.wallet-modal{width:min(100%,500px);max-height:min(88dvh,780px);overflow:auto;padding:18px;border:1px solid #76603a;border-radius:18px;background:linear-gradient(145deg,#262522,#171717);box-shadow:0 24px 80px #000b;color:#eee8dc}.modal-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:16px}.modal-heading .wallet-eyebrow{font-size:8px}.modal-heading h2{margin:0;color:#f5e7c2;font:800 20px Manrope}.modal-close{flex:none;width:34px;height:34px;border:1px solid #514a3c;border-radius:10px;background:#191919;color:#e8d5a5;font-size:23px;line-height:1;cursor:pointer}.wallet-qr-notice{display:flex;align-items:center;gap:11px;padding:12px;border:1px dashed #79613a;border-radius:12px;background:#282317;margin-bottom:16px}.wallet-qr-icon{flex:0 0 37px;height:37px;display:grid;place-items:center;border-radius:10px;background:#42351e;color:#f1d58d;font-size:22px}.wallet-qr-notice strong{font-size:10px;color:#f0d58f}.wallet-qr-notice p{font-size:9px;line-height:1.5;color:#b8ad96;margin:4px 0 0}.wallet-field-label{display:flex;justify-content:space-between;color:#c8c1b3;font-size:8px;letter-spacing:1.2px;font-weight:900;margin:0 0 8px}.wallet-field-label small{color:#9c8a62}.wallet-amount-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:15px}.wallet-amount-option{position:relative;min-height:51px;border:1px solid #44413a;border-radius:10px;background:#151515;color:#e8e2d5;font:800 13px Manrope}.wallet-amount-option>span{font-size:10px;color:#c6a65f;margin-right:2px}.wallet-amount-option.selected{border-color:#e5bd62;background:linear-gradient(145deg,#3a301d,#272116);color:#f5d98e}.wallet-amount-option i{position:absolute;right:6px;top:5px;font-style:normal;font-size:8px;color:#f5d98e}.wallet-input-label{display:block;margin:13px 0 7px;color:#c8c1b3;font-size:8px;letter-spacing:1.2px;font-weight:900}.wallet-input-label small{margin-left:5px;color:#8e887d;font-size:7px}.wallet-text-input{width:100%;height:45px;padding:0 12px;border:1px solid #45413a;border-radius:9px;outline:none;background:#141414;color:#fff;font-size:11px}.wallet-text-input:focus{border-color:#d7b35f}.wallet-text-input::placeholder{color:#77736c}.wallet-file-input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}.wallet-upload-box{min-height:60px;display:flex;align-items:center;gap:10px;padding:9px 11px;border:1px dashed #565044;border-radius:10px;background:#171717;cursor:pointer}.wallet-upload-icon{width:34px;height:34px;display:grid;place-items:center;border-radius:9px;background:#332b1d;color:#e8c875;font-size:20px}.wallet-upload-box>span:nth-child(2){display:flex;flex:1;min-width:0;flex-direction:column;gap:4px}.wallet-upload-box strong{font-size:9px;color:#e8e2d5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wallet-upload-box small{font-size:8px;color:#8f8b83}.wallet-upload-box>b{font-size:8px;color:#e6c575;letter-spacing:1px}.wallet-submit-button{width:100%;min-height:47px;margin-top:14px;border:0;border-radius:10px;background:linear-gradient(110deg,#f4d78b,#c6963e);color:#21190b;font-size:10px;font-weight:900;letter-spacing:.5px}.wallet-submit-button:disabled{opacity:.6;cursor:wait}.wallet-security-hint{display:flex;gap:8px;margin-top:12px;padding:10px;border-radius:9px;background:#171717;color:#a7a095}.wallet-security-hint>span{color:#d8b65e;font-size:13px}.wallet-security-hint p{font-size:8px;line-height:1.6;margin:0}.modal-records{display:grid;gap:8px;max-height:65dvh;overflow:auto}.wallet-record{padding:12px;border:1px solid #393833;border-radius:11px;background:#171717}.wallet-record-main{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}.wallet-record-main>div{display:flex;min-width:0;flex-direction:column;gap:5px}.wallet-record-main strong{font-size:10px;color:#eee8dc;overflow-wrap:anywhere}.wallet-record-main small{font-size:8px;color:#969187;overflow-wrap:anywhere}.wallet-record-main>b{white-space:nowrap;font:800 11px Manrope;color:#e8d59f}.wallet-record-meta{display:flex;justify-content:space-between;gap:8px;margin-top:10px;padding-top:8px;border-top:1px solid #ffffff0c;color:#8e8a81;font-size:8px}.wallet-status{flex-shrink:0;padding:5px 8px;border-radius:20px;font-size:7px;font-weight:900;letter-spacing:.8px}.wallet-status.pending{background:#3a301c;color:#e9c978}.wallet-status.approved{background:#153324;color:#7ad6a2}.wallet-status.rejected{background:#3a2020;color:#ed9999}.wallet-review-note{margin:9px 0 0;color:#c3a96e;font-size:9px;line-height:1.5}.wallet-positive{color:#6bd49a!important}.wallet-negative{color:#ef8989!important}.wallet-empty{display:flex;flex-direction:column;align-items:center;gap:7px;padding:24px 12px;border:1px dashed #41403b;border-radius:11px;text-align:center;color:#a39e92}.wallet-empty>span{font-size:22px;color:#c9a858}.wallet-empty strong{font-size:11px;color:#e5dfd2}.wallet-empty small{font-size:9px;line-height:1.5;max-width:240px}
        @media(max-width:380px){.wallet-modal{padding:14px}.wallet-actions{gap:7px}.wallet-action{padding:11px}.wallet-amount-grid{gap:6px}.wallet-amount-option{font-size:12px;min-height:48px}.wallet-record-meta{font-size:7px}}
      `}</style>
    </main>
  );
}
