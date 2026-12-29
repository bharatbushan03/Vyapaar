'use client';

import BrandMark from './brand-mark';
import AccessCard from './access-card';
import { readSession, saveSession, clearSession } from '../lib/management-session';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { ApiError, api, Photo, Customer, Draft, message, Order, Product, rupees, Sale, Session, Shop, shortDate, Summary } from '../lib/api';
import { PlatformShops, ShopSettings } from './tenants';
import PlatformOverview from './platform';
import {ChannelSettings, Inbox, OrderShare} from './whatsapp';
import {when} from '../lib/whatsapp';

import { ProductPhoto, PhotoEditor, photoPayload, type Selection } from './product-photos';

type Editor = { productId?: number; analysisId?: number; name: string; brand: string; category: string; unit: string; price: string; quantity: string; expiry_date: string };
const navigation = [
  ['Overview', '◫'], ['Inventory', '▤'], ['Pickup orders', '▢'], ['AI drafts', '✧'],
  ['WhatsApp requests', '◉'], ['Transactions', '↗'], ['Customers', '♙'], ['Shop settings', '⚙'],
] as const;
type Section = typeof navigation[number][0] | 'Shops' | 'Platform overview';
const PAGE_SIZE = 25;

function isSession(value: unknown): value is Session {
  if (!value || typeof value !== 'object') return false;
  const session = value as Record<string, unknown>;
  const account = session.account;
  if (!account || typeof account !== 'object') return false;
  const identity = account as Record<string, unknown>;
  return typeof session.access_token === 'string' && session.access_token.length > 0 &&
    session.access_token.length <= 128 && typeof identity.id === 'number' &&
    typeof identity.full_name === 'string' &&
    (identity.role === 'platform_admin' || identity.role === 'shopkeeper');
}

function editorFor(product: Partial<Product> = {}, productId?: number, analysisId?: number): Editor {
  return {
    productId, analysisId, name: product.name || '', brand: product.brand || '',
    category: product.category || '', unit: product.unit || 'pieces',
    price: String(product.price ?? ''), quantity: String(product.quantity ?? ''), expiry_date: product.expiry_date || '',
  };
}

function Badge({ status }: { status: string }) {
  return <span className={`badge badge-${status.replace(/[^a-z_]/g, '')}`}>{status.replaceAll('_', ' ')}</span>;
}

type DemoWorkspace = { session: Session; shops: Shop[]; request: typeof api };

