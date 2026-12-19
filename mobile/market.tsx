import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { api, CatalogProduct, errorMessage, Order, rupees, Session, Shop } from './api';
import { Button, Field, Options, StorePicker, styles as s } from './ui';
import { MobileSignIn } from './auth';

const PAGE_SIZE = 20;

export default function CustomerMarket() {
  const [shops, setShops] = useState<Shop[]>([]);
  const [shopId, setShopId] = useState<number>();
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [category, setCategory] = useState('All products');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [basket, setBasket] = useState<Record<number, number>>({});
  const [cart, setCart] = useState(false);
  const [session, setSession] = useState<Session>();
  const [showOrders, setShowOrders] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderRevision, setOrderRevision] = useState(0);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [receipt, setReceipt] = useState<Order>();
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef('');

  useEffect(() => {
    const controller = new AbortController();
    api<Shop[]>('/storefront/shops', { signal: controller.signal }).then(list => {
      setShops(list);
      setShopId(current => list.some(shop => shop.id === current) ? current : list[0]?.id);
      if (!list.length) setLoading(false);
    }).catch(failure => {
      if (!controller.signal.aborted) { setError(errorMessage(failure)); setLoading(false); }
    });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    if (!shopId) return;
    const controller = new AbortController();
    setLoading(true); setError('');
    api<CatalogProduct[]>(`/storefront/shops/${shopId}/products`, { signal: controller.signal })
      .then(setProducts)
      .catch(failure => { if (!controller.signal.aborted) setError(errorMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [shopId, refresh]);

  useEffect(() => {
    if (!showOrders || !session) return;
    const controller = new AbortController();
    setOrdersLoading(true); setError('');
    api<Order[]>('/storefront/me/orders', { signal: controller.signal }, session.access_token)
      .then(data => { if (!controller.signal.aborted) setOrders(data); })
      .catch(failure => { if (!controller.signal.aborted) setError(errorMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setOrdersLoading(false); });
    return () => controller.abort();
  }, [showOrders, session, orderRevision]);

  const categories = ['All products', ...new Set(products.map(product => product.category))];
  const term = query.trim().toLowerCase();
  const filtered = products.filter(product => (category === 'All products' || category === product.category) &&
    `${product.name} ${product.brand} ${product.category}`.toLowerCase().includes(term));
  const lines = products.filter(product => basket[product.id] > 0);
  const itemCount = lines.reduce((count, product) => count + basket[product.id], 0);
  const total = lines.reduce((sum, product) => sum + product.price * basket[product.id], 0);

  function adjust(productId: number, delta: number) {
    requestId.current = '';
    setError('');
    setBasket(items => ({ ...items, [productId]: Math.max(0, Math.min(99, (items[productId] ?? 0) + delta)) }));
  }

  async function checkout() {
    if (!shopId || !itemCount || busy || !session) return;
    setBusy(true); setError('');
    try {
      requestId.current ||= randomUUID();
      const order = await api<Order>(`/storefront/shops/${shopId}/orders`, { method:'POST', body:JSON.stringify({
        request_id:requestId.current,
        items:lines.map(product => ({ product_id:product.id, quantity:basket[product.id] })),
      }) }, session.access_token);
      setReceipt(order); setBasket({}); requestId.current = '';
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }

  function quantityControls(product: CatalogProduct) {
    const quantity = basket[product.id] || 0;
    return quantity ? <View style={s.wrapRow}>
      <Button label="−" secondary disabled={busy} onPress={() => adjust(product.id, -1)} />
      <Text style={s.label}>{quantity}</Text>
      <Button label="+" secondary disabled={busy || quantity >= 99 || !product.available} onPress={() => adjust(product.id, 1)} />
    </View> : <Button label={product.available ? '+ Add' : 'Sold out'} secondary disabled={!product.available} onPress={() => adjust(product.id, 1)} />;
  }

  return <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    {showOrders ? <>
      <View style={s.row}><Text style={s.title}>My orders</Text>
        <Button label="Browse" secondary onPress={() => { setShowOrders(false); setError(''); }} /></View>
      {!session ? <MobileSignIn role="customer" onSignedIn={setSession} /> : <>
        <View style={s.row}><Text style={s.muted}>{session.account.full_name}</Text>
          <Button secondary label="Sign out" onPress={() => {
            void api('/auth/logout', { method:'POST' }, session.access_token).catch(() => undefined);
            setSession(undefined); setOrders([]); setReceipt(undefined); setError(''); requestId.current = '';
          }} /></View>
        {ordersLoading && <ActivityIndicator color="#224733" />}
        {orders.map(order => <View style={s.panel} key={order.id}>
          <View style={s.row}><Text style={s.label}>{shops.find(shop => shop.id === order.shop_id)?.name || `Shop ${order.shop_id}`}</Text>
            <Text style={s.badge}>{order.status}</Text></View>
          <Text selectable style={s.code}>{order.code}</Text>
          <Text style={s.muted}>{order.items.map(item => `${item.quantity} × ${item.name}`).join(' · ')}</Text>
          <Text style={s.label}>{rupees(order.total)}</Text>
        </View>)}
        {!orders.length && !ordersLoading && !error && <Text style={s.notice}>You haven’t placed an order yet.</Text>}
        <Button secondary label="Refresh orders" onPress={() => setOrderRevision(value => value + 1)} />
      </>}
    </> : cart ? <>
      <View style={s.row}><Text style={s.title}>{receipt ? 'Pickup requested' : 'Your basket'}</Text>
        <Button label="Browse" disabled={busy} secondary onPress={() => { setCart(false); setError(''); }} /></View>
      {receipt ? <View style={s.panel}><Text style={s.muted}>Show this code when you collect your order.</Text>
        <Text selectable style={s.code}>{receipt.code}</Text><Text style={s.label}>{rupees(receipt.total)} due at pickup</Text>
      </View> : <>
        {lines.map(product => <View style={s.panel} key={product.id}><View style={s.row}>
          <View style={s.fill}><Text style={s.subtitle}>{product.name}</Text><Text style={s.muted}>{rupees(product.price)} · {product.unit}</Text></View>
          {quantityControls(product)}</View></View>)}
        {lines.length ? <>
          <Text style={s.subtitle}>{rupees(total)} at pickup</Text>
          {session ? <>
            <Text style={s.muted}>Pickup name · {session.account.full_name}</Text>
            <Button label={busy ? 'Placing order…' : 'Place pickup order'} disabled={busy} onPress={() => void checkout()} />
          </> : <MobileSignIn role="customer" onSignedIn={setSession} />}
        </> : <Text style={s.notice}>Your basket is empty.</Text>}
      </>}
    </> : <>
      <View style={s.hero}><Text style={s.heroTitle}>Good food. Close to home.</Text><Text style={s.heroText}>Shop local and pay when you collect.</Text></View>
      <StorePicker shops={shops} shopId={shopId} onChange={id => {
        setShopId(id); setProducts([]); setBasket({}); setReceipt(undefined); setQuery(''); setCategory('All products'); requestId.current = '';
      }} />
      <Text style={s.title}>Shop the shelves</Text>
      <View style={s.wrapRow}>
        <Button label={itemCount ? `Basket · ${itemCount}` : receipt ? 'Pickup code' : 'Basket'}
          onPress={() => { if (itemCount) setReceipt(undefined); setError(''); setCart(true); }} />
        <Button label="My orders" secondary onPress={() => { setError(''); setShowOrders(true); }} />
      </View>
      <Field label="Search products" value={query} placeholder="Product, brand or category" onChangeText={value => { setQuery(value); setLimit(PAGE_SIZE); }} />
      <Options options={categories} value={category} onChange={value => { setCategory(value); setLimit(PAGE_SIZE); }} />
      {loading && <ActivityIndicator color="#224733" />}
      {!loading && !error && !filtered.length && <Text style={s.notice}>{products.length ? 'No products match.' : 'No products are available yet.'}</Text>}
      {filtered.slice(0, limit).map(product => <View style={s.panel} key={product.id}><View style={s.row}>
        <View style={s.fill}><Text style={s.subtitle}>{product.name}</Text><Text style={s.muted}>{product.brand} · {product.unit}</Text>
          <Text style={s.label}>{rupees(product.price)}</Text></View>{quantityControls(product)}</View></View>)}
      {filtered.length > limit && <Button secondary label="Show more products" onPress={() => setLimit(value => value + PAGE_SIZE)} />}
      <Button secondary label="Refresh catalog" onPress={() => setRefresh(value => value + 1)} />
    </>}
    {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  </ScrollView>;
}
