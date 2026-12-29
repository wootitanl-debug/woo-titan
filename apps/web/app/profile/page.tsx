"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Player = { id?: number | string; phoneNumber?: string; createdAt?: string; balanceBC?: number; balanceVC?: number };
type InfoPanel = { title: string; message: string } | null;

const historyItems = [
  { icon: "▤", label: "Game history", description: "Your completed game rounds", href: "/play#history", tone: "blue" },
  { icon: "▤", label: "Transactions", description: "Your posted wallet activity", href: "/wallet", tone: "green" },
  { icon: "▣", label: "Deposits", description: "Submit and track deposits", href: "/wallet", tone: "red" },
];

export default function ProfilePage() {
  const [player, setPlayer] = useState<Player | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [panel, setPanel] = useState<InfoPanel>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    document.body.classList.add("player-account-page");
    fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (response.ok && data.authenticated && data.player) setPlayer(data.player);
        else if (response.status !== 401) setMessage(data.error || "Account details are temporarily unavailable.");
      })
      .catch(() => setMessage("Account details are temporarily unavailable."))
      .finally(() => setLoading(false));
    return () => document.body.classList.remove("player-account-page");
  }, []);

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin", headers: { Accept: "application/json" } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not log out.");
      window.location.assign("/login");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not log out.");
      setLoggingOut(false);
    }
  }

  const uid = player?.id ? `WT-${String(player.id).padStart(6, "0")}` : "—";
  const balance = Number(player?.balanceBC ?? player?.balanceVC ?? 0);
  const showInfo = (title: string, text: string) => setPanel({ title, message: text });

  return <main className="player-account-shell">
    {loading ? <section className="page-card"><p className="muted">Loading account…</p></section> : !player ? <section className="page-card"><div className="account-section-heading"><div><span className="account-section-kicker">PLAYER ACCOUNT</span><h2>Sign in to view your profile</h2></div><span className="account-section-icon">♙</span></div><p className="muted">Your personal account details and wallet information are available after you sign in.</p><Link className="primary-button" href="/login">Log in</Link>{message && <p className="form-message" role="status">{message}</p>}</section> : <>
      <header className="account-reference-header">
        <div className="account-avatar" aria-hidden="true">♙</div>
        <div className="account-member-copy"><h1>WOO TITAN MEMBER</h1><div className="account-uid"><span>UID</span><b>{uid}</b></div><p>Registered: {player.phoneNumber || "—"}</p><small>Member since {player.createdAt ? new Date(player.createdAt).toLocaleDateString("en-IN") : "—"}</small></div>
        <span className="account-member-tag">PLAYER</span>
      </header>
      <section className="account-reference-balance" aria-label="Total BetCoin balance">
        <div className="account-balance-line"><div><span>Total balance</span><strong>{Number.isFinite(balance) ? balance.toLocaleString("en-IN") : "0"} <small>BC</small></strong></div><Link href="/wallet">Open wallet →</Link></div>
        <div className="account-shortcuts">
          <Link href="/wallet"><span className="shortcut-icon wallet">▰</span><b>Wallet</b></Link>
          <Link href="/wallet"><span className="shortcut-icon deposit">▣</span><b>Deposit</b></Link>
          <button type="button" onClick={() => showInfo("Withdrawals", "Withdrawal requests are not available yet. No withdrawal will be submitted or charged from this screen.")}><span className="shortcut-icon withdraw">↗</span><b>Withdraw</b></button>
          <button type="button" onClick={() => showInfo("Gifts & referrals", "The referral and gift programme is not connected yet. Your account and balance are not affected.")}><span className="shortcut-icon referral">✦</span><b>Referral</b></button>
        </div>
      </section>
      <section className="account-history-grid" aria-label="Account history">
        {historyItems.map(item => <Link href={item.href} key={item.label} className="account-history-tile"><span className={`tile-icon ${item.tone}`}>{item.icon}</span><span><b>{item.label}</b><small>{item.description}</small></span></Link>)}
        <button type="button" className="account-history-tile" onClick={() => showInfo("Withdrawals", "Withdrawal requests are not available yet. You can still review your existing wallet transactions.")}><span className="tile-icon orange">↗</span><span><b>Withdrawals</b><small>Withdrawal service unavailable</small></span></button>
      </section>
      <section className="account-reference-list" aria-label="Account options">
        <button type="button" onClick={() => showInfo("Notifications", "There are no in-app notifications available yet.")}><span>✉</span><b>Notifications</b><i>›</i></button>
        <button type="button" onClick={() => showInfo("Gifts & referrals", "The referral and gift programme is not connected yet.")}><span>♧</span><b>Gifts & referrals</b><i>›</i></button>
        <Link href="/play#history"><span>▥</span><b>Game statistics & history</b><i>›</i></Link>
        <button type="button" onClick={() => showInfo("Notification preferences", "Notification preferences will be available when in-app notifications are enabled.")}><span>⚙</span><b>Notification preferences</b><i>›</i></button>
        <Link href="/help"><span>◎</span><b>Help & game guide</b><i>›</i></Link>
      </section>
      <section className="account-reference-service"><h2>Service center</h2><div className="account-service-grid">
        <button type="button" onClick={() => showInfo("Settings", "Account settings are not available yet.")}><span>⚙</span><b>Settings</b></button>
        <button type="button" onClick={() => showInfo("Feedback", "Feedback submission is not connected yet.")}><span>▤</span><b>Feedback</b></button>
        <button type="button" onClick={() => showInfo("Announcements", "There are no announcements available right now.")}><span>⚑</span><b>Announcement</b></button>
        <button type="button" onClick={() => showInfo("Customer service", "Customer support contact details have not been configured yet.")}><span>◉</span><b>Customer Service</b></button>
        <button type="button" onClick={() => showInfo("Security", "Your account session is protected by the current login system. Additional security controls are not available yet.")}><span>▣</span><b>Security</b></button>
        <button type="button" onClick={() => showInfo("About Woo Titan", "Woo Titan player platform.")}><span>◆</span><b>About Woo Titan</b></button>
      </div></section>
      <button className="account-reference-logout" type="button" onClick={logout} disabled={loggingOut}><span>⏻</span> {loggingOut ? "Logging out…" : "Log out"}</button>
      {message && <p className="form-message" role="status">{message}</p>}
    </>}
    {panel && <div className="account-info-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setPanel(null); }}><section className="account-info-modal" role="dialog" aria-modal="true" aria-labelledby="account-info-title"><button type="button" className="account-info-close" aria-label="Close" onClick={() => setPanel(null)}>×</button><span className="account-section-kicker">WOO TITAN</span><h2 id="account-info-title">{panel.title}</h2><p>{panel.message}</p><button type="button" className="primary-button" onClick={() => setPanel(null)}>Got it</button></section></div>}
    <style jsx>{`
      .account-shortcuts button,.account-reference-list button,.account-service-grid button{font:inherit;color:inherit;cursor:pointer}
      .account-shortcuts button{display:flex;flex-direction:column;align-items:center;gap:7px;border:0;background:transparent}
      .account-reference-list button{display:flex;align-items:center;gap:12px;width:100%;padding:13px 2px;border:0;border-bottom:1px solid #ffffff12;background:transparent;text-align:left}
      .account-reference-list button i{margin-left:auto;font-style:normal}
      .account-service-grid button{display:flex;flex-direction:column;align-items:center;gap:7px;min-height:65px;padding:9px 4px;border:1px solid #ffffff12;border-radius:10px;background:#ffffff05}
      .account-info-backdrop{position:fixed;z-index:1000;inset:0;display:grid;place-items:center;padding:18px;background:#000b;backdrop-filter:blur(5px)}
      .account-info-modal{position:relative;width:min(100%,390px);padding:23px;border:1px solid #78623a;border-radius:17px;background:linear-gradient(145deg,#22252c,#141820);color:#eee;box-shadow:0 20px 60px #0009}
      .account-info-modal h2{margin:8px 35px 9px 0;font-size:20px;color:#f4d78b}.account-info-modal p{margin:0 0 19px;color:#b9bdc5;font-size:13px;line-height:1.6}
      .account-info-close{position:absolute;top:13px;right:13px;width:32px;height:32px;border:1px solid #ffffff22;border-radius:9px;background:#ffffff0a;color:#f4d78b;font-size:22px}
      .account-reference-logout:disabled{opacity:.6;cursor:wait}
    `}</style>
  </main>;
}
