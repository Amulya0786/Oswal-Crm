"use client";

import { useState } from "react";

const showDemo = process.env.NEXT_PUBLIC_DEMO_HINTS === "1";

export default function LoginPage() {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);
  async function onSubmit(formData: FormData) {
    setPending(true);
    setError("");
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: formData.get("email"), password: formData.get("password"), totp: formData.get("totp") }),
    });
    setPending(false);
    const body = await response.json();
    if (body.needsTotp) {
      setNeedsCode(true);
      setError("Enter the 6-digit authenticator code");
      return;
    }
    if (body.setupTotp) {
      window.location.href = "/totp";
      return;
    }
    if (!response.ok) {
      setError(body.error ?? "Could not sign in");
      return;
    }
    if (body.mustChangePassword) {
      window.location.href = "/password";
      return;
    }
    const next = new URLSearchParams(window.location.search).get("next") || "/";
    window.location.href = next;
  }
  return (
    <div className="sl-login">
      <div className="sl-login-art" aria-hidden="true">
        <span className="sl-hex sl-hex-blue" />
        <span className="sl-hex sl-hex-peach" />
        <span className="sl-hex-mark">OS</span>
      </div>
      <section className="sl-login-card">
        <div className="sl-login-brand">
          <img src="/brand/pumps-logo.png" alt="Oswal Pumps" />
        </div>
        <form action={onSubmit} className="sl-login-form">
          <h1>Sign in to your account !</h1>
          <p>Please enter your registered email and password to log in.</p>
          <label>Type
            <select name="type" defaultValue="Staff" aria-label="Type">
              <option>Staff</option>
            </select>
          </label>
          <label>User Name <span className="req">*</span>
            <input name="email" type="email" autoComplete="username" placeholder="User Name" required defaultValue={showDemo ? "admin@oswal.test" : ""} />
          </label>
          <label>Password <span className="req">*</span>
            <input name="password" type="password" autoComplete="current-password" placeholder="Password" required />
          </label>
          {needsCode && (
            <label>Authenticator code
              <input name="totp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required />
            </label>
          )}
          {error && <div className="banner bad">{error}</div>}
          <button className="sl-login-btn" disabled={pending}>{pending ? "Signing in…" : "Login"}</button>
          <a href="/forgot">Forgot password</a>
        </form>
      </section>
      <p className="sl-login-copy">© Oswal Pumps Ltd. All rights reserved.</p>
    </div>
  );
}
