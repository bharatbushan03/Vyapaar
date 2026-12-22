import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, BackHandler, Image, ImageBackground, Linking, Pressable, useWindowDimensions,
  RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { v4 as randomUUID } from 'uuid';
import { api, ApiError, CatalogProduct, errorMessage, Order, orderStatus, paymentLabel, rupees, Session, Shop } from './api';
import { Brand, Button, Icon, IconButton, Options, Field, styles as s, green, ink, orange } from './ui';
import { MobileSignIn } from './auth';
import { Basket, ListBuilder, Quantity, Shelves } from './Products';
import { productPicture, shopOrder } from './catalog';
import { ShopMap } from './ShopMap';
import { CFPaymentGatewayService } from 'react-native-cashfree-pg-sdk';
import { CFEnvironment, CFSession, CFUPIIntentCheckoutPayment } from 'cashfree-pg-api-contract';

const nav = [
  ['Shop', 'home'], ['Map', 'map'], ['Saved', 'heart'], ['Basket', 'basket'], ['Orders', 'receipt'],
] as const;
type Tab = typeof nav[number][0];
type Page = Tab | 'Login' | 'Account' | 'Receipt' | 'List';
const ORDER_PAGE = 20;

export default function CustomerMarket({ active, onSeller }: { active: boolean; onSeller: () => void }) {
  const [page, setPage] = useState<Page>('Shop');
  const [returnTo, setReturnTo] = useState<Tab>('Shop');
  const [shops, setShops] = useState<Shop[]>([]);
  const [availability, setAvailability] = useState<Record<number, number>>({});
  const [shopId, setShopId] = useState<number>();
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [saved, setSaved] = useState<number[]>([]);
  const [basket, setBasket] = useState<Basket>({});
  const [session, setSession] = useState<Session>();
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderPage, setOrderPage] = useState(0);
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [orderRevision, setOrderRevision] = useState(0);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [receipt, setReceipt] = useState<Order>();
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [error, setError] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const [paymentMode, setPaymentMode] = useState('Pay on collection');
  const [phone, setPhone] = useState('');
  const [profile, setProfile] = useState({full_name:'', phone:'', address:'', city:'', complete:false});
  const [profileLoading, setProfileLoading] = useState(false);
  const requestId = useRef('');
  const busyRef = useRef(false);
  const returningFromPayment = useRef<string | undefined>(undefined);
  const { width, fontScale } = useWindowDimensions();
  const selected = shops.find(shop => shop.id === shopId);
  const lines = products.filter(product => basket[product.id] > 0);
  const itemCount = lines.length;
  const total = lines.reduce((sum, product) => sum + Math.round(product.price * basket[product.id] * 100) / 100, 0);
  const payOnline = !!selected?.online_payments && paymentMode === 'Pay online';
  const missingItems = Object.keys(basket).filter(id => basket[Number(id)] > 0).length > lines.length;
  const canOrder = !loading && !catalogError && !missingItems && lines.every(product => product.available);

  useEffect(() => {
    if (!session) return;
    setProfileLoading(true);
    api<typeof profile>('/auth/profile', {}, session.access_token)
      .then(data => { setProfile(data); if (!data.complete) setPage('Account'); })
      .catch(failure => setError(errorMessage(failure)))
      .finally(() => setProfileLoading(false));
  }, [session]);

  useEffect(() => {
    if (!session) return;
    const verify = (providerId: string) => {
      if (!providerId.startsWith('vn_')) return;
      const id = providerId.slice(3);
      setCheckingPayment(true);
      void api<Order>(`/payments/orders/${id}/refresh`, {method:'POST'}, session.access_token)
        .then(updatePaymentOrder)
        .catch(() => setError('Could not check payment. Open Orders to check the existing payment.'))
        .finally(() => setCheckingPayment(false));
    };
    CFPaymentGatewayService.setCallback({onVerify:verify, onError:(_error, id) => verify(id)});
    return () => CFPaymentGatewayService.removeCallback();
  }, [session]);

  async function saveProfile() {
    if (!session || busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await api<typeof profile>('/auth/profile', {method:'PUT', body:JSON.stringify(profile)}, session.access_token);
      setProfile(data);
      setSession(current => current ? {...current, account:{...current.account, full_name:data.full_name}} : current);
      go(returnTo);
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }

  function go(target: Page) {
    if (busyRef.current) return;
    setError('');
    setPage(target);
  }

  function login(back: Tab) {
    setReturnTo(back);
    go('Login');
  }

  function endSession(explicit: boolean) {
    if (session && explicit) {
      void api('/auth/logout', { method:'POST' }, session.access_token).catch(() => undefined);
      setBasket({});
      setSaved([]);
      setPage('Shop');
    }
    setSession(undefined);
    setCheckingPayment(false);
    setOrders([]);
    setReceipt(undefined);
    setOrderPage(0);
    setHasMoreOrders(false);
    setPhone('');
    setPaymentMode('Pay on collection');
    returningFromPayment.current = undefined;
    requestId.current = '';
  }

  useEffect(() => {
    if (!active || page === 'Shop') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      go(page === 'Login' && returnTo !== 'Orders' ? returnTo : 'Shop');
      return true;
    });
    return () => back.remove();
  }, [page, active, returnTo]);

  function changeShop(id: number) {
    if (id === shopId) { go('Shop'); return; }
    function switchToShop() {
      setShopId(id);
      setRefresh(value => value + 1);
      setProducts([]);
      setBasket({});
      setPaymentMode('Pay on collection');
      setPhone('');
      setLoading(true);
      requestId.current = '';
      go('Shop');
    }
    if (!itemCount) { switchToShop(); return; }
    Alert.alert('Switch pickup shop?', 'Changing shops will clear your current basket.', [
      {text:'Keep basket', style:'cancel'}, {text:'Switch shop', onPress:switchToShop},
    ]);
  }

  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    setLoading(true);
    setCatalogError('');
    async function load() {
      const list = await api<Shop[]>('/storefront/shops', {signal});
      if (signal.aborted) return;
      setShops(list);
      if (shopId && !list.some(shop => shop.id === shopId)) {
        setBasket({});
        setProducts([]);
        setShopId(undefined);
        setRefresh(value => value + 1);
        requestId.current = '';
        setPaymentMode('Pay on collection');
        setError('That shop is no longer available. Choose a new pickup shop.');
        return;
      }
      if (!list.length) { setProducts([]); return; }
      // On first visit, skip empty storefronts. Respect explicit map selections, even when empty.
      const candidates = shopId ? list.filter(shop => shop.id === shopId) : list;
      for (const candidate of candidates) {
        const data = await api<CatalogProduct[]>(`/storefront/shops/${candidate.id}/products`, {signal});
        if (signal.aborted) return;
        const count = data.filter(product => product.available).length;
        setAvailability(current => ({...current, [candidate.id]:count}));
        if (count > 0 || candidate === candidates[candidates.length - 1]) {
          setProducts(data.sort(shopOrder));
          setShopId(candidate.id);
          return;
        }
      }
    }
    load().catch(failure => { if (!signal.aborted) setCatalogError(errorMessage(failure)); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);

  function updatePaymentOrder(order: Order) {
    setReceipt(current => current?.id === order.id ? order : current);
    setOrders(current => current.map(existing => existing.id === order.id ? order : existing));
  }

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    const subscription = AppState.addEventListener('change', state => {
      const id = returningFromPayment.current;
      if (state !== 'active' || !id) return;
      returningFromPayment.current = undefined;
      setCheckingPayment(true);
      void api<Order>(`/payments/orders/${id}/refresh`, { method:'POST', signal:controller.signal }, session.access_token)
        .then(order => { if (!controller.signal.aborted) updatePaymentOrder(order); })
        .catch(() => { if (!controller.signal.aborted) setError('Payment status could not be checked. Open Orders and check the existing payment before trying again.'); })
        .finally(() => { if (!controller.signal.aborted) setCheckingPayment(false); });
    });
    return () => { controller.abort(); subscription.remove(); };
  }, [session]);

  useEffect(() => {
    if (page !== 'Orders' || !session || busy || !active) return;
    const controller = new AbortController();
    setOrdersLoading(true);
    api<Order[]>(`/storefront/me/orders?offset=${orderPage * ORDER_PAGE}&limit=${ORDER_PAGE + 1}`,
      { signal: controller.signal }, session.access_token)
      .then(data => {
        if (controller.signal.aborted) return;
        setOrders(data.slice(0, ORDER_PAGE));
        setHasMoreOrders(data.length > ORDER_PAGE);
        setError('');
      })
      .catch(failure => { if (!controller.signal.aborted) handlePaymentError(failure); })
      .finally(() => { if (!controller.signal.aborted) setOrdersLoading(false); });
    return () => controller.abort();
  }, [page, session, orderRevision, orderPage, busy, active]);

  useEffect(() => {
    if (page !== 'Orders' || !active || !session || !orders.some(order =>
      ['placed', 'ready', 'awaiting_payment'].includes(order.status))) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') setOrderRevision(value => value + 1);
    }, 30000);
    return () => clearInterval(timer);
  }, [orders, page, active, session]);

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

  function addList(items: CatalogProduct[], quantities: Basket = {}) {
    const next = {...basket};
    for (const item of items) {
      next[item.id] = (next[item.id] ?? 0) + (quantities[item.id] ?? 1);
      if (next[item.id] > 99) { setError('The limit is 99 per product. Check ' + item.name + '.'); return; }
    }
    if (Object.values(next).filter(Boolean).length > 25) {
      setError('Select fewer items. A basket supports 25 different products.'); return;
    }
    requestId.current = '';
    setBasket(next);
    go('Basket');
  }

  async function checkout() {
    if (!shopId || !canOrder || !itemCount || busyRef.current || !session) return;
    if (payOnline && !/^[6-9][0-9]{9}$/.test(phone)) {
      setError('Enter your 10-digit Indian mobile number.');
      return;
    }
    busyRef.current = true;
    setBusy(true); setError('');
    try {
      if (payOnline) await requireUpiApps();
      requestId.current ||= randomUUID();
      const order = await api<Order>(`/storefront/shops/${shopId}/orders`, { method:'POST', body:JSON.stringify({
        request_id:requestId.current,
        items:lines.map(product => ({ product_id:product.id, quantity:basket[product.id] })),
        payment_mode:payOnline ? 'online' : 'pickup',
        ...(payOnline ? { payment_phone:phone } : {}),
      }) }, session.access_token);
      setReceipt(order);
      setBasket({});
      setPage('Receipt');
      setRefresh(value => value + 1);
      requestId.current = '';
      setOrderPage(0); setOrderRevision(value => value + 1);
      if (payOnline && order.payment_status === 'pending') await openOnline(order, session);
    } catch (failure) { handlePaymentError(failure); }
    finally { busyRef.current = false; setBusy(false); }
  }

  async function requireUpiApps() {
    let apps: unknown;
    try { apps = await CFPaymentGatewayService.getInstalledUpiApps(); }
    catch { throw new Error('No supported UPI app was found. Install a UPI app or choose pay on collection.'); }
    let installed: unknown;
    try { installed = typeof apps === 'string' ? JSON.parse(apps) : apps; }
    catch { throw new Error('Could not check installed UPI apps. Please try again.'); }
    if (!Array.isArray(installed) || !installed.length)
      throw new Error('No supported UPI app was found. Install a UPI app or choose pay on collection.');
  }

  function handlePaymentError(failure: unknown) {
    if (failure instanceof ApiError && failure.status === 401) {
      setReturnTo(page === 'Basket' ? 'Basket' : 'Orders');
      endSession(false);
      setPage('Login');
    }
    setError(errorMessage(failure));
  }

  async function openOnline(order: Order, account: Session) {
    try {
      const result = await api<{session:string | null; provider_order_id:string; environment:string; order:Order}>(
        `/payments/orders/${order.id}/native-session`, {method:'POST'}, account.access_token);
      updatePaymentOrder(result.order);
      if (result.session) {
        await requireUpiApps();
        const environment = result.environment === 'production' ? CFEnvironment.PRODUCTION : CFEnvironment.SANDBOX;
        returningFromPayment.current = order.id;
        CFPaymentGatewayService.doUPIPayment(new CFUPIIntentCheckoutPayment(
          new CFSession(result.session, result.provider_order_id, environment), null));
      }
      return;
    } catch (failure) {
      if (!(failure instanceof ApiError && failure.status === 409 && failure.message.includes('payment link'))) throw failure;
    }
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
      <Button label="Cancel online order" secondary disabled={busy} onPress={() => Alert.alert(
        'Cancel this order?', 'Stock is released after Cashfree confirms cancellation and any pending payment is resolved.', [
          { text:'Keep order', style:'cancel' },
          { text:'Cancel order', style:'destructive', onPress:() => void paymentAction(order, 'cancel') },
        ],
      )} />
    </View>;
  }


  function orderCard(order: Order) {
    const stage = ['placed', 'ready', 'completed'].indexOf(order.status);
    const reorder = order.status === 'completed' && order.shop_id === shopId && !loading && !catalogError;
    const quantities = Object.fromEntries(order.items.map(item => [item.product_id, item.quantity]));
    const available = products.filter(item => item.available && quantities[item.id] > 0);
    return <View style={s.panel} key={order.id}>
      <View style={s.row}>
        <Text style={[s.subtitle, s.fill]}>{shops.find(shop => shop.id === order.shop_id)?.name || `Shop ${order.shop_id}`}</Text>
        <Text style={s.badge}>{orderStatus(order)}</Text>
      </View>
      {stage >= 0 && <View style={s.row}>{['Placed', 'Ready', 'Collected'].map((label, index) =>
        <View key={label} style={[s.fill, {gap:5}]}>
          <View style={[m.progress, index <= stage && s.active]} />
          <Text style={index === stage ? s.label : s.muted}>{label}</Text>
        </View>)}</View>}
      {stage >= 0 && stage < 2 && <View>
        <Text style={s.muted}>Pickup code</Text>
        <Text selectable style={s.code}>{order.code}</Text>
      </View>}
      <Text style={s.muted}>{order.items.map(item => `${item.quantity} × ${item.name}`).join(' · ')}</Text>
      <Text style={s.label}>{rupees(order.total)} · {paymentLabel(order)}</Text>
      {paymentControls(order)}
      {reorder && available.length > 0 && <>
        {available.length < order.items.length && <Text style={s.muted}>Only available items will be added.</Text>}
        <Button label="Buy again at current prices" icon="repeat" secondary disabled={busy}
          onPress={() => addList(available, quantities)} />
      </>}
    </View>;
  }

  function ordersView() {
    return <>
      <View style={s.row}>
        <Text style={s.title}>My orders</Text>
        <IconButton name="refresh" label="Refresh orders" disabled={ordersLoading || busy}
          onPress={() => setOrderRevision(value => value + 1)} />
      </View>
      {ordersLoading && <ActivityIndicator color={green} />}
      {orders.map(orderCard)}
      {!orders.length && !ordersLoading && !error && <Text style={s.notice}>You haven’t placed an order yet.</Text>}
      <View style={s.wrapRow}>
        {orderPage > 0 && <Button secondary disabled={ordersLoading || busy} label="Previous page"
          onPress={() => { setOrders([]); setOrderPage(value => value - 1); }} />}
        {hasMoreOrders && <Button secondary disabled={ordersLoading || busy} label="Next page"
          onPress={() => { setOrders([]); setOrderPage(value => value + 1); }} />}
      </View>
    </>;
  }

  function basketView() {
    return <>
      <Text style={s.title}>Your basket</Text>
      {selected && <View style={s.inline}><Icon name="pin" size={17} />
        <Text style={[s.label, s.fill]}>{selected.name} · {selected.city}</Text></View>}
      {missingItems && <View style={s.panel}>
        <Text style={s.muted}>Some items are no longer listed. Remove them before ordering.</Text>
        <Button secondary label="Remove missing items" onPress={() => {
          requestId.current = '';
          setBasket(Object.fromEntries(lines.map(item => [item.id, basket[item.id]])));
        }}/>
      </View>}
      {lines.map(product => <View style={[s.panel, s.row]} key={product.id}>
        <Image source={productPicture(product)} style={m.thumbnail} />
        <View style={s.fill}>
          <Text style={s.label}>{product.name}</Text>
          <Text style={s.muted}>{product.unit} · {rupees(product.price)}</Text>
          {!product.available && <Text style={s.error}>Sold out</Text>}
        </View>
        <Quantity product={product} quantity={basket[product.id]} disabled={busy} adjust={adjust} />
      </View>)}
      {!lines.length ? <>
        <Text style={s.notice}>Your basket is empty.</Text>
        <Button label="Browse products" onPress={() => go('Shop')} />
      </> : <>
        <View style={s.panel}>
          <View style={s.row}>
            <Text style={s.subtitle}>Total · {itemCount} {itemCount === 1 ? 'item' : 'items'}</Text>
            <Text style={s.subtitle}>{rupees(total)}</Text>
          </View>
          {session && <Text style={s.muted}>Pickup name · {session.account.full_name}</Text>}
          {selected?.online_payments ? <Options options={['Pay on collection','Pay online']} value={paymentMode} onChange={mode => {
            if (!busyRef.current && mode !== paymentMode) { setPaymentMode(mode); requestId.current = ''; setError(''); }
          }} /> : <Text style={s.muted}>Pay on collection</Text>}
          {payOnline && session && <Field label="Mobile number for payment" keyboardType="phone-pad" editable={!busy}
            value={phone} maxLength={10} onChangeText={number => setPhone(number.replace(/\D/g, ''))} />}
          {session ? <Button label={busy ? 'Working…' : payOnline ? 'Reserve and pay online' : 'Place pickup order'}
            disabled={busy || !canOrder} onPress={() => void checkout()} /> :
            <Button label="Log in to order" icon="login" onPress={() => login('Basket')} />}
        </View>
        <Button label="Keep shopping" secondary disabled={busy} onPress={() => go('Shop')} />
      </>}
    </>;
  }

  function browse(savedOnly: boolean) {
    return <>
      {savedOnly ? <Text style={s.title}>Saved at this shop</Text> : <ImageBackground source={require('./assets/market.png')}
        imageStyle={{borderRadius:22}} style={m.hero}>
        <View style={m.shade}>
          <View style={s.inline}>
            <Icon name="pin" color={orange} size={15} />
            <Text style={m.city}>{selected ? 'PICKUP IN ' + selected.city.toUpperCase() : 'LOCAL PICKUP'}</Text>
          </View>
          <Text style={m.shopName} numberOfLines={3}>{selected?.name || 'Choose your market'}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose shop on map" onPress={() => go('Map')}
            style={({pressed}) => [m.mapButton, pressed && s.pressed]}>
            <Text style={s.label}>Change shop</Text><Icon name="arrow" size={16} color={ink}/>
          </Pressable>
        </View>
      </ImageBackground>}
      {loading && <ActivityIndicator color={green} />}
      {!products.length && !loading && !catalogError && <View style={s.panel}>
        <Text style={s.subtitle}>{selected ? 'No products listed yet' : 'No pickup shops available'}</Text>
        <Text style={s.muted}>{selected ? 'Try another shop to see what’s in stock.' : 'Pull down to check again.'}</Text>
        {selected && <Button label="Find another shop" icon="map" onPress={() => go('Map')} />}
      </View>}
      {!!products.length && <Shelves key={shopId} products={products} showSaved={savedOnly} basket={basket}
        saved={saved} onSave={id => setSaved(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id])}
        adjust={adjust} disabled={busy} openList={() => go('List')} />}
    </>;
  }

  function screen() {
    switch (page) {
      case 'Login': return <>
        <MobileSignIn role="customer" onSignedIn={account => {
          setSession(account);
          setOrderPage(0);
          go(returnTo);
        }}/>
        <Button secondary label="Continue browsing" onPress={() => go('Shop')} />
      </>;
      case 'Account': return <>
        <Text style={s.title}>My profile</Text>
        <View style={s.panel}>
          <Text style={s.muted}>{profile.complete ? 'Update your contact details.' : 'Complete your profile to make pickup easier.'}</Text>
          <Field label="Full name" value={profile.full_name} onChangeText={full_name => setProfile(p => ({...p, full_name}))} maxLength={100} />
          <Field label="Contact number" keyboardType="phone-pad" value={profile.phone} onChangeText={phone => setProfile(p => ({...p, phone}))} maxLength={30} />
          <Field label="Address" value={profile.address} onChangeText={address => setProfile(p => ({...p, address}))} maxLength={300} />
          <Field label="City" value={profile.city} onChangeText={city => setProfile(p => ({...p, city}))} maxLength={100} />
          <Button label={profileLoading || busy ? 'Please wait…' : 'Save profile'} disabled={profileLoading || busy} onPress={() => void saveProfile()} />
          <Button label="My orders" icon="receipt" onPress={() => go('Orders')} />
          <Button secondary label="Sign out" onPress={() => endSession(true)} />
        </View>
      </>;
      case 'List': return <ListBuilder products={products} onAdd={addList} />;
      case 'Orders': return ordersView();
      case 'Receipt': return <>
        <Text style={s.title}>Order details</Text>
        {receipt && orderCard(receipt)}
        <Button label="Track my orders" onPress={() => go('Orders')} />
      </>;
      case 'Basket': return basketView();
      case 'Shop': case 'Saved': return browse(page === 'Saved');
    }
  }

  const browsing = page === 'Shop' || page === 'Saved';
  const showCatalogError = browsing || page === 'Basket' || page === 'Map';
  return <View style={s.fill}>
    <View style={s.header}>
      <Brand />
      <View style={s.fill} />
      <Pressable disabled={busy} accessibilityLabel="Shopkeeper" accessibilityRole="button" onPress={onSeller} style={m.seller}>
        <Icon name="store" size={18}/>{width / fontScale >= 354 && <Text style={m.sellerText}>Shopkeeper</Text>}
      </Pressable>
      {page === 'Login' || page === 'Account'
        ? <IconButton name="close" label="Close" onPress={() => go(page === 'Login' && returnTo !== 'Orders' ? returnTo : 'Shop')} />
        : <Pressable accessibilityRole="button" disabled={busy} style={m.login}
          onPress={() => session ? go('Account') : login(page === 'Basket' || page === 'Saved' || page === 'Map' ? page : 'Shop')}>
          <Icon name="user" size={16} color="#fff" /><Text style={m.loginText}>{session ? 'Account' : 'Log in'}</Text>
        </Pressable>}
    </View>
    {showCatalogError && !!catalogError && <View style={[s.row, m.warning]}>
      <Text style={[s.fill, s.error]}>{catalogError}</Text>
      <Button label="Retry" onPress={() => setRefresh(value => value + 1)} />
    </View>}
      {checkingPayment && <Text accessibilityLiveRegion="polite" style={s.notice}>Checking payment status with Cashfree…</Text>}
      {!!error && <Text accessibilityRole="alert" style={[s.error, m.warning]}>{error}</Text>}
    {page === 'Map' ? <ShopMap shops={shops} shopId={shopId} availability={availability} onChoose={changeShop} /> :
      <ScrollView key={page} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"
        refreshControl={browsing || page === 'Basket' ? <RefreshControl refreshing={loading && products.length > 0}
          enabled={!busy} onRefresh={() => setRefresh(value => value + 1)} colors={[green]} /> : undefined}>
        {screen()}
      </ScrollView>}
    {browsing && !!itemCount && <Pressable style={m.cartBar} accessibilityRole="button" onPress={() => go('Basket')}>
      <Icon name="basket" color="#fff" />
      <Text style={[s.fill, m.cartLabel]}>View basket · {itemCount}</Text>
      <Text style={m.cartLabel}>{rupees(total)}</Text><Icon name="arrow" color="#fff" size={17} />
    </Pressable>}
    {page !== 'Login' && <View style={m.nav}>
      {nav.map(([tab, icon]) => {
        const current = tab === page;
        return <Pressable key={tab} accessibilityRole="tab" accessibilityLabel={tab} disabled={busy}
          accessibilityState={{selected:current}} style={m.tab}
          onPress={() => tab === 'Orders' && !session ? login('Orders') : go(tab)}>
          <View style={[m.tabIcon, current && {backgroundColor:'#DAEFE2'}]}>
            <Icon name={icon} size={21} color={current ? green : '#66796E'}/>
            {tab === 'Basket' && itemCount > 0 && <Text style={m.counter}>{itemCount}</Text>}
          </View>
          <Text style={[m.tabLabel, current && {color:green}]}>{tab}</Text>
        </Pressable>;
      })}
    </View>}
  </View>;
}

