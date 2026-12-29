"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Player = { id?: number | string; phoneNumber?: string; createdAt?: string; balanceBC?: number; balanceVC?: number };
type InfoKey = "withdraw" | "referral" | "notifications" | "preferences" | "settings" | "feedback" | "announcement" | "support" | "security" | "about";

const infoContent: Record<InfoKey, { title: string; body: string }> = {
  withdraw: { title: "Withdrawals", body: "Withdrawal requests are not available yet. Your BC balance remains in your Woo Titan wallet; no withdrawal request has been created." },
  referral: { title: "Gifts & referrals", body: "The referral centre is not available yet. Referral rewards and sharing links will appear here after the feature is launched." },
  notifications: { title: "Notifications", body: "There are no in-app notifications available yet. Important account and game updates are not being hidden in this panel." },
  preferences: { title: "Notification preferences", body: "Notification settings are not available yet." },
  settings: { title: "Account settings", body: "Account settings are not available yet. Your current account details have not been changed." },
  feedback: { title: "Feedback", body: "The feedback form is not available yet. Please use the support channel provided by the platform operator." },
  announcement: { title: "Announcements", body: "There are no announcements available in this section yet." },
  support: { title: "Customer service", body: "Live customer service is not connected yet. Please check the Help & game guide for the currently available information." },
  security: { title: "Security", body: "Your account uses password sign-in and a session cookie. Additional security controls are not available in this section yet." },
  about: { title: "About Woo Titan", body: "Woo Titan is a virtual-currency game platform. BC is platform currency only and has no cash value." },
};

const historyLinks = [
  ["▤", "Game History", "My game history", "/play#history", "blue"],
  ["▤", "Transactions", "My transaction history", "/wallet", "green"],
  ["▣", "Deposits", "Deposit requests and status", "/wallet", "red"],
] as const;

