"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import "./admin.css";

type Admin = { id: string; username: string; role: string };
type Overview = { totalPlayers: number; activePlayers: number; totalAdmins: number };

type AdminNavItem = { label: string; icon: string; active?: boolean };

const sections: { title: string; items: AdminNavItem[] }[] = [
  { title: "OVERVIEW", items: [{ label: "Dashboard", icon: "▦", active: true }] },
  { title: "GAME OPERATIONS", items: [
    { label: "Game Management", icon: "🎮" },
    { label: "WinGo Management", icon: "◉" },
    { label: "Bet Monitoring", icon: "▤" },
    { label: "Results & Settlement", icon: "✓" }
  ]},
  { title: "PLAYER & WALLET", items: [
    { label: "Players", icon: "♙" },
    { label: "Wallet & BC", icon: "◇" },
    { label: "Deposit Management", icon: "↓" },
    { label: "Withdrawal Management", icon: "↑" }
  ]},
  { title: "GROWTH & ENGAGEMENT", items: [
    { label: "Promotions & Bonuses", icon: "✧" },
    { label: "Referral Management", icon: "♧" },
    { label: "Notifications", icon: "♢" },
    { label: "Customer Support", icon: "☏" }
  ]},
  { title: "CONTROL CENTRE", items: [
    { label: "Reports & Analytics", icon: "▥" },
    { label: "Admin & Staff", icon: "♟" },
    { label: "Website Settings", icon: "⚙" },
    { label: "Security & Audit", icon: "⬡" }
  ]}
];

