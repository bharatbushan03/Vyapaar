'use client';
import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { api, message, Session } from '../../lib/api';
import { saveSession } from '../../lib/management-session';
import { PublicNav } from '../public-nav';
import { Icon } from '../icons';

const storeLink = process.env.NEXT_PUBLIC_STATIC_SHOPS === '1' ? '/store?slug=' : '/store/';
const titles = ['Your account', 'Business details', 'Store address', 'Review and create'];
const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 140)
    .replace(/^-|-$/g, '');

export default function RegisterPage() {
  const [step, setStep] = useState(0);
  const [error, fail] = useState('');
  const [busy, working] = useState(false);
  const [slug, change] = useState('');
  const [name, setName] = useState('');
  const [owner, setOwner] = useState('');
  const [created, done] = useState(false);
  function go(n: number) {
    fail('');
    setStep(n);
    requestAnimationFrame(() => document.getElementById('step-title')?.focus());
  }
  async function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = form.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      'div[data-step="' + step + '"] input,div[data-step="' + step + '"] select'
    );
    for (const field of fields) if (!field.reportValidity()) return;
    const data = new FormData(form);
    const value = (key: string) => String(data.get(key) || '').trim();
    if (!step) {
      if (data.get('password') !== data.get('confirm_password')) {
        fail('The passwords do not match.');
        return;
      }
      setOwner(value('email'));
      go(1);
      return;
    }
    if (step === 1) {
      setName(value('business_name'));
      if (!slug) change(slugify(value('business_name')));
      go(2);
      return;
    }
    working(true);
    fail('');
    try {
      if (step === 2) {
        const address = slugify(slug);
        if (address.length < 3) throw new Error('Choose a store address of at least three letters or numbers.');
        const result = await api<{ available: boolean; slug: string }>(
          '/auth/slug-availability?slug=' + encodeURIComponent(address)
        );
        if (!result.available) throw new Error('That address is unavailable. Try adding your locality.');
        change(result.slug);
        go(3);
        return;
      }
      const signed = await api<Session>('/auth/shop-register', {
        method: 'POST',
        body: JSON.stringify({
          full_name: value('full_name'),
          email: value('email'),
          password: data.get('password'),
          mobile: value('mobile'),
          business_name: name,
          category: value('category'),
          city: value('city') || undefined,
          address: value('address') || undefined,
          state: value('state') || undefined,
          pin_code: value('pin_code'),
          slug,
          terms_accepted: data.has('terms'),
        }),
      });
      done(true);
      saveSession(signed);
      location.assign('/console');
    } catch (e) {
      fail(message(e));
    } finally {
      working(false);
    }
  }
  return (
    <>
      <PublicNav />
      <main className="auth-wrap" id="main">
        <div className="enrol">
          <aside>
            <h1>
              Open your
              <br />
              <em>local shop.</em>
            </h1>
            <ol>
              {titles.map((t, i) => (
                <li key={t} aria-current={step === i ? 'step' : undefined}>
                  <span>{step > i ? <Icon name="check" size={16} /> : i + 1}</span>
                  {t}
                </li>
              ))}
            </ol>
          </aside>
          <form className="field-panel" onSubmit={advance} noValidate>
            <span className="eyebrow">Step {step + 1} of 4</span>
            <h2 id="step-title" tabIndex={-1}>
              {titles[step]}
            </h2>
            <div className="enrol-grid" data-step="0" hidden={step !== 0}>
              <label className="span-all">
                Full name
                <input name="full_name" required minLength={2} maxLength={100} autoComplete="name" />
              </label>
              <label>
                Email address
                <input name="email" type="email" required autoComplete="email" maxLength={254} />
              </label>
              <label>
                Mobile number
                <input name="mobile" type="tel" required minLength={7} maxLength={30} autoComplete="tel" />
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="12 characters minimum"
                  required
                  minLength={12}
                  maxLength={128}
                />
              </label>
              <label>
                Confirm password
                <input
                  name="confirm_password"
                  autoComplete="new-password"
                  type="password"
                  required
                  minLength={12}
                  maxLength={128}
                />
              </label>
              <label className="span-all check-field">
                <input type="checkbox" name="terms" required />
                <span>
                  I accept the{' '}
                  <Link href="/legal/terms" target="_blank">
                    terms
                  </Link>{' '}
                  and{' '}
                  <Link href="/legal/privacy" target="_blank">
                    privacy policy
                  </Link>
                  .
                </span>
              </label>
            </div>
            <div className="enrol-grid" data-step="1" hidden={step !== 1}>
              <label className="span-all">
                Business name
                <input
                  name="business_name"
                  required
                  minLength={2}
                  maxLength={160}
                  autoComplete="organization"
                />
              </label>
              <label>
                Category
                <select name="category">
                  <option>Kirana store</option>
                  <option>Grocery store</option>
                  <option>Supermarket</option>
                  <option>Local retailer</option>
                </select>
              </label>
              <label>
                City
                <input name="city" minLength={2} maxLength={100} autoComplete="address-level2" />
              </label>
              <label className="span-all">
                Business address
                <input name="address" minLength={5} maxLength={300} autoComplete="street-address" />
              </label>
              <label>
                State
                <input name="state" minLength={2} maxLength={100} autoComplete="address-level1" />
              </label>
              <label>
                PIN code
                <input name="pin_code" maxLength={12} autoComplete="postal-code" />
              </label>
            </div>
            <div data-step="2" hidden={step !== 2}>
              <label>
                Store link
                <input
                  value={slug}
                  onChange={(e) => change(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                  maxLength={140}
                  required
                  placeholder="my-store"
                />
              </label>
              <p className="notice">
                {storeLink}
                {slugify(slug) || 'my-store'}
              </p>
              <p>Use letters, numbers and hyphens. We’ll check availability when you continue.</p>
            </div>
            <div data-step="3" hidden={step !== 3}>
              <h3>{name}</h3>
              <p>{owner}</p>
              <p className="notice">
                {storeLink}
                {slug}
              </p>
              <p>Your shop starts hidden. Add products and publish in Shop settings when you’re ready.</p>
            </div>
            {created ? (
              <p role="status">
                Workspace created. <Link href="/login">Sign in</Link> if your dashboard doesn’t open.
              </p>
            ) : (
              <>
                {error && (
                  <p className="notice error" role="alert">
                    {error}
                  </p>
                )}
                <div className="inline-row">
                  {step > 0 ? (
                    <button type="button" onClick={() => go(step - 1)} disabled={busy}>
                      ← Back
                    </button>
                  ) : (
                    <Link href="/login">Sign in</Link>
                  )}
                  <button type="submit" className="market-btn" disabled={busy}>
                    {busy ? 'Please wait…' : step === 3 ? 'Create workspace' : 'Continue'}
                    <Icon name="arrow" />
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      </main>
    </>
  );
}
