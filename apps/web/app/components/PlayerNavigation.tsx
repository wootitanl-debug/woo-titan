"use client";

import Link from "next/link";

/**
 * Shared player navigation.
 * Authentication is pending, so the navigation stays hidden until a real
 * server-side player session is connected. Do not replace this with a
 * client-side-only login flag.
 */
export default function PlayerNavigation() {
  const isAuthenticated = false;

  if (!isAuthenticated) {
    return (
      <style jsx global>{`
        .wt-bottom-nav { display: none !important; }
      `}</style>
    );
  }

  return (
    <>
      <style jsx global>{`
        .wt-bottom-nav { display: none !important; }
        .wt-player-navigation {
          position: fixed;
          z-index: 50;
          bottom: 0;
          left: 50%;
          transform: translateX(-50%);
          width: min(100%, 760px);
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          padding: 9px 7px calc(9px + env(safe-area-inset-bottom));
          background: rgba(20, 20, 20, .97);
          border-top: 1px solid #38342a;
          backdrop-filter: blur(15px);
        }
        .wt-player-navigation a {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 4px;
          color: #85827c;
          text-decoration: none;
        }
        .wt-player-navigation a[aria-current="page"] {
          color: #f4d78b;
        }
        .wt-player-navigation a span {
          font-size: 20px;
          line-height: 22px;
        }
        .wt-player-navigation a small {
          font-size: 9px;
        }
      `}</style>
      <nav className="wt-player-navigation" aria-label="Player navigation">
        <Link href="/"><span>⌂</span><small>Home</small></Link>
        <Link href="/play"><span>▣</span><small>Play</small></Link>
        <Link href="/invite"><span>♧</span><small>Invite</small></Link>
        <Link href="/wallet"><span>◉</span><small>Wallet</small></Link>
        <Link href="/profile"><span>◎</span><small>Account</small></Link>
      </nav>
    </>
  );
}
