"use client";

import { useState } from "react";
import Link from "next/link";

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  return (
    <main className="wt-app wt-auth-app">
      <header className="wt-header">
        <Link href="/" className="wt-back">← <span>Home</span></Link>
        <Link href="/" className="wt-brand"><span className="wt-brand-mark">W</span><span>WOO <b>TITAN</b></span></Link>
        <span className="wt-header-spacer" />
      </header>
      <section className="wt-auth-wrap">
        <div className="wt-auth-emblem">W</div>
        <p className="wt-eyebrow">WELCOME BACK</p>
        <h1>Player <span>Login</span></h1>
        <p className="wt-auth-subtitle">Sign in to continue to your Woo Titan account.</p>
        <form className="wt-auth-card" onSubmit={(e) => e.preventDefault()}>
          <label className="wt-field-label" htmlFor="mobile">Mobile number</label>
          <input className="wt-field" id="mobile" type="tel" inputMode="numeric" placeholder="Enter your registered mobile number" autoComplete="tel" />
          <label className="wt-field-label" htmlFor="password">Password</label>
          <div className="wt-password-wrap">
            <input className="wt-field" id="password" type={showPassword ? "text" : "password"} placeholder="Enter your password" autoComplete="current-password" />
            <button type="button" className="wt-show-password" onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button>
          </div>
          <button className="wt-auth-submit" type="button" disabled>LOGIN — COMING SOON</button>
          <p className="wt-auth-notice">Authentication is not connected yet. Your account is not created or checked by this preview.</p>
        </form>
        <p className="wt-auth-switch">New to Woo Titan? <Link href="/register">Create an account</Link></p>
        <p className="wt-auth-legal">By continuing, you agree to the platform terms and virtual-currency rules.</p>
      </section>
      <footer className="wt-footer">WOO TITAN <span>·</span> DEVELOPMENT PREVIEW</footer>
    </main>
  );
}
