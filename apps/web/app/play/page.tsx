"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

const modes = [
  ["30", "WinGo", "30 seconds", "30 sec"],
  ["01", "WinGo 1", "1 minute", "1 minute"],
  ["03", "WinGo 3", "3 minutes", "3 minutes"],
  ["05", "WinGo 5", "5 minutes", "5 minutes"],
];
const rows = [
  ["WG030-1797182040","4","Small","Red"],["WG030-1797182010","7","Big","Green"],
  ["WG030-1797181980","2","Small","Red"],["WG030-1797181950","4","Small","Red"],
  ["WG030-1797181920","0","Small","Red"],["WG030-1797181890","5","Big","Green"],
  ["WG030-1797181860","5","Big","Green"],["WG030-1797181830","1","Small","Green"],
  ["WG030-1797181800","3","Small","Green"],["WG030-1797181770","3","Small","Green"],
  ["WG030-1797181740","3","Small","Green"],["WG030-1797181710","2","Small","Red"],
  ["WG030-1797181680","8","Big","Red"],["WG030-1797181650","7","Big","Green"],
  ["WG030-1797181620","7","Big","Green"],["WG030-1797181590","8","Big","Red"],
  ["WG030-1797181560","1","Small","Green"],["WG030-1797181530","4","Small","Red"],
  ["WG030-1797181500","4","Small","Red"],["WG030-1797181470","6","Big","Red"],
];

