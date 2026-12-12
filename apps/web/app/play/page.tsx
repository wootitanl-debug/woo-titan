"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

const modes = ["30s", "1m", "3m", "5m"];
const quickAmounts = [1, 10, 100, 1000];
const multipliers = [1, 5, 10, 20, 50, 100];

export default function PlayPage() {
  const [mode, setMode] = useState("30s");
  const [tab, setTab] = useState("Color");
  const [choice, setChoice] = useState("");
  const [amount, setAmount] = useState(10);
  const [multiplier, setMultiplier] = useState(1);
  const [quantity, setQuantity] = useState(1);
  const total = useMemo(() => amount * multiplier * quantity, [amount, multiplier, quantity]);

  const selectChoice = (value: string) => setChoice(value);
  const resetBet = () => { setChoice(""); setQuantity(1); };

  return (
    <main className="wt-app wt-play-app">
      <header className="wt-header">
        <Link href="/" className="wt-back">← <span>Home</span></Link>
        <Link href="/" className="wt-brand"><span className="wt-brand-mark">W</span><span>WOO <b>TITAN</b></span></Link>
        <Link href="/login" className="wt-bc-header">BC · Login</Link>
      </header>

      <section className="wt-play-title">
        <div><p className="wt-eyebrow">VIRTUAL GAME</p><h1>Win<span>Go</span></h1></div>
        <span className="wt-preview-tag"><i /> PREVIEW</span>
      </section>

      <section className="wt-round-panel">
        <div className="wt-round-head"><span>PERIOD ID</span><span className="wt-round-status">DEMO · NOT LIVE</span></div>
        <div className="wt-round-id">Preview mode — no active round</div>
        <div className="wt-round-bottom">
          <div><small>COUNTDOWN</small><strong>-- : --</strong></div>
          <div className="wt-round-divider" />
          <div><small>YOUR BC BALANCE</small><strong>Login to view</strong></div>
        </div>
      </section>

      <section className="wt-game-mode-panel">
        <div className="wt-game-mode-label">CHOOSE GAME MODE</div>
        <div className="wt-game-mode-grid">
          {modes.map(m => <button key={m} className={mode === m ? "wt-game-mode active" : "wt-game-mode"} onClick={() => { setMode(m); resetBet(); }}>{m}</button>)}
        </div>
      </section>

      <section className="wt-bet-panel">
        <div className="wt-bet-tabs">
          {["Color", "Number", "Big/Small"].map(t => <button key={t} onClick={() => { setTab(t); resetBet(); }} className={tab === t ? "active" : ""}>{t}</button>)}
        </div>

        {tab === "Color" && <div className="wt-color-grid">
          {[["Green","green"],["Violet","violet"],["Red","red"]].map(([label, color]) =>
            <button key={label} onClick={() => selectChoice(label)} className={`wt-color-choice ${color} ${choice === label ? "chosen" : ""}`}>{label}</button>
          )}
        </div>}

        {tab === "Number" && <div className="wt-number-grid">
          {Array.from({length:10},(_,i) => <button key={i} onClick={() => selectChoice(String(i))} className={`wt-number-choice n${i} ${choice === String(i) ? "chosen" : ""}`}>{i}</button>)}
        </div>}

        {tab === "Big/Small" && <div className="wt-size-grid">
          {["Big","Small"].map(label => <button key={label} onClick={() => selectChoice(label)} className={`wt-size-choice ${label.toLowerCase()} ${choice === label ? "chosen" : ""}`}>{label}<small>{label === "Big" ? "5–9" : "0–4"}</small></button>)}
        </div>}

        <div className="wt-preview-selection">
          <span>Selected option</span><strong>{choice || "Choose an option above"}</strong>
        </div>

        <div className="wt-bet-config">
          <div className="wt-config-title">Bet amount (BC)</div>
          <div className="wt-amount-presets">
            {quickAmounts.map(v => <button key={v} onClick={() => setAmount(v)} className={amount === v ? "active" : ""}>{v}</button>)}
          </div>
          <label className="wt-custom-amount">Custom amount
            <input type="number" min="1" max="10000" value={amount} onChange={e => setAmount(Math.max(1, Math.min(10000, Number(e.target.value) || 1)))} />
          </label>
          <div className="wt-config-title wt-multiplier-title">Multiplier</div>
          <div className="wt-multiplier-grid">
            {multipliers.map(v => <button key={v} onClick={() => setMultiplier(v)} className={multiplier === v ? "active" : ""}>×{v}</button>)}
          </div>
          <div className="wt-quantity-row"><span>Quantity</span><div><button onClick={() => setQuantity(Math.max(1, quantity - 1))} aria-label="Decrease quantity">−</button><strong>{quantity}</strong><button onClick={() => setQuantity(Math.min(100, quantity + 1))} aria-label="Increase quantity">+</button></div></div>
          <div className="wt-total-row"><span>Total stake preview</span><strong>{total.toLocaleString("en-IN")} BC</strong></div>
          <button className="wt-confirm-preview" disabled>LOGIN REQUIRED — BETTING NOT ACTIVE</button>
          <p className="wt-game-disclaimer">This is an interface preview. No BC is deducted, no bet is submitted and no result is generated.</p>
        </div>
      </section>

      <section className="wt-history-panel">
        <div className="wt-history-tabs"><button className="active">Game History</button><button>Trend</button><button>My Bets</button></div>
        <div className="wt-empty-history"><span>◷</span><strong>No live results yet</strong><small>Round history will appear when the game backend is connected.</small></div>
      </section>

      <footer className="wt-footer">WOO TITAN <span>·</span> VIRTUAL BC PREVIEW</footer>
      <nav className="wt-bottom-nav">
        {[["⌂","Home","/"],["▣","Play","/play"],["♧","Invite Friends","/login"],["◉","Wallet","/login"],["◎","Account","/login"]].map(([icon,label,href]) =>
          <Link href={href} key={label} className={label === "Play" ? "selected" : ""}><span>{icon}</span><small>{label}</small></Link>
        )}
      </nav>
    </main>
  );
}
