'use client';

import { FormEvent, useEffect, useState } from 'react';
import { api, message, rupees, Shop, ShopRollup } from '../lib/api';

type Member = { id: number; full_name: string; email: string };
type Application = { id:number; full_name:string; email:string; shop_name:string; shop_type:string; address:string; city:string; phone:string; latitude?:number | null; longitude?:number | null };
const empty = { name: '', city: '', is_public: false };

export function PlatformShops({ request, token, revision, openShop, onChanged }: {
  request: typeof api; token: string; revision: number; openShop: (id: number) => void; onChanged: () => void;
}) {
  const [shops, setShops] = useState<ShopRollup[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    request<ShopRollup[]>('/platform/overview', { signal: controller.signal }, token).then(setShops)
      .catch(failure => { if (!controller.signal.aborted) setError(message(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    request<Application[]>('/platform/shop-applications', {signal:controller.signal}, token).then(setApplications)
      .catch(failure => { if (!controller.signal.aborted) setError(message(failure)); });
    return () => controller.abort();
  }, [request, token, revision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await request<Shop>('/platform/shops', { method: 'POST', body: JSON.stringify(form) }, token);
      setForm(empty); setCreating(false); setSearch(''); setFilter('all'); onChanged();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  async function approve(application: Application) {
    if (!window.confirm(`Approve ${application.shop_name} for ${application.full_name}?`)) return;
    setBusy(true); setError('');
    try {
      await request(`/platform/shop-applications/${application.id}/approve`, {method:'POST'}, token);
      onChanged();
    } catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  }

  const term = search.trim().toLowerCase();
  const visible = shops.filter(shop => {
    if (!`${shop.name} ${shop.city} ${shop.id}`.toLowerCase().includes(term)) return false;
    if (filter === 'published') return shop.is_public;
    if (filter === 'hidden') return !shop.is_public;
    if (filter === 'low-stock') return shop.low_stock_count > 0;
    return true;
  });

  return <>
    <header className="platform-heading">
      <div><span className="platform-context"><span /> All shops</span><h1>Shops</h1>
        <p>Manage shop profiles, catalog visibility, and staff access.</p></div>
      <button className="button primary" onClick={() => setCreating(value => !value)}>{creating ? 'Close form' : '+ Add shop'}</button>
    </header>
    <section className="surface platform-directory" aria-busy={loading}>
      {error && <p className="notice error" role="alert">{error}</p>}
      <h2>Shop applications</h2>
      {!applications.length && <p>No applications awaiting review.</p>}
      {applications.map(application => <div key={application.id} className="tenant-form">
        <strong>{application.shop_name} · {application.shop_type}</strong>
        <p>{application.full_name} · {application.email} · {application.phone}</p>
        <p>{application.address}, {application.city}</p>
        {application.latitude != null && application.longitude != null && <a className="text-button"
          href={`https://www.google.com/maps/search/?api=1&query=${application.latitude},${application.longitude}`}
          target="_blank" rel="noreferrer">Review shop pin in Maps ↗</a>}
        <button className="button primary" disabled={busy} onClick={() => void approve(application)}>Approve application</button>
      </div>)}
      {creating && <form className="tenant-form" onSubmit={submit}>
        <ShopFields value={form} change={setForm} />
        <button className="button primary" disabled={busy}>{busy ? 'Creating…' : 'Create shop'}</button>
      </form>}
      <div className="directory-controls">
        <label className="searchbox"><span aria-hidden="true">⌕</span><input type="search" aria-label="Search shops"
          placeholder="Search shops or cities" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <select aria-label="Filter shops" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">All shops</option><option value="published">Published</option>
          <option value="hidden">Hidden</option><option value="low-stock">Has low stock</option>
        </select>
        <small aria-live="polite">{loading ? 'Loading shops…' : `${visible.length} of ${shops.length} shops`}</small>
      </div>
      <div className="table-scroll" role="region" aria-label="Shop directory" tabIndex={0}>
        <table><thead><tr><th scope="col">Shop</th><th scope="col">Mobile catalog</th><th scope="col">Inventory</th><th scope="col">Customers</th><th scope="col">Active pickups</th><th scope="col">Recorded sales</th><th scope="col">Workspace</th></tr></thead>
          <tbody>{visible.map(shop => <tr key={shop.id}>
            <td><strong>{shop.name}</strong><small>{shop.city} · Shop {shop.id}</small></td>
            <td><span className={`badge catalog-status ${shop.is_public ? 'published' : ''}`}>{shop.is_public ? 'Published' : 'Hidden'}</span></td>
            <td>{shop.product_count} active{shop.low_stock_count > 0 && <small className="low-stock-label">{shop.low_stock_count} low stock</small>}</td>
            <td>{shop.customer_count}</td><td>{shop.active_orders}</td>
            <td>{rupees(shop.sales_revenue)}<small>{shop.sales_count} completed sale lines</small></td>
            <td><button className="text-button" onClick={() => openShop(shop.id)}>Open shop →</button></td>
          </tr>)}</tbody>
        </table>
      </div>
      {!visible.length && <p className="empty-note">{loading ? 'Loading shops…' : shops.length ? 'No shops match your filters.' : 'No shops have been created.'}</p>}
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

export function ShopSettings({ request, shop, token, platformAdmin, onChanged }: {
  request: typeof api; shop: Shop; token: string; platformAdmin: boolean; onChanged: () => void;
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
    request<Member[]>(prefix, { signal: controller.signal }, token).then(setMembers)
      .catch(failure => { if (!controller.signal.aborted) setError(message(failure)); });
    return () => controller.abort();
  }, [platformAdmin, prefix, refresh, request, token]);

  async function saveShop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      await request(`/shops/${shop.id}`, { method: 'PUT', body: JSON.stringify(form) }, token);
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
      await request(prefix, { method: 'POST', body: JSON.stringify({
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
      await request(`${prefix}/${member.id}`, { method: 'DELETE' }, token);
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
