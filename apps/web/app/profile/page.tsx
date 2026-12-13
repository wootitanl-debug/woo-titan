"use client";

import Link from "next/link";

const items = [
  ["▤","Game History","My game history","/play#history","blue"],
  ["▥","Transaction","My transaction history","/profile","mint"],
  ["▣","Deposit","My deposit history","/profile","rose"],
  ["▣","Withdraw","My withdrawal history","/profile","gold"],
];

const rows = [
  ["✉","Notifications"],["♧","Gifts & referrals"],["▥","Game statistics"],
  ["⚙","Notification preferences"],["◎","Help & game guide"],
];

export default function ProfilePage() {
  return <main className="wt-app profile-page">
    <header className="wt-header"><Link href="/" className="wt-back">‹ <span>Home</span></Link><Link href="/" className="wt-brand"><span className="wt-brand-mark">W</span><span>WOO <b>TITAN</b></span></Link><span className="wt-header-spacer"/></header>
    <section className="member-card">
      <div className="member-avatar">♙</div>
      <div className="member-details"><span className="member-type">PLAYER</span><h1>WOO TITAN MEMBER</h1><p className="member-id">UID&nbsp; WT-000001&nbsp; ▢</p><p>Registered: —</p><p>Member since —</p></div>
    </section>
    <section className="profile-wallet">
      <div className="profile-balance"><div><small>Total balance</small><strong>0 <span>BC</span></strong></div><Link href="/profile" className="gold-action">Enter wallet</Link></div>
      <div className="wallet-shortcuts">{[["▰","ARWallet","gold"],["▣","Deposit","blue"],["▱","Withdraw","purple"],["✦","Referral","rose"]].map(([icon,label,tone])=><Link href="/profile" key={label}><span className={`wallet-shortcut-icon ${tone}`}>{icon}</span><b>{label}</b></Link>)}</div>
    </section>
    <section className="profile-tiles">{items.map(([icon,title,sub,href,tone])=><Link href={href} key={title} className="profile-tile"><span className={`profile-tile-icon ${tone}`}>{icon}</span><span><b>{title}</b><small>{sub}</small></span></Link>)}</section>
    <section className="profile-list">{rows.map(([icon,label])=><Link href="/profile" key={label}><span>{icon}</span><b>{label}</b><strong>›</strong></Link>)}</section>
    <section className="service-centre"><h2>Service center</h2><div>{[["⚙","Settings"],["▤","Feedback"],["⚑","Announcement"],["◎","Customer Service"],["▣","Security"],["◆","About Woo Titan"]].map(([icon,label])=><Link href="/profile" key={label}><span>{icon}</span><b>{label}</b></Link>)}</div></section>
    <Link href="/login" className="logout-button">⏻ &nbsp; Log out</Link>
    <footer className="wt-footer">WOO TITAN <span>·</span> PLAYER CENTRE</footer>
    <nav className="wt-bottom-nav">{[["▣","Play","/play"],["▤","Results","/play#history"],["▧","My Bets","/play#history"],["◆","Wallet","/profile"],["♙","Profile","/profile"]].map(([icon,label,href])=><Link href={href} key={label} className={label==="Profile"?"selected":""}><span>{icon}</span><small>{label}</small></Link>)}</nav>
  </main>;
}
