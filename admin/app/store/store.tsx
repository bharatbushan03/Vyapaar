'use client';

import { Brand, PublicFooter, PublicNav } from '../public-nav';
import { Icon } from '../icons';
import { readSession } from '../../lib/management-session';
import { FormEvent, useEffect, useState } from 'react';
import { api, categoryLook, message, rupees, type Session } from '../../lib/api';
import type { Created } from '../../lib/whatsapp';
import { Inbox, Prepared, Review } from '../whatsapp';

type CustomerSession = {
  access_token: string;
  account: { role: 'customer' | 'shopkeeper'; full_name: string };
};
type PublicShop = {
  id: number;
  slug?: string;
  description?: string;
  name: string;
  city: string;
  whatsapp_enabled: boolean;
};
type Item = {
  id: number;
  name: string;
  unit: string;
  brand: string;
  category: string;
  price: number;
  available: boolean;
  image_url?: string;
};
type Route = { shop: number; slug: string; seller: boolean; fragment?: string };
const step = (p: Item) =>
  ['kg', 'l', 'liter', 'litre', 'ltr'].includes(p.unit.trim().toLowerCase()) ? 0.25 : 1;
const icons: [RegExp, string][] = [
  [/chips|bhujia|snacks/i, '🛍️'],
  [/potato/i, '🥔'],
  [/tomato/i, '🍅'],
  [/bread|bun/i, '🍞'],
  [/banana/i, '🍌'],
  [/apple/i, '🍎'],
  [/carrot/i, '🥕'],
  [/cucumber/i, '🥒'],
  [/rice/i, '🍚'],
  [/onion/i, '🧅'],
  [/egg/i, '🥚'],
  [/milk/i, '🥛'],
  [/butter/i, '🧈'],
  [/lemon/i, '🍋'],
  [/coconut/i, '🥥'],
  [/tea/i, '🫖'],
  [/coffee/i, '☕'],
];

function Login({ seller, done }: { seller: boolean; done: (session: CustomerSession) => void }) {
  const [register, toggle] = useState(false);
  const [error, fail] = useState('');
  const [busy, working] = useState(false);
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    working(true);
    fail('');
    try {
      const data = await api<CustomerSession>('/auth/' + (register ? 'register' : 'login'), {
        method: 'POST',
        body: JSON.stringify({ ...fields, channel: seller ? 'management' : 'mobile' }),
      });
      if (data.account.role !== (seller ? 'shopkeeper' : 'customer')) {
        await api('/auth/logout', { method: 'POST' }, data.access_token);
        throw new Error('Use the account this basket was shared with.');
      }
      done(data);
    } catch (error) {
      fail(message(error));
    } finally {
      working(false);
    }
  }
  return (
    <form className="wa wa-panel surface" onSubmit={login}>
      <h2>{register ? 'Create a customer account' : seller ? 'Shopkeeper sign in' : 'Customer sign in'}</h2>
      <p>Use your Vyapaar account to continue.</p>
      {register && (
        <label>
          Full name
          <input name="full_name" autoComplete="name" minLength={2} required />
        </label>
      )}
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          autoComplete={register ? 'new-password' : 'current-password'}
          placeholder={register ? 'At least 12 characters' : ''}
          minLength={register ? 12 : 1}
          required
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="wa-primary" disabled={busy}>
        {register ? 'Create account' : 'Sign in'}
      </button>
      {!seller && (
        <button
          className="wa-link"
          type="button"
          onClick={() => {
            toggle(!register);
            fail('');
          }}
        >
          {register ? 'Already registered? Sign in' : 'Create account'}
        </button>
      )}
    </form>
  );
}

