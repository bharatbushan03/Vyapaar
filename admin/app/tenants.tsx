'use client';

import { FormEvent, useEffect, useState } from 'react';
import { api, message, rupees, Shop } from './api';

type Rollup = Shop & { product_count: number; customer_count: number; active_orders: number; sales_count: number; sales_revenue: number };
type Member = { id: number; full_name: string; email: string };
const empty = { name: '', city: '', is_public: false };

export function PlatformShops({ token, revision, openShop, onChanged }: {
  token: string; revision: number; openShop: (id: number) => void; onChanged: () => void;
}) {
  const [shops, setShops] = useState<Rollup[]>([]);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api<Rollup[]>('/platform/overview', { signal: controller.signal }, token).then(setShops)
      .catch(failure => { if (!controller.signal.aborted) setError(message(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, revision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await api<Shop>('/platform/shops', { method: 'POST', body: JSON.stringify(form) }, token);
      setForm(empty); setCreating(false); onChanged();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  const metrics = [
    { title: 'Shops', value: shops.length, icon: '▦' },
    { title: 'Shop customer records', value: shops.reduce((sum, shop) => sum + shop.customer_count, 0), icon: '♙' },
    { title: 'Active pickup orders', value: shops.reduce((sum, shop) => sum + shop.active_orders, 0), icon: '▢' },
    { title: 'Recorded sales', value: rupees(shops.reduce((sum, shop) => sum + shop.sales_revenue, 0)), icon: '↗' },
  ];

  return <>
    <div className="metrics">{metrics.map(metric => <div className="metric-card" key={metric.title}>
      <span className="metric-icon" aria-hidden="true">{metric.icon}</span><span>{metric.title}</span><strong>{loading && !shops.length ? '—' : metric.value}</strong>
    </div>)}</div>
    <section className="surface">
      <div className="panel-head"><h2>Shops</h2><button className="button primary" onClick={() => setCreating(value => !value)}>{creating ? 'Close' : '+ Add shop'}</button></div>
      {error && <p className="notice error" role="alert">{error}</p>}
      {creating && <form className="tenant-form" onSubmit={submit}>
        <ShopFields value={form} change={setForm} />
        <button className="button primary" disabled={busy}>{busy ? 'Creating…' : 'Create shop'}</button>
      </form>}
      <div className="table-scroll"><table><thead><tr><th>Shop</th><th>Mobile catalog</th><th>Products</th><th>Customers</th><th>Active pickups</th><th>Recorded sales</th><th>Workspace</th></tr></thead>
        <tbody>{shops.map(shop => <tr key={shop.id}>
          <td><strong>{shop.name}</strong><small>{shop.city} · Shop {shop.id}</small></td>
          <td><span className={`badge ${shop.is_public ? 'badge-ready' : ''}`}>{shop.is_public ? 'Published' : 'Hidden'}</span></td>
          <td>{shop.product_count}</td><td>{shop.customer_count}</td><td>{shop.active_orders}</td>
          <td>{rupees(shop.sales_revenue)}<small>{shop.sales_count} completed sale lines</small></td>
          <td><button className="text-button" onClick={() => openShop(shop.id)}>Open shop →</button></td>
        </tr>)}</tbody>
      </table></div>
      {!shops.length && <p className="empty-note">{loading ? 'Loading shops…' : 'No shops have been created.'}</p>}
    </section>
  </>;
}

function ShopFields({ value, change }: {
  value: typeof empty; change: (value: typeof empty) => void;
}) {
  return <>
    <div className="editor-grid">
      <label className="field-label">Shop name<input value={value.name} required minLength={2} maxLength={160}
        onChange={event => change({ ...value, name: event.target.value })} /></label>
      <label className="field-label">City<input value={value.city} required minLength={2} maxLength={100}
        onChange={event => change({ ...value, city: event.target.value })} /></label>
    </div>
    <label className="check-field"><input type="checkbox" checked={value.is_public}
      onChange={event => change({ ...value, is_public: event.target.checked })} /> Publish to the mobile catalog</label>
  </>;
}

export function ShopSettings({ shop, token, platformAdmin, onChanged }: {
  shop: Shop; token: string; platformAdmin: boolean; onChanged: () => void;
}) {
  const [form, setForm] = useState({ name: shop.name, city: shop.city, is_public: shop.is_public });
  const [members, setMembers] = useState<Member[]>([]);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  const prefix = `/platform/shops/${shop.id}/members`;

  useEffect(() => {
    if (!platformAdmin) return;
    const controller = new AbortController();
    api<Member[]>(prefix, { signal: controller.signal }, token).then(setMembers)
      .catch(failure => { if (!controller.signal.aborted) setError(message(failure)); });
    return () => controller.abort();
  }, [platformAdmin, prefix, refresh, token]);

  async function saveShop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      await api(`/shops/${shop.id}`, { method: 'PUT', body: JSON.stringify(form) }, token);
      setNotice('Shop settings saved.'); onChanged();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      await api(prefix, { method: 'POST', body: JSON.stringify({
        email: email.trim(), full_name: name.trim() || undefined, password: password || undefined,
      }) }, token);
      setEmail(''); setName(''); setPassword('');
      setRefresh(value => value + 1); setNotice('Shopkeeper access saved.');
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  async function revoke(member: Member) {
    if (!window.confirm(`Remove ${member.full_name} from ${shop.name}?`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await api(`${prefix}/${member.id}`, { method: 'DELETE' }, token);
      setRefresh(value => value + 1);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  return <>
    {error && <p className="notice error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <section className="surface"><div className="panel-head"><h2>Shop profile</h2></div>
      <form className="tenant-form" onSubmit={saveShop}><ShopFields value={form} change={setForm} />
        <button className="button primary" disabled={busy}>Save settings</button>
      </form>
    </section>
    {platformAdmin && <section className="surface overview-sales">
      <div className="panel-head"><h2>Shopkeepers</h2></div>
      {members.map(member => <div className="list-row" key={member.id}>
        <div><strong>{member.full_name}</strong><small>{member.email}</small></div>
        <button className="text-button" disabled={busy} onClick={() => void revoke(member)}>Revoke access</button>
      </div>)}
      {!members.length && <p className="empty-note">No shopkeepers assigned.</p>}
      <form className="tenant-form" onSubmit={addMember}>
        <h3>Grant shop access</h3>
        <p className="subtle">Use an existing shopkeeper’s email, or provide a name and initial password to create an account.</p>
        <div className="editor-grid">
          <label className="field-label">Email<input type="email" value={email} required onChange={event => setEmail(event.target.value)} /></label>
          <label className="field-label">Name for new account<input value={name} maxLength={100} onChange={event => setName(event.target.value)} /></label>
          <label className="field-label">Initial password<input type="password" value={password} minLength={12} maxLength={128}
            autoComplete="new-password" onChange={event => setPassword(event.target.value)} /></label>
        </div>
        <button className="button primary" disabled={busy}>Grant access</button>
      </form>
    </section>}
  </>;
}
