import Link from "next/link";

const steps = [
  { number: "01", title: "Choose a round", body: "Open WinGo and select the 30-second, 1-minute, 3-minute or 5-minute game." },
  { number: "02", title: "Choose an outcome", body: "Select a colour, a number, or Big / Small while betting is open." },
  { number: "03", title: "Set your stake", body: "Enter the amount in the stake popup and review your selection before confirming." },
  { number: "04", title: "Wait for settlement", body: "Betting closes before the scheduled draw. The result is published after the round is settled." },
  { number: "05", title: "Check your records", body: "Use Results & history on the game page to review published rounds and your accepted bets." },
];

export default function HelpPage() {
  return (
    <main className="wt-help-page">
      <header className="wt-help-header">
        <Link href="/" aria-label="Back to home">‹ <span>Home</span></Link>
        <Link href="/" className="wt-help-brand"><span>W</span> WOO <b>TITAN</b></Link>
        <Link href="/play" className="wt-help-play">Play WinGo ↗</Link>
      </header>
      <section className="wt-help-hero">
        <p>PLAYER GUIDE</p>
        <h1>How to play <span>WinGo</span></h1>
        <div>Follow these steps to place a selection and review the round result.</div>
      </section>
      <section className="wt-help-steps" aria-label="How to play steps">
        {steps.map((step) => <article className="wt-help-step" key={step.number}>
          <span>{step.number}</span><div><h2>{step.title}</h2><p>{step.body}</p></div>
        </article>)}
      </section>
      <p className="wt-help-note">Past results are historical records only and do not predict future outcomes. Only confirm a bet after checking its game mode, selection and stake.</p>
      <Link className="wt-help-cta" href="/play">Go to WinGo <span>→</span></Link>
      <style>{`
        .wt-help-page{min-height:100dvh;max-width:760px;margin:0 auto;padding:0 18px 40px;color:#f5f1e7;background:linear-gradient(160deg,#101a2a,#111722 55%,#101010)}
        .wt-help-header{height:68px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;border-bottom:1px solid #ffffff16}
        .wt-help-header>a{color:#e8d5a5;text-decoration:none;font-size:12px}.wt-help-header>a:last-child{text-align:right}.wt-help-brand{font-size:17px!important;font-weight:900;color:#fff!important}.wt-help-brand span{display:inline-grid;place-items:center;width:27px;height:27px;margin-right:5px;border:2px solid #d7b35f;border-radius:8px;color:#e8c875}.wt-help-brand b{color:#e8c875}
        .wt-help-hero{padding:34px 4px 22px}.wt-help-hero>p{margin:0 0 8px;color:#d7b35f;font-size:10px;font-weight:900;letter-spacing:2px}.wt-help-hero h1{margin:0;font-size:clamp(30px,8vw,43px);line-height:1.1}.wt-help-hero h1 span{color:#e8c875}.wt-help-hero div{margin-top:12px;color:#aaaeb7;font-size:13px;line-height:1.6}
        .wt-help-steps{display:grid;gap:10px}.wt-help-step{display:flex;gap:14px;align-items:flex-start;padding:17px;border:1px solid #ffffff16;border-radius:15px;background:linear-gradient(145deg,#202b3a,#171f2b)}.wt-help-step>span{flex:none;display:grid;place-items:center;width:36px;height:36px;border-radius:11px;background:#493b20;color:#f0d18a;font-size:12px;font-weight:900}.wt-help-step h2{margin:1px 0 6px;font-size:15px}.wt-help-step p{margin:0;color:#aeb4be;font-size:12px;line-height:1.6}.wt-help-note{margin:16px 2px;color:#9ca3ae;font-size:11px;line-height:1.65}.wt-help-cta{display:flex;justify-content:space-between;align-items:center;margin-top:20px;padding:15px 17px;border-radius:12px;background:linear-gradient(110deg,#f1d58d,#c18b32);color:#21190b;text-decoration:none;font-size:13px;font-weight:900}
      `}</style>
    </main>
  );
}