export default function Store() {
  const [route, setRoute] = useState<Route>();
  const [account, sign] = useState<CustomerSession>();
  const [directory, setDirectory] = useState<PublicShop[]>();
  const [shop, setShop] = useState<PublicShop>();
  const [products, setProducts] = useState<Item[]>([]);
  const [search, query] = useState('');
  const [cart, update] = useState<Record<number, number>>({});
  const [created, setCreated] = useState<Created>();
  const [pickup, time] = useState('60');
  const [history, requests] = useState(false);
  const [error, fail] = useState('');
  const [busy, working] = useState(false);
  const [ready, loaded] = useState(false);
  useEffect(() => {
    function readRoute() {
      const params = new URLSearchParams(window.location.search);
      const fragment = window.location.hash.slice(1);
      const slug =
        window.location.pathname
          .split('/')
          .filter(Boolean)[1]
          ?.replace(/\.html$/, '') ||
        params.get('slug') ||
        '';
      setRoute({ slug, shop: Number(params.get('shop')), seller: params.get('review') === 'shop', fragment });
      loaded(false);
      setDirectory(undefined);
      setShop(undefined);
      setProducts([]);
      query('');
      fail('');
      sign(undefined);
      update({});
      setCreated(undefined);
      requests(false);
    }
    readRoute();
    window.addEventListener('hashchange', readRoute);
    return () => window.removeEventListener('hashchange', readRoute);
  }, []);
  useEffect(() => {
    if (!route) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      if (route?.fragment) {
        if (!/^[A-Za-z0-9_-]{43}$/.test(route.fragment)) throw new Error('This basket link is invalid.');
        if (route.seller) {
          try {
            const saved: Session = JSON.parse(readSession() || 'null');
            if (saved?.account.role === 'shopkeeper') {
              const identity = await api<CustomerSession['account']>(
                '/auth/me',
                { signal },
                saved.access_token
              );
              if (!signal.aborted && identity.role === 'shopkeeper')
                sign({ account: identity, access_token: saved.access_token });
            }
          } catch {
            /* The link still works with an explicit sign-in. */
          }
        }
        return;
      }
      if (route?.slug === '_preview') {
        setShop({ id: 0, name: 'Green Basket Mart', city: 'Pune', whatsapp_enabled: false });
        setProducts([
          {
            id: 1,
            name: 'Bread',
            category: 'Bakery',
            brand: '',
            unit: 'loaf',
            price: 40,
            available: true,
            image_url: '/market/bread.png',
          },
          {
            id: 2,
            name: 'Potatoes',
            category: 'Produce',
            brand: '',
            unit: 'kg',
            price: 30,
            available: true,
            image_url: '/market/potato.png',
          },
          {
            id: 3,
            name: 'Apples',
            category: 'Fruit',
            brand: '',
            unit: 'kg',
            price: 140,
            available: true,
            image_url: '/market/red_apple.png',
          },
          {
            id: 4,
            name: 'Milk',
            category: 'Dairy',
            brand: '',
            unit: 'litre',
            price: 55,
            available: true,
            image_url: '/market/glass_of_milk.png',
          },
          {
            id: 5,
            name: 'Rice',
            category: 'Pantry',
            brand: '',
            unit: 'kg',
            price: 65,
            available: true,
            image_url: '/market/cooked_rice.png',
          },
          {
            id: 6,
            name: 'Tomatoes',
            category: 'Produce',
            brand: '',
            unit: 'kg',
            price: 45,
            available: false,
            image_url: '/market/tomato.png',
          },
        ]);
        return;
      }
      let store: PublicShop | undefined;
      if (route?.slug) {
        store = await api<PublicShop>('/storefront/shops/by-slug/' + encodeURIComponent(route.slug), {
          signal,
        });
      } else {
        const shops = await api<PublicShop[]>('/storefront/shops', { signal });
        if (!route?.shop && !new URLSearchParams(location.search).has('shop')) {
          if (!signal.aborted) setDirectory(shops);
          return;
        }
        store = shops.find((s) => s.id === route?.shop);
      }
      if (!store) throw new Error('This shop is not published.');
      const items = await api<Item[]>('/storefront/shops/' + store.id + '/products', { signal });
      if (!signal.aborted) {
        setShop(store);
        setProducts(items);
      }
    }
    loaded(false);
    load()
      .catch((e) => {
        if (!signal.aborted) fail(message(e));
      })
      .finally(() => {
        if (!signal.aborted) loaded(true);
      });
    return () => controller.abort();
  }, [route]);

  const token = account?.access_token;
  const selected = products.filter((p) => cart[p.id] > 0);
  const sum = selected.reduce((n, p) => n + Math.round(p.price * cart[p.id] * 100) / 100, 0);
  const visible = products.filter((p) =>
    [p.name, p.brand, p.category].join(' ').toLowerCase().includes(search.trim().toLowerCase())
  );
  function change(p: Item, delta: number) {
    const n = Math.min(99, Math.max(0, (cart[p.id] || 0) + delta));
    if (n && !cart[p.id] && selected.length >= 25) {
      fail('A basket holds up to 25 products.');
      return;
    }
    fail('');
    update({ ...cart, [p.id]: n });
    setCreated(undefined);
  }
  async function draft() {
    if (busy || !token || !shop || !selected.length) return;
    working(true);
    fail('');
    try {
      const result = await api<Created>(
        '/whatsapp/drafts',
        {
          method: 'POST',
          body: JSON.stringify({
            shop_id: shop.id,
            pickup_at: new Date(Date.now() + Number(pickup) * 60000).toISOString(),
            items: selected.map((p) => ({ product_id: p.id, quantity: cart[p.id] })),
          }),
        },
        token
      );
      setCreated(result);
    } catch (e) {
      fail(message(e));
    } finally {
      working(false);
    }
  }
  async function logout() {
    if (!token || busy) return;
    working(true);
    try {
      await api('/auth/logout', { method: 'POST' }, token);
      sign(undefined);
      requests(false);
      update({});
      setCreated(undefined);
      fail('');
    } catch (e) {
      fail(message(e));
    } finally {
      working(false);
    }
  }
  const login = (
    <Login
      seller={!!route?.seller}
      done={(data) => {
        sign(data);
        fail('');
      }}
    />
  );
  if (directory) {
    const matches = directory.filter((s) =>
      (s.name + ' ' + s.city).toLowerCase().includes(search.trim().toLowerCase())
    );
    return (
      <>
        <PublicNav />
        <main className="market" data-theme="find">
          <section className="market-wrap page-block">
            <div className="intro">
              <h1>
                Find <em>your shop.</em>
              </h1>
              <label className="finder">
                <Icon name="search" />
                <input
                  type="search"
                  aria-label="Search shops"
                  placeholder="Shop name or city"
                  value={search}
                  onChange={(e) => query(e.target.value)}
                />
              </label>
            </div>
            <div className="library">
              {matches.map((item) => (
                <a key={item.id} className="book-card" href={'/store?shop=' + item.id}>
                  <div className="inline-row">
                    <span className="tile-icon">
                      <Icon name="shop" />
                    </span>
                    <Icon name="rise" />
                  </div>
                  <small>{item.city || 'Local shop'}</small>
                  <h3>{item.name}</h3>
                  <p>{item.whatsapp_enabled ? 'WhatsApp orders available' : 'Browse the catalogue'}</p>
                </a>
              ))}
            </div>
            {!matches.length && (
              <p role="status">
                {directory.length
                  ? 'No matching shops. Try another name or city.'
                  : 'No shops have published a catalogue yet.'}
              </p>
            )}
            <div className="market-actions">
              <a href="/store/_preview" className="ink-link">
                Explore the sample shop <Icon name="rise" size={16} />
              </a>
            </div>
          </section>
        </main>
        <PublicFooter />
      </>
    );
  }
  return (
    <main className="wa wa-store">
      <header className="wa-bar">
        <Brand />
        <div className="wa-actions">
          {shop && token && (
            <button disabled={busy} onClick={() => requests(!history)}>
              {history ? 'Shop' : 'My requests'}
            </button>
          )}
          {token && (
            <button className="wa-link" disabled={busy} onClick={logout}>
              Sign out
            </button>
          )}
          {shop && !history && !!selected.length && (
            <button onClick={() => document.getElementById('basket')?.scrollIntoView()}>
              Basket · {rupees(sum)}
            </button>
          )}
        </div>
      </header>
      {!ready ? (
        <div className="wa-center wa-panel surface" role="status">
          <h2>Opening the shop…</h2>
          <p>Loading the latest catalogue.</p>
        </div>
      ) : route?.fragment ? (
        <div className="wa-center">
          {error ? (
            <p role="alert">{error}</p>
          ) : token ? (
            <Review fragment={route.fragment} seller={route.seller} token={token} />
          ) : (
            login
          )}
        </div>
      ) : !shop ? (
        <div className="wa-center wa-panel surface">
          <h2>Storefront unavailable</h2>
          <p role="alert">{error}</p>
          <a href="/store/_preview" className="wa-primary">
            Try a sample shop
          </a>
          <a href="/store">Find a shop</a>
          <button onClick={() => location.reload()}>Try again</button>
        </div>
      ) : history && token ? (
        <div className="wa-center">
          <Inbox
            token={token}
            onConfirmed={(draftId) => {
              if (created?.id === draftId) {
                update({});
                setCreated(undefined);
              }
            }}
          />
        </div>
      ) : (
        <>
          <section className="wa-hero">
            <h1>{shop.name}</h1>
            <div className="store-location">
              {shop.city && (
                <span>
                  <Icon name="pin" size={16} />
                  {shop.id === 0 ? 'Sample shop · ' : ''}{shop.city}
                </span>
              )}
              <a className="store-change" href="/store">
                Change shop <Icon name="rise" size={16} />
              </a>
            </div>
          </section>
          <div className="wa-columns">
            <section className="wa-stack">
              {shop.description && <p>{shop.description}</p>}
              <label className="finder">
                <Icon name="search" />
                <input
                  type="search"
                  aria-label="Search products"
                  placeholder="Search products, brands or categories"
                  value={search}
                  onChange={(e) => query(e.target.value)}
                />
              </label>
              <div className="wa-products">
                {!visible.length && <p>No products found.</p>}
                {visible.map((p) => (
                  <article className="wa-product" key={p.id}>
                    <div className="wa-image">
                      {p.image_url ? (
                        <img src={p.image_url} alt="" loading="lazy" />
                      ) : (
                        (icons.find(([pattern]) => pattern.test(p.name))?.[1] ?? categoryLook(p.category).icon)
                      )}
                    </div>
                    <small>{[p.category, p.brand].filter(Boolean).join(' · ')}</small>
                    <h3>{p.name}</h3>
                    <p>
                      {rupees(p.price)} / {p.unit}
                    </p>
                    {cart[p.id] > 0 ? (
                      <div className="wa-step">
                        <button
                          aria-label={'Remove ' + p.name}
                          disabled={busy}
                          onClick={() => change(p, -step(p))}
                        >
                          −
                        </button>
                        <strong>{cart[p.id]}</strong>
                        <button
                          aria-label={'Add more ' + p.name}
                          disabled={busy || cart[p.id] >= 99}
                          onClick={() => change(p, step(p))}
                        >
                          +
                        </button>
                      </div>
                    ) : (
                      <button
                        className="wa-add"
                        aria-label={'Add ' + p.name}
                        disabled={!p.available || busy}
                        onClick={() => change(p, step(p))}
                      >
                        {p.available ? '+ Add' : 'Sold out'}
                      </button>
                    )}
                  </article>
                ))}
              </div>
            </section>
            <aside id="basket" className="wa-stack">
              <div className="wa-panel surface">
                <h2>Your basket</h2>
                {shop.id === 0 ? (
                  <p>This preview sends no orders.</p>
                ) : !shop.whatsapp_enabled ? (
                  <p>WhatsApp ordering is currently off.</p>
                ) : null}
                {!selected.length && <p>Choose products to get started.</p>}
                {selected.map((p) => (
                  <div className="wa-row wa-line" key={p.id}>
                    <div>
                      <strong>{p.name}</strong>
                      <small>
                        {cart[p.id]} {p.unit} × {rupees(p.price)}
                      </small>
                    </div>
                    <button className="wa-link" disabled={busy} onClick={() => change(p, -cart[p.id])}>
                      Remove
                    </button>
                  </div>
                ))}
                <div className="wa-row">
                  <strong>Estimated total</strong>
                  <strong>{rupees(sum)}</strong>
                </div>
                {shop.id === 0 && (
                  <a className="wa-primary" href="/#preview">
                    Try the pickup walkthrough →
                  </a>
                )}
                {shop.whatsapp_enabled && selected.length > 0 && (
                  <>
                    <label>
                      Requested pickup
                      <select
                        value={pickup}
                        disabled={busy}
                        onChange={(e) => {
                          time(e.target.value);
                          setCreated(undefined);
                        }}
                      >
                        {[30, 60, 120, 180, 360, 720, 1440].map((n) => (
                          <option key={n} value={n}>
                            {n < 60 ? 'In 30 minutes' : 'In ' + n / 60 + (n === 60 ? ' hour' : ' hours')}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p>Nothing is reserved until you confirm the shop’s offer.</p>
                    {token && !created && (
                      <button className="wa-primary" disabled={busy} onClick={draft}>
                        {busy ? 'Checking stock…' : 'Order via WhatsApp'}
                      </button>
                    )}
                    {created && (
                      <>
                        <strong>
                          Request #{created.reference} · {rupees(created.total)}
                        </strong>
                        <Prepared value={created.share} />
                        <button className="wa-link" onClick={() => requests(true)}>
                          Check my requests →
                        </button>
                      </>
                    )}
                  </>
                )}
                {error && <p role="alert">{error}</p>}
              </div>
              {!token && shop.whatsapp_enabled && login}
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
