"use client";

import { useState } from "react";
import Link from "next/link";

const modes = ["30s", "1m", "3m", "5m"];
const shortcuts = [
  ["🎮", "Play WinGo", "/login"],
  ["👛", "Wallet", "/login"],
  ["🎁", "Invite Friends", "/login"],
  ["📊", "Results", "#results"],
];

export default function Home() {
  const [mode, setMode] = useState("30s");
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <main className="wt-app">
      <header className="wt-header">
        <button className="wt-icon-button" aria-label="Open menu" onClick={() => setMenuOpen(!menuOpen)}>☰</button>
        <Link href="/" className="wt-brand"><span className="wt-brand-mark">W</span><span>WOO <b>TITAN</b></span></Link>
        <Link href="/login" className="wt-notification" aria-label="Notifications">♧</Link>
      </header>

      {menuOpen && (
        <nav className="wt-drawer">
          <button className="wt-close" onClick={() => setMenuOpen(false)}>✕</button>
          <div className="wt-drawer-brand">WOO TITAN</div>
          {["Home", "Play WinGo", "Wallet", "Invite Friends", "Results", "Notifications & Announcements", "How to Play", "Login / Register"].map((item) =>
            <Link key={item} href={item === "Home" ? "/" : "/login"} onClick={() => setMenuOpen(false)}>{item}<span>›</span></Link>
          )}
        </nav>
      )}

      <section className="wt-welcome">
        <p className="wt-eyebrow">WELCOME TO</p>
        <h1>Woo <span>Titan</span></h1>
        <p className="wt-subtitle">Play smart. Enjoy the experience.</p>
        <div className="wt-wallet-preview">
          <div><small>YOUR BC BALANCE</small><strong>Login to view balance</strong></div>
          <Link href="/login" className="wt-gold-button">Login</Link>
        </div>
      </section>

      <section className="wt-shortcuts">
        {shortcuts.map(([icon, label, href]) => <Link href={href} className="wt-shortcut" key={label}>
          <span>{icon}</span><small>{label}</small>
        </Link>)}
      </section>

      <section className="wt-section">
        <div className="wt-section-heading"><div><p className="wt-eyebrow">FEATURED GAME</p><h2>WinGo</h2></div><span className="wt-live"><i /> GAME PREVIEW</span></div>
        <div className="wt-game-card">
          <div className="wt-game-top"><div><span className="wt-game-logo">W</span><div><b>WinGo</b><small>Choose your game mode</small></div></div><span className="wt-bc-pill">BC</span></div>
          <div className="wt-mode-row">{modes.map(m => <button key={m} onClick={() => setMode(m)} className={mode === m ? "wt-mode active" : "wt-mode"}>{m}</button>)}</div>
          <div className="wt-game-info"><span>Selected mode</span><b>{mode}</b></div>
          <Link href="/login" className="wt-play-button">LOGIN TO PLAY <span>→</span></Link>
          <p className="wt-demo-note">Virtual BetCoin only · Demo interface</p>
        </div>
      </section>

      <section className="wt-section" id="results">
        <div className="wt-section-heading"><div><p className="wt-eyebrow">STAY UPDATED</p><h2>Discover</h2></div><span className="wt-arrow">→</span></div>
        <div className="wt-discover-grid">
          <article className="wt-discover-card wt-gold-card"><span>✦</span><h3>Quick Guide</h3><p>Learn how Woo Titan works.</p><Link href="/login">Explore →</Link></article>
          <article className="wt-discover-card wt-blue-card"><span>♧</span><h3>Announcements</h3><p>Updates and platform news.</p><Link href="/login">View updates →</Link></article>
        </div>
      </section>

      <section className="wt-section wt-info">
        <p className="wt-eyebrow">ABOUT THE PLATFORM</p>
        <h2>Your game. Your experience.</h2>
        <p>Woo Titan is a virtual-currency game interface. BetCoin (BC) is virtual and has no cash value. Deposits and withdrawals, when enabled, are simulated only.</p>
      </section>

      <footer className="wt-footer">WOO TITAN <span>·</span> DEVELOPMENT PREVIEW</footer>

      <nav className="wt-bottom-nav">
        {[["⌂","Home","/"],["▣","Play","/login"],["♧","Invite Friends","/login"],["◉","Wallet","/login"],["◎","Account","/login"]].map(([icon,label,href]) =>
          <Link href={href} key={label} className={label === "Home" ? "selected" : ""}><span>{icon}</span><small>{label}</small></Link>
        )}
      </nav>
    </main>
  );
}