export default function PlayPage() {
  const [mode,setMode] = useState("30 sec");
  const [choice,setChoice] = useState("");
  const [amount,setAmount] = useState(10);
  const [multiplier,setMultiplier] = useState(1);
  const [quantity,setQuantity] = useState(1);
  const [tab,setTab] = useState("Game history");
  const [rules,setRules] = useState(false);
  const [popup,setPopup] = useState(false);
  const total = useMemo(() => amount * multiplier * quantity,[amount,multiplier,quantity]);
  const choose = (value:string) => { setChoice(value); setPopup(true); };

  return <main className="wt-app play-page">
    <header className="wt-header play-header">
      <Link href="/" className="wt-back">‹ <span>Home</span></Link>
      <Link href="/" className="wt-brand"><span className="wt-brand-mark">W</span><span>WOO<b>TITAN</b></span></Link>
      <Link href="/profile" className="wt-help">?</Link>
    </header>

    <section className="balance-panel">
      <div className="panel-kicker">AVAILABLE BALANCE</div>
      <div className="balance-value">0 <small>BC</small></div>
      <div className="balance-actions"><Link href="/profile" className="gold-action">Add funds <span>＋</span></Link><Link href="/profile" className="dark-action">Withdraw <span>↗</span></Link></div>
    </section>
    <p className="game-hint">Check the latest game information before placing a selection.</p>

    <section className="rounds-panel">
      <div className="panel-heading"><div><p className="eyebrow">LIVE GAME</p><h2>Choose your round</h2></div><span className="live-label">● LIVE</span></div>
      <div className="mode-grid">{modes.map(([code,title,sub,id])=><button key={id} onClick={()=>setMode(id)} className={`mode-option ${mode===id?"active":""}`}><b>{code}</b><strong>{title}</strong><small>{sub}</small></button>)}</div>
    </section>

    <section className="current-round">
      <div className="current-round-main"><p className="eyebrow">CURRENT ROUND</p><h2>WinGo {mode==="30 sec"?"30sec":mode==="1 minute"?"1min":mode==="3 minutes"?"3min":"5min"}</h2><small>PERIOD ID&nbsp; WG030-1797182070</small><div className="round-help">How to play&nbsp; ›</div></div>
      <div className="countdown"><small>BETTING OPEN</small><strong>00 : 00</strong><span>Preview timer</span></div>
      <div className="recent-results"><span>RECENT RESULTS</span>{[4,7,2,4,0,5,6].map((n,i)=><b key={i} className={`result-dot ${n===0||n===5?"violet":n%2?"green":"red"}`}>{n}</b>)}</div>
    </section>

    <section className="selection-panel">
      <div className="panel-heading"><div><p className="eyebrow">MAKE A SELECTION</p><h2>Pick your outcome</h2></div><small>Select one option</small></div>
      <div className="selection-label">COLOUR</div>
      <div className="colour-options">{[["Green","green"],["Violet","violet"],["Red","red"]].map(([v,t])=><button key={v} onClick={()=>choose(v)} className={`colour-button ${t}`}>{v}</button>)}</div>
      <div className="selection-label">NUMBER <small>Choose 0–9</small></div>
      <div className="number-options">{Array.from({length:10},(_,i)=><button key={i} onClick={()=>choose(String(i))} className={`number-button n${i}`}>{i}</button>)}</div>
      <div className="selection-label">SIZE <small>Big or small</small></div>
      <div className="size-options"><button onClick={()=>choose("Big")} className="size-button big">Big <small>5–9</small></button><button onClick={()=>choose("Small")} className="size-button small">Small <small>0–4</small></button></div>
    </section>

    <section className="history-panel" id="history">
      <div className="panel-heading"><div><p className="eyebrow">ROUND ACTIVITY</p><h2>Results &amp; history</h2></div><span className="history-update">UPDATED LIVE</span></div>
      <div className="history-tabs">{["Game history","Trend chart","My bets"].map(t=><button key={t} onClick={()=>setTab(t)} className={tab===t?"active":""}>{t}</button>)}</div>
      <div className="history-tools"><input placeholder="Search period or result..." aria-label="Search period or result"/><select aria-label="Filter results"><option>All results</option><option>Green</option><option>Red</option><option>Violet</option></select><button type="button">Export CSV</button></div>
      {tab==="Game history"?<div className="results-table"><div className="results-row table-head"><span>PERIOD</span><span>NUMBER</span><span>BIG/SMALL</span><span>COLOUR</span></div>{rows.map((r,i)=><div className="results-row" key={i}><span>{r[0]}</span><b>{r[1]}</b><span>{r[2]}</span><em className={r[3].toLowerCase()}>{r[3]}</em></div>)}</div>:<div className="history-empty">{tab==="Trend chart"?"Trend information will appear here.":"Your personal bets will appear here after login."}</div>}
    </section>
    <footer className="wt-footer">WOO TITAN <span>·</span> VIRTUAL BC PREVIEW</footer>

    {popup && <div className="bet-modal-backdrop" onClick={()=>setPopup(false)}><section className="bet-modal" role="dialog" aria-modal="true" aria-label="Bet amount preview" onClick={e=>e.stopPropagation()}>
      <div className="bet-modal-heading"><div><p className="eyebrow">PLACE YOUR SELECTION</p><h2>{choice}</h2></div><button className="bet-modal-close" onClick={()=>setPopup(false)}>×</button></div>
      <div className="bet-modal-label">BET AMOUNT (BC) <small>Preview only</small></div>
      <div className="amount-options">{[1,10,100,1000].map(v=><button key={v} onClick={()=>setAmount(v)} className={amount===v?"active":""}>{v}</button>)}</div>
      <label className="custom-amount">Custom amount <input type="number" min="1" max="10000" value={amount} onChange={e=>setAmount(Math.max(1,Math.min(10000,Number(e.target.value)||1)))}/></label>
      <div className="bet-modal-label">MULTIPLIER</div>
      <div className="multiplier-options">{[1,5,10,20,50,100].map(v=><button key={v} onClick={()=>setMultiplier(v)} className={multiplier===v?"active":""}>×{v}</button>)}</div>
      <div className="quantity-row"><span>Quantity</span><div><button onClick={()=>setQuantity(Math.max(1,quantity-1))}>−</button><b>{quantity}</b><button onClick={()=>setQuantity(Math.min(100,quantity+1))}>＋</button></div></div>
      <div className="total-row"><span>Total stake preview</span><b>{total.toLocaleString("en-IN")} BC</b></div>
      <label className="rules-check"><input type="checkbox" checked={rules} onChange={e=>setRules(e.target.checked)}/> I agree to the game rules.</label>
      <button className="bet-disabled" disabled>PREVIEW ONLY — BETTING NOT ACTIVE</button>
      <p className="preview-disclaimer">No BC is deducted and no bet is submitted in this preview.</p>
    </section></div>}
  </main>;
}