const m = StyleSheet.create({
  login: { backgroundColor:green, borderRadius:22, paddingHorizontal:14, minHeight:42, flexDirection:'row',
    alignItems:'center', justifyContent:'center', gap:6 },
  loginText: { color:'white', fontSize:14, fontWeight:'700' },
  seller: { flexDirection:'row', justifyContent:'center', gap:5, alignItems:'center', minWidth:40, minHeight:42, paddingHorizontal:4 },
  sellerText: { color:green, fontSize:13, fontWeight:'700' },
  hero: { borderRadius:22, overflow:'hidden' },
  shade: { backgroundColor:'rgba(9,36,24,0.43)', padding:19, gap:10, minHeight:172, justifyContent:'center' },
  city: { color:'white', fontSize:11, fontWeight:'800', letterSpacing:1.4 },
  shopName: { color:'white', fontSize:28, lineHeight:31, letterSpacing:-.8, fontWeight:'900', maxWidth:'72%',
    textShadowColor:'#192D1A99', textShadowOffset:{width:0, height:1}, textShadowRadius:5 },
  mapButton: { flexDirection:'row', alignItems:'center', alignSelf:'flex-start', borderRadius:20, gap:9,
    backgroundColor:'#FFE2A1', minHeight:39, paddingHorizontal:15, marginTop:2 },
  cartBar: { marginHorizontal:15, marginVertical:7, backgroundColor:green, paddingHorizontal:18,
    minHeight:54, flexDirection:'row', alignItems:'center', gap:10, borderRadius:17 },
  cartLabel: { color:'#fff', fontSize:16, fontWeight:'700' },
  nav: { flexDirection:'row', borderTopWidth:1, borderColor:'#E3EAE3', backgroundColor:'white', paddingHorizontal:7, paddingVertical:8 },
  tab: { flex:1, alignItems:'center', justifyContent:'center', gap:3 },
  tabIcon: { width:48, height:32, alignItems:'center', justifyContent:'center', borderRadius:20 },
  tabLabel: { fontSize:12, fontWeight:'700', color:'#62756B' },
  counter: { position:'absolute', paddingHorizontal:5, right:-3, top:-2, color:ink,
    backgroundColor:orange, fontWeight:'900', fontSize:11, borderRadius:10, minWidth:18, textAlign:'center' },
  warning: { marginHorizontal:16, marginVertical:4 },
  thumbnail: { width:46, height:46 },
  progress: { height:5, backgroundColor:'#DEE6E0', borderRadius:4 },
});
