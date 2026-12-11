"use client";

import { useState } from "react";
import Link from "next/link";

export default function RegisterPage() {
  const [showPassword, setShowPassword] = useState(false);
  return (
    <main className="wt-app wt-auth-app">
      <header className="wt-header">
        <Link href="/" className="wt-back">← <span>Home</span></Link>
        <Link href="/" className="wt-brand"><span className="wt-brand-mark">W</span><span>WOO <b>TITAN</b></span></Link>
        <span className="wt-header-spacer" />
      </header>
      <section className="wt-auth-wrap wt-register-wrap">
        <div className="wt-auth-emblem">W</div>
        <p className="wt-eyebrow">JOIN THE PLATFORM</p>
        <h1>Create <span>Account</span></h1>
        <p className="wt-auth-subtitle">Register your player account to get started.</p>
        <form className="wt-auth-card" onSubmit={(e) => e.preventDefault()}>
          <label className="wt-field-label" htmlFor="mobile">Mobile number</label>
          <input className="wt-field" id="mobile" type="tel" inputMode="numeric" placeholder="Enter your mobile number" autoComplete="tel" />
          <label className="wt-field-label" htmlFor="password">Create password</label>
          <div className="wt-password-wrap">
            <input className="wt-field" id="password" type={showPassword ? "text" : "password"} placeholder="Create a secure password" autoComplete="new-password" />
            <button type="button" className="wt-show-password" onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button>
          </div>
          <label className="wt-field-label" htmlFor="confirm">Confirm password</label>
          <input className="wt-field" id="confirm" type="password" placeholder="Enter password again" autoComplete="new-password" />
          <label className="wt-terms"><input type="checkbox" /> <span>I agree to the Terms and Conditions and understand BC is virtual currency only.</span></label>
          <button className="wt-auth-submit" type="button" disabled>REGISTER — COMING SOON</button>
          <p className="wt-auth-notice">Registration is a visual preview only. No account or password will be stored.</p>
        </form>
        <p className="wt-auth-switch">Already registered? <Link href="/login">Login here</Link></p>
      </section>
      <footer className="wt-footer">WOO TITAN <span>·</span> DEVELOPMENT PREVIEW</footer>
    </main>
  );
}
