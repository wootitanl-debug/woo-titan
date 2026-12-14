 "use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Player = { id?:number|string; phoneNumber?:string; createdAt?:string; balanceBC?:number; balanceVC?:number };

const history = [
  ["▤","Game History","My game history","/play#history","blue"],
  ["▤","Transaction","My transaction history","/profile","green"],
  ["▣","Deposit","My deposit history","/profile","red"],
  ["▣","Withdraw","My withdrawal history","/profile","orange"],
];
const accountLinks = [
  ["✉","Notification","/profile"],["♧","Gifts & referrals","/profile"],["▥","Game statistics","/play#history"],
  ["⚙","Notification preferences","/profile"],["◎","Help & game guide","/help"],
];
const serviceLinks = [["⚙","Settings"],["▤","Feedback"],["⚑","Announcement"],["◉","Customer Service"],["▣","Security"],["◆","About Woo Titan"]];

export default function ProfilePage() {
  const [player,setPlayer] = useState<Player|null>(null);
  const [loading,setLoading] = useState(true);
  const [message,setMessage] = useState("");
  useEffect(() => {
    document.body.classList.add("player-account-page");
    fetch("/api/auth/me",{credentials:"same-origin",headers:{Accept:"application/json"}})
      .then(async r=>{const d=await r.json().catch(()=>({})); if(r.ok && d.authenticated && d.player) setPlayer(d.player);})
      .catch(()=>setMessage("Account details are temporarily unavailable."))
      .finally(()=>setLoading(false));
    return ()=>document.body.classList.remove("player-account-page");
  },[]);
  const logout = async () => {
    try { const r=await fetch("/api/auth/logout",{method:"POST",credentials:"same-origin",headers:{Accept:"application/json"}}); const d=await r.json().catch(()=>({})); if(!r.ok) throw new Error(d.error||"Could not log out."); setPlayer(null); setMessage("You have been logged out."); }
    catch(e){setMessage(e instanceof Error?e.message:"Could not log out.");}
  };
  const uid = player?.id ? `WT-${String(player.id).padStart(6,"0")}` : "—";
  const balance = Number(player?.balanceBC ?? player?.balanceVC ?? 0);
  return <main className="player-account-shell">
    {loading ? <section className="page-card"><p className="muted">Loading account…</p></section> : !player ? <section className="page-card"><div className="account-section-heading"><div><span className="account-section-kicker">PLAYER ACCOUNT</span><h2>Sign in to view your profile</h2></div><span className="account-section-icon">♙</span></div><p className="muted">Your personal account details and wallet information are available after you sign in.</p><Link className="primary-button" href="/login">Log in</Link>{message&&<p className="form-message">{message}</p>}</section> : <>
      <header className="account-reference-header">
        <div className="account-avatar" aria-hidden="true">♙</div>
        <div className="account-member-copy"><h1>WOO TITAN MEMBER</h1><div className="account-uid"><span>UID</span><b>{uid}</b></div><p>Registered: {player.phoneNumber||"—"}</p><small>Member since {player.createdAt?new Date(player.createdAt).toLocaleDateString():"—"}</small></div>
        <span className="account-member-tag">PLAYER</span>
      </header>
      <section className="account-reference-balance" aria-label="Total BetCoin balance">
        <div className="account-balance-line"><div><span>Total balance</span><strong>{Number.isFinite(balance)?balance.toLocaleString("en-IN"):"0"} <small>BC</small></strong></div><Link href="/profile">Enter wallet</Link></div>
        <div className="account-shortcuts">
          <Link href="/profile"><span className="shortcut-icon wallet">▰</span><b>ARWallet</b></Link>
          <Link href="/profile"><span className="shortcut-icon deposit">▣</span><b>Deposit</b></Link>
          <Link href="/profile"><span className="shortcut-icon withdraw">▰</span><b>Withdraw</b></Link>
          <Link href="/profile"><span className="shortcut-icon referral">✦</span><b>Referral</b></Link>
        </div>
      </section>
      <section className="account-history-grid" aria-label="Account history">{history.map(([icon,label,desc,href,tone])=><Link href={href} key={label} className="account-history-tile"><span className={`tile-icon ${tone}`}>{icon}</span><span><b>{label}</b><small>{desc}</small></span></Link>)}</section>
      <section className="account-reference-list" aria-label="Account options">{accountLinks.map(([icon,label,href])=><Link href={href} key={label}><span>{icon}</span><b>{label}</b><i>›</i></Link>)}</section>
      <section className="account-reference-service"><h2>Service center</h2><div className="account-service-grid">{serviceLinks.map(([icon,label])=><Link href="/help" key={label}><span>{icon}</span><b>{label}</b></Link>)}</div></section>
      <button className="account-reference-logout" type="button" onClick={logout}><span>⏻</span> Log out</button>
      {message&&<p className="form-message">{message}</p>}
    </>}
  </main>;
}
