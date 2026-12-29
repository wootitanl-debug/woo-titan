"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function RegisterPage() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (active && data?.authenticated) router.replace("/profile");
      })
      .catch(() => undefined)
      .finally(() => { if (active) setCheckingSession(false); });
    return () => { active = false; };
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    if (!acceptedTerms) {
      setError("Please accept the Terms and Conditions.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ mobile, password, confirmPassword, acceptedTerms })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Registration could not be completed.");
      const requested = new URLSearchParams(window.location.search).get("next") || "/profile";
      const destination = requested.startsWith("/") && !requested.startsWith("//") ? requested : "/profile";
      router.replace(destination);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration could not be completed.");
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
      <section className="wt-auth-wrap wt-register-wrap">
        <div className="wt-auth-emblem">W</div>
        <p className="wt-eyebrow">JOIN THE PLATFORM</p>
        <h1>Create <span>Account</span></h1>
        <p className="wt-auth-subtitle">Create your player account using your mobile number.</p>
        <form className="wt-auth-card" onSubmit={handleSubmit}>
          <label className="wt-field-label" htmlFor="mobile">Mobile number</label>
          <input
            className="wt-field"
            id="mobile"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="10-digit mobile number or +country code"
            value={mobile}
            onChange={(event) => setMobile(event.target.value)}
            required
          />
          <label className="wt-field-label" htmlFor="password">Create password</label>
          <div className="wt-password-wrap">
            <input
              className="wt-field"
              id="password"
              type={showPassword ? "text" : "password"}
              placeholder="At least 10 characters"
              autoComplete="new-password"
              minLength={10}
              maxLength={128}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <button type="button" className="wt-show-password" onClick={() => setShowPassword(!showPassword)}>
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
          <label className="wt-field-label" htmlFor="confirm">Confirm password</label>
          <input
            className="wt-field"
            id="confirm"
            type="password"
            placeholder="Enter password again"
            autoComplete="new-password"
            minLength={10}
            maxLength={128}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
          />
          <label className="wt-terms">
            <input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} />
            <span>I agree to the Terms and Conditions and understand BC is virtual currency only.</span>
          </label>
          {error && <p className="wt-auth-error" role="alert">{error}</p>}
          <button className="wt-auth-submit" type="submit" disabled={submitting || checkingSession}>
            {checkingSession ? "CHECKING SESSION…" : submitting ? "CREATING ACCOUNT…" : "CREATE ACCOUNT"}
          </button>
          <p className="wt-auth-notice">No OTP is required in this initial version. Your mobile number is not marked as verified.</p>
        </form>
        <p className="wt-auth-switch">Already registered? <Link href="/login">Login here</Link></p>
      </section>
      <footer className="wt-footer">WOO TITAN <span>·</span> PLAYER REGISTRATION</footer>
    </main>
  );
}
