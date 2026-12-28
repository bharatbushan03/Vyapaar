'use client';
import { FormEvent, useEffect, useState } from 'react';
import { api, message } from '../../lib/api';
import { Intro, Site } from '../market';
import { Icon } from '../icons';
const questionIds = ['access', 'publishing', 'stock', 'whatsapp', 'sales'];
const questions = [
  [
    'I can’t sign in. What should I check?',
    'Use your shopkeeper or administrator email. Customer accounts use a separate sign-in. For lost access, submit an Account request below. Never include your password.',
  ],
  [
    'How do I publish my store?',
    'Select your shop, open Shop settings and enable Publish to the mobile catalog. Save, then check your listing under Find a shop.',
  ],
  [
    'How do I fix a stock count?',
    'Open Inventory, find the product and choose Edit. Check the unit and physical quantity before saving.',
  ],
  [
    'Can I take orders through WhatsApp?',
    'Set the business number in Shop settings and enable WhatsApp ordering. Share the published storefront. Review requests and wait for customer confirmation.',
  ],
  [
    'When does a sale appear?',
    'After you complete the pickup. Look for its transaction reference in Transactions. Each product has its own line.',
  ],
];
export default function Support() {
  useEffect(() => {
    function showQuestion() {
      const id = location.hash.slice(1);
      if (!questionIds.includes(id)) return;
      const item = document.getElementById(id) as HTMLDetailsElement | null;
      if (item) {
        item.open = true;
        item.scrollIntoView({ block: 'start' });
      }
    }
    showQuestion();
    window.addEventListener('hashchange', showQuestion);
    return () => window.removeEventListener('hashchange', showQuestion);
  }, []);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Account');
  useEffect(() => {
    const plan = new URLSearchParams(location.search).get('plan');
    if (plan && ['Starter', 'Growth', 'Business'].includes(plan)) {
      setSubject('Question about the ' + plan + ' plan');
      setCategory('Pricing');
    }
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    setBusy(true);
    setError('');
    setResult('');
    try {
      const data = await api<{ id: number; status: string }>('/support/tickets', {
        method: 'POST',
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      form.reset();
      setCategory('Account');
      setSubject('');
      setResult('Request #' + data.id + ' received. Status · ' + data.status);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Site theme="help">
      <section className="market-wrap page-block">
        <div className="help-lead">
          <Intro title="How can" accent="we help?" />
          <div className="help-art" aria-hidden="true">
            <span>?</span>
            <span>
              <i />
              <i />
              <i />
            </span>
            <Icon name="sun" size={48} />
          </div>
        </div>
        <div className="support-layout">
          <div>
            <h2>Common questions</h2>
            {questions.map(([q, a], i) => (
              <details
                key={q}
                name="support-faq"
                open={i === 0}
                id={questionIds[i]}
                onToggle={(event) => {
                  const target = event.currentTarget;
                  if (!target.open && location.hash === '#' + target.id) {
                    history.replaceState(history.state, '', location.pathname + location.search);
                  }
                }}
              >
                <summary>
                  {q}
                  <Icon name="down" />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
          <form className="field-panel" id="contact" onSubmit={submit}>
            <h2>Contact support</h2>
            <label>
              Name
              <input name="name" required minLength={2} maxLength={100} autoComplete="name" />
            </label>
            <label>
              Email address
              <input name="email" type="email" required maxLength={254} autoComplete="email" />
            </label>
            <label>
              Category
              <select name="category" value={category} onChange={(e) => setCategory(e.target.value)}>
                {['Account', 'Store setup', 'Orders', 'Inventory', 'Technical issue', 'Pricing'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Subject
              <input
                name="subject"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                minLength={4}
                maxLength={160}
              />
            </label>
            <label>
              Message
              <textarea
                name="message"
                rows={4}
                required
                minLength={10}
                maxLength={4000}
                placeholder="What happened? Leave out passwords and payment details."
              />
            </label>
            {error && (
              <p className="notice error" role="alert">
                {error}
              </p>
            )}
            {result && (
              <p className="notice" role="status">
                {result}
              </p>
            )}
            <button className="market-btn" disabled={busy}>
              {busy ? 'Submitting…' : 'Submit request'}
              <Icon name="arrow" />
            </button>
          </form>
        </div>
      </section>
    </Site>
  );
}
