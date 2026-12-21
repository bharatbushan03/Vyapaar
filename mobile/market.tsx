import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, ScrollView, Text, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { api, ApiError, CatalogProduct, errorMessage, Order, orderStatus, paymentLabel, rupees, Session, Shop } from './api';
import { Button, Field, Options, StorePicker, styles as s } from './ui';
import { MobileSignIn } from './auth';

const PAGE_SIZE = 20;
const ORDER_PAGE = 20;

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
  const [orderPage, setOrderPage] = useState(0);
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [orderRevision, setOrderRevision] = useState(0);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [receipt, setReceipt] = useState<Order>();
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [paymentMode, setPaymentMode] = useState('Pay at pickup');
  const [phone, setPhone] = useState('');
  const requestId = useRef('');
  const busyRef = useRef(false);
  const returningFromPayment = useRef<string>();

  function updatePaymentOrder(order: Order) {
    setReceipt(current => current?.id === order.id ? order : current);
    setOrders(current => current.map(existing => existing.id === order.id ? order : existing));
  }

  useEffect(() => {
    if (!session) return;
    const subscription = AppState.addEventListener('change', state => {
      const id = returningFromPayment.current;
      if (state !== 'active' || !id) return;
      returningFromPayment.current = undefined;
      void api<Order>(`/payments/orders/${id}/refresh`, { method:'POST' }, session.access_token)
        .then(updatePaymentOrder)
        .catch(() => setError('Use Check payment status to verify your payment.'));
    });
    return () => subscription.remove();
  }, [session]);

  useEffect(() => {
    const controller = new AbortController();
    api<Shop[]>('/storefront/shops', { signal: controller.signal }).then(list => {
      if (controller.signal.aborted) return;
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
      .then(list => {
        if (!controller.signal.aborted) {
          setProducts(list);
          setCategory(current => list.some(product => product.category === current) ? current : 'All products');
        }
      })
      .catch(failure => { if (!controller.signal.aborted) setError(errorMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [shopId, refresh]);

  useEffect(() => {
    if (!showOrders || !session) return;
    const controller = new AbortController();
    setOrdersLoading(true); setError('');
    api<Order[]>(`/storefront/me/orders?offset=${orderPage * ORDER_PAGE}&limit=${ORDER_PAGE + 1}`,
      { signal: controller.signal }, session.access_token)
      .then(data => {
        if (!controller.signal.aborted) {
          setOrders(data.slice(0, ORDER_PAGE));
          setHasMoreOrders(data.length > ORDER_PAGE);
        }
      })
      .catch(failure => { if (!controller.signal.aborted) handlePaymentError(failure); })
      .finally(() => { if (!controller.signal.aborted) setOrdersLoading(false); });
    return () => controller.abort();
  }, [showOrders, session, orderRevision, orderPage]);

  const categories = ['All products', ...new Set(products.map(product => product.category))];
  const term = query.trim().toLowerCase();
  const filtered = products.filter(product => (category === 'All products' || category === product.category) &&
    `${product.name} ${product.brand} ${product.category}`.toLowerCase().includes(term));
  const lines = products.filter(product => basket[product.id] > 0);
  const itemCount = lines.reduce((count, product) => count + basket[product.id], 0);
  const total = lines.reduce((sum, product) => sum + product.price * basket[product.id], 0);
  const supportsOnline = shops.some(shop => shop.id === shopId && shop.online_payments);
  const payOnline = supportsOnline && paymentMode === 'Pay online';

  function adjust(productId: number, delta: number) {
    if (busyRef.current) return;
    if (delta > 0 && !basket[productId] && lines.length >= 25) {
      setError('A basket supports up to 25 different products.');
      return;
    }
    requestId.current = '';
    setError('');
    setBasket(items => ({ ...items, [productId]: Math.max(0, Math.min(99, (items[productId] ?? 0) + delta)) }));
  }

  async function checkout() {
    if (!shopId || !itemCount || busyRef.current || !session) return;
    if (payOnline && !/^[6-9][0-9]{9}$/.test(phone)) {
      setError('Enter your 10-digit Indian mobile number.');
      return;
    }
    busyRef.current = true;
    setBusy(true); setError('');
    try {
      requestId.current ||= randomUUID();
      const order = await api<Order>(`/storefront/shops/${shopId}/orders`, { method:'POST', body:JSON.stringify({
        request_id:requestId.current,
        items:lines.map(product => ({ product_id:product.id, quantity:basket[product.id] })),
        payment_mode:payOnline ? 'online' : 'pickup',
        ...(payOnline ? { payment_phone:phone } : {}),
      }) }, session.access_token);
      setReceipt(order); setBasket({}); requestId.current = '';
      setOrderPage(0); setOrderRevision(value => value + 1);
      if (payOnline && order.payment_status === 'pending') await openOnline(order, session);
    } catch (failure) { handlePaymentError(failure); }
    finally { busyRef.current = false; setBusy(false); }
  }

  function handlePaymentError(failure: unknown) {
    if (failure instanceof ApiError && failure.status === 401) {
      setSession(undefined); setOrders([]); setReceipt(undefined); setOrderPage(0);
      returningFromPayment.current = undefined;
    }
    setError(errorMessage(failure));
  }

  async function openOnline(order: Order, account: Session) {
    const result = await api<{ checkout_url: string | null; order: Order }>(
      `/payments/orders/${order.id}/checkout`, { method:'POST' }, account.access_token,
    );
    updatePaymentOrder(result.order);
    if (result.checkout_url) {
      if (!result.checkout_url.startsWith('https://')) throw new Error('Invalid checkout link.');
      returningFromPayment.current = order.id;
      await Linking.openURL(result.checkout_url);
    }
  }

  async function paymentAction(order: Order, action: 'checkout' | 'refresh' | 'cancel') {
    if (!session || busyRef.current) return;
    busyRef.current = true;
    setBusy(true); setError('');
    try {
      if (action === 'checkout') await openOnline(order, session);
      else updatePaymentOrder(await api<Order>(`/payments/orders/${order.id}/${action}`, { method:'POST' }, session.access_token));
    } catch (failure) { handlePaymentError(failure); }
    finally { busyRef.current = false; setBusy(false); }
  }

  function paymentControls(order: Order) {
    if (order.payment_mode !== 'online' || order.payment_status !== 'pending') return null;
    return <View style={s.wrapRow}>
      <Button label="Continue to payment" disabled={busy} onPress={() => void paymentAction(order, 'checkout')} />
      <Button label="Check payment status" secondary disabled={busy} onPress={() => void paymentAction(order, 'refresh')} />
      <Button label="Cancel online order" secondary disabled={busy} onPress={() => void paymentAction(order, 'cancel')} />
    </View>;
  }

  function quantityControls(product: CatalogProduct) {
    const quantity = basket[product.id] || 0;
    return quantity ? <View style={s.wrapRow}>
      <Button label="−" secondary disabled={busy} onPress={() => adjust(product.id, -1)} />
      <Text style={s.label}>{quantity}</Text>
      <Button label="+" secondary disabled={busy || quantity >= 99 || !product.available} onPress={() => adjust(product.id, 1)} />
    </View> : <Button label={product.available ? '+ Add' : 'Sold out'} secondary disabled={!product.available || busy} onPress={() => adjust(product.id, 1)} />;
  }

  return <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    {showOrders ? <>
      <View style={s.row}><Text style={s.title}>My orders</Text>
        <Button label="Browse" secondary onPress={() => { setShowOrders(false); setError(''); }} /></View>
      {!session ? <MobileSignIn role="customer" onSignedIn={setSession} /> : <>
        <View style={s.row}><Text style={s.muted}>{session.account.full_name}</Text>
          <Button secondary label="Sign out" disabled={busy} onPress={() => {
            void api('/auth/logout', { method:'POST' }, session.access_token).catch(() => undefined);
            setSession(undefined); setOrders([]); setReceipt(undefined); setOrderPage(0); setError(''); requestId.current = '';
            returningFromPayment.current = undefined;
          }} /></View>
        {ordersLoading && <ActivityIndicator color="#224733" />}
        {orders.map(order => <View style={s.panel} key={order.id}>
          <View style={s.row}><Text style={s.label}>{shops.find(shop => shop.id === order.shop_id)?.name || `Shop ${order.shop_id}`}</Text>
            <Text style={s.badge}>{orderStatus(order)}</Text></View>
          {order.status !== 'awaiting_payment' && order.status !== 'cancelled' && <Text selectable style={s.code}>{order.code}</Text>}
          <Text style={s.muted}>{order.items.map(item => `${item.quantity} × ${item.name}`).join(' · ')}</Text>
          <Text style={s.label}>{rupees(order.total)} · {paymentLabel(order)}</Text>
          {paymentControls(order)}
        </View>)}
        {!orders.length && !ordersLoading && !error && <Text style={s.notice}>You haven’t placed an order yet.</Text>}
        <View style={s.wrapRow}>
          {orderPage > 0 && <Button secondary disabled={ordersLoading || busy} label="Previous page" onPress={() => setOrderPage(value => value - 1)} />}
          {hasMoreOrders && <Button secondary disabled={ordersLoading || busy} label="Next page" onPress={() => setOrderPage(value => value + 1)} />}
          <Button secondary disabled={ordersLoading || busy} label="Refresh orders" onPress={() => setOrderRevision(value => value + 1)} />
        </View>
      </>}
    </> : cart ? <>
      <View style={s.row}><Text style={s.title}>{receipt ? 'Order details' : 'Your basket'}</Text>
        <Button label="Browse" disabled={busy} secondary onPress={() => { setCart(false); setError(''); }} /></View>
      {receipt ? <View style={s.panel}>
        {receipt.status !== 'awaiting_payment' && receipt.status !== 'cancelled' && <>
          <Text style={s.muted}>Show this code when you collect your order.</Text>
          <Text selectable style={s.code}>{receipt.code}</Text>
        </>}
        <Text style={s.label}>{rupees(receipt.total)} · {paymentLabel(receipt)}</Text>
        {paymentControls(receipt)}
      </View> : <>
        {lines.map(product => <View style={s.panel} key={product.id}><View style={s.row}>
          <View style={s.fill}><Text style={s.subtitle}>{product.name}</Text><Text style={s.muted}>{rupees(product.price)} · {product.unit}</Text></View>
          {quantityControls(product)}</View></View>)}
        {lines.length ? <>
          <Text style={s.subtitle}>{rupees(total)}</Text>
          {session ? <>
            <Text style={s.muted}>Pickup name · {session.account.full_name}</Text>
            {supportsOnline && <Options options={['Pay at pickup','Pay online']} value={paymentMode} onChange={mode => {
              if (!busyRef.current) { setPaymentMode(mode); requestId.current = ''; setError(''); }
            }} />}
            {payOnline && <Field label="Mobile number for payment" keyboardType="phone-pad" editable={!busy}
              value={phone} maxLength={10} onChangeText={number => setPhone(number.replace(/\D/g, ''))} />}
            <Button label={busy ? 'Working…' : payOnline ? 'Reserve and pay online' : 'Place pickup order'}
              disabled={busy} onPress={() => void checkout()} />
          </> : <MobileSignIn role="customer" onSignedIn={setSession} />}
        </> : <Text style={s.notice}>Your basket is empty.</Text>}
      </>}
    </> : <>
      <View style={s.hero}><Text style={s.heroTitle}>Good food. Close to home.</Text><Text style={s.heroText}>Order from local shops for pickup.</Text></View>
      <StorePicker shops={shops} shopId={shopId} onChange={id => {
        setShopId(id); setProducts([]); setBasket({}); setReceipt(undefined); setQuery(''); setCategory('All products');
        setLimit(PAGE_SIZE); setPaymentMode('Pay at pickup'); requestId.current = '';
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
