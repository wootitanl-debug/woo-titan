"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ mobile, password })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Login could not be completed.");
      router.replace("/profile");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login could not be completed.");
    } finally {
      setSubmitting(false);
    }
  }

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
        <form className="wt-auth-card" onSubmit={handleSubmit}>
          <label className="wt-field-label" htmlFor="mobile">Mobile number</label>
          <input
            className="wt-field"
            id="mobile"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="Enter your registered mobile number"
            value={mobile}
            onChange={(event) => setMobile(event.target.value)}
            required
          />
          <label className="wt-field-label" htmlFor="password">Password</label>
          <div className="wt-password-wrap">
            <input
              className="wt-field"
              id="password"
              type={showPassword ? "text" : "password"}
              placeholder="Enter your password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <button type="button" className="wt-show-password" onClick={() => setShowPassword(!showPassword)}>
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
          {error && <p className="wt-auth-error" role="alert">{error}</p>}
          <button className="wt-auth-submit" type="submit" disabled={submitting}>
            {submitting ? "PLEASE WAIT…" : "LOGIN"}
          </button>
          <p className="wt-auth-notice">Your session is protected. Never share your password with anyone.</p>
        </form>
        <p className="wt-auth-switch">New to Woo Titan? <Link href="/register">Create an account</Link></p>
        <p className="wt-auth-legal">BC is virtual platform currency only. It has no cash value.</p>
      </section>
      <footer className="wt-footer">WOO TITAN <span>·</span> PLAYER ACCOUNT</footer>
    </main>
  );
}
