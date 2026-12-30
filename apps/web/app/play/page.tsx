"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

const modes = [
  { id: "30", code: "30S", orbit: "30", name: "WinGo", detail: "30 seconds", label: "30sec" },
  { id: "60", code: "1M", orbit: "01", name: "WinGo 1", detail: "1 minute", label: "1min" },
  { id: "180", code: "3M", orbit: "03", name: "WinGo 3", detail: "3 minutes", label: "3min" },
  { id: "300", code: "5M", orbit: "05", name: "WinGo 5", detail: "5 minutes", label: "5min" },
];

type Round = {
  id: string;
  period_id: string;
  status: string;
  scheduled_at: string;
  betting_opens_at: string | null;
  betting_closes_at: string | null;
  draw_at: string;
  commitment_algorithm: string | null;
  commitment_hash: string | null;
  committed_at: string | null;
};

type Result = {
  mode_code: string;
  display_name: string;
  period_id: string;
  draw_at: string;
  published_at: string;
  result_number: number;
  result_color: string;
  result_size: string;
  derivation_version: string | null;
  result_payload: unknown;
  commitment_algorithm: string | null;
  commitment_hash: string | null;
  revealed_seed: string | null;
  committed_at: string | null;
  revealed_at: string | null;
  verification_status: string | null;
  commitment_valid: boolean | null;
  derivation_valid: boolean | null;
  verified_at: string | null;
};

type FeedMode = { mode_code: string; currentRound: Round | null; recentResults: Result[] };
type Feed = { modes: FeedMode[]; serverTime: string };
type MyBet = { id: string; status: string; total_stake_units: string; total_fee_units: string; total_contract_units: string; accepted_at: string; settled_at: string | null; period_id: string; mode_code: string; result_number: number | null; selections: Array<{ type: string; code: string; stake_units: number; outcome: string | null; payout_units: number | null }> };

