 "use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

const modes = [
  { id: "30", orbit: "30", name: "WinGo", detail: "30 seconds", label: "30sec" },
  { id: "60", orbit: "01", name: "WinGo 1", detail: "1 minute", label: "1min" },
  { id: "180", orbit: "03", name: "WinGo 3", detail: "3 minutes", label: "3min" },
  { id: "300", orbit: "05", name: "WinGo 5", detail: "5 minutes", label: "5min" },
];

export default function PlayPage() {
  const [mode, setMode] = useState("30");
  const [selection, setSelection] = useState<{type:string; value:string} | null>(null);
  const [popup, setPopup] = useState(false);
  const [amount, setAmount] = useState(1);
  const [multiplier, setMultiplier] = useState(1);
  const [quantity, setQuantity] = useState(1);
  const [agree, setAgree] = useState(true);
  const [tab, setTab] = useState("history");
  const [seconds, setSeconds] = useState(0);
  const total = useMemo(() => amount * multiplier * quantity, [amount,multiplier,quantity]);
  const currentMode = modes.find(m => m.id === mode)!;

  useEffect(() => {
    document.body.classList.add("wg-game-page");
    return () => document.body.classList.remove("wg-game-page");
  }, []);

  const choose = (type:string, value:string) => {
    setSelection({type,value}); setAmount(1); setMultiplier(1); setQuantity(1); setPopup(true);
  };
  const close = () => setPopup(false);

  return <div className="wt-reference-play">
    <header className="wg-header">
      <Link href="/" className="wg-back" aria-label="Back home">‹</Link>
      <Link className="wg-wordmark" href="/" aria-label="Woo Titan home"><span className="brand-mark">W</span><span>WOO<span className="wordmark-amp">TITAN</span></span></Link>
      <nav className="wg-header-actions"><Link href="/profile" aria-label="Wallet">♙</Link><Link href="/help" aria-label="Instructions">?</Link></nav>
    </header>

    <main className="wg-game">
      <section className="wg-wallet" aria-label="Wallet balance">
        <div className="wallet-topline"><span className="eyebrow">AVAILABLE BALANCE</span><button className="refresh-balance" type="button" aria-label="Refresh balance">↻</button></div>
        <div className="wg-balance"><strong>—</strong><span className="balance-unit">BC</span></div>
        <div className="wg-wallet-actions"><Link href="/profile" className="wallet-deposit">Add funds <span>＋</span></Link><Link href="/profile" className="wallet-withdraw">Withdraw <span>↗</span></Link></div>
      </section>

      <div className="wg-announcement"><span className="announcement-mark">i</span><p>Check the latest game information before placing a selection.</p><Link href="/help">Game info <span>↗</span></Link></div>

      <section className="wg-mode-section">
        <div className="section-heading"><div><span className="eyebrow">LIVE PLAY</span><h1>Choose your round</h1></div><span className="live-indicator"><i/> LIVE</span></div>
        <div className="wg-modes">{modes.map(m=><button key={m.id} className={`mode ${mode===m.id?"active":""}`} onClick={()=>setMode(m.id)} type="button"><span className="mode-orbit">{m.orbit}</span><span className="mode-name">{m.name}</span><small>{m.detail}</small></button>)}</div>
      </section>

      <section className="wg-round">
        <div className="round-copy"><span className="eyebrow">CURRENT ROUND</span><div className="round-name">WinGo <strong>{currentMode.label}</strong></div><div className="round-period"><span>PERIOD</span><b>Awaiting server round</b></div><button className="wg-how" type="button" onClick={()=>alert("Game rules and betting will be enabled when the server game integration is complete.")}>How to play <span>↗</span></button></div>
        <div className="round-clock"><span className="eyebrow">TIME LEFT</span><div className="timer-digits"><span>0</span><span>0</span><i>:</i><span>0</span><span>0</span></div><span className="timer-note">Waiting for server round</span></div>
        <div className="round-recent"><span className="eyebrow">RECENT RESULTS</span><div id="recentResults"><span className="recent-placeholder">Results appear here after each round.</span></div></div>
      </section>

      <section className="wg-bets">
        <div className="bet-section-heading"><div><span className="eyebrow">MAKE A SELECTION</span><h2>Pick your outcome</h2></div><span className="selection-hint">Select one option</span></div>
        <div className="wg-colours">
          {(["Green","Violet","Red"] as const).map(c=><button key={c} className={`colour-bet ${c.toLowerCase()} ${selection?.value===c?"selected":""}`} onClick={()=>choose("colour",c)}><i/>{c}</button>)}
        </div>
        <div className="number-heading"><span>NUMBER</span><small>Choose 0–9</small></div>
        <div className="number-grid wg-number-grid">{Array.from({length:10},(_,n)=><button key={n} className={`number-ball ${selection?.value===String(n)?"selected":""}`} data-selection={n} onClick={()=>choose("number",String(n))}>{n}</button>)}</div>
        <div className="number-heading size-heading"><span>SIZE</span><small>Big or small</small></div>
        <div className="big-small-grid wg-big-small"><button className={`size-bet big-bet ${selection?.value==="Big"?"selected":""}`} onClick={()=>choose("size","Big")}><span>Big</span><small>5–9</small></button><button className={`size-bet small-bet ${selection?.value==="Small"?"selected":""}`} onClick={()=>choose("size","Small")}><span>Small</span><small>0–4</small></button></div>
      </section>

      <section className="wg-history" id="history">
        <div className="history-title"><div><span className="eyebrow">ROUND ACTIVITY</span><h2>Results &amp; history</h2></div><span className="history-live">Awaiting server data</span></div>
        <div className="tabs">{[["history","Game history"],["chart","Trend chart"],["myhistory","My bets"]].map(([id,label])=><button key={id} className={`tab ${tab===id?"active":""}`} onClick={()=>setTab(id)}>{label}</button>)}</div>
        <div className="empty-state">{tab==="history"?"Game results will appear here when the game service is connected.":tab==="chart"?"Trend chart will appear here when verified result data is available.":"Your personal bets will appear here after authentication and game integration."}</div>
      </section>
    </main>

    {popup && <div className="stake-popup-backdrop" onClick={close}>
      <section className="stake-popup" role="dialog" aria-modal="true" aria-labelledby="stakePopupTitle" onClick={e=>e.stopPropagation()}>
        <button className="stake-popup-close" onClick={close} aria-label="Close">×</button>
        <div className="stake-popup-heading"><span className="eyebrow">YOUR STAKE</span><h2 id="stakePopupTitle">Set your amount</h2><p>{selection?.type} · {selection?.value}</p></div>
        <div className="wg-extra-stake"><span>Quick amount</span>{[1,10,100,1000].map(v=><button key={v} className={amount===v?"active":""} onClick={()=>setAmount(v)}>{v.toLocaleString("en-IN")}</button>)}</div>
        <label className="stake-custom-label" htmlFor="customStakeAmount">Or enter amount (BC)</label>
        <input id="customStakeAmount" className="stake-custom-input" type="number" min="1" max="10000" value={amount} onChange={e=>setAmount(Math.max(1,Math.min(10000,Number(e.target.value)||1)))}/>
        <div className="wg-stakes"><span>Multiplier</span>{[1,5,10,20,50,100].map(v=><button key={v} className={`multiplier ${multiplier===v?"active":""}`} onClick={()=>setMultiplier(v)}>×{v}</button>)}</div>
        <div className="wg-quantity"><span>Quantity</span><div className="quantity-stepper"><button onClick={()=>setQuantity(Math.max(1,quantity-1))}>−</button><strong>{quantity}</strong><button onClick={()=>setQuantity(Math.min(999,quantity+1))}>＋</button></div><b>Total stake <strong>{total.toLocaleString("en-IN")}</strong> BC</b></div>
        <label className="wg-agree"><input type="checkbox" checked={agree} onChange={e=>setAgree(e.target.checked)}/><span>I agree to the Game Rules</span></label>
        <div className="stake-popup-actions"><button onClick={close}>Cancel</button><button id="confirmButton" disabled>Preview only</button></div>
        <p className="preview-disclaimer">Bet submission is disabled until server-side game integration is verified. No BC is deducted.</p>
      </section>
    </div>}
  </div>;
}
