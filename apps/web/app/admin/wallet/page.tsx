"use client";
import { useCallback, useEffect, useState } from "react";
import "../admin.css";

type Summary = { wallet_count: number; player_count: number; playable_units: string; withdrawable_units: string; wagering_locked_units: string; withdrawal_reserved_units: string };
type Wallet = { wallet_id: string; wallet_status: string; created_at: string; public_id: string; account_status: string; display_name: string; mobile_e164: string | null; playable_units: string; withdrawable_units: string; wagering_locked_units: string; withdrawal_reserved_units: string };
type Tx = { id: string; posting_number: string; transaction_type: string; description: string; reason: string | null; reference_type: string | null; reference_id: string | null; posted_at: string; public_id: string; display_name: string; change_units: string };
type Data = { summary: Summary; wallets: Wallet[]; transactions: Tx[] };
const number = (v: string | number | null | undefined) => Number(v || 0).toLocaleString("en-IN");
const date = (v: string | null | undefined) => v ? new Date(v).toLocaleString("en-IN") : "—";

export default function AdminWalletPage() {
  const [data, setData] = useState<Data | null>(null);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedPlayer, setSelectedPlayer] = useState<Wallet | null>(null);
  const [direction, setDirection] = useState<"CREDIT" | "DEBIT">("CREDIT");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [review, setReview] = useState(false);
  const [posting, setPosting] = useState(false);
  const [adjustmentError, setAdjustmentError] = useState("");
  const [success, setSuccess] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/admin/wallet?q=${encodeURIComponent(q)}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load wallet records.");
      setData(result);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load wallet records."); }
    finally { setLoading(false); }
  }, [q]);
  useEffect(() => { const timer = setTimeout(() => { void load(); }, 250); return () => clearTimeout(timer); }, [load]);

  const choosePlayer = (w: Wallet) => {
    setSelectedPlayer(w); setReview(false); setAdjustmentError(""); setSuccess("");
  };
  const reviewAdjustment = () => {
    setAdjustmentError(""); setSuccess("");
    const units = Number(amount);
    if (!selectedPlayer) return setAdjustmentError("Select a player from the wallet list first.");
    if (!/^\d+$/.test(amount) || !Number.isSafeInteger(units) || units <= 0) return setAdjustmentError("Enter a positive whole number of BC units.");
    if (reason.trim().length < 8) return setAdjustmentError("Enter a reason of at least 8 characters.");
    if (direction === "DEBIT" && units > Number(selectedPlayer.playable_units)) return setAdjustmentError("The amount is greater than this player's current playable BC balance.");
    setReview(true);
  };
  const postAdjustment = async () => {
    if (!selectedPlayer || posting) return;
    setPosting(true); setAdjustmentError("");
    try {
      const response = await fetch("/api/admin/wallet", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerPublicId: selectedPlayer.public_id, direction, amountUnits: Number(amount), reason: reason.trim(), idempotencyKey: crypto.randomUUID() })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The adjustment could not be posted.");
      setSuccess(`Adjustment posted successfully. Ledger posting #${result.transaction.posting_number} · Transaction ${result.transaction.id}`);
      setAmount(""); setReason(""); setReview(false);
      await load();
    } catch (e) { setAdjustmentError(e instanceof Error ? e.message : "The adjustment could not be posted."); }
    finally { setPosting(false); }
  };

  return <main className="wt-admin"><section className="wt-admin-main">
    <header className="wt-admin-topbar"><a href="/admin" className="wt-admin-breadcrumb">‹ ADMIN CONSOLE <span>/</span> <b>WALLET &amp; BC</b></a><a href="/admin" className="wt-admin-outline-button" style={{ width: "auto", textDecoration: "none" }}>Dashboard</a></header>
    <div className="wt-admin-content">
      <div className="wt-admin-heading-row"><div><p className="wt-admin-eyebrow">FINANCE OPERATIONS</p><h1>Wallet &amp; BC</h1><p className="wt-admin-subtitle">Player wallet balances, account buckets and posted ledger activity.</p></div><button className="wt-admin-outline-button" style={{ width: "auto" }} onClick={() => void load()}>↻ Refresh</button></div>
      {error && <div className="wt-admin-notice">{error}</div>}
      <div className="wt-admin-stats">
        <article className="wt-admin-stat"><div className="wt-admin-stat-top"><span>Player wallets</span><i>◇</i></div><strong>{data ? number(data.summary.wallet_count) : "—"}</strong><small>Wallet accounts created</small></article>
        <article className="wt-admin-stat"><div className="wt-admin-stat-top"><span>Players with wallets</span><i>♙</i></div><strong>{data ? number(data.summary.player_count) : "—"}</strong><small>Unique player accounts</small></article>
        <article className="wt-admin-stat"><div className="wt-admin-stat-top"><span>Playable BC</span><i>◆</i></div><strong>{data ? number(data.summary.playable_units) : "—"}</strong><small>Available game balance</small></article>
        <article className="wt-admin-stat"><div className="wt-admin-stat-top"><span>Other BC buckets</span><i>▤</i></div><strong>{data ? number(Number(data.summary.withdrawable_units) + Number(data.summary.wagering_locked_units) + Number(data.summary.withdrawal_reserved_units)) : "—"}</strong><small>Withdrawable, locked and reserved</small></article>
      </div>
      <section className="wt-admin-panel" style={{ marginBottom: 14 }}><div className="wt-admin-panel-heading"><div><h2>Manual BC Adjustment</h2><p>Admin-only credit or debit to a player's playable BC balance. Every adjustment is recorded in the immutable ledger.</p></div><span className="wt-admin-role-pill">CONTROLLED POSTING</span></div>
        <div className="wt-adjust-form">
          <div className="wt-adjust-selected"><span>SELECTED PLAYER</span>{selectedPlayer ? <><b>{selectedPlayer.display_name}</b><small>ID: {selectedPlayer.public_id} · {selectedPlayer.mobile_e164 || "No mobile"}</small><strong>{number(selectedPlayer.playable_units)} BC playable balance</strong></> : <p>Choose a player using the Select button in the Player Wallets list below.</p>}</div>
          <div className="wt-adjust-direction"><button type="button" className={direction === "CREDIT" ? "active" : ""} onClick={() => { setDirection("CREDIT"); setReview(false); }}>Credit BC</button><button type="button" className={direction === "DEBIT" ? "active" : ""} onClick={() => { setDirection("DEBIT"); setReview(false); }}>Debit BC</button></div>
          <label>AMOUNT (WHOLE BC UNITS)<input type="number" min="1" step="1" inputMode="numeric" value={amount} onChange={e => { setAmount(e.target.value); setReview(false); }} placeholder="Enter BC amount" /></label>
          <label>MANDATORY REASON<textarea value={reason} onChange={e => { setReason(e.target.value); setReview(false); }} minLength={8} maxLength={500} rows={3} placeholder="Explain why this manual adjustment is required (8–500 characters)." /></label>
          {adjustmentError && <div className="wt-adjust-error" role="alert">{adjustmentError}</div>}
          {success && <div className="wt-adjust-success" role="status">{success}</div>}
          {!review ? <button className="wt-adjust-review" type="button" onClick={reviewAdjustment} disabled={!selectedPlayer || posting}>Review adjustment</button> : <div className="wt-adjust-confirm"><b>Confirm this ledger adjustment</b><p>{direction === "CREDIT" ? "Credit" : "Debit"} <strong>{number(amount)} BC</strong> {direction === "CREDIT" ? "to" : "from"} <strong>{selectedPlayer?.display_name}</strong> (ID {selectedPlayer?.public_id}).</p><p>Reason: {reason.trim()}</p><div><button type="button" onClick={() => setReview(false)} disabled={posting}>Cancel</button><button type="button" onClick={() => void postAdjustment()} disabled={posting}>{posting ? "Posting…" : "Confirm & Post"}</button></div></div>}
          <small className="wt-adjust-note">No real-money payment is processed. Posting uses the double-entry ledger and a debit cannot reduce playable BC below zero.</small>
        </div>
      </section>
      <section className="wt-admin-panel" style={{ marginBottom: 14 }}><div className="wt-admin-panel-heading"><div><h2>Wallet Account Breakdown</h2><p>Snapshot balances by accounting class · BC units</p></div><span className="wt-admin-role-pill">READ ONLY</span></div>
        <div className="wt-wallet-breakdown">{[["Withdrawable",data?.summary.withdrawable_units],["Wagering locked",data?.summary.wagering_locked_units],["Withdrawal reserved",data?.summary.withdrawal_reserved_units]].map(([label,value])=><div className="wt-wallet-bucket" key={String(label)}><span>{label}</span><b>{data ? number(value as string) : "—"} BC</b></div>)}</div>
      </section>
      <section className="wt-admin-panel" style={{ marginBottom: 14 }}><div className="wt-admin-panel-heading"><div><h2>Player Wallets</h2><p>Search by player ID, mobile or display name · latest 100 matching wallets</p></div><span className="wt-admin-role-pill">{data?.wallets.length ?? 0} RECORDS</span></div>
        <div className="wt-wallet-toolbar"><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search player ID, mobile or name…"/><button onClick={()=>void load()}>Search</button></div>
        {loading ? <p className="wt-wallet-empty">Loading wallet records…</p> : !data?.wallets.length ? <p className="wt-wallet-empty">No player wallet records match this search.</p> : <div className="wt-wallet-table-wrap"><table className="wt-wallet-table"><thead><tr><th>PLAYER</th><th>PLAYABLE</th><th>WITHDRAWABLE</th><th>LOCKED</th><th>RESERVED</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{data.wallets.map(w=><tr key={w.wallet_id}><td><b>{w.display_name}</b><small>ID: {w.public_id} · {w.mobile_e164 || "No mobile"}</small></td><td>{number(w.playable_units)} BC</td><td>{number(w.withdrawable_units)} BC</td><td>{number(w.wagering_locked_units)} BC</td><td>{number(w.withdrawal_reserved_units)} BC</td><td><span className="wt-wallet-status">{w.wallet_status}</span></td><td><button className="wt-wallet-select" type="button" onClick={()=>choosePlayer(w)}>{selectedPlayer?.wallet_id === w.wallet_id ? "Selected" : "Select"}</button></td></tr>)}</tbody></table></div>}
      </section>
      <section className="wt-admin-panel"><div className="wt-admin-panel-heading"><div><h2>Recent Ledger Transactions</h2><p>Posted, immutable double-entry ledger records · latest 100</p></div><span className="wt-admin-role-pill">AUDIT VIEW</span></div>
        {loading ? <p className="wt-wallet-empty">Loading ledger activity…</p> : !data?.transactions.length ? <p className="wt-wallet-empty">No posted player wallet transactions yet.</p> : <div className="wt-wallet-tx-list">{data.transactions.map(t=><article className="wt-wallet-tx" key={t.id}><div><b>{t.description || t.transaction_type}</b><small>{t.display_name} · ID {t.public_id} · #{t.posting_number}</small><small>{date(t.posted_at)}{t.reference_id ? ` · Ref ${t.reference_id}` : ""}</small>{t.reason && <small>Reason: {t.reason}</small>}</div><strong className={Number(t.change_units)>=0?"positive":"negative"}>{Number(t.change_units)>0?"+":""}{number(t.change_units)} BC</strong></article>)}</div>}
      </section>
      <p className="wt-admin-footer">WOO TITAN · WALLET LEDGER IS IMMUTABLE · BC IS VIRTUAL</p>
    </div>
  </section>
  <style jsx>{`.wt-wallet-breakdown{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:16px}.wt-wallet-bucket{background:#151515;border:1px solid #333;border-radius:9px;padding:13px;display:flex;flex-direction:column;gap:8px}.wt-wallet-bucket span{font-size:10px;color:#999}.wt-wallet-bucket b{font:700 17px Manrope,sans-serif;color:#e8cc83}.wt-wallet-toolbar{display:flex;gap:8px;margin:15px 0}.wt-wallet-toolbar input{flex:1;min-width:0;background:#111;border:1px solid #414141;border-radius:7px;color:#fff;padding:10px;font-size:11px}.wt-wallet-toolbar button{border:1px solid #655431;background:#302719;color:#e7ca82;border-radius:7px;padding:0 16px;font-size:10px;font-weight:700}.wt-wallet-table-wrap{overflow:auto;margin-top:14px}.wt-wallet-table{width:100%;border-collapse:collapse;min-width:820px;text-align:left}.wt-wallet-table th{font-size:8px;letter-spacing:1px;color:#8f887a;padding:10px;border-bottom:1px solid #383838}.wt-wallet-table td{font-size:10px;color:#d8d3ca;padding:12px 10px;border-bottom:1px solid #ffffff0c;white-space:nowrap}.wt-wallet-table td:first-child{white-space:normal}.wt-wallet-table td b,.wt-wallet-table td small{display:block}.wt-wallet-table td small{font-size:8px;color:#858078;margin-top:4px}.wt-wallet-status{font-size:8px;color:#83d5a0}.wt-wallet-select{border:1px solid #655431;background:#302719;color:#e7ca82;border-radius:6px;padding:7px 12px;font-size:9px;font-weight:700}.wt-wallet-empty{font-size:11px;color:#999;padding:15px 0}.wt-wallet-tx-list{margin-top:12px}.wt-wallet-tx{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:13px 0;border-bottom:1px solid #ffffff10}.wt-wallet-tx>div{display:flex;flex-direction:column;gap:4px;min-width:0}.wt-wallet-tx b{font-size:11px}.wt-wallet-tx small{font-size:8px;color:#8e897f;overflow-wrap:anywhere}.wt-wallet-tx>strong{white-space:nowrap;font:700 12px Manrope,sans-serif}.wt-wallet-tx .positive{color:#81d3a0}.wt-wallet-tx .negative{color:#e58d82}.wt-adjust-form{display:grid;gap:13px;margin-top:16px;max-width:650px}.wt-adjust-selected{display:flex;flex-direction:column;gap:5px;background:#151515;border:1px solid #333;border-radius:9px;padding:13px}.wt-adjust-selected>span,.wt-adjust-form label{font-size:9px;letter-spacing:.7px;color:#a49b8b;font-weight:700}.wt-adjust-selected b{font-size:13px;color:#eee}.wt-adjust-selected small,.wt-adjust-selected p{font-size:10px;color:#999;margin:0}.wt-adjust-selected strong{font-size:12px;color:#e8cc83}.wt-adjust-direction{display:flex;gap:8px}.wt-adjust-direction button,.wt-adjust-confirm button{border:1px solid #48423a;background:#171717;color:#c9c2b5;border-radius:7px;padding:10px 15px;font-size:10px;font-weight:700}.wt-adjust-direction button.active,.wt-adjust-confirm button:last-child{border-color:#806a3d;background:#382d1c;color:#f0d28c}.wt-adjust-form label{display:grid;gap:7px}.wt-adjust-form input,.wt-adjust-form textarea{width:100%;box-sizing:border-box;background:#111;border:1px solid #414141;border-radius:7px;color:#fff;padding:11px;font:11px inherit;letter-spacing:normal;resize:vertical}.wt-adjust-review{justify-self:start;border:1px solid #806a3d;background:#382d1c;color:#f0d28c;border-radius:7px;padding:11px 16px;font-size:10px;font-weight:700}.wt-adjust-review:disabled{opacity:.45}.wt-adjust-error,.wt-adjust-success{border-radius:7px;padding:10px;font-size:10px;overflow-wrap:anywhere}.wt-adjust-error{background:#321b1b;border:1px solid #6c3838;color:#f0aaa2}.wt-adjust-success{background:#17291d;border:1px solid #315b3d;color:#9fe0b0}.wt-adjust-confirm{border:1px solid #6a5836;background:#211c14;border-radius:8px;padding:13px}.wt-adjust-confirm>b{font-size:11px;color:#f0d28c}.wt-adjust-confirm p{font-size:10px;color:#c8c0b2;line-height:1.6}.wt-adjust-confirm>div{display:flex;gap:8px}.wt-adjust-confirm button:disabled{opacity:.5}.wt-adjust-note{font-size:9px;color:#858078;line-height:1.5}@media(max-width:600px){.wt-wallet-breakdown{grid-template-columns:1fr}.wt-wallet-tx{align-items:flex-start}.wt-wallet-tx>strong{font-size:10px}.wt-adjust-direction button{flex:1}}`}</style>
  </main>;
}
