 "use client";

import Link from "next/link";
import { useMemo, useState } from "react";

const modes = [
  { id: "30 sec", code: "30", title: "WinGo", sub: "30 seconds" },
  { id: "1 minute", code: "01", title: "WinGo 1", sub: "1 minute" },
  { id: "3 minutes", code: "03", title: "WinGo 3", sub: "3 minutes" },
  { id: "5 minutes", code: "05", title: "WinGo 5", sub: "5 minutes" },
];

const results = [
  ["WG030-1797182040","4","Small","Red"],
  ["WG030-1797182010","7","Big","Green"],
  ["WG030-1797181980","2","Small","Red"],
  ["WG030-1797181950","4","Small","Red"],
  ["WG030-1797181920","0","Small","Red"],
  ["WG030-1797181890","5","Big","Green"],
  ["WG030-1797181860","5","Big","Green"],
  ["WG030-1797181830","1","Small","Green"],
  ["WG030-1797181800","3","Small","Green"],
  ["WG030-1797181770","3","Small","Green"],
  ["WG030-1797181740","3","Small","Green"],
  ["WG030-1797181710","2","Small","Red"],
  ["WG030-1797181680","8","Big","Red"],
  ["WG030-1797181650","7","Big","Green"],
  ["WG030-1797181620","7","Big","Green"],
  ["WG030-1797181590","8","Big","Red"],
  ["WG030-1797181560","1","Small","Green"],
  ["WG030-1797181530","4","Small","Red"],
  ["WG030-1797181500","4","Small","Red"],
  ["WG030-1797181470","6","Big","Red"],
];

