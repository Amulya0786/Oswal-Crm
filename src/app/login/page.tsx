"use client";

import { useState } from "react";

const showDemo = process.env.NEXT_PUBLIC_DEMO_HINTS === "1";

export default function LoginPage() {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  async function onSubmit(formData: FormData) {
    setPending(true);
    setError("");
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: formData.get("email"),
        password: formData.get("password"),
        totp: formData.get("totp"),
        remember: formData.get("remember") === "on",
      }),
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
    <div className="login-split">
      <section className="login-brand">
        <img src="/brand/pumps-logo.png" alt="Oswal Pumps" width={148} height={48} />
        <p>Oswal Pumps Ltd</p>
        <h1>Every complaint tracked. Every penalty guarded.</h1>
        <ul>
          <li>Live SLA &amp; Penalty Guard</li>
          <li>Portal Reconciliation</li>
          <li>Unified State &amp; Brand Analytics</li>
        </ul>
        <span className="online-badge">System Online · IST</span>
      </section>
      <section className="login-panel">
        <form action={onSubmit} className="login-card">
          <h2>Sign in</h2>
          <p>Use your user name or email, and your password.</p>
          <label>User Name / Email
            <input name="email" type="text" autoComplete="username" placeholder="User Name or Email" required defaultValue={showDemo ? "admin@oswal.test" : ""} />
          </label>
          <label>Password
            <span className="password-row">
              <input name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Password" required />
              <button type="button" className="btn line" onClick={() => setShowPassword((value) => !value)}>{showPassword ? "Hide" : "Show"}</button>
            </span>
          </label>
          <label className="remember"><input name="remember" type="checkbox" defaultChecked /> Remember this device</label>
          {needsCode && (
            <label>Authenticator code
              <input name="totp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required />
            </label>
          )}
          {error && <div className="banner bad">{error}</div>}
          <button className="btn" disabled={pending}>{pending ? "Signing in…" : "Sign In"}</button>
          <p><a href="/forgot">Forgot password</a></p>
        </form>
      </section>
    </div>
  );
}
