"use client";

import Link from "next/link";
import { useState } from "react";

export default function Home() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="wingo-home">
      <header className="home-topbar">
        <button className="home-icon-button" id="homeMenuButton" aria-label="Open menu" onClick={() => setMenuOpen(true)}>☰</button>
        <Link className="home-brand" href="/" aria-label="Woo Titan home">
          <span className="brand-mark">W</span>
          <span>WOO<span className="home-brand-accent">TITAN</span></span>
        </Link>
        <Link className="home-inbox" href="/profile" aria-label="Notifications">♧<i /></Link>
      </header>

      {menuOpen && (
        <div className="drawer-backdrop" onClick={() => setMenuOpen(false)}>
          <nav className="wt-drawer" onClick={(event) => event.stopPropagation()}>
            <button className="wt-close" onClick={() => setMenuOpen(false)} aria-label="Close menu">×</button>
            <div className="wt-drawer-brand">WOO TITAN</div>
            {[["Home", "/"], ["Play WinGo", "/play"], ["Wallet", "/profile"], ["Invite Friends", "/profile"], ["Results", "/play#history"], ["Login / Register", "/login"]].map(([label, href]) => (
              <Link key={label} href={href} onClick={() => setMenuOpen(false)}>{label}<span>›</span></Link>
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
            <span>Wallet balance</span>
            <strong>— <small>BC</small></strong>
            <Link href="/profile">Wallet details&nbsp; ›</Link>
          </div>
        </section>

        <section className="home-shortcuts" aria-label="Quick links">
          <Link href="/play" className="shortcut"><span className="shortcut-icon icon-play">◉</span><b>Play WinGo</b><small>Start a round</small></Link>
          <Link href="/profile" className="shortcut"><span className="shortcut-icon icon-wallet">◆</span><b>Wallet</b><small>Balance &amp; activity</small></Link>
          <Link href="/profile" className="shortcut"><span className="shortcut-icon icon-invite">♧</span><b>Invite friends</b><small>Referral centre</small></Link>
          <Link href="/play#history" className="shortcut"><span className="shortcut-icon icon-results">▤</span><b>Results</b><small>Rounds &amp; charts</small></Link>
        </section>

        <section className="home-section-head">
          <div><span className="eyebrow">DISCOVER</span><h2>Featured for you</h2></div>
          <Link href="/play">Instructions&nbsp; ›</Link>
        </section>

        <section className="promo-grid">
          <Link className="promo-card promo-gold" href="/profile">
            <span className="promo-kicker">WOO TITAN COMMUNITY</span>
            <strong>Invite &amp;<br />celebrate</strong>
            <span className="promo-desc">Share your invitation and follow your referral activity.</span>
            <span className="promo-cta">Explore referrals&nbsp; ›</span>
            <span className="promo-art art-coins" aria-hidden="true">✦　◈<br />　✧　◉</span>
          </Link>
          <Link className="promo-card promo-violet" href="/profile">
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
          <Link href="/play" aria-label="Open instructions">›</Link>
        </section>
      </main>
    </div>
  );
}