export default function PlayPage() {
  const [mode, setMode] = useState("30 sec");
  const [choice, setChoice] = useState("");
  const [amount, setAmount] = useState(10);
  const [multiplier, setMultiplier] = useState(1);
  const [quantity, setQuantity] = useState(1);
  const [historyTab, setHistoryTab] = useState("Game history");
  const [rules, setRules] = useState(false);
  const [popupOpen, setPopupOpen] = useState(false);
  const total = useMemo(() => amount * multiplier * quantity, [amount, multiplier, quantity]);

  function selectOutcome(value: string) {
    setChoice(value);
    setPopupOpen(true);
  }

  return <main className="wt-app play-page">
    <header className="wt-header play-header">
      <Link href="/" className="wt-back">‹ <span>Home</span></Link>
      <Link href="/" className="wt-brand"><span className="wt-brand-mark">W</span><span>WOO <b>TITAN</b></span></Link>
      <Link href="/profile" className="wt-notification" aria-label="Game help">?</Link>
    </header>

    <section className="balance-panel">
      <div className="panel-kicker">AVAILABLE BALANCE <b>BC</b></div>
      <div className="balance-value">0 <small>BC</small></div>
      <div className="balance-actions">
        <Link href="/profile" className="gold-action">Add funds <span>＋</span></Link>
        <Link href="/profile" className="dark-action">Withdraw <span>↗</span></Link>
      </div>
    </section>
    <p className="game-hint">Check the latest game information before placing a selection.</p>

    <section className="rounds-panel">
      <div className="panel-heading">
        <div><p className="eyebrow">LIVE GAME</p><h2>Choose your round</h2></div>
        <span className="live-label">● LIVE PREVIEW</span>
      </div>
      <div className="mode-grid">
        {modes.map((item) => <button key={item.id} className={mode === item.id ? "mode-option active" : "mode-option"} onClick={() => setMode(item.id)}>
          <b>{item.code}</b><strong>{item.title} {item.id === "30 sec" ? "30s" : item.id === "1 minute" ? "1m" : item.id === "3 minutes" ? "3m" : "5m"}</strong><small>{item.sub}</small>
        </button>)}
      </div>
    </section>

    <section className="current-round">
      <div className="current-round-main">
        <p className="eyebrow">CURRENT ROUND</p>
        <h2>WinGo {mode === "30 sec" ? "30sec" : mode === "1 minute" ? "1min" : mode === "3 minutes" ? "3min" : "5min"}</h2>
        <small>PERIOD ID&nbsp; WT-{mode === "30 sec" ? "030" : mode === "1 minute" ? "001" : mode === "3 minutes" ? "003" : "005"}-1797182070</small>
      </div>
      <div className="countdown"><small>BETTING OPEN</small><strong>00 : 00</strong><span>Preview timer</span></div>
      <div className="recent-results"><span>RECENT RESULTS</span>{[4,7,2,4,0,5,6].map((n,i)=><b key={i} className={`result-dot ${n===0||n===5?"violet":n%2?"green":"red"}`}>{n}</b>)}</div>
    </section>

    <section className="selection-panel">
      <div className="panel-heading">
        <div><p className="eyebrow">MAKE A SELECTION</p><h2>Pick your outcome</h2></div>
        <small>Select one option</small>
      </div>
      <div className="selection-label">COLOUR</div>
      <div className="colour-options">
        {[["Green","green"],["Violet","violet"],["Red","red"]].map(([value,tone])=><button key={value} onClick={()=>selectOutcome(value)} className={`colour-button ${tone}`}>{value}</button>)}
      </div>
      <div className="selection-label">NUMBER <small>Choose 0–9</small></div>
      <div className="number-options">
        {Array.from({length:10},(_,i)=><button key={i} onClick={()=>selectOutcome(String(i))} className={`number-button n${i}`}>{i}</button>)}
      </div>
      <div className="selection-label">SIZE <small>Big or small</small></div>
      <div className="size-options">
        <button onClick={()=>selectOutcome("Big")} className="size-button big">Big <small>5–9</small></button>
        <button onClick={()=>selectOutcome("Small")} className="size-button small">Small <small>0–4</small></button>
      </div>
      <p className="selection-note">Choose an outcome to view the bet amount options.</p>
    </section>

    <section className="history-panel" id="history">
      <div className="panel-heading">
        <div><p className="eyebrow">ROUND ACTIVITY</p><h2>Results &amp; history</h2></div>
        <span className="live-label">UPDATED LIVE</span>
      </div>
      <div className="history-tabs">{["Game history","Trend chart","My bets"].map(t=><button key={t} onClick={()=>setHistoryTab(t)} className={historyTab===t?"active":""}>{t}</button>)}</div>
      <div className="history-tools"><input placeholder="Search period or result..." aria-label="Search period or result" /><select aria-label="Filter results"><option>All results</option><option>Green</option><option>Red</option><option>Violet</option></select><button type="button">Export CSV</button></div>
      {historyTab === "Game history" ? <div className="results-table">
        <div className="results-row table-head"><span>PERIOD</span><span>NUMBER</span><span>BIG/SMALL</span><span>COLOUR</span></div>
        {results.map((r,i)=><div className="results-row" key={i}><span>{r[0]}</span><b>{r[1]}</b><span>{r[2]}</span><em className={r[3].toLowerCase()}>{r[3]}</em></div>)}
      </div> : <div className="history-empty">{historyTab === "Trend chart" ? "Trend information will appear here." : "Your personal bets will appear here after login."}</div>}
    </section>

    <footer className="wt-footer">WOO TITAN <span>·</span> VIRTUAL BC PREVIEW</footer>
    <nav className="wt-bottom-nav">{[["⌂","Home","/"],["▣","Play","/play"],["♧","Invite","/profile"],["◉","Wallet","/profile"],["◎","Profile","/profile"]].map(([icon,label,href])=><Link href={href} key={label} className={label==="Play"?"selected":""}><span>{icon}</span><small>{label}</small></Link>)}</nav>

    {popupOpen && <div className="bet-modal-backdrop" role="presentation" onClick={()=>setPopupOpen(false)}>
      <section className="bet-modal" role="dialog" aria-modal="true" aria-label="Bet amount preview" onClick={e=>e.stopPropagation()}>
        <div className="bet-modal-heading"><div><p className="eyebrow">PLACE YOUR SELECTION</p><h2>{choice}</h2></div><button className="bet-modal-close" onClick={()=>setPopupOpen(false)} aria-label="Close">×</button></div>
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
      </section>
    </div>}
  </main>;
}