export default function ProfilePage() {
  const [player, setPlayer] = useState<Player | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [infoKey, setInfoKey] = useState<InfoKey | null>(null);
  const [logoutConfirm, setLogoutConfirm] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    document.body.classList.add("player-account-page");
    let active = true;
    fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (active && r.ok && d.authenticated && d.player) setPlayer(d.player);
        else if (active && !r.ok) setMessage(d.error || "Account details are temporarily unavailable.");
      })
      .catch(() => { if (active) setMessage("Account details are temporarily unavailable."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; document.body.classList.remove("player-account-page"); };
  }, []);

  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const r = await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin", headers: { Accept: "application/json" } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Could not log out.");
      setPlayer(null);
      setLogoutConfirm(false);
      setMessage("You have been logged out.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not log out.");
    } finally { setLoggingOut(false); }
  };

  const uid = player?.id ? `WT-${String(player.id).padStart(6, "0")}` : "—";
  const balance = Number(player?.balanceBC ?? player?.balanceVC ?? 0);
  const infoButton = (key: InfoKey) => <button type="button" onClick={() => setInfoKey(key)}>{key === "withdraw" ? "Withdraw" : "Referral"}</button>;

  return <main className="player-account-shell">
    {loading ? <section className="page-card"><p className="muted">Loading account…</p></section> : !player ? <section className="page-card"><div className="account-section-heading"><div><span className="account-section-kicker">PLAYER ACCOUNT</span><h2>Sign in to view your profile</h2></div><span className="account-section-icon">♙</span></div><p className="muted">Your personal account details and wallet information are available after you sign in.</p><Link className="primary-button" href="/login">Log in</Link>{message && <p className="form-message">{message}</p>}</section> : <>
      <header className="account-reference-header">
        <div className="account-avatar" aria-hidden="true">♙</div>
        <div className="account-member-copy"><h1>WOO TITAN MEMBER</h1><div className="account-uid"><span>UID</span><b>{uid}</b></div><p>Registered: {player.phoneNumber || "—"}</p><small>Member since {player.createdAt ? new Date(player.createdAt).toLocaleDateString() : "—"}</small></div>
        <span className="account-member-tag">PLAYER</span>
      </header>
      <section className="account-reference-balance" aria-label="Total BetCoin balance">
        <div className="account-balance-line"><div><span>Total balance</span><strong>{Number.isFinite(balance) ? balance.toLocaleString("en-IN") : "0"} <small>BC</small></strong></div><Link href="/wallet">Enter wallet</Link></div>
        <div className="account-shortcuts">
          <Link href="/wallet"><span className="shortcut-icon wallet">▰</span><b>Wallet</b></Link>
          <Link href="/wallet"><span className="shortcut-icon deposit">▣</span><b>Deposit</b></Link>
          <button type="button" onClick={() => setInfoKey("withdraw")}><span className="shortcut-icon withdraw">↗</span><b>Withdraw</b></button>
          <button type="button" onClick={() => setInfoKey("referral")}><span className="shortcut-icon referral">✦</span><b>Referral</b></button>
        </div>
      </section>
      <section className="account-history-grid" aria-label="Account history">
        {historyLinks.map(([icon, label, desc, href, tone]) => <Link href={href} key={label} className="account-history-tile"><span className={`tile-icon ${tone}`}>{icon}</span><span><b>{label}</b><small>{desc}</small></span></Link>)}
        <button type="button" className="account-history-tile" onClick={() => setInfoKey("withdraw")}><span className="tile-icon orange">↗</span><span><b>Withdrawals</b><small>Withdrawal service status</small></span></button>
      </section>
      <section className="account-reference-list" aria-label="Account options">
        <button type="button" onClick={() => setInfoKey("notifications")}><span>✉</span><b>Notifications</b><i>›</i></button>
        <button type="button" onClick={() => setInfoKey("referral")}><span>♧</span><b>Gifts & referrals</b><i>›</i></button>
        <Link href="/play#history"><span>▥</span><b>Game statistics</b><i>›</i></Link>
        <button type="button" onClick={() => setInfoKey("preferences")}><span>⚙</span><b>Notification preferences</b><i>›</i></button>
        <Link href="/help"><span>◎</span><b>Help & game guide</b><i>›</i></Link>
      </section>
      <section className="account-reference-service"><h2>Service center</h2><div className="account-service-grid">
        <button type="button" onClick={() => setInfoKey("settings")}><span>⚙</span><b>Settings</b></button>
        <button type="button" onClick={() => setInfoKey("feedback")}><span>▤</span><b>Feedback</b></button>
        <button type="button" onClick={() => setInfoKey("announcement")}><span>⚑</span><b>Announcement</b></button>
        <button type="button" onClick={() => setInfoKey("support")}><span>◉</span><b>Customer Service</b></button>
        <button type="button" onClick={() => setInfoKey("security")}><span>▣</span><b>Security</b></button>
        <button type="button" onClick={() => setInfoKey("about")}><span>◆</span><b>About Woo Titan</b></button>
      </div></section>
      <button className="account-reference-logout" type="button" onClick={() => setLogoutConfirm(true)}><span>⏻</span> Log out</button>
      {message && <p className="form-message" role="status">{message}</p>}
    </>}

    {(infoKey || logoutConfirm) && <div className="account-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setInfoKey(null); setLogoutConfirm(false); } }}>
      <section className="account-modal-card" role="dialog" aria-modal="true" aria-labelledby="account-modal-title">
        <button className="account-modal-close" type="button" aria-label="Close popup" onClick={() => { setInfoKey(null); setLogoutConfirm(false); }}>×</button>
        <p className="account-section-kicker">WOO TITAN ACCOUNT</p>
        <h2 id="account-modal-title">{logoutConfirm ? "Log out of your account?" : infoKey ? infoContent[infoKey].title : "Account"}</h2>
        <p>{logoutConfirm ? "You will need to sign in again to access your wallet and account." : infoKey ? infoContent[infoKey].body : ""}</p>
        {logoutConfirm ? <div className="account-modal-actions"><button type="button" className="account-modal-secondary" onClick={() => setLogoutConfirm(false)} disabled={loggingOut}>Cancel</button><button type="button" className="account-modal-primary" onClick={logout} disabled={loggingOut}>{loggingOut ? "Logging out…" : "Log out"}</button></div> : <div className="account-modal-actions"><button type="button" className="account-modal-primary" onClick={() => setInfoKey(null)}>Got it</button></div>}
      </section>
    </div>}
    <style jsx>{`
      .account-shortcuts button { display:grid; justify-items:center; gap:6px; padding:4px 1px; border:0; background:transparent; color:var(--wg-text); font:inherit; font-size:9px; font-weight:800; cursor:pointer; }
      .account-modal-backdrop { position:fixed; inset:0; z-index:1000; display:grid; place-items:center; padding:20px; background:#050911c9; backdrop-filter:blur(7px); }
      .account-modal-card { position:relative; width:min(100%,390px); padding:23px; border:1px solid #8b7040; border-radius:18px; background:linear-gradient(145deg,#253447,#151e2a); box-shadow:0 24px 70px #0009; color:#f4f0e7; }
      .account-modal-card h2 { margin:7px 30px 10px 0; font-size:21px; }
      .account-modal-card p:not(.account-section-kicker) { color:#b9b5ad; font-size:13px; line-height:1.65; }
      .account-modal-close { position:absolute; top:12px; right:13px; width:34px; height:34px; border:1px solid #ffffff20; border-radius:10px; background:#ffffff0b; color:#f5d88f; font-size:23px; cursor:pointer; }
      .account-modal-actions { display:flex; justify-content:flex-end; gap:9px; margin-top:20px; }
      .account-modal-actions button { min-height:41px; padding:0 16px; border-radius:10px; border:1px solid #ffffff22; font-weight:800; cursor:pointer; }
      .account-modal-primary { background:linear-gradient(135deg,#f1d68f,#b9893d); color:#241b0d; }
      .account-modal-secondary { background:#ffffff0c; color:#eee8dc; }
      .account-modal-actions button:disabled { opacity:.55; cursor:wait; }
    `}</style>
  </main>;
}
