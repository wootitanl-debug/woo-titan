"use client";

import Link from "next/link";
import { useState } from "react";

const quickLinks = [
  { icon: "◉", title: "Play WinGo", sub: "Start a round", href: "/play", tone: "gold" },
  { icon: "◆", title: "Wallet", sub: "Balance & activity", href: "/profile", tone: "mint" },
  { icon: "♧", title: "Invite friends", sub: "Referral centre", href: "/profile", tone: "blue" },
  { icon: "▤", title: "Results", sub: "Rounds & charts", href: "/play#history", tone: "rose" },
];

const features = [
  { eyebrow: "WOO TITAN COMMUNITY", title: "Invite & celebrate", body: "Share your invitation and follow your referral activity.", link: "Explore referrals", href: "/profile", tone: "feature-dark", mark: "✧" },
  { eyebrow: "PLAYER CENTRE", title: "Your wallet, at a glance", body: "Review balance, requests and transaction history.", link: "Open wallet", href: "/profile", tone: "feature-purple", mark: "▱" },
  { eyebrow: "LIVE GAME MODES", title: "Ready for the next round?", body: "Choose 30 sec, 1 min, 3 min or 5 min WinGo.", link: "Enter game", href: "/play", tone: "feature-red", mark: "W" },
  { eyebrow: "ROUND TRACKER", title: "Follow the latest results", body: "Check settled rounds and explore the chart.", link: "View results", href: "/play#history", tone: "feature-blue", mark: "▥" },
];

export default function Home() {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <main className="wt-app home-page">
      <header className="wt-header home-header">
        <button className="wt-icon-button" aria-label="Open menu" onClick={() => setMenuOpen(true)}>☰</button>
        <Link href="/" className="wt-brand"><span className="wt-brand-mark">W</span><span>WOO <b>TITAN</b></span></Link>
        <Link href="/profile" className="wt-notification" aria-label="Notifications">♧<i /></Link>
      </header>

      {menuOpen && <div className="drawer-backdrop" onClick={() => setMenuOpen(false)}>
        <nav className="wt-drawer" onClick={e => e.stopPropagation()}>
          <button className="wt-close" onClick={() => setMenuOpen(false)}>×</button>
          <div className="wt-drawer-brand">WOO TITAN</div>
          {[["Home","/"],["Play WinGo","/play"],["Wallet","/profile"],["Invite Friends","/profile"],["Results","/play#history"],["Profile","/profile"],["Login / Register","/login"]].map(([label,href]) =>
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
        {quickLinks.map(item => <Link href={item.href} key={item.title} className="home-shortcut">
          <span className={`shortcut-icon ${item.tone}`}>{item.icon}</span>
          <b>{item.title}</b><small>{item.sub}</small>
        </Link>)}
      </section>

      <section className="home-featured">
        <div className="section-intro"><div><p className="eyebrow">DISCOVER</p><h2>Featured for you</h2></div><Link href="/play">Instructions&nbsp; ›</Link></div>
        <div className="feature-grid">
          {features.map(card => <Link href={card.href} key={card.title} className={`feature-card ${card.tone}`}>
            <span className="eyebrow">{card.eyebrow}</span><span className="feature-mark">{card.mark}</span>
            <h3>{card.title}</h3><p>{card.body}</p><b>{card.link}&nbsp; ›</b>
          </Link>)}
        </div>
      </section>

      <Link href="/play" className="quick-guide">
        <span className="guide-icon">✦</span><span><b>Need a quick guide?</b><small>Find game instructions, account help and common answers.</small></span><strong>›</strong>
      </Link>

      <footer className="wt-footer">WOO TITAN <span>·</span> VIRTUAL BC PLATFORM</footer>
      <nav className="wt-bottom-nav">
        {[["⌂","Home","/"],["▣","Play","/play"],["♧","Invite","/profile"],["◉","Wallet","/profile"],["◎","Profile","/profile"]].map(([icon,label,href]) =>
          <Link href={href} key={label} className={label === "Home" ? "selected" : ""}><span>{icon}</span><small>{label}</small></Link>
        )}
      </nav>
    </main>
  );
}
