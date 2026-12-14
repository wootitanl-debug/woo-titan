"use client";

import Link from "next/link";
import { useState } from "react";

const shortcuts = [
  ["◉", "Play WinGo", "Start a round", "/play", "gold"],
  ["◆", "Wallet", "Balance & activity", "/profile", "mint"],
  ["♧", "Invite friends", "Referral centre", "/profile", "blue"],
  ["▤", "Results", "Rounds & charts", "/play#history", "rose"],
];

const cards = [
  ["WOO TITAN COMMUNITY", "Invite & celebrate", "Share your invitation and follow your referral activity.", "Explore referrals", "/profile", "community"],
  ["PLAYER CENTRE", "Your wallet, at a glance", "Review balance, requests and transaction history.", "Open wallet", "/profile", "wallet"],
  ["LIVE GAME MODES", "Ready for the next round?", "Choose 30 sec, 1 min, 3 min or 5 min WinGo.", "Enter game", "/play", "game"],
  ["ROUND TRACKER", "Follow the latest results", "Check settled rounds and explore the chart.", "View results", "/play#history", "tracker"],
];

export default function Home() {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <main className="wt-app home-page">
      <header className="wt-header home-header">
        <button className="wt-icon-button" aria-label="Open menu" onClick={() => setMenuOpen(true)}>☰</button>
        <Link href="/" className="wt-brand"><span className="wt-brand-mark">W</span><span>WOO<b>TITAN</b></span></Link>
        <Link href="/profile" className="wt-notification" aria-label="Notifications">♧<i /></Link>
      </header>

      {menuOpen && <div className="drawer-backdrop" onClick={() => setMenuOpen(false)}>
        <nav className="wt-drawer" onClick={e => e.stopPropagation()}>
          <button className="wt-close" onClick={() => setMenuOpen(false)}>×</button>
          <div className="wt-drawer-brand">WOO TITAN</div>
          {[["Home","/"],["Play WinGo","/play"],["Wallet","/profile"],["Invite Friends","/profile"],["Results","/play#history"],["Login / Register","/login"]].map(([label,href]) =>
            <Link key={label} href={href} onClick={() => setMenuOpen(false)}>{label}<span>›</span></Link>
          )}
        </nav>
      </div>}

      <section className="home-welcome">
        <div className="welcome-copy">
          <p className="eyebrow">WELCOME TO</p>
          <h1>WOO TITAN</h1>
          <p>Your next round starts here.</p>
        </div>
        <Link href="/profile" className="welcome-wallet">
          <small>Wallet balance</small>
          <strong>— <span>BC</span></strong>
          <b>Wallet details&nbsp; ›</b>
        </Link>
      </section>

      <section className="home-shortcuts">
        {shortcuts.map(([icon,title,sub,href,tone]) => <Link href={href} key={title} className="home-shortcut">
          <span className={`shortcut-icon ${tone}`}>{icon}</span>
          <b>{title}</b><small>{sub}</small>
        </Link>)}
      </section>

      <section className="home-featured">
        <div className="section-intro">
          <div><p className="eyebrow">DISCOVER</p><h2>Featured for you</h2></div>
          <Link href="/play">Instructions&nbsp; ›</Link>
        </div>
        <div className="feature-grid">
          {cards.map(([eyebrow,title,body,action,href,tone]) => <Link href={href} key={title} className={`feature-card feature-${tone}`}>
            <span className="eyebrow">{eyebrow}</span>
            <h3>{title}</h3><p>{body}</p><b>{action}&nbsp; ›</b>
            <i aria-hidden="true">{tone === "community" ? "✧" : tone === "wallet" ? "▱" : tone === "game" ? "W" : "▥"}</i>
          </Link>)}
        </div>
      </section>

      <Link href="/play" className="quick-guide">
        <span className="guide-icon">✦</span>
        <span><b>Need a quick guide?</b><small>Find game instructions, account help and common answers.</small></span>
        <strong>›</strong>
      </Link>
      <footer className="wt-footer">WOO TITAN <span>·</span> VIRTUAL BC PLATFORM</footer>
    </main>
  );
}
