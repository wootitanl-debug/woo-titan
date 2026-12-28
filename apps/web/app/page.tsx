"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type HomePlayer = { balanceBC?: number };
type HomeModal = "notifications" | "invite" | null;

export default function Home() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [modal, setModal] = useState<HomeModal>(null);
  const [player, setPlayer] = useState<HomePlayer | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (active && response.ok && data.authenticated && data.player) setPlayer(data.player);
      })
      .catch(() => undefined)
      .finally(() => { if (active) setAuthChecked(true); });
    return () => { active = false; };
  }, []);

  const balance = Number(player?.balanceBC ?? 0);
  const walletHref = player ? "/wallet" : "/login";
  const menuItems: { label: string; href?: string; action?: () => void }[] = [
    { label: "Home", href: "/" },
    { label: "Play WinGo", href: "/play" },
    { label: "Wallet", href: walletHref },
    { label: "Invite Friends", action: () => setModal("invite") },
    { label: "Results & history", href: "/play#history" },
    { label: "How to play", href: "/help" },
    { label: player ? "My account" : "Login / Register", href: player ? "/profile" : "/login" },
  ];

  return (
    <div className="wingo-home">
      <header className="home-topbar">
        <button className="home-icon-button" id="homeMenuButton" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>☰</button>
        <Link className="home-brand" href="/" aria-label="Woo Titan home">
          <span className="brand-mark">W</span>
          <span>WOO<span className="home-brand-accent">TITAN</span></span>
        </Link>
        <button className="home-inbox" type="button" aria-label="Notifications" onClick={() => setModal("notifications")}>♧</button>
      </header>

      {menuOpen && (
        <div className="drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setMenuOpen(false); }}>
          <nav className="wt-drawer" aria-label="Main menu">
            <button className="wt-close" type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu">×</button>
            <div className="wt-drawer-brand">WOO TITAN</div>
            {menuItems.map((item) => item.href ? (
              <Link key={item.label} href={item.href} onClick={() => setMenuOpen(false)}>{item.label}<span>›</span></Link>
            ) : (
              <button className="wt-drawer-action" key={item.label} type="button" onClick={() => { setMenuOpen(false); item.action?.(); }}>{item.label}<span>›</span></button>
            ))}
          </nav>
        </div>
      )}

      <main className="home-shell">
        <section className="home-welcome">
          <div>
            <span className="eyebrow">WELCOME TO</span>
            <h1>WOO <span>TITAN</span></h1>
            <p>Your next round starts here.</p>
          </div>
          <div className="home-balance">
            <span>{player ? "Wallet balance" : "Player wallet"}</span>
            <strong>{player ? (Number.isFinite(balance) ? balance.toLocaleString("en-IN") : "0") : authChecked ? "Sign in" : "…"} <small>{player ? "BC" : ""}</small></strong>
            <Link href={walletHref}>{player ? "Open wallet" : "Log in to wallet"}&nbsp; ›</Link>
          </div>
        </section>

        <section className="home-shortcuts" aria-label="Quick links">
          <Link href="/play" className="shortcut"><span className="shortcut-icon icon-play">◉</span><b>Play WinGo</b><small>Start a round</small></Link>
          <Link href={walletHref} className="shortcut"><span className="shortcut-icon icon-wallet">◆</span><b>Wallet</b><small>Balance &amp; activity</small></Link>
          <button type="button" className="shortcut" onClick={() => setModal("invite")}><span className="shortcut-icon icon-invite">♧</span><b>Invite friends</b><small>Referral centre</small></button>
          <Link href="/play#history" className="shortcut"><span className="shortcut-icon icon-results">▤</span><b>Results</b><small>Rounds &amp; charts</small></Link>
        </section>

        <section className="home-section-head">
          <div><span className="eyebrow">DISCOVER</span><h2>Featured for you</h2></div>
          <Link href="/help">Instructions&nbsp; ›</Link>
        </section>

        <section className="promo-grid">
          <button className="promo-card promo-gold" type="button" onClick={() => setModal("invite")}>
            <span className="promo-kicker">WOO TITAN COMMUNITY</span>
            <strong>Invite &amp;<br />celebrate</strong>
            <span className="promo-desc">Share your invitation and follow your referral activity.</span>
            <span className="promo-cta">Explore referrals&nbsp; ›</span>
            <span className="promo-art art-coins" aria-hidden="true">✦　◈<br />　✧　◉</span>
          </button>
          <Link className="promo-card promo-violet" href={walletHref}>
            <span className="promo-kicker">PLAYER CENTRE</span>
            <strong>Your wallet,<br />at a glance</strong>
            <span className="promo-desc">Review balance, requests and transaction history.</span>
            <span className="promo-cta">Open wallet&nbsp; ›</span>
            <span className="promo-art" aria-hidden="true">▣</span>
          </Link>
          <Link className="promo-card promo-red" href="/play">
            <span className="promo-kicker">LIVE GAME MODES</span>
            <strong>Ready for<br />the next round?</strong>
            <span className="promo-desc">Choose 30 sec, 1 min, 3 min or 5 min WinGo.</span>
            <span className="promo-cta">Enter game&nbsp; ›</span>
            <span className="promo-art" aria-hidden="true">W</span>
          </Link>
          <Link className="promo-card promo-blue" href="/play#history">
            <span className="promo-kicker">ROUND TRACKER</span>
            <strong>Follow the<br />latest results</strong>
            <span className="promo-desc">Check settled rounds and explore the chart.</span>
            <span className="promo-cta">View results&nbsp; ›</span>
            <span className="promo-art" aria-hidden="true">▥</span>
          </Link>
        </section>

        <section className="home-info-strip">
          <span className="info-symbol">✦</span>
          <div><strong>Need a quick guide?</strong><p>Find game instructions, account help and common answers.</p></div>
          <Link href="/help" aria-label="Open instructions">›</Link>
        </section>
      </main>

      {modal && (
        <div className="home-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
          <section className="home-modal" role="dialog" aria-modal="true" aria-labelledby="home-modal-title">
            <button className="home-modal-close" type="button" aria-label="Close popup" onClick={() => setModal(null)}>×</button>
            <span className="home-modal-mark">W</span>
            <p className="eyebrow">WOO TITAN</p>
            <h2 id="home-modal-title">{modal === "notifications" ? "Notifications" : "Invite friends"}</h2>
            <p>{modal === "notifications"
              ? "You don't have any notifications yet. Important account and game updates will appear here when notifications are enabled."
              : "The referral centre is not connected yet. We are keeping this option visible, but referral sharing and rewards are not active at the moment."}</p>
            <button className="home-modal-primary" type="button" onClick={() => setModal(null)}>Got it</button>
          </section>
        </div>
      )}
    </div>
  );
}
