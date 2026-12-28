'use client';

import BrandMark from './brand-mark';
import { useState } from 'react';
import Link from 'next/link';
import { Icon } from './icons';

type Props = {
  error: string;
  busy: boolean;
  submit: (email: string, password: string, remember: boolean) => Promise<void>;
};

export default function AccessCard({ error, busy, submit }: Props) {
  const [visible, show] = useState(false);
  return (
    <main className="auth-wrap" id="main">
      <div className="login-shell">
        <section className="login-photo">
          <h1>
            Manage your
            <br />
            business.
          </h1>
        </section>
        <form
          className="field-panel login-fields"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            if (!busy)
              void submit(String(form.get('email')).trim(), String(form.get('password')), form.has('remember'));
          }}
        >
          <BrandMark />
          <h2>Management sign-in</h2>
          <label>
            Email address
            <input name="email" type="email" autoComplete="username" required maxLength={254} />
          </label>
          <div className="password-field">
            <label htmlFor="access-password">Password</label>
            <input
              name="password"
              id="access-password"
              type={visible ? 'text' : 'password'}
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              aria-label={visible ? 'Hide password' : 'Show password'}
              aria-pressed={visible}
              onClick={() => show(!visible)}
            >
              <Icon name={visible ? 'hide' : 'eye'} />
            </button>
          </div>
          <div className="inline-row login-options">
            <label className="check-field">
              <input type="checkbox" name="remember" defaultChecked />
              Remember device
            </label>
            <Link href="/support#access">Sign-in help</Link>
          </div>
          {error && (
            <p role="alert" className="notice error">
              {error}
            </p>
          )}
          <button className="market-btn" disabled={busy}>
            {busy ? 'Signing in…' : 'Open workspace'}
            <Icon name="arrow" />
          </button>
          <p>
            New to Vyapaar? <Link href="/register">Create your store</Link>
          </p>
        </form>
      </div>
    </main>
  );
}
