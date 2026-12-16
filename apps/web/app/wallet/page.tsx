"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Player = { balanceBC?: number };
type Transaction = {
  posting_number: string;
  transaction_type: string;
  description: string;
  posted_at: string;
  change_units: string;
};

function labelFor(type: string) {
  const labels: Record<string, string> = {
    DEPOSIT_CREDIT: "Deposit credit",
    DEPOSIT_REVERSAL: "Deposit reversal",
    DEPOSIT_BONUS: "Deposit bonus",
    ATTENDANCE_BONUS: "Attendance bonus",
    ADMIN_BONUS: "Bonus credit",
    BET_STAKE: "Game stake",
    WINNING_PAYOUT: "Winning payout",
    LOSING_SETTLEMENT: "Game settlement",
    BET_REFUND: "Bet refund",
    SETTLEMENT_REVERSAL: "Settlement reversal",
    REFERRAL_COMMISSION: "Referral commission",
    AGENT_COMMISSION: "Agent commission",
    WITHDRAWAL_RESERVATION: "Withdrawal reserved",
    WITHDRAWAL_APPROVAL: "Withdrawal completed",
    WITHDRAWAL_RELEASE: "Withdrawal released",
    ADMIN_MANUAL_CREDIT: "Account credit",
    ADMIN_MANUAL_DEBIT: "Account debit",
    CORRECTION: "Account correction"
  };
  return labels[type] || type.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

export default function WalletPage() {
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    document.body.classList.add("wg-wallet-page");
    let active = true;
    Promise.all([
      fetch("/api/auth/me", { credentials: "same-origin", headers: { Accept: "application/json" } }),
      fetch("/api/wallet/transactions", { credentials: "same-origin", headers: { Accept: "application/json" } })
    ]).then(async ([profileResponse, historyResponse]) => {
      const profile = await profileResponse.json().catch(() => ({}));
      const history = await historyResponse.json().catch(() => ({}));
      if (!active) return;
      if (!profileResponse.ok || !profile.authenticated) {
        setMessage("Please log in to view your wallet.");
        return;
      }
      setBalance(Number(profile.player?.balanceBC || 0));
      if (!historyResponse.ok || !history.authenticated) {
        setMessage(history.error || "Transaction history is temporarily unavailable.");
        return;
      }
      setTransactions(Array.isArray(history.transactions) ? history.transactions : []);
    }).catch(() => {
      if (active) setMessage("Wallet information is temporarily unavailable.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      document.body.classList.remove("wg-wallet-page");
    };
  }, []);

  return (
    <main className="wg-wallet-shell">
      <header className="wg-topbar" style={{ margin: "-18px -14px 18px" }}>
        <Link className="wg-back" href="/profile" aria-label="Back to profile">‹</Link>
        <Link className="wg-brand" href="/"><span className="wg-mark">W</span><span>WOO <span>TITAN</span></span></Link>
        <span className="wg-top-label">MY WALLET</span>
      </header>

      <section className="wg-page-intro">
        <p className="wg-kicker">PLAYER WALLET</p>
        <h1>Wallet <span>History</span></h1>
        <p>Your BetCoin balance and confirmed wallet transactions.</p>
      </section>

      <section className="wg-balance-card" aria-label="Available BetCoin balance">
        <span>PLAYABLE BALANCE</span>
        <strong>{balance.toLocaleString("en-IN")} <small>BC</small></strong>
        <div className="wg-balance-caption">Live balance from your wallet account</div>
        <div className="wg-wallet-hero-orb" aria-hidden="true">₿</div>
      </section>

      <section className="wg-panel">
        <div className="wg-section-heading">
          <span className="wg-step">01</span>
          <div>
            <p className="wg-kicker">ACCOUNT ACTIVITY</p>
            <h2>Transaction history</h2>
            <p>Latest 50 posted transactions affecting your playable balance.</p>
          </div>
        </div>

        {loading ? <p className="wg-muted">Loading wallet history…</p> :
          transactions.length === 0 ? (
            <div className="wg-info-note">
              <span>ⓘ</span>
              <p>No posted wallet transactions yet. When a valid transaction is posted, it will appear here.</p>
            </div>
          ) : (
            <div className="wg-request-list">
              {transactions.map((tx) => {
                const amount = Number(tx.change_units || 0);
                const positive = amount > 0;
                return (
                  <article className="wg-request-row" key={tx.posting_number}>
                    <div>
                      <strong>{labelFor(tx.transaction_type)}</strong>
                      <div className="wg-helper">{tx.description}</div>
                    </div>
                    <strong style={{ color: positive ? "var(--wg-green)" : amount < 0 ? "var(--wg-red)" : "var(--wg-muted)" }}>
                      {positive ? "+" : ""}{amount.toLocaleString("en-IN")} BC
                    </strong>
                    <small>
                      {new Date(tx.posted_at).toLocaleString("en-IN")} · Ref #{tx.posting_number}
                    </small>
                  </article>
                );
              })}
            </div>
          )}
        {message && <p className="wg-message">{message} {message.includes("log in") && <Link href="/login">Log in</Link>}</p>}
      </section>

      <div className="wg-wallet-security-note">
        <span>♢</span>
        <p>History is read-only. Only successfully posted ledger transactions are shown. This page cannot add, remove, or edit BC.</p>
      </div>
    </main>
  );
}
