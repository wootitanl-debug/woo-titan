"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

const modes = ["30 sec", "1 minute", "3 minutes", "5 minutes"];
const results = [
  ["WG030-1797142070","4","Small","Red"],["WG030-1797142010","7","Big","Green"],
  ["WG030-1797141950","2","Small","Red"],["WG030-1797141890","4","Small","Red"],
  ["WG030-1797141830","0","Small","Red"],["WG030-1797141770","5","Big","Green"],
  ["WG030-1797141710","6","Big","Green"],["WG030-1797141650","1","Small","Green"],
];

export default function PlayPage() {
  const [mode,setMode] = useState("30 sec");
  const [tab,setTab] = useState("Color");
  const [choice,setChoice] = useState("");
  const [amount,setAmount] = useState(10);
  const [multiplier,setMultiplier] = useState(1);
  const [quantity,setQuantity] = useState(1);
  const [historyTab,setHistoryTab] = useState("Game history");
  const [rules,setRules] = useState(false);
  const total = useMemo(() => amount * multiplier * quantity,[amount,multiplier,quantity]);
  const choose = (v:string) => setChoice(v);

  return <main className="wt-app play-page">
    <header className="wt-header play-header">
      <Link href="/" className="wt-back">‹ <span>Home</span></Link>
      <Link href="/" className="wt-brand"><span className="wt-brand-mark">W</span><span>WOO <b>TITAN</b></span></Link>
      <Link href="/profile" className="wt-notification">?</Link>
    </header>

    <section className="balance-panel">
      <div className="panel-kicker">AVAILABLE BALANCE <b>BC</b></div>
      <div className="balance-value">0 <small>BC</small></div>
      <div className="balance-actions"><Link href="/profile" className="gold-action">Add funds&nbsp; +</Link><Link href="/profile" className="dark-action">Withdraw&nbsp; ↗</Link></div>
    </section>
    <p className="game-hint">Check the latest game information before placing a selection.</p>

    <section className="rounds-panel">
      <div className="panel-heading"><div><p className="eyebrow">LIVE GAME</p><h2>Choose your round</h2></div><span className="live-label">● LIVE PREVIEW</span></div>
      <div className="mode-grid">{modes.map((m,i)=><button key={m} className={mode===m?"mode-option active":"mode-option"} onClick={()=>{setMode(m);setChoice("");}}><b>0{i}</b><strong>WinGo {i===0?"30s":i===1?"1m":i===2?"3m":"5m"}</strong><small>{m}</small></button>)}</div>
    </section>

    <section className="current-round">
      <div className="current-round-main"><p className="eyebrow">CURRENT ROUND</p><h2>WinGo 30sec</h2><small>PERIOD ID&nbsp; WT-030-1797142070</small></div>
      <div className="countdown"><small>BETTING OPEN</small><strong>00 : 00</strong><span>Preview timer</span></div>
      <div className="recent-results"><span>RECENT RESULTS</span>{[4,7,2,4,0,5,6].map((n,i)=><b key={i} className={`result-dot ${n===0||n===5?"violet":n%2?"green":"red"}`}>{n}</b>)}</div>
    </section>

    <section className="selection-panel">
      <div className="panel-heading"><div><p className="eyebrow">MAKE A SELECTION</p><h2>Pick your outcome</h2></div><small>Select one option</small></div>
      <div className="selection-label">COLOUR</div>
      <div className="colour-options">{[["Green","green"],["Violet","violet"],["Red","red"]].map(([v,c])=><button key={v} onClick={()=>choose(v)} className={`colour-button ${c} ${choice===v?"chosen":""}`}>{v}</button>)}</div>
      <div className="selection-label">NUMBER <small>Choose 0–9</small></div>
      <div className="number-options">{Array.from({length:10},(_,i)=><button key={i} onClick={()=>choose(String(i))} className={`number-button n${i} ${choice===String(i)?"chosen":""}`}>{i}</button>)}</div>
      <div className="selection-label">SIZE <small>Big or small</small></div>
      <div className="size-options"><button onClick={()=>choose("Big")} className={`size-button big ${choice==="Big"?"chosen":""}`}>Big <small>5–9</small></button><button onClick={()=>choose("Small")} className={`size-button small ${choice==="Small"?"chosen":""}`}>Small <small>0–4</small></button></div>
      <div className="selected-preview"><span>Selected option</span><b>{choice || "Choose one option"}</b></div>
      <div className="bet-config">
        <div className="panel-heading"><h3>Bet amount (BC)</h3><small>Preview only</small></div>
        <div className="amount-options">{[1,10,100,1000].map(v=><button key={v} onClick={()=>setAmount(v)} className={amount===v?"active":""}>{v}</button>)}</div>
        <label className="custom-amount">Custom amount <input type="number" min="1" max="10000" value={amount} onChange={e=>setAmount(Math.max(1,Math.min(10000,Number(e.target.value)||1)))}/></label>
        <div className="selection-label">MULTIPLIER</div>
        <div className="multiplier-options">{[1,5,10,20,50,100].map(v=><button key={v} onClick={()=>setMultiplier(v)} className={multiplier===v?"active":""}>×{v}</button>)}</div>
        <div className="quantity-row"><span>Quantity</span><div><button onClick={()=>setQuantity(Math.max(1,quantity-1))}>−</button><b>{quantity}</b><button onClick={()=>setQuantity(Math.min(100,quantity+1))}>+</button></div></div>
        <div className="total-row"><span>Total stake preview</span><b>{total.toLocaleString("en-IN")} BC</b></div>
        <label className="rules-check"><input type="checkbox" checked={rules} onChange={e=>setRules(e.target.checked)}/> I agree to the game rules.</label>
        <button className="bet-disabled" disabled>PREVIEW ONLY — BETTING NOT ACTIVE</button>
        <p className="preview-disclaimer">No BC is deducted and no bet is submitted in this preview.</p>
      </div>
    </section>

    <section className="history-panel" id="history">
      <div className="panel-heading"><div><p className="eyebrow">ROUND ACTIVITY</p><h2>Results & history</h2></div><span className="live-label">UPDATED LIVE</span></div>
      <div className="history-tabs">{["Game history","Trend chart","My bets"].map(t=><button key={t} onClick={()=>setHistoryTab(t)} className={historyTab===t?"active":""}>{t}</button>)}</div>
      <div className="history-tools"><input placeholder="Search period or result..." /><select aria-label="Filter results"><option>All results</option><option>Green</option><option>Red</option><option>Violet</option></select><button>Export CSV</button></div>
      {historyTab==="Game history" ? <div className="results-table"><div className="results-row table-head"><span>PERIOD</span><span>NUMBER</span><span>BIG/SMALL</span><span>COLOUR</span></div>{results.map((r,i)=><div className="results-row" key={i}><span>{r[0]}</span><b>{r[1]}</b><span>{r[2]}</span><em className={r[3].toLowerCase()}>{r[3]}</em></div>)}</div> : <div className="history-empty">{historyTab==="Trend chart"?"Trend information will appear here.":"Your personal bets will appear here after login."}</div>}
    </section>

    <footer className="wt-footer">WOO TITAN <span>·</span> VIRTUAL BC PREVIEW</footer>
    <nav className="wt-bottom-nav">{[["⌂","Home","/"],["▣","Play","/play"],["♧","Invite","/profile"],["◉","Wallet","/profile"],["◎","Profile","/profile"]].map(([icon,label,href])=><Link href={href} key={label} className={label==="Play"?"selected":""}><span>{icon}</span><small>{label}</small></Link>)}</nav>
  </main>;
}