export default function AdminHomePage() {
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("Dashboard");
  const [username, setUsername] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let live = true;
    Promise.all([
      fetch("/api/admin/me", { cache: "no-store" }).then(async r => ({ response: r, data: await r.json() })),
      fetch("/api/admin/overview", { cache: "no-store" }).then(async r => ({ response: r, data: await r.json() }))
    ]).then(([me, stats]) => {
      if (!live) return;
      if (!me.response.ok || !me.data.authenticated) {
        window.location.href = "/admin/login";
        return;
      }
      setAdmin(me.data.admin);
      setUsername(me.data.admin.username || "");
      if (stats.response.ok) setOverview(stats.data);
    }).catch(() => {
      if (live) window.location.href = "/admin/login";
    }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  const roleLabel = useMemo(() => admin?.role === "MAIN_ADMIN" ? "MAIN ADMIN" : "ADMIN", [admin]);

  async function logout() {
    const r = await fetch("/api/auth/logout", { method: "POST" });
    if (r.ok) window.location.href = "/admin/login";
    else setNotice("Could not safely end the session. Please try again.");
  }

  async function saveCredentials(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/admin/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, currentPassword, newPassword })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Update failed.");
      setAdmin(a => a ? { ...a, username: d.username } : a);
      setCurrentPassword("");
      setNewPassword("");
      setMessage("Admin login details updated successfully.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setBusy(false);
    }
  }

  function choose(label: string, active?: boolean) {
    if (!active) {
      setNotice(`${label} will be enabled when its module is implemented and tested.`);
      return;
    }
    setActiveSection(label);
    setMenuOpen(false);
    setNotice("");
  }

  if (loading) return <main className="wt-admin-loading">Checking secure Admin session…</main>;

  return (
    <main className="wt-admin">
      <aside className={`wt-admin-sidebar ${menuOpen ? "open" : ""}`}>
        <div className="wt-admin-brand"><span className="wt-admin-brand-mark">W</span><span>WOO <b>TITAN</b><small>ADMIN CONSOLE</small></span></div>
        <div className="wt-admin-side-scroll">
          {sections.map(group => (
            <section className="wt-admin-nav-group" key={group.title}>
              <div className="wt-admin-nav-title">{group.title}</div>
              {group.items.map(item => (
                <button key={item.label} onClick={() => choose(item.label, Boolean(item.active))} className={`wt-admin-nav-item ${activeSection === item.label ? "selected" : ""}`}>
                  <span className="wt-admin-nav-icon">{item.icon}</span><span>{item.label}</span>
                  {!item.active && <i>SOON</i>}
                </button>
              ))}
            </section>
          ))}
        </div>
        <div className="wt-admin-sidebar-foot"><span className="wt-admin-status-dot" /> Secure session active</div>
      </aside>

      {menuOpen && <button aria-label="Close navigation" className="wt-admin-backdrop" onClick={() => setMenuOpen(false)} />}

      <section className="wt-admin-main">
        <header className="wt-admin-topbar">
          <button className="wt-admin-menu-button" onClick={() => setMenuOpen(v => !v)} aria-label="Toggle navigation">☰</button>
          <div className="wt-admin-breadcrumb">ADMIN CONSOLE <span>/</span> <b>{activeSection.toUpperCase()}</b></div>
          <div className="wt-admin-user"><span className="wt-admin-avatar">W</span><span><b>{admin?.username}</b><small>{roleLabel}</small></span><button onClick={logout}>Sign out</button></div>
        </header>

        <div className="wt-admin-content">
          {notice && <div className="wt-admin-notice"><span>{notice}</span><button onClick={() => setNotice("")}>×</button></div>}

          <div className="wt-admin-heading-row">
            <div><p className="wt-admin-eyebrow">WELCOME BACK · {roleLabel}</p><h1>Admin Dashboard</h1><p className="wt-admin-subtitle">Your central control room for Woo Titan operations.</p></div>
            <div className="wt-admin-live"><span /> SYSTEM ONLINE</div>
          </div>

          <div className="wt-admin-stats">
            <article className="wt-admin-stat"><div className="wt-admin-stat-top"><span>Total Players</span><i>♙</i></div><strong>{overview ? overview.totalPlayers.toLocaleString("en-IN") : "—"}</strong><small>Registered player accounts</small></article>
            <article className="wt-admin-stat"><div className="wt-admin-stat-top"><span>Active Players</span><i>◉</i></div><strong>{overview ? overview.activePlayers.toLocaleString("en-IN") : "—"}</strong><small>Accounts currently active</small></article>
            <article className="wt-admin-stat"><div className="wt-admin-stat-top"><span>Admin Accounts</span><i>♟</i></div><strong>{overview ? overview.totalAdmins.toLocaleString("en-IN") : "—"}</strong><small>Authorized Admin profiles</small></article>
            <article className="wt-admin-stat muted"><div className="wt-admin-stat-top"><span>BC in Circulation</span><i>◇</i></div><strong>—</strong><small>Wallet reporting module pending</small></article>
          </div>

          <div className="wt-admin-section-heading"><div><h2>Operations Centre</h2><p>All game and platform controls in one place.</p></div><span>MODULE DIRECTORY</span></div>
          <div className="wt-admin-module-grid">
            {[
              ["🎮","Game Management","Game modes, timing and availability","GAME"],
              ["◉","WinGo Management","Periods, bets and result operations","GAME"],
              ["♙","Player Management","Profiles, account status and activity","PLAYERS"],
              ["◇","Wallet & BC","Balances, ledger and adjustments","WALLET"],
              ["↓","Deposit Management","Requests, QR settings and review","WALLET"],
              ["↑","Withdrawal Management","Requests and review workflow","WALLET"],
              ["✧","Promotions & Bonuses","Welcome, daily and campaign rewards","GROWTH"],
              ["♧","Referral Management","Codes, referrals and reward tracking","GROWTH"],
              ["▥","Reports & Analytics","Game, player and wallet reporting","INSIGHTS"],
              ["♟","Admin & Staff","Roles, permissions and staff access","CONTROL"],
              ["☏","Customer Support","Tickets and player assistance","SERVICE"],
              ["⬡","Security & Audit","Login history and Admin activity","SECURITY"]
            ].map(([icon, title, desc, category]) => (
              <button key={title} className="wt-admin-module" onClick={() => choose(title)}>
                <span className="wt-admin-module-icon">{icon}</span><span className="wt-admin-module-copy"><small>{category}</small><b>{title}</b><em>{desc}</em></span><span className="wt-admin-module-arrow">›</span>
              </button>
            ))}
          </div>

          <div className="wt-admin-bottom-grid">
            <section className="wt-admin-panel">
              <div className="wt-admin-panel-heading"><div><h2>Admin Account</h2><p>Current signed-in identity</p></div><span className="wt-admin-role-pill">{roleLabel}</span></div>
              <div className="wt-admin-identity"><span className="wt-admin-identity-avatar">W</span><span><b>{admin?.username}</b><small>Admin ID: {admin?.id}</small></span></div>
              <button className="wt-admin-outline-button" onClick={() => document.getElementById("admin-credentials")?.scrollIntoView({ behavior: "smooth" })}>Manage login details</button>
            </section>
            <section className="wt-admin-panel">
              <div className="wt-admin-panel-heading"><div><h2>System Status</h2><p>Core service availability</p></div><span className="wt-admin-role-pill good">ONLINE</span></div>
              <div className="wt-admin-system-row"><span>Admin authentication</span><b>Operational</b></div>
              <div className="wt-admin-system-row"><span>Player database</span><b>{overview ? "Connected" : "Unavailable"}</b></div>
              <div className="wt-admin-system-row"><span>Game operations</span><em>Not connected yet</em></div>
            </section>
          </div>

          <section className="wt-admin-panel wt-admin-credentials" id="admin-credentials">
            <div className="wt-admin-panel-heading"><div><h2>Admin Login Details</h2><p>Change your username or password. Your current password is required.</p></div></div>
            <form onSubmit={saveCredentials} className="wt-admin-form">
              <label>Admin username<input required minLength={3} maxLength={24} pattern="[a-z][a-z0-9_]{2,23}" autoCapitalize="none" value={username} onChange={e => setUsername(e.target.value.toLowerCase())} /></label>
              <label>Current password<input required type="password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} /></label>
              <label>New password <small>(optional, minimum 12 characters)</small><input minLength={12} maxLength={128} type="password" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} /></label>
              <button disabled={busy}>{busy ? "Saving…" : "Save Admin Details"}</button>
              {message && <p className={message.includes("successfully") ? "success" : "error"}>{message}</p>}
            </form>
          </section>
          <footer className="wt-admin-footer">WOO TITAN ADMIN CONSOLE <span>•</span> SECURE OPERATIONS</footer>
        </div>
      </section>
    </main>
  );
}
