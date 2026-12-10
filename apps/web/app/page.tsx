export default function Home() {
  return (
    <main className="shell">
      <header className="topbar"><div className="mark">W</div><strong>WOO TITAN</strong><span className="status">DEVELOPMENT PREVIEW</span></header>
      <section className="hero">
        <p className="eyebrow">WELCOME TO</p>
        <h1>Woo <span>Titan</span></h1>
        <p className="intro">Your platform foundation starts here.</p>
        <div className="panel">
          <h2>Project scaffold created</h2>
          <p>This is an early development preview. Player accounts, wallets, games and administration are not active yet.</p>
          <a href="/login">Open login preview</a>
        </div>
      </section>
      <footer>Woo Titan · Development environment only</footer>
    </main>
  );
}