function formatCountdown(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function fairnessLabel(result: Result) {
  if (!result.verification_status) return "Verification pending";
  if (result.verification_status.toUpperCase() === "PASSED" && result.commitment_valid === true && result.derivation_valid === true) return "Verified";
  return result.verification_status.replaceAll("_", " ");
}

export default function PlayPage() {
  const [mode, setMode] = useState("30");
  const [selection, setSelection] = useState<{ type: string; value: string } | null>(null);
  const [popup, setPopup] = useState(false);
  const [walletMenuOpen, setWalletMenuOpen] = useState(false);
  const [amount, setAmount] = useState(1);
  const [multiplier, setMultiplier] = useState(1);
  const [quantity, setQuantity] = useState(1);
  const [agree, setAgree] = useState(true);
  const [tab, setTab] = useState("history");
  const [feed, setFeed] = useState<Feed | null>(null);
  const [feedError, setFeedError] = useState(false);
  const [clockNow, setClockNow] = useState(Date.now());
  const [serverClockOffset, setServerClockOffset] = useState(0);
  const [expandedProof, setExpandedProof] = useState<string | null>(null);
  const [playerBalance, setPlayerBalance] = useState<number | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [myBets, setMyBets] = useState<MyBet[]>([]);
  const [betSubmitting, setBetSubmitting] = useState(false);
  const [betMessage, setBetMessage] = useState("");
  const [pendingBetKey, setPendingBetKey] = useState<string | null>(null);
  const [settlementNotices, setSettlementNotices] = useState<MyBet[]>([]);
  const settlementNotice = settlementNotices[0] ?? null;
  const dismissSettlementNotice = () => setSettlementNotices(current => current.slice(1));
  const seenBetStatuses = useRef<Map<string, string>>(new Map());
  const firstBetsLoad = useRef(true);
  const total = useMemo(() => amount * multiplier * quantity, [amount, multiplier, quantity]);
  const currentMode = modes.find((m) => m.id === mode)!;
  const modeFeed = feed?.modes.find((m) => m.mode_code === currentMode.code);
  const currentRound = modeFeed?.currentRound ?? null;
  const recentResults = modeFeed?.recentResults ?? [];
  // One shared round countdown always runs to draw_at. Betting closes independently
  // at betting_closes_at, exactly five seconds before the draw.
  const roundDeadline = currentRound?.draw_at ?? null;
  const serverNow = clockNow + serverClockOffset;
  const deadlineMs = roundDeadline ? new Date(roundDeadline).getTime() : 0;
  const remaining = deadlineMs > 0 && Number.isFinite(deadlineMs) ? Math.max(0, deadlineMs - serverNow) : 0;
  const countdownText = formatCountdown(remaining);
  const bettingCloseAt = currentRound?.betting_closes_at ? new Date(currentRound.betting_closes_at).getTime() : 0;
  const bettingOpen = Boolean(currentRound && currentRound.status === "BETTING_OPEN" && serverNow < bettingCloseAt);

  useEffect(() => {
    document.body.classList.add("wg-game-page");
    return () => document.body.classList.remove("wg-game-page");
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch("/api/game/rounds?mode=ALL", { cache: "no-store" });
        if (!response.ok) throw new Error("feed unavailable");
        const data = (await response.json()) as Feed;
        if (active) {
          setFeed(data);
          if (data.serverTime) setServerClockOffset(new Date(data.serverTime).getTime() - Date.now());
          setFeedError(false);
        }
      } catch {
        if (active) setFeedError(true);
      }
    };
    void load();
    const loadPlayer = async () => {
      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (!response.ok) { setAuthenticated(false); setPlayerBalance(null); return; }
        const data = await response.json();
        setAuthenticated(true);
        setPlayerBalance(Number(data.player?.balanceBC ?? 0));
      } catch { setAuthenticated(false); }
    };
    void loadPlayer();
    const poll = window.setInterval(() => { void load(); }, 2000);
    const balancePoll = window.setInterval(() => { void loadPlayer(); }, 10000);
    const clock = window.setInterval(() => setClockNow(Date.now()), 200);
    return () => {
      active = false;
      window.clearInterval(poll);
      window.clearInterval(balancePoll);
      window.clearInterval(clock);
    };
  }, []);

  const choose = (type: string, value: string) => {
    setPendingBetKey(null);
    setSelection({ type, value });
    setAmount(1);
    setMultiplier(1);
    setQuantity(1);
    setPopup(true);
  };
  const close = () => setPopup(false);
  const loadMyBets = async () => {
    try {
      const response = await fetch("/api/game/bets", { cache: "no-store" });
      if (!response.ok) { setMyBets([]); return; }
      const data = await response.json();
      const bets: MyBet[] = Array.isArray(data.bets) ? data.bets : [];
      if (firstBetsLoad.current) {
        for (const bet of bets) seenBetStatuses.current.set(bet.id, bet.status);
        firstBetsLoad.current = false;
      } else {
        const newlySettled = bets.filter((bet) => {
          const previous = seenBetStatuses.current.get(bet.id);
          return previous === "ACCEPTED" && (bet.status === "WON" || bet.status === "LOST");
        });
        if (newlySettled.length) {
          setSettlementNotices(current => {
            const queuedIds = new Set(current.map(item => item.id));
            return [...current, ...newlySettled.filter(item => !queuedIds.has(item.id))];
          });
        }
        for (const bet of bets) seenBetStatuses.current.set(bet.id, bet.status);
      }
      setMyBets(bets);
    } catch { setMyBets([]); }
  };
  useEffect(() => {
    if (!authenticated) return;
    void loadMyBets();
    const betPoll = window.setInterval(() => { void loadMyBets(); }, 2500);
    return () => window.clearInterval(betPoll);
  }, [authenticated]);

  const placeBet = async () => {
    if (!authenticated) { setBetMessage("Please sign in before placing a bet."); return; }
    if (!currentRound?.id || !bettingOpen || !selection) {
      setBetMessage("There is no open betting round for this mode. Please wait for the next round."); return;
    }
    if (!agree) { setBetMessage("Please agree to the Game Rules before continuing."); return; }
    setBetSubmitting(true); setBetMessage("");
    const requestKey = pendingBetKey || crypto.randomUUID();
    setPendingBetKey(requestKey);
    const type = selection.type === "colour" ? "COLOR" : selection.type === "number" ? "NUMBER" : "SIZE";
    const code = selection.type === "colour" ? selection.value.toUpperCase() : selection.value.toUpperCase();
    try {
      const response = await fetch("/api/game/bets", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roundId: currentRound.id, idempotencyKey: requestKey,
          selections: [{ type, code, stakeUnits: total }] })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setPendingBetKey(null); setBetMessage(data.error || "Your bet could not be accepted."); return; }
      setPendingBetKey(null);
      if (data.bet?.id) seenBetStatuses.current.set(String(data.bet.id), "ACCEPTED");
      firstBetsLoad.current = false;
      setBetMessage(`Bet accepted. ${total.toLocaleString("en-IN")} BC stake recorded.`);
      setPlayerBalance(value => value === null ? null : value - total);
      await loadMyBets();
      window.setTimeout(() => setPopup(false), 900);
    } catch { setBetMessage("Network error. Please check your bet history before trying again."); }
    finally { setBetSubmitting(false); }
  };
  const statusText = currentRound ? currentRound.status.replaceAll("_", " ") : feedError ? "Feed unavailable" : "Waiting for round";

  return <div className="wt-reference-play">
    <header className="wg-header">
      <Link href="/" className="wg-back" aria-label="Back home">‹</Link>
      <Link className="wg-wordmark" href="/" aria-label="Woo Titan home"><span className="brand-mark">W</span><span>WOO<span className="wordmark-amp">TITAN</span></span></Link>
      <nav className="wg-header-actions">
        <div className="wg-header-wallet">
          <button className="header-balance-trigger" type="button" aria-label="Open wallet menu" aria-expanded={walletMenuOpen} onClick={() => setWalletMenuOpen((open) => !open)}>
            <span>{playerBalance === null ? "—" : playerBalance.toLocaleString("en-IN")}</span><small>BC</small><i>⌄</i>
          </button>
          {walletMenuOpen && <div className="header-wallet-menu">
            <div className="header-wallet-total"><span>AVAILABLE BALANCE</span><strong>{playerBalance === null ? "—" : playerBalance.toLocaleString("en-IN")} <small>BC</small></strong></div>
            <button className="header-wallet-refresh" type="button" onClick={async () => { const r = await fetch("/api/auth/me", { cache: "no-store" }); if (r.ok) { const d = await r.json(); setAuthenticated(true); setPlayerBalance(Number(d.player?.balanceBC ?? 0)); } }}>↻ Refresh balance</button>
            <Link href="/profile" onClick={() => setWalletMenuOpen(false)}>＋ Add funds</Link>
            <Link href="/profile" onClick={() => setWalletMenuOpen(false)}>↗ Withdraw</Link>
            <Link href="/profile" onClick={() => setWalletMenuOpen(false)}>♙ Wallet & transactions</Link>
          </div>}
        </div>
        <Link href="/help" aria-label="Instructions">?</Link>
      </nav>
    </header>

    <main className="wg-game">
      <section className="wg-mode-section">
        <div className="section-heading"><div><h1>Choose your round</h1></div><span className="live-indicator"><i/> LIVE</span></div>
        <div className="wg-modes">{modes.map((m) => <button key={m.id} className={`mode ${mode === m.id ? "active" : ""}`} onClick={() => setMode(m.id)} type="button"><span className="mode-orbit">{m.orbit}</span><span className="mode-name">{m.name}</span><small>{m.detail}</small></button>)}</div>
      </section>

      <section className="wg-round">
        <div className="round-copy"><div className="round-name">WinGo <strong>{currentMode.label}</strong></div><div className="round-period"><span>PERIOD</span><b>{currentRound?.period_id ?? statusText}</b></div><button className="wg-how" type="button" onClick={() => window.location.href = "/help"}>How to play <span>↗</span></button></div>
        <div className="round-clock"><span className="eyebrow">TIME LEFT</span><div className="timer-digits"><span>{countdownText.slice(0, 2)[0]}</span><span>{countdownText.slice(0, 2)[1]}</span><i>:</i><span>{countdownText.slice(3, 4)[0]}</span><span>{countdownText.slice(4, 5)[0]}</span></div><span className="timer-note">{currentRound ? (bettingOpen ? "Betting open" : "Betting closed · result pending") : "Waiting for server round"}</span></div>
        <div className="round-recent"><span className="eyebrow">RECENT RESULTS</span><div id="recentResults">{recentResults.length ? recentResults.slice(0, 10).map((r) => <span key={`${r.mode_code}:${r.period_id}`} className={`number-ball ${r.result_color.toLowerCase()}`} title={`${r.period_id} · ${r.result_size}`}>{r.result_number}</span>) : <span className="recent-placeholder">{feedError ? "Unable to load results." : "Published results will appear here."}</span>}</div></div>
      </section>

      <section className={`wg-bets ${bettingOpen ? "" : "betting-closed"}`}>
        <div className="bet-section-heading"><div><h2>Pick your outcome</h2></div><span className="selection-hint">Select one option</span></div>
        <div className="wg-colours">{(["Green", "Violet", "Red"] as const).map((c) => <button key={c} className={`colour-bet ${c.toLowerCase()} ${selection?.value === c ? "selected" : ""}`} disabled={!bettingOpen} onClick={() => choose("colour", c)}><i/>{c}</button>)}</div>
        <div className="number-heading"><span>NUMBER</span><small>Choose 0–9</small></div>
        <div className="number-grid wg-number-grid">{Array.from({ length: 10 }, (_, n) => <button key={n} className={`number-ball ${selection?.value === String(n) ? "selected" : ""}`} data-selection={n} disabled={!bettingOpen} onClick={() => choose("number", String(n))}>{n}</button>)}</div>
        <div className="number-heading size-heading"><span>SIZE</span><small>Big or small</small></div>
        <div className="big-small-grid wg-big-small"><button className={`size-bet big-bet ${selection?.value === "Big" ? "selected" : ""}`} disabled={!bettingOpen} onClick={() => choose("size", "Big")}><span>Big</span><small>5–9</small></button><button className={`size-bet small-bet ${selection?.value === "Small" ? "selected" : ""}`} disabled={!bettingOpen} onClick={() => choose("size", "Small")}><span>Small</span><small>0–4</small></button></div>
      </section>

      <section className="wg-history" id="history">
        <div className="history-title"><div><span className="eyebrow">ROUND ACTIVITY</span><h2>Results &amp; history</h2></div><span className="history-live">{feedError ? "Connection issue" : feed ? "Live feed connected" : "Connecting…"}</span></div>
        <div className="tabs">{[["history", "Game history"], ["chart", "Trend chart"], ["myhistory", "My bets"]].map(([id, label]) => <button key={id} className={`tab ${tab === id ? "active" : ""}`} onClick={() => { setTab(id); if (id === "myhistory") void loadMyBets(); }}>{label}</button>)}</div>
        {tab === "history" ? <div className="activity-list">
          {recentResults.length ? recentResults.slice(0, 20).map((r) => <article className="activity-card" key={`${r.mode_code}:${r.period_id}`}>
            <div className="activity-main"><span className={`activity-number ${r.result_number === 0 ? "dual-zero" : r.result_number === 5 ? "dual-five" : r.result_color.toLowerCase()}`}>{r.result_number}</span><div className="activity-detail"><strong>Period {r.period_id}</strong><span>{r.display_name || r.mode_code} · {r.result_color} · {r.result_size}</span><small>Round time: {r.draw_at ? new Date(r.draw_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Kolkata" }) : "—"}</small><small>Published: {r.published_at ? new Date(r.published_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Kolkata" }) : "Pending"}</small></div><span className={`activity-size ${r.result_size.toLowerCase()}`}>{r.result_size}</span></div>
            <div className="activity-proof"><span className={r.verification_status?.toUpperCase() === "PASSED" && r.commitment_valid === true && r.derivation_valid === true ? "proof-good" : "proof-pending"}>{fairnessLabel(r)}</span><button type="button" onClick={() => setExpandedProof(expandedProof === r.period_id ? null : r.period_id)}>{expandedProof === r.period_id ? "Hide proof" : "View proof"}</button></div>
            {expandedProof === r.period_id && <div className="proof-details"><p><b>Commitment:</b> {r.commitment_hash || "Not available"}</p><p><b>Revealed seed:</b> {r.revealed_seed || "Not available"}</p><p><b>Algorithm:</b> {r.commitment_algorithm || "Not available"}</p><p><b>Commitment valid:</b> {String(r.commitment_valid)}</p><p><b>Result derivation valid:</b> {String(r.derivation_valid)}</p></div>}
          </article>) : <div className="empty-state">{feedError ? "Game feed is temporarily unavailable. Retrying automatically." : "No completed rounds yet. Results will appear here automatically."}</div>}
        </div> : tab === "chart" ? <div className="trend-panel">{recentResults.length ? <><div className="trend-summary"><strong>Recent number trend</strong><span>Latest {Math.min(recentResults.length, 10)} results</span></div><div className="trend-balls">{recentResults.slice(0, 10).map((r) => <div className="trend-item" key={`${r.mode_code}:${r.period_id}`}><span className={`activity-number ${r.result_number === 0 ? "dual-zero" : r.result_number === 5 ? "dual-five" : r.result_color.toLowerCase()}`}>{r.result_number}</span><small>{r.result_size}</small></div>)}</div><p className="trend-disclaimer">Past results are historical information only and do not predict future outcomes.</p></> : <div className="empty-state">Trend data will appear after results are published.</div>}</div> : <div className="bet-history-list">{!authenticated ? <div className="empty-state">Sign in to view your bets.</div> : myBets.length ? myBets.map((b) => <article className="bet-history-card" key={b.id}><div className="bet-history-top"><strong>Period {b.period_id}</strong><span className="bet-status">{b.status.replaceAll("_", " ")}</span></div><p className="bet-history-selection">{b.selections.map(x => `${x.type} ${x.code}`).join(" · ")}</p><div className="bet-history-grid"><div><small>Stake</small><strong>{Number(b.total_stake_units).toLocaleString("en-IN")} BC</strong></div><div><small>Payout</small><strong>{b.selections.reduce((sum, x) => sum + Number(x.payout_units || 0), 0).toLocaleString("en-IN")} BC</strong></div></div></article>) : <div className="empty-state">No bets yet. Your accepted bets will appear here.</div>}</div>}
      </section>
    </main>

    {popup && <div className="stake-popup-backdrop" onClick={close}>
      <section className="stake-popup" role="dialog" aria-modal="true" aria-labelledby="stakePopupTitle" onClick={(e) => e.stopPropagation()}>
        <button className="stake-popup-close" onClick={close} aria-label="Close">×</button>
        <div className="stake-popup-heading"><span className="eyebrow">YOUR STAKE</span><h2 id="stakePopupTitle">Set your amount</h2><p>{selection?.type} · {selection?.value}</p></div>
        <div className="wg-extra-stake"><span>Quick amount</span>{[1, 10, 100, 1000].map((v) => <button key={v} className={amount === v ? "active" : ""} onClick={() => { setPendingBetKey(null); setAmount(v); }}>{v.toLocaleString("en-IN")}</button>)}</div>
        <label className="stake-custom-label" htmlFor="customStakeAmount">Or enter amount (BC)</label>
        <input id="customStakeAmount" className="stake-custom-input" type="number" min="1" max="10000" value={amount} onChange={(e) => { setPendingBetKey(null); setAmount(Math.max(1, Math.min(10000, Number(e.target.value) || 1))); }}/>
        <div className="wg-stakes"><span>Multiplier</span>{[1, 5, 10, 20, 50, 100].map((v) => <button key={v} className={`multiplier ${multiplier === v ? "active" : ""}`} onClick={() => { setPendingBetKey(null); setMultiplier(v); }}>×{v}</button>)}</div>
        <div className="wg-quantity"><span>Quantity</span><div className="quantity-stepper"><button onClick={() => { setPendingBetKey(null); setQuantity(Math.max(1, quantity - 1)); }}>−</button><strong>{quantity}</strong><button onClick={() => { setPendingBetKey(null); setQuantity(Math.min(999, quantity + 1)); }}>＋</button></div><b>Total stake <strong>{total.toLocaleString("en-IN")}</strong> BC</b></div>
        <label className="wg-agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)}/><span>I agree to the Game Rules</span></label>
        <div className="stake-popup-actions"><button onClick={close}>Cancel</button><button id="confirmButton" onClick={() => void placeBet()} disabled={betSubmitting || !bettingOpen}>{betSubmitting ? "Submitting…" : "Confirm bet"}</button></div>
        <p className="preview-disclaimer">{betMessage || (authenticated ? "Your stake is deducted only after the server accepts the bet." : "Sign in to place a bet. No BC is deducted before acceptance.")}</p>
      </section>
    </div>}
    {settlementNotice && <div className="wg-settlement-backdrop" role="presentation" onClick={dismissSettlementNotice}>
      <section className={`wg-settlement-card ${settlementNotice.status === "WON" ? "is-won" : "is-lost"}`} role="dialog" aria-modal="true" aria-labelledby="settlementTitle" onClick={(e) => e.stopPropagation()}>
        <button className="wg-settlement-close" type="button" onClick={dismissSettlementNotice} aria-label="Close">×</button>
        <span className="wg-settlement-icon">{settlementNotice.status === "WON" ? "✓" : "×"}</span>
        <span className="eyebrow">WINGO RESULT</span>
        <h2 id="settlementTitle">{settlementNotice.status === "WON" ? "Congratulations! You won" : "Better luck next time"}</h2>
        <div className="wg-settlement-amount">{settlementNotice.status === "WON" ? "+" : "−"}{(settlementNotice.status === "WON" ? settlementNotice.selections.reduce((sum, item) => sum + Number(item.payout_units || 0), 0) : Number(settlementNotice.total_stake_units)).toLocaleString("en-IN")} <small>BC</small></div>
        <div className="wg-settlement-details">
          <span>Game ID<strong>{settlementNotice.id}</strong></span>
          <span>Period<strong>{settlementNotice.period_id}</strong></span>
          <span>Selection<strong>{settlementNotice.selections.map(item => `${item.type} ${item.code}`).join(", ")}</strong></span>
          <span>Stake<strong>{Number(settlementNotice.total_stake_units).toLocaleString("en-IN")} BC</strong></span>
          <span>Result<strong>{settlementNotice.result_number ?? "—"}</strong></span>
        </div>
        <button className="wg-settlement-ok" type="button" onClick={() => { dismissSettlementNotice(); void loadMyBets(); }}>Continue</button>
      </section>
    </div>}
  </div>;
}
