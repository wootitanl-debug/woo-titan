"use client";

import Link from "next/link";
import { ChangeEvent, FormEvent, useEffect, useState } from "react";

type Player = { balanceBC?: number };
type Transaction = { posting_number: string; transaction_type: string; description: string; posted_at: string; change_units: string };
type DepositRequest = { id: string; amount_inr: number; reference_id: string; status: "PENDING" | "APPROVED" | "REJECTED"; submitted_at: string; reviewed_at?: string | null; review_reason?: string | null; has_screenshot: boolean };
const AMOUNTS = [100, 200, 500, 1000, 5000];

function labelFor(type: string) {
  const labels: Record<string, string> = { DEPOSIT_CREDIT: "Deposit credit", DEPOSIT_REVERSAL: "Deposit reversal", DEPOSIT_BONUS: "Deposit bonus", ATTENDANCE_BONUS: "Attendance bonus", ADMIN_BONUS: "Bonus credit", BET_STAKE: "Game stake", WINNING_PAYOUT: "Winning payout", LOSING_SETTLEMENT: "Game settlement", BET_REFUND: "Bet refund", SETTLEMENT_REVERSAL: "Settlement reversal", REFERRAL_COMMISSION: "Referral commission", AGENT_COMMISSION: "Agent commission", WITHDRAWAL_RESERVATION: "Withdrawal reserved", WITHDRAWAL_APPROVAL: "Withdrawal completed", WITHDRAWAL_RELEASE: "Withdrawal released", ADMIN_MANUAL_CREDIT: "Account credit", ADMIN_MANUAL_DEBIT: "Account debit", CORRECTION: "Account correction" };
  return labels[type] || type.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

export default function WalletPage() {
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [requests, setRequests] = useState<DepositRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [amount, setAmount] = useState("100");
  const [reference, setReference] = useState("");
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
      if (!profileResponse.ok || !profile.authenticated) { setMessage("Please log in to view your wallet."); return; }
      setBalance(Number(profile.player?.balanceBC || 0));
      if (!historyResponse.ok || !history.authenticated) setMessage(history.error || "Transaction history is temporarily unavailable.");
      else setTransactions(Array.isArray(history.transactions) ? history.transactions : []);
      if (depositResponse.ok) setRequests(Array.isArray(deposits.requests) ? deposits.requests : []);
      else if (depositResponse.status !== 401) setMessage(deposits.error || "Deposit requests are temporarily unavailable.");
    }).catch(() => { if (active) setMessage("Wallet information is temporarily unavailable."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; document.body.classList.remove("wg-wallet-page"); };
  }, []);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] || null;
    if (file && file.size > 5 * 1024 * 1024) { setScreenshot(null); setMessage("Screenshot must be 5 MB or smaller."); event.target.value = ""; return; }
    if (file && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setScreenshot(null); setMessage("Use a JPG, PNG or WEBP screenshot."); event.target.value = ""; return; }
    setScreenshot(file);
    setMessage("");
  }

  async function submitDeposit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSubmitting(true); setMessage("");
    try {
      const form = new FormData(); form.set("amountInr", amount); form.set("referenceId", reference.trim()); if (screenshot) form.set("screenshot", screenshot);
      const response = await fetch("/api/wallet/deposits", { method: "POST", body: form, credentials: "same-origin" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(data.error || "Deposit request could not be submitted."); return; }
      setMessage("Deposit request submitted successfully. It is pending admin review."); setReference(""); setScreenshot(null);
      const fileInput = document.getElementById("deposit-screenshot") as HTMLInputElement | null; if (fileInput) fileInput.value = "";
      await loadDeposits();
    } catch { setMessage("Network error. Please try again."); }
    finally { setSubmitting(false); }
  }

  return (
    <main className="wg-wallet-shell">
      <header className="wg-topbar" style={{ margin: "-18px -14px 18px" }}><Link className="wg-back" href="/profile" aria-label="Back to profile">‹</Link><Link className="wg-brand" href="/"><span className="wg-mark">W</span><span>WOO <span>TITAN</span></span></Link><span className="wg-top-label">MY WALLET</span></header>
      <section className="wg-page-intro"><p className="wg-kicker">PLAYER WALLET</p><h1>Wallet <span>History</span></h1><p>Your BetCoin balance and confirmed wallet transactions.</p></section>
      <section className="wg-balance-card" aria-label="Available BetCoin balance"><span>PLAYABLE BALANCE</span><strong>{balance.toLocaleString("en-IN")} <small>BC</small></strong><div className="wg-balance-caption">Live balance from your wallet account</div><div className="wg-wallet-hero-orb" aria-hidden="true">₿</div></section>

      <section className="wg-panel" style={{ marginBottom: 14 }}>
        <div className="wg-section-heading"><span className="wg-step">01</span><div><p className="wg-kicker">ADD FUNDS REQUEST</p><h2>Submit deposit request</h2><p>Choose an amount and enter the payment reference / UTR.</p></div></div>
        <form onSubmit={submitDeposit} style={{ display: "grid", gap: 12 }}>
          <label style={{ display: "grid", gap: 7, fontSize: 12, color: "#ddd" }}>Deposit amount
            <select value={amount} onChange={e => setAmount(e.target.value)} style={{ width: "100%", minHeight: 44, borderRadius: 9, border: "1px solid #49443a", background: "#171717", color: "#f5e8c7", padding: "0 12px" }}>{AMOUNTS.map(v => <option key={v} value={v}>₹{v.toLocaleString("en-IN")}</option>)}</select>
          </label>
          <label style={{ display: "grid", gap: 7, fontSize: 12, color: "#ddd" }}>Payment reference ID / UTR
            <input required minLength={4} maxLength={100} value={reference} onChange={e => setReference(e.target.value)} placeholder="Enter your reference ID" autoComplete="off" style={{ width: "100%", minHeight: 44, borderRadius: 9, border: "1px solid #49443a", background: "#171717", color: "#fff", padding: "0 12px" }} />
          </label>
          <label style={{ display: "grid", gap: 7, fontSize: 12, color: "#ddd" }}>Payment screenshot <span style={{ color: "#aaa", fontSize: 10 }}>Optional · JPG, PNG or WEBP · maximum 5 MB · deleted after 7 days</span>
            <input id="deposit-screenshot" type="file" accept="image/jpeg,image/png,image/webp" onChange={onFileChange} style={{ width: "100%", color: "#ccc", fontSize: 11 }} />
          </label>
          {screenshot && <p style={{ margin: 0, color: "#b8d9c2", fontSize: 10 }}>Selected: {screenshot.name}</p>}
          <button type="submit" disabled={submitting} style={{ minHeight: 44, border: 0, borderRadius: 9, background: "linear-gradient(110deg,#f4d78b,#d5a746)", color: "#201707", fontWeight: 900 }}>{submitting ? "Submitting…" : "Submit deposit request"}</button>
        </form>
        <div className="wg-info-note" style={{ marginTop: 12 }}><span>ⓘ</span><p>Submitting a request does not add BC. Admin review is required. Your reference ID can only be submitted once.</p></div>
        {message && <p role="status" className="wg-message" style={{ overflowWrap: "anywhere" }}>{message} {message.includes("log in") && <Link href="/login">Log in</Link>}</p>}
      </section>

      <section className="wg-panel" style={{ marginBottom: 14 }}>
        <div className="wg-section-heading"><span className="wg-step">02</span><div><p className="wg-kicker">REQUEST TRACKER</p><h2>My deposit requests</h2><p>Latest 50 submitted requests.</p></div></div>
        {loading ? <p className="wg-muted">Loading requests…</p> : requests.length === 0 ? <div className="wg-info-note"><span>ⓘ</span><p>You have not submitted any deposit requests yet.</p></div> : <div className="wg-request-list">{requests.map(req => <article className="wg-request-row" key={req.id}><div><strong>₹{Number(req.amount_inr).toLocaleString("en-IN")} deposit request</strong><div className="wg-helper">Ref: {req.reference_id}</div></div><span className={`request-status ${req.status.toLowerCase()}`}>{req.status}</span><small>{new Date(req.submitted_at).toLocaleString("en-IN")} {req.has_screenshot ? "· Screenshot attached" : "· No screenshot"}{req.review_reason ? ` · ${req.review_reason}` : ""}</small></article>)}</div>}
      </section>

      <section className="wg-panel"><div className="wg-section-heading"><span className="wg-step">03</span><div><p className="wg-kicker">ACCOUNT ACTIVITY</p><h2>Transaction history</h2><p>Latest 50 posted transactions affecting your playable balance.</p></div></div>
        {loading ? <p className="wg-muted">Loading wallet history…</p> : transactions.length === 0 ? <div className="wg-info-note"><span>ⓘ</span><p>No posted wallet transactions yet. When a valid transaction is posted, it will appear here.</p></div> : <div className="wg-request-list">{transactions.map(tx => { const value = Number(tx.change_units || 0); const positive = value > 0; return <article className="wg-request-row" key={tx.posting_number}><div><strong>{labelFor(tx.transaction_type)}</strong><div className="wg-helper">{tx.description}</div></div><strong style={{ color: positive ? "var(--wg-green)" : value < 0 ? "var(--wg-red)" : "var(--wg-muted)" }}>{positive ? "+" : ""}{value.toLocaleString("en-IN")} BC</strong><small>{new Date(tx.posted_at).toLocaleString("en-IN")} · Ref #{tx.posting_number}</small></article>; })}</div>}
      </section>
      <div className="wg-wallet-security-note"><span>♢</span><p>History is read-only. Only successfully posted ledger transactions are shown. Deposit requests require admin review and do not directly change BC.</p></div>
    </main>
  );
}