export default function Workspace({ demo }: { demo?: DemoWorkspace }) {
  const request = demo?.request ?? api;
  const [session, setSession] = useState<Session | undefined>(demo?.session);
  const [restoring, setRestoring] = useState(!demo);
  const [restoreError, setRestoreError] = useState('');
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [directoryRevision, setDirectoryRevision] = useState(0);
  const key = session?.access_token || '';
  const platformAdmin = session?.account.role === 'platform_admin';
  const [shops, setShops] = useState<Shop[]>(demo?.shops ?? []);
  const [shopId, setShopId] = useState<number>();
  const [section, setSection] = useState<Section>(demo ? 'Platform overview' : 'Overview');
  const [summary, setSummary] = useState<Summary>();
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [query, setQuery] = useState('');
  const [orderFilter, setOrderFilter] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [error, setError] = useState('');
  const [editorError, setEditorError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [editor, setEditor] = useState<Editor>(editorFor());
  const [originalPhotos, setOriginalPhotos] = useState<Photo[]>([]);
  const [selection, setSelection] = useState<Selection[]>([]);
  const productDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (demo) return;
    let active = true;
    const controller = new AbortController();
    async function restoreSession() {
      setRestoring(true);
      setRestoreError('');
      let stored: string | null;
      try {
        stored = readSession();
      } catch {
        setRestoreError('Browser storage is unavailable. Enable site storage, then retry.');
        setRestoring(false);
        return;
      }
      if (!stored) { setRestoring(false); return; }

      let saved: unknown;
      try {
        saved = JSON.parse(stored);
      } catch {
        clearSession();
        setError('Your saved sign-in was invalid. Please sign in again.');
        setRestoring(false);
        return;
      }
      if (!isSession(saved)) {
        clearSession();
        setError('Your saved sign-in was invalid. Please sign in again.');
        setRestoring(false);
        return;
      }
      try {
        const identity = await api<Session['account']>('/auth/me', {signal: controller.signal}, saved.access_token);
        const available = await api<Shop[]>('/shops', {signal: controller.signal}, saved.access_token);
        if (!active) return;
        const restored = {...saved, account: identity};
        setSession(restored);
        setShops(available);
        setShopId(identity.role === 'platform_admin' ? undefined : available[0]?.id);
        setSection(identity.role === 'platform_admin' ? 'Platform overview' : 'Overview');
      } catch (failure) {
        if (!active || controller.signal.aborted) return;
        if (failure instanceof ApiError && (failure.status === 401 || failure.status === 403)) {
          clearSession();
          setError('Your saved session expired. Please sign in again.');
        } else {
          setRestoreError(message(failure));
        }
      } finally {
        if (active) setRestoring(false);
      }
    }
    void restoreSession();
    return () => { active = false; controller.abort(); };
  }, [demo, restoreAttempt]);

  const shop = shops.find(item => item.id === shopId);
  const pending = orders.filter(order => order.status === 'placed' || order.status === 'ready');
  const lowStock = products.filter(product => product.quantity !== null && product.quantity <= 5);
  const term = query.trim().toLowerCase();
  const filteredProducts = products.filter(product => `${product.name} ${product.brand} ${product.category}`.toLowerCase().includes(term));
  const displayedOrders = orders.slice(0, PAGE_SIZE);

  async function unlock(email: string, password: string, remember: boolean) {
    setLoading(true);
    setError('');
    try {
      const signedIn = await api<Session>('/auth/login', { method: 'POST', body: JSON.stringify({
        email, password, channel: 'management',
      }) });
      const available = await api<Shop[]>('/shops', {}, signedIn.access_token);
      setShops(available);
      const admin = signedIn.account.role === 'platform_admin';
      setShopId(admin ? undefined : available[0]?.id);
      setSection(admin ? 'Platform overview' : 'Overview');
      setSession(signedIn);
      try {
        saveSession(signedIn, remember);
      } catch {
        setError('Signed in, but browser storage is unavailable. Your session will not survive a page refresh.');
      }
    } catch (failure) {
      setError(message(failure));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!key || !shopId) return;
    const controller = new AbortController();
    const suffix = `?shop_id=${shopId}`;
    const pageQuery = `&limit=${PAGE_SIZE + 1}&offset=${pageIndex * PAGE_SIZE}`;
    const options = { signal: controller.signal };
    setLoading(true);
    setError('');
    Promise.all([
      request<Summary>(`/dashboard/summary${suffix}`, options, key),
      request<Product[]>(`/products${suffix}`, options, key),
      request<Customer[]>(`/customers${suffix}${section === 'Customers' ? pageQuery : '&limit=1'}`, options, key),
      request<Sale[]>(`/transactions${suffix}${section === 'Transactions' ? pageQuery : '&limit=6'}`, options, key),
      request<Order[]>(`/orders${suffix}${section === 'Pickup orders' ? pageQuery + (orderFilter ? '&status=' + orderFilter : '') : '&status=active&limit=5'}`, options, key),
      request<Draft[]>(`/ai/analyses${suffix}`, options, key),
    ]).then(([summary, products, customers, sales, orders, drafts]) => {
      if (controller.signal.aborted) return;
      setSummary(summary); setProducts(products); setCustomers(customers);
      setSales(sales); setOrders(orders); setDrafts(drafts);
    }).catch(failure => {
      if (!controller.signal.aborted) setError(message(failure));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [request, key, shopId, refresh, section, pageIndex, orderFilter]);

  function resetData() {
    setSummary(undefined); setProducts([]); setCustomers([]); setSales([]); setOrders([]); setDrafts([]);
  }

  function openEditor(initial: Editor) {
    const photos = products.find(p=>p.id===initial.productId)?.photos || [];
    setOriginalPhotos(photos); setSelection(photos);
    setEditor(initial); setEditorError(''); productDialog.current?.showModal();
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !shopId) return;
    setBusy(true); setEditorError('');
    const { productId, analysisId, ...fields } = editor;
    try {
      const source = products.find(p=>p.id===productId);
      const fieldsJson = JSON.stringify({
        ...fields, shop_id: shopId, analysis_id: analysisId, category: fields.category.trim() || 'Uncategorised',
        price: fields.price === '' ? null : Number(fields.price), quantity: fields.quantity === '' ? null : Number(fields.quantity),
        expiry_date: fields.expiry_date || null,
        ...(source ? {expected_quantity:source.quantity, expected_price:source.price, expected_unit:source.unit} : {}),
      });
      const changed = selection !== originalPhotos;
      if (!productId && changed && selection.length) {
        const body = photoPayload(shopId, [], selection);
        body.append('fields', fieldsJson);
        await request<Product>('/products/with-photos', {method:'POST',body}, key);
      } else {
        let saved: Product | undefined;
        if (!source || JSON.stringify(editorFor(source, productId)) !== JSON.stringify(editor)) {
          saved = await request<Product>(productId ? `/products/${productId}` : '/products/verify', {
            method: productId ? 'PATCH' : 'POST', body: fieldsJson,
          }, key);
        }
        if (productId && changed) {
          try {
            await request<Product>(`/products/${productId}/photos`, {
              method:'PUT', body:photoPayload(shopId, originalPhotos, selection),
            }, key);
          } catch (error) {
            if (!saved) throw error;
            setRefresh(value=>value+1);
            throw new Error('Product details saved. Photos unchanged. ' + message(error));
          }
        }
      }
      productDialog.current?.close();
      setSection('Inventory');
      setRefresh(value => value + 1);
    } catch (failure) {
      setEditorError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  async function archive(product: Product) {
    if (busy || !window.confirm(`Archive ${product.name}?`)) return;
    setBusy(true); setError('');
    try {
      await request(`/products/${product.id}?shop_id=${shopId}`, { method: 'DELETE' }, key);
      setRefresh(value => value + 1);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  function openPlatform(view: 'Platform overview' | 'Shops') {
    resetData();
    setShopId(undefined);
    setSection(view);
  }

  function openShop(id: number, view: Section = 'Overview') {
    resetData();
    setShopId(id);
    setSection(view);
    setQuery('');
    setOrderFilter('');
    setPageIndex(0);
  }

  function refreshDirectory() {
    setDirectoryRevision(value => value + 1);
    request<Shop[]>('/shops', {}, key).then(setShops).catch(failure => setError(message(failure)));
  }

  function signOut() {
    void api('/auth/logout', { method: 'POST' }, key).catch(() => undefined);
    let storageError = '';
    try {
      clearSession();
    } catch {
      storageError = 'Signed out, but browser storage could not be cleared.';
    }
    setSession(undefined); setShops([]); setShopId(undefined); setError(storageError); resetData();
  }

  if (restoring) return <main className="wrap access-page"><div className="access-form">
    <BrandMark />
    <h2>Restoring your session…</h2>
  </div></main>;

  if (!session && restoreError) return <main className="wrap access-page"><div className="access-form">
    <BrandMark />
    <h2>Could not restore your session</h2>
    <p className="notice error" role="alert">{restoreError}</p>
    <button className="button primary" onClick={() => setRestoreAttempt(value => value + 1)}>Retry</button>
    <button className="text-button" onClick={() => {
      try {
        const stored = readSession();
        if (stored) {
          const saved: unknown = JSON.parse(stored);
          if (isSession(saved)) void api('/auth/logout', {method: 'POST'}, saved.access_token).catch(() => undefined);
        }
        clearSession();
        setRestoreError('');
      } catch {
        setRestoreError('Could not clear the saved session. Enable browser storage and retry.');
      }
    }}>Use another account</button>
  </div></main>;

  if (!session) return <AccessCard submit={unlock} error={error} busy={loading}/>;

  const tiles = [
    { label: 'Recorded sales', value: summary ? rupees(summary.sales_revenue) : '—', note: `${summary?.total_sales ?? 0} completed sale lines`, icon: '↗', target: 'Transactions' },
    { label: 'Products in stock list', value: summary?.total_products ?? '—', note: `${lowStock.length} low or out of stock`, icon: '▤', target: 'Inventory' },
    { label: 'Active pickup orders', value: summary ? summary.pickup_waiting + summary.pickup_ready : '—', note: `${summary?.pickup_ready ?? 0} ready for pickup`, icon: '▢', target: 'Pickup orders' },
    { label: 'AI drafts to review', value: summary?.unverified_products ?? '—', note: `${summary?.expiring_soon ?? 0} items expiring soon`, icon: '✧', target: 'AI drafts' },
  ] as const;

  return <main className={platformAdmin ? "wrap workspace platform-workspace" : "wrap workspace"}>
    <aside className="workspace-sidebar" aria-label="Store management">
      <div className="operator-label">
        {platformAdmin && <span className="operator-avatar" aria-hidden="true">{session.account.full_name.split(/\s+/).slice(0, 2).map(name => name[0]).join('')}</span>}
        <div><strong>{session.account.full_name}</strong><small>{platformAdmin ? 'Platform admin' : 'Shopkeeper'}</small></div>
      </div>
      <label className="store-label">SHOP SCOPE
        <select aria-label="Manage store" value={shopId ?? ''} disabled={busy} onChange={event => {
          if (event.target.value) openShop(Number(event.target.value));
          else openPlatform('Platform overview');
        }}>
          {platformAdmin && <option value="">All shops</option>}
          {!platformAdmin && !shops.length && <option value="">No assigned shops</option>}
          {shops.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select>
      </label>
      <nav className="workspace-nav" aria-label="Workspace sections">
        {platformAdmin && <>
          <button className={section === 'Platform overview' ? 'current' : ''} aria-current={section === 'Platform overview' ? 'page' : undefined}
            onClick={() => openPlatform('Platform overview')}><span aria-hidden="true">◫</span>Platform overview</button>
          <button className={section === 'Shops' ? 'current' : ''} aria-current={section === 'Shops' ? 'page' : undefined}
            onClick={() => openPlatform('Shops')}><span aria-hidden="true">▦</span>Shops</button>
        </>}
        {shopId && navigation.filter(([label])=>!platformAdmin || label!=='WhatsApp requests').map(([label, icon]) => <button className={section === label ? 'current' : ''} key={label}
          aria-current={section === label ? 'page' : undefined}
          onClick={() => { setSection(label); setQuery(''); setPageIndex(0); }}><span aria-hidden="true">{icon}</span>{platformAdmin && label === 'Overview' ? 'Shop overview' : label}</button>)}
      </nav>
      {demo ? <a className="text-button logout" href="/">Exit demo</a>
        : <button className="text-button logout" disabled={busy} onClick={signOut}>Sign out</button>}
    </aside>
    <section className="workspace-main">
      {section !== 'Platform overview' && section !== 'Shops' && <header className="workspace-head">
        <h1>{section === 'Overview' ? 'Store overview' : section}</h1>
        {shopId && section !== 'Shop settings' && section !== 'WhatsApp requests' && <div className="header-actions">
          <button className="button outline" disabled={loading || busy} onClick={() => setRefresh(value => value + 1)}>{loading ? 'Refreshing…' : 'Refresh'}</button>
          <button className="button primary" disabled={busy} onClick={() => openEditor(editorFor())}>+ Add inventory item</button>
        </div>}
      </header>}
      {error && <p className="notice error" role="alert">{error}</p>}
      {section === 'Platform overview' && platformAdmin && <PlatformOverview request={request} token={key} revision={directoryRevision}
        openDirectory={() => openPlatform('Shops')} openShop={openShop} />}
      {section === 'Shops' && platformAdmin && <PlatformShops request={request} token={key} revision={directoryRevision} openShop={openShop} onChanged={refreshDirectory} />}
      {section === 'Shop settings' && shop && <ShopSettings request={request} key={shop.id} shop={shop} token={key} platformAdmin={platformAdmin} onChanged={refreshDirectory} />}
      {section==='Shop settings' && shop && !platformAdmin && <ChannelSettings key={'wa'+shop.id} shop={shop.id} token={key}/>}
      {section==='WhatsApp requests' && shop && !platformAdmin && <Inbox key={shop.id} shop={shop.id} token={key}/>}
      {!shopId && !platformAdmin && <p className="notice">Ask a platform admin to assign you to a shop.</p>}
      {section === 'Overview' && shopId && <>
        <div className="metrics">{tiles.map(tile => <button className="metric-card" key={tile.label} onClick={() => setSection(tile.target)}>
          <span className="metric-icon" aria-hidden="true">{tile.icon}</span><span>{tile.label}</span>
          <strong>{tile.value}</strong><small>{tile.note}</small>
        </button>)}</div>
        <div className="overview-panels">
          <section className="surface"><div className="panel-head"><h2>Pickup queue</h2><button className="text-button" onClick={() => setSection('Pickup orders')}>View all →</button></div>
            {pending.slice(0, 5).map(order => <div className="list-row" key={order.id}><div><strong>{order.customer_name}</strong><small>{order.code}</small></div><Badge status={order.status} /></div>)}
            {!pending.length && <p className="empty-note">{loading ? 'Loading orders…' : 'No pickups waiting.'}</p>}
          </section>
          <section className="surface"><div className="panel-head"><h2>Stock watch</h2><button className="text-button" onClick={() => setSection('Inventory')}>View inventory →</button></div>
            {lowStock.slice(0, 5).map(product => <div className="list-row" key={product.id}><ProductPhoto name={product.name} url={product.image_url}/><div><strong>{product.name}</strong><small>{product.category}</small></div><span className="badge badge-placed">{product.quantity} left</span></div>)}
            {!lowStock.length && <p className="empty-note">{loading ? 'Loading inventory…' : 'No items need restocking.'}</p>}
          </section>
        </div>
        <section className="surface overview-sales"><div className="panel-head"><h2>Recent sales transactions</h2><button className="text-button" onClick={() => setSection('Transactions')}>View sales →</button></div>
          <SalesTable sales={sales.slice(0, 6)} loading={loading} full={false} /></section>
      </>}
      {section === 'Inventory' && <section className="surface">
        <div className="panel-head"><h2>{filteredProducts.length} products</h2><label className="searchbox"><span aria-hidden="true">⌕</span>
          <input type="search" aria-label="Search inventory" placeholder="Search inventory…" value={query} onChange={event => setQuery(event.target.value)} /></label></div>
        <div className="table-scroll"><table><thead><tr><th>Product</th><th>Category</th><th>Stock</th><th>Price</th><th>Expiry</th><th>Actions</th></tr></thead>
          <tbody>{filteredProducts.map(product => <tr key={product.id}>
            <td><div className="cell-name"><ProductPhoto name={product.name} url={product.image_url}/>
              <div><strong>{product.name}</strong><small>{product.brand || product.unit}</small></div></div></td>
            <td>{product.category}</td><td>{product.quantity ?? '—'}</td><td>{product.price === null ? '—' : rupees(product.price)}</td>
            <td>{product.expiry_date ? shortDate(product.expiry_date) : '—'}</td>
            <td><div className="row-actions"><button disabled={busy} className="text-button" onClick={() => openEditor(editorFor(product, product.id))}>Edit</button>
              <button disabled={busy} className="text-button subdued" onClick={() => void archive(product)}>Archive</button></div></td>
          </tr>)}</tbody></table></div>
          {!filteredProducts.length && <p className="empty-note">{loading ? 'Loading inventory…' : 'No products match.'}</p>}
      </section>}
      {section === 'Pickup orders' && <section className="surface">
        <div className="panel-head"><h2>Pickup orders</h2><select aria-label="Order status filter" value={orderFilter} onChange={event => { setPageIndex(0); setOrderFilter(event.target.value); }}>
          <option value="">All statuses</option><option value="placed">Placed</option><option value="ready">Ready</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
        </select></div>
        {displayedOrders.map(order => <article className="order-row" key={order.id}>
          <div><strong>{order.customer_name}</strong><small>{order.code} · {shortDate(order.created_at)}</small>
            {order.source==='whatsapp' && <><small>WhatsApp · {order.pickup_at && when(order.pickup_at)}</small>
              {!platformAdmin && <OrderShare key={order.status} token={key} id={order.id}/>}</>}
            <p>{order.items.map(item => <span key={item.product_id} className="purchase-item">
              <ProductPhoto name={item.name} url={item.image_url} size={38}/>{item.quantity} × {item.name}</span>)}</p></div>
          <div><strong>{rupees(order.total)}</strong><div><Badge status={order.status} /></div></div>

        </article>)}
        {!displayedOrders.length && <p className="empty-note">{loading ? 'Loading orders…' : 'No orders match this status.'}</p>}
        <Pagination page={pageIndex} hasNext={orders.length > PAGE_SIZE} loading={loading} go={setPageIndex} />
      </section>}
      {section === 'AI drafts' && <section className="surface"><div className="panel-head"><h2>Analysis history</h2></div>
        {drafts.map(draft => <div className="list-row draft-row" key={draft.id}><div>
          <strong>{draft.draft.name || 'Untitled draft'}</strong><small>{draft.draft.review_notes?.join(' ') || draft.draft.category}</small></div>
          <div className="row-actions"><Badge status={draft.status} />{draft.status === 'pending_review' &&
            <button className="button outline" onClick={() => openEditor(editorFor(draft.draft, undefined, draft.id))}>Review draft</button>}</div>
        </div>)}
        {!drafts.length && <p className="empty-note">Capture product photos in the mobile app to create a draft.</p>}
      </section>}
      {section === 'Transactions' && <section className="surface"><div className="panel-head"><h2>Recent sales transactions</h2></div><SalesTable sales={sales.slice(0, PAGE_SIZE)} loading={loading} full /><Pagination page={pageIndex} hasNext={sales.length > PAGE_SIZE} loading={loading} go={setPageIndex} /></section>}
      {section === 'Customers' && <section className="surface"><div className="panel-head"><h2>{summary?.total_customers ?? 0} customer records</h2></div>
        <div className="table-scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Phone</th></tr></thead><tbody>
          {customers.slice(0, PAGE_SIZE).map(customer => <tr key={customer.id}><td><strong>{customer.full_name}</strong></td><td>{customer.email}</td><td>{customer.phone || '—'}</td></tr>)}
        </tbody></table></div>{!customers.length && <p className="empty-note">{loading ? 'Loading customers…' : 'No customer records.'}</p>}
        <Pagination page={pageIndex} hasNext={customers.length > PAGE_SIZE} loading={loading} go={setPageIndex} />
      </section>}
    </section>
    <dialog ref={productDialog} className="product-dialog" aria-labelledby="product-editor-title" onCancel={event => { if (busy) event.preventDefault(); }}>
      <div className="dialog-head"><h2 id="product-editor-title">{editor.productId ? 'Edit product' : editor.analysisId ? 'Verify AI draft' : 'Add product'}</h2>
        <button className="close-button" aria-label="Close product editor" disabled={busy} onClick={() => productDialog.current?.close()}>×</button></div>
      <form className="product-form" onSubmit={saveProduct}>
        <div className="editor-grid">
          {([
            ['name', 'Product name', 'text', 240], ['brand', 'Brand', 'text', 160], ['category', 'Category', 'text', 120],
            ['unit', 'Selling unit', 'text', 30], ['price', 'Price (₹)', 'number'], ['quantity', 'Quantity in stock', 'number'],
            ['expiry_date', 'Expiry date', 'date'],
          ] as const).map(([field, label, type, length]) => <label className="field-label" key={field}>{label}
            <input type={type} min={type === 'number' ? 0 : undefined} step={type === 'number' ? '0.01' : undefined}
              maxLength={length} required={field === 'name'} value={editor[field]} onChange={event => setEditor(previous => ({ ...previous, [field]: event.target.value }))} />
          </label>)}
        </div>
        {!demo && <PhotoEditor key={editor.productId ?? 'new'} items={selection} change={setSelection} disabled={busy}/>}
        {editorError && <p className="notice error" role="alert">{editorError}</p>}
        <button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save product'}</button>
      </form>
    </dialog>
  </main>;
}

function Pagination({ page, hasNext, loading, go }: { page: number; hasNext: boolean; loading: boolean; go: (page: number) => void }) {
  if (!page && !hasNext) return null;
  return <nav className="panel-head" aria-label="Record pages">
    <button className="button outline" disabled={loading || page === 0} onClick={() => go(page - 1)}>Previous</button>
    <span>Page {page + 1}</span>
    <button className="button outline" disabled={loading || !hasNext} onClick={() => go(page + 1)}>Next</button>
  </nav>;
}

function SalesTable({ sales, loading, full }: { sales: Sale[]; loading: boolean; full: boolean }) {
  return <>
    <div className="table-scroll"><table><thead><tr><th>Date</th><th>Product</th><th>Customer</th><th>Total</th>{full && <><th>Payment</th><th>Status</th></>}</tr></thead>
      <tbody>{sales.map(sale => <tr key={sale.id}><td>{shortDate(sale.purchased_at)}</td>
        <td><strong>{sale.product_name}</strong><small>{sale.transaction_ref} · {sale.quantity} units</small></td>
        <td>{sale.customer_name}</td><td>{rupees(sale.total_amount)}</td>
        {full && <><td>{sale.payment_method.toUpperCase()}</td><td><Badge status={sale.status} /></td></>}
      </tr>)}</tbody></table></div>
    {!sales.length && <p className="empty-note">{loading ? 'Loading sales…' : 'No recorded counter sales.'}</p>}
  </>;
}
