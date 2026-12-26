import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, Animated, AppState, BackHandler, Image, Keyboard, Linking, Pressable,
  RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { v4 as randomUUID } from 'uuid';
import { api, ApiError, CatalogProduct, errorMessage, Order, orderStatus, paymentLabel, rupees, Session, Shop } from './api';
import { Brand, Button, Icon, IconButton, Field, styles as s, green, ink, orange } from './ui';
import { MobileSignIn } from './auth';
import { Account, ProfileEditor, type Profile } from './Account';
import { CatalogSkeleton, MapSkeleton, RowsSkeleton } from './Skeleton';
import { useBottomBar } from './motion';
import { Basket, ListBuilder, Quantity, Shelves } from './Products';
import { productPicture, shopOrder } from './catalog';
import { ShopMap } from './ShopMap';
import { shopLocation } from './shopLocations';
import { assistant, clearStoredSession, enableNotifications, loadStoredSession, saveStoredSession, speak, usePickupAlerts } from './Assistant';
import { Language, phrases } from './voiceLanguage';
import { VoiceShop, type BasketChange } from './VoiceShop';
import {RequestBasket, WhatsAppInbox} from './WhatsApp';
import {when} from './whatsappData';
import { CFPaymentGatewayService } from 'react-native-cashfree-pg-sdk';
import { CFEnvironment, CFSession, CFUPIIntentCheckoutPayment } from 'cashfree-pg-api-contract';

const nav = [
  ['Shop', 'home'], ['Map', 'map'], ['Basket', 'basket'], ['History', 'receipt'], ['Account', 'user'],
] as const;
type Tab = typeof nav[number][0];
type Page = Tab | 'Saved' | 'Login' | 'Receipt' | 'List' | 'Voice' | 'Profile' | 'Requests';
type Popup = 'profile' | 'notifications';
const ORDER_PAGE = 20;
const NAV_HEIGHT = 64;
const CART_HEIGHT = 68;

export default function CustomerMarket({ active, onSeller }: { active: boolean; onSeller: () => void }) {
  const [page, setPage] = useState<Page>('Shop');
  const {width, fontScale} = useWindowDimensions();
  const voiceOrigin = useRef<Page>('Shop');
  const [returnTo, setReturnTo] = useState<Tab | 'Saved' | 'Voice'>('Shop');
  const [shops, setShops] = useState<Shop[]>([]);
  const [availability, setAvailability] = useState<Record<number, number>>({});
  const [shopId, setShopId] = useState<number>();
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [saved, setSaved] = useState<number[]>([]);
  const [basket, setBasket] = useState<Basket>({});
  const [language, setLanguage] = useState<Language>();
  const copy = phrases[language ?? 'en-IN'];
  const [session, setSession] = useState<Session>();
  const [sessionReady, setSessionReady] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderPage, setOrderPage] = useState(0);
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [orderRevision, setOrderRevision] = useState(0);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [receipt, setReceipt] = useState<Order>();
  const [loading, setLoading] = useState(true);
  const [slowCatalog, setSlowCatalog] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [error, setError] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const [paymentMode, setPaymentMode] = useState('');
  const [phone, setPhone] = useState('');
  const [profile, setProfile] = useState<Profile>();
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileRevision, setProfileRevision] = useState(0);
  const [afterEdit, setAfterEdit] = useState<Tab | 'Saved'>('Account');
  const restoreRequest = useRef<AbortController | null>(null);
  const profileSave = useRef<AbortController | null>(null);
  const requestId = useRef('');
  const busyRef = useRef(false);
  const returningFromPayment = useRef<string | undefined>(undefined);
  const [popup, setPopup] = useState<Popup>();
  const selected = shops.find(shop => shop.id === shopId);
  const lines = products.filter(product => basket[product.id] > 0);
  const itemCount = lines.length;
  const total = lines.reduce((sum, product) => sum + Math.round(product.price * basket[product.id] * 100) / 100, 0);
  const payOnline = !!selected?.online_payments && paymentMode === 'Pay online';
  const missingItems = Object.keys(basket).filter(id => basket[Number(id)] > 0).length > lines.length;
  const canOrder = !loading && !catalogError && !missingItems && lines.every(product => product.available)
    && (payOnline || paymentMode === 'Pay on collection');
  const pickupAlerts = usePickupAlerts('customer', session?.access_token,
    () => setOrderRevision(value => value + 1),
    () => { endSession(false); login('History'); }, false, receipt?.id);

  useEffect(() => {
    if (page !== 'Voice' && !Object.values(basket).some(amount => amount > 0)) setLanguage(undefined);
  }, [basket, page]);

  useEffect(() => {
    const controller = new AbortController();
    restoreRequest.current = controller;
    const {signal} = controller;
    async function restore() {
      try {
        const saved = await loadStoredSession('customer');
        if (signal.aborted) return;
        setSessionReady(true);
        if (!saved) return;
        setSession(saved);
        try {
          const account = await api<Session['account']>('/auth/me', {signal}, saved.access_token);
          if (signal.aborted) return;
          if (account.role !== 'customer') throw new ApiError('Customer account required.', 403);
          const restored = {...saved, account};
          setSession(restored);
          await saveStoredSession('customer', restored);
        } catch (failure) {
          if (signal.aborted) return;
          if (failure instanceof ApiError && (failure.status === 401 || failure.status === 403)) {
            endSession(false);
          } else {
            setError('Could not verify your saved sign-in. Check your connection and try again.');
          }
        }
      } catch (failure) {
        if (!signal.aborted) {
          setError(errorMessage(failure));
          setSessionReady(true);
        }
      }
    }
    void restore();
    return () => { controller.abort(); profileSave.current?.abort(); };
  }, []);

  useEffect(() => {
    if (!active || !session || page !== 'Basket' || !language) return;
    void speak(session.access_token, language, phrases[language].checkout).catch(() => undefined);
    return () => assistant.stopVoice();
  }, [page, active, language, session]);

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    setProfileLoading(true);
    api<Profile>('/auth/profile', {signal:controller.signal}, session.access_token)
      .then(data => {
        if (controller.signal.aborted) return;
        setProfile(data);
        if (!data.complete && returnTo !== 'Voice' && !profileRevision) {
          setAfterEdit(returnTo);
          setPage(current => current === returnTo ? 'Profile' : current);
        }
      })
      .catch(failure => { if (!controller.signal.aborted) profileError(failure); })
      .finally(() => { if (!controller.signal.aborted) setProfileLoading(false); });
    return () => controller.abort();
  }, [session?.access_token, profileRevision]);

  useEffect(() => {
    if (!session) return;
    const verify = (providerId: string) => {
      if (!providerId?.startsWith('vn_')) return;
      const id = providerId.slice(3);
      setCheckingPayment(true);
      void api<Order>(`/payments/orders/${id}/refresh`, {method:'POST'}, session.access_token)
        .then(updatePaymentOrder)
        .catch(() => setError('Could not check payment. Open order history to check the existing payment.'))
        .finally(() => setCheckingPayment(false));
    };
    CFPaymentGatewayService.setCallback({onVerify:verify, onError:(_error, id) => verify(id)});
    return () => CFPaymentGatewayService.removeCallback();
  }, [session]);

  function profileError(failure: unknown) {
    if (failure instanceof ApiError && failure.status === 401) {
      endSession(false);
      setReturnTo('Account');
      setPage('Login');
    }
    setError(errorMessage(failure));
  }

  async function saveProfile(draft: Profile) {
    if (!session || busy || busyRef.current) return;
    const controller = new AbortController();
    profileSave.current = controller;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const {full_name, phone, address, city} = draft;
      const data = await api<Profile>('/auth/profile', {method:'PUT', signal:controller.signal,
        body:JSON.stringify({full_name, phone, address, city})}, session.access_token);
      if (controller.signal.aborted) return;
      // A slow startup check must not overwrite a newly saved name.
      restoreRequest.current?.abort();
      setProfile(data);
      const updated = {...session, account:{...session.account, full_name:data.full_name}};
      setSession(updated);
      void saveStoredSession('customer', updated).catch(failure => setError(errorMessage(failure)));
      busyRef.current = false;
      go(afterEdit);
    } catch (failure) { if (!controller.signal.aborted) profileError(failure); }
    finally { profileSave.current = null; busyRef.current = false; setBusy(false); }
  }

  function togglePopup(next: Popup) {
    Keyboard.dismiss();
    setPopup(current => current === next ? undefined : next);
  }

  useEffect(() => { setPopup(undefined); }, [page, active, session?.access_token]);

  useEffect(() => {
    if (!popup) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') setPopup(undefined);
    });
    return () => subscription.remove();
  }, [popup]);

  function openShopkeeper() {
    setPopup(undefined);
    onSeller();
  }

  function confirmSignOut() {
    setPopup(undefined);
    Alert.alert('Sign out?', 'Your basket and saved items will be cleared on this device.', [
      {text:'Cancel', style:'cancel'}, {text:'Sign out', style:'destructive', onPress:() => endSession(true)},
    ]);
  }

  function go(target: Page) {
    setPopup(undefined);
    if (busyRef.current) return;
    setError('');
    if (target === 'History' && page === 'History') setOrderRevision(value => value + 1);
    setPage(target);
  }

  function showOrders(index = 0) {
    if (index !== orderPage) {
      setOrders([]);
      setHasMoreOrders(false);
      setOrdersLoading(true);
      setOrderPage(index);
    }
    if (session) go('History');
    else login('History');
  }

  function login(back: Tab | 'Saved' | 'Voice') {
    if (!sessionReady) {
      setError('Checking for a saved sign-in. Please try again in a moment.');
      return;
    }
    setReturnTo(back);
    go('Login');
  }

  function endSession(explicit: boolean) {
    setPopup(undefined);
    restoreRequest.current?.abort();
    profileSave.current?.abort();
    void clearStoredSession('customer').catch(failure => setError(errorMessage(failure)));
    if (session) {
      if (explicit) void api('/auth/logout', { method:'POST' }, session.access_token).catch(() => undefined);
      setBasket({});
      setSaved([]);
      setPage('Shop');
    }
    setSession(undefined);
    setLanguage(undefined);
    setProfile(undefined);
    setProfileRevision(0);
    setProfileLoading(false);
    setCheckingPayment(false);
    setOrders([]);
    setReceipt(undefined);
    setOrderPage(0);
    setHasMoreOrders(false);
    setPhone('');
    setPaymentMode('');
    returningFromPayment.current = undefined;
    requestId.current = '';
  }

  useEffect(() => {
    if (!active || (page === 'Shop' && !popup)) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (popup) setPopup(undefined);
      else if (page === 'Profile') go('Account');
        else if (page === 'Requests') go('History');
      else if (page === 'Voice') go(voiceOrigin.current);
      else go(page === 'Login' && returnTo !== 'History' && returnTo !== 'Voice' ? returnTo : 'Shop');
      return true;
    });
    return () => back.remove();
  }, [page, active, returnTo, popup]);

  function changeShop(id: number) {
    if (id === shopId) { go('Shop'); return; }
    function switchToShop() {
      setShopId(id);
      setLanguage(undefined);
      setRefresh(value => value + 1);
      setProducts([]);
      setBasket({});
      setPaymentMode('');
      setPhone('');
      setLoading(true);
      requestId.current = '';
      go('Shop');
    }
    if (!itemCount && !missingItems) { switchToShop(); return; }
    Alert.alert('Switch pickup shop?', 'Changing shops will clear your current basket.', [
      {text:'Keep basket', style:'cancel'}, {text:'Switch shop', onPress:switchToShop},
    ]);
  }

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const {signal} = controller;
    setLoading(true);
    setSlowCatalog(false);
    setCatalogError('');
    // The first request after the Render service has been idle can take over a minute.
    const notice = setTimeout(() => setSlowCatalog(true), 6000);
    const deadline = setTimeout(() => {
      controller.abort();
      setCatalogError('The shop list took too long to load. Please try again.');
      setLoading(false);
    }, 120000);
    function clearTimers() {
      clearTimeout(notice);
      clearTimeout(deadline);
    }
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
        setPaymentMode('');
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
      .finally(() => {
        clearTimers();
        if (!signal.aborted) setLoading(false);
      });
    return () => { clearTimers(); controller.abort(); };
  }, [refresh, active]);

  function updatePaymentOrder(order: Order) {
    setReceipt(current => current?.id === order.id ? order : current);
    setOrders(current => current.map(existing => existing.id === order.id ? order : existing));
  }

  useEffect(() => {
    if (!receipt || page !== 'Receipt' || !session || busy) return;
    const controller = new AbortController();
    api<Order>('/storefront/me/orders/' + receipt.id, {signal:controller.signal}, session.access_token)
      .then(order => { if (!controller.signal.aborted) updatePaymentOrder(order); })
      .catch(() => {}); // Keep the original receipt visible while offline.
    return () => controller.abort();
  }, [receipt?.id, session, orderRevision, page, busy]);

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
        .catch(() => { if (!controller.signal.aborted) setError('Payment status could not be checked. Open order history and check the existing payment before trying again.'); })
        .finally(() => { if (!controller.signal.aborted) setCheckingPayment(false); });
    });
    return () => { controller.abort(); subscription.remove(); };
  }, [session]);

  useLayoutEffect(() => {
    if (page !== 'History' || !session || busy || !active) return;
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
    if (page !== 'History' || !active || !session || !orders.some(order =>
      ['placed', 'ready', 'awaiting_payment'].includes(order.status))) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') setOrderRevision(value => value + 1);
    }, 30000);
    return () => clearInterval(timer);
  }, [orders, page, active, session]);

  function adjust(productId: number, delta: number) {
    if (busyRef.current) return;
    if (delta > 0 && !basket[productId] && Object.values(basket).filter(Boolean).length >= 25) {
      setError('A basket supports up to 25 different products.');
      return;
    }
    requestId.current = '';
    setError('');
    setBasket(items => ({ ...items, [productId]: Math.max(0, Math.min(99, (items[productId] ?? 0) + delta)) }));
  }

  function changeVoiceBasket(changes: BasketChange[]) {
    if (busyRef.current) return false;
    const next = {...basket};
    let nextShopId = Object.values(next).some(quantity => quantity > 0) ? shopId : undefined;
    for (const {offer, action} of changes) {
      const {product, shop_id, quantity} = offer;
      if (action === 'add') {
        if (Object.values(next).some(amount => amount > 0) && nextShopId !== shop_id) {
          setError('A basket can contain items from only one shop.');
          return false;
        }
        nextShopId = shop_id;
        const amount = (next[product.id] ?? 0) + quantity;
        if (amount > 99) {
          setError('The limit is 99 per product. Check ' + product.name + '.');
          return false;
        }
        next[product.id] = amount;
      } else {
        next[product.id] = Math.max(0, (next[product.id] ?? 0) - quantity);
      }
    }
    if (Object.values(next).filter(Boolean).length > 25) {
      setError('A basket supports up to 25 different products.');
      return false;
    }
    setPaymentMode('');
    requestId.current = '';
    setError('');
    setShopId(nextShopId);
    setBasket(next);
    const added = changes.filter(change => change.action === 'add');
    if (added.length) {
      setProducts(current => {
        const selectedShop = added[0].offer.shop_id;
        const products = selectedShop === shopId ? current : [];
        const byId = new Map(products.map(product => [product.id, product]));
        for (const change of added) byId.set(change.offer.product.id, change.offer.product);
        return [...byId.values()].sort(shopOrder);
      });
      setLoading(true);
      setRefresh(value => value + 1);
    }
    return true;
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
      // Resolve Android's dialog before a UPI payment can open another app.
      await enableNotifications().catch(() => false);
      requestId.current ||= randomUUID();
      const order = await api<Order>(`/storefront/shops/${shopId}/orders`, { method:'POST', body:JSON.stringify({
        request_id:requestId.current,
        voice_language:language,
        items:lines.map(product => ({ product_id:product.id, quantity:basket[product.id] })),
        payment_mode:payOnline ? 'online' : 'pickup',
        ...(payOnline ? { payment_phone:phone } : {}),
      }) }, session.access_token);
      setReceipt(order);
      setLanguage(undefined);
      setPaymentMode('');
      setBasket({});
      setPage('Receipt');
      setOrders([]);
      setHasMoreOrders(false);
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
      setReturnTo(page === 'Basket' ? 'Basket' : 'History');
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
    const labels = phrases[order.voice_language ?? 'en-IN'];
    const stages = [labels.placed, labels.ready, labels.collected];
    const shop = shops.find(candidate => candidate.id === order.shop_id);
    const pin = shop && shopLocation(shop);
    const stage = ['placed', 'ready', 'completed'].indexOf(order.status);
    const reorder = order.status === 'completed' && order.shop_id === shopId && !loading && !catalogError;
    const quantities = Object.fromEntries(order.items.map(item => [item.product_id, item.quantity]));
    const available = products.filter(item => item.available && quantities[item.id] > 0);
    return <View style={s.panel} key={order.id}>
      <View style={s.row}>
        <Text style={[s.subtitle, s.fill]}>{shop?.name || `Shop ${order.shop_id}`}</Text>
        <Text style={s.badge}>{stages[stage] ?? orderStatus(order)}</Text>
      </View>
      {stage >= 0 && <View style={s.row}>{stages.map((label, index) =>
        <View key={label} style={[s.fill, {gap:5}]}>
          <View style={[m.progress, index <= stage && s.active]} />
          <Text style={index === stage ? s.label : s.muted}>{label}</Text>
        </View>)}</View>}
      {stage >= 0 && stage < 2 && <View>
        <Text style={s.muted}>{labels.code}</Text>
        <Text selectable style={s.code}>{order.code}</Text>
      </View>}
      {stage === 1 && <>
        <Text style={s.notice}>{labels.ready} · {shop?.name}</Text>
        {pin && <Button label="Get directions" icon="directions" secondary onPress={() => void Linking.openURL(
          `https://www.google.com/maps/dir/?api=1&destination=${pin.latitude},${pin.longitude}`)} />}
      </>}
      <Text style={s.muted}>{order.items.map(item => `${item.quantity} × ${item.name}`).join(' · ')}</Text>
      <Text style={s.label}>{rupees(order.total)} · {paymentLabel(order)}</Text>
      {order.source==='whatsapp' && <Text style={s.muted}>WhatsApp · {order.pickup_at && when(order.pickup_at)}</Text>}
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
        <Text style={s.title}>Order history</Text>
        <IconButton name="refresh" label="Refresh order history" disabled={ordersLoading || busy}
          onPress={() => setOrderRevision(value => value + 1)} />
      </View>
      {session && <Button label="WhatsApp requests" secondary icon="store" onPress={()=>go('Requests')}/>}
      {ordersLoading && !orders.length && <RowsSkeleton label="Loading your orders"/>}
      {orders.map(orderCard)}
      {!orders.length && !ordersLoading && !error && <Text style={s.notice}>You haven’t placed an order yet.</Text>}
      <View style={s.wrapRow}>
        {orderPage > 0 && <Button secondary disabled={ordersLoading || busy} label="Previous page"
          onPress={() => showOrders(orderPage - 1)} />}
        {hasMoreOrders && <Button secondary disabled={ordersLoading || busy} label="Next page"
          onPress={() => showOrders(orderPage + 1)} />}
      </View>
    </>;
  }

  function basketView() {
    if (loading && !products.length) return <>
      <Text style={s.title}>Your basket</Text><RowsSkeleton label="Loading your basket" photo/>
    </>;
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
      {lines.map(product => <View style={s.panel} key={product.id}>
        <View style={s.row}>
        <Image source={productPicture(product)} style={m.thumbnail} />
        <View style={s.fill}>
          <Text style={s.label}>{product.name}</Text>
          <Text style={s.muted}>{product.unit} · {rupees(product.price)}</Text>
          {!product.available && <Text style={s.error}>Sold out</Text>}
        </View>
        </View>
        <View style={s.wrapRow}>
          <Quantity product={product} quantity={basket[product.id]} disabled={busy} adjust={adjust} />
          <Text style={s.label}>{rupees(basket[product.id] * product.price)}</Text>
        </View>
      </View>)}
      {!lines.length ? !missingItems && <>
        <Text style={s.notice}>Your basket is empty.</Text>
        <Button label="Browse products" onPress={() => go('Shop')} />
      </> : <>
        <View style={s.panel}>
          <View style={s.row}>
            <Text style={s.subtitle}>Total · {itemCount} {itemCount === 1 ? 'item' : 'items'}</Text>
            <Text style={s.subtitle}>{rupees(total)}</Text>
          </View>
          {session && <Text style={s.muted}>Pickup name · {session.account.full_name}</Text>}
          <Text style={s.label}>{copy.checkout}</Text>
          {(selected?.online_payments ? ['Pay on collection','Pay online'] : ['Pay on collection']).map(mode =>
            <Pressable key={mode} accessibilityRole="button" accessibilityState={{selected:paymentMode === mode}}
              disabled={busy} style={[s.inline,m.payment, paymentMode === mode && m.chosen]}
              onPress={() => {
                if (busyRef.current) return;
                setPaymentMode(current => current === mode ? '' : mode); requestId.current = ''; setError('');
                if (!phone && profile && /^[6-9][0-9]{9}$/.test(profile.phone)) setPhone(profile.phone);
              }}>
              <View style={[m.radio, paymentMode === mode && s.active]}>
                {paymentMode === mode && <Icon name="check" size={15} color="#fff"/>}
              </View>
              <Text style={s.label}>{mode === 'Pay online' ? copy.online : copy.pickup}</Text>
            </Pressable>)}
          {payOnline && session && <Field label="Mobile number for payment" keyboardType="phone-pad" editable={!busy}
            value={phone} maxLength={10} onChangeText={number => setPhone(number.replace(/\D/g, ''))} />}
          {session ? <Button label={busy ? copy.thinking : !payOnline && paymentMode !== 'Pay on collection' ? copy.checkout : payOnline ? copy.online : copy.place}
            disabled={busy || !canOrder} onPress={() => void checkout()} /> :
            <Button label="Log in to order" icon="login" onPress={() => login('Basket')} />}
        </View>
        {selected?.whatsapp_enabled && <RequestBasket
          key={selected.id+'-'+JSON.stringify(basket)+'-'+session?.account.id}
          shop={selected.id} token={session?.access_token} items={lines.map(p=>({product_id:p.id,quantity:basket[p.id]}))}
          disabled={busy || loading || !!catalogError || missingItems || lines.some(p=>!p.available)}
          login={()=>login('Basket')} view={()=>go('Requests')} onError={handlePaymentError}
          onBusy={v=>{busyRef.current=v;setBusy(v);if(v)setError('');}}/>}
        <Button label="Keep shopping" secondary disabled={busy} onPress={() => go('Shop')} />
        <Button label="Add more by voice" secondary icon="mic" disabled={busy} onPress={startVoice} />
      </>}
    </>;
  }

  function browse(savedOnly: boolean) {
    return <>
      {savedOnly ? <Text style={s.title}>Saved at this shop</Text> : <View style={m.shopHeader}>
        <View style={s.fill}>
          <Text style={s.subtitle}>Shop groceries</Text>
          <Text style={s.muted} numberOfLines={1}>{selected ? selected.name + ' · ' + selected.city : 'Choose a nearby pickup shop'}</Text>
        </View>
        <Button secondary label="Change shop" icon="map" onPress={() => go('Map')} />
      </View>}
      {loading && !products.length && <CatalogSkeleton/>}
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
      case 'Voice': return active && session && <VoiceShop token={session.access_token} shop={selected} basket={basket}
        language={language} onLanguage={setLanguage}
        onChangeBasket={changeVoiceBasket} onClose={() => go(voiceOrigin.current)} onExpired={() => { endSession(false); login('Voice'); }}
        onCheckout={() => { setPaymentMode(''); go('Basket'); }} />;
      case 'Login': return <>
        <MobileSignIn role="customer" onSignedIn={account => {
          setProfileLoading(true);
          setSession(account);
          void saveStoredSession('customer', account).catch(failure =>
            setError('Signed in, but the session could not be saved securely: ' + errorMessage(failure)));
          setOrderPage(0);
          go(returnTo);
        }}/>
        <Button secondary label="Continue browsing" onPress={() => go('Shop')} />
      </>;
      case 'Account': return <Account name={session?.account.full_name} profile={profile}
        loading={!sessionReady || profileLoading} shop={selected} unread={pickupAlerts.notifications.length}
        savedCount={products.filter(product => saved.includes(product.id)).length}
        basketCount={itemCount} total={total}
        open={target => target === 'History' ? showOrders() : go(target)}
        retry={() => { setError(''); setProfileRevision(value => value + 1); }}
        edit={() => { setAfterEdit('Account'); go('Profile'); }}
        notifications={() => togglePopup('notifications')} seller={openShopkeeper}
        signIn={() => login('Account')} signOut={confirmSignOut}/>;
      case 'Profile': return profile && <ProfileEditor profile={profile} busy={busy}
        onSave={saveProfile} cancel={() => go('Account')}/>;
      case 'List': return loading && !products.length ? <RowsSkeleton label="Loading shopping list products" photo/> :
        <ListBuilder products={products} onAdd={addList} />;
      case 'History': return ordersView();
      case 'Requests': return session && <WhatsAppInbox token={session.access_token} back={()=>showOrders()}
        onExpired={handlePaymentError} onOrder={(order,draft)=>{
          if (!draft.order && draft.shop_id===shopId && lines.length===draft.requested.length &&
              draft.requested.every(line=>basket[line.product_id]===line.quantity)) {
            setBasket({}); setPaymentMode(''); requestId.current='';
          }
          setReceipt(order); setOrderPage(0); setOrders([]); setRefresh(v=>v+1); go('Receipt');
        }}/>;
      case 'Receipt': return <>
        <Text style={s.title}>Order details</Text>
        {receipt && orderCard(receipt)}
        <Button label="Track my orders" onPress={() => showOrders()} />
      </>;
      case 'Basket': return basketView();
      case 'Shop': case 'Saved': return browse(page === 'Saved');
    }
  }

  const browsing = page === 'Shop' || page === 'Saved';
  const voiceCall = page === 'Voice';
  const accountPage = page === 'Account' || page === 'Profile';
  const showCatalogError = browsing || page === 'Basket' || page === 'Map' || page === 'List';
  const unread = pickupAlerts.notifications.length;
  const loginTarget = page === 'Basket' || page === 'Saved' || page === 'Map' || page === 'Account' ? page : 'Shop';
  const hasNav = !voiceCall && page !== 'Login' && page !== 'Profile';
  const showCart = browsing && !!itemCount;
  const autoHide = hasNav && !accountPage && page !== 'Map';
  const bottomSpace = (hasNav ? NAV_HEIGHT : 0) + (showCart ? CART_HEIGHT : 0);
  const bar = useBottomBar(page, active && autoHide && !popup);
  const translateY = bar.progress.interpolate({inputRange:[0,1], outputRange:[bottomSpace,0]});
  function startVoice() {
    Keyboard.dismiss();
    voiceOrigin.current = page;
    if (session) go('Voice');
    else login('Voice');
  }
  return <View style={s.fill}>
    {!voiceCall && <Pressable accessible={false} style={s.header} onPress={() => setPopup(undefined)}>
      {page === 'Profile' && <IconButton name="back" label="Back to account" disabled={busy} onPress={() => go('Account')}/>}
      {accountPage ? <Text accessibilityRole="header" style={s.title}>
        {page === 'Account' ? 'My account' : profile?.complete ? 'Edit profile' : 'Complete profile'}
      </Text> : <Brand/>}
      <View style={s.fill}/>
      {page !== 'Profile' && <>
        {hasNav && !accountPage && <Pressable accessibilityRole="button"
          accessibilityLabel={session ? 'Shop by voice' : 'Sign in to shop by voice'}
          style={({pressed}) => [m.aiButton, pressed && s.pressed]} disabled={busy} onPress={startVoice}>
          <Icon name="mic" color="#fff" size={19}/>
          {width / fontScale >= 360 && <Text style={m.aiLabel}>Speak</Text>}
        </Pressable>}
        <Pressable accessibilityRole="button" accessibilityLabel={`Notifications${unread ? ', ' + unread + ' unread' : ''}`}
          disabled={busy} accessibilityState={{expanded:popup === 'notifications'}}
          onPress={() => togglePopup('notifications')} style={[m.headerIcon, popup === 'notifications' && s.active]}>
          <Icon name="bell" size={21} color={popup === 'notifications' ? '#fff' : green}/>
          {!!unread && <Text style={m.notificationCount}>{unread > 9 ? '9+' : unread}</Text>}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Open profile menu" disabled={busy}
          accessibilityState={{expanded:popup === 'profile'}} onPress={() => togglePopup('profile')}
          style={[m.headerIcon, popup === 'profile' && s.active]}>
          {profile?.full_name.trim()
            ? <Text style={[m.profileInitial, popup === 'profile' && {color:'#fff'}]}>{profile.full_name.trim().charAt(0).toUpperCase()}</Text>
            : <Icon name="user" color={popup === 'profile' ? '#fff' : green} size={19}/>}
        </Pressable>
        {page === 'Login' && <IconButton name="close" disabled={busy} label="Close"
          onPress={() => go(returnTo !== 'History' && returnTo !== 'Voice' ? returnTo : 'Shop')}/>}
      </>}
    </Pressable>}
    <View style={s.fill}>
    <View style={s.fill} importantForAccessibility={popup ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!popup}>
    {!voiceCall && pickupAlerts.render(() => showOrders())}
    {!voiceCall && showCatalogError && loading && slowCatalog && <Text accessibilityLiveRegion="polite" style={s.notice}>
      Still loading shops and products. This can take a minute after a period of inactivity.
    </Text>}
    {!voiceCall && showCatalogError && !!catalogError && <View style={[s.row, m.warning]}>
      <Text style={[s.fill, s.error]}>{catalogError}</Text>
      <Button label="Retry" onPress={() => setRefresh(value => value + 1)} />
    </View>}
    {!voiceCall && checkingPayment && <Text accessibilityLiveRegion="polite" style={s.notice}>Checking payment status with Cashfree…</Text>}
    {!voiceCall && !!error && <Text accessibilityRole="alert" style={[s.error, m.warning]}>{error}</Text>}
    {voiceCall ? <View style={s.fill}>{screen()}</View> : page === 'Map' ?
      <View style={[s.fill, {marginBottom:NAV_HEIGHT}]}>
        {loading && !shops.length ? <MapSkeleton/> : !shops.length && catalogError ? null :
          <ShopMap shops={shops} shopId={shopId} availability={availability} onChoose={changeShop}/>}
      </View> :
      <ScrollView key={page === 'History' ? page + orderPage : page}
        contentContainerStyle={[s.content, {paddingBottom:bottomSpace + 28}]}
        keyboardShouldPersistTaps="handled" onScroll={autoHide ? bar.onScroll : undefined}
        onScrollBeginDrag={autoHide ? bar.beginDrag : undefined} scrollEventThrottle={16}
        refreshControl={browsing || page === 'Basket' ? <RefreshControl refreshing={loading && products.length > 0}
          enabled={!busy} onRefresh={() => setRefresh(value => value + 1)} colors={[green]} /> : undefined}>
        {screen()}
      </ScrollView>}
    </View>
    {popup && <View style={[m.overlay, {bottom:hasNav ? NAV_HEIGHT : 0}]} onAccessibilityEscape={() => setPopup(undefined)}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close popup" style={m.scrim} onPress={() => setPopup(undefined)}/>
      <ScrollView style={[m.menu, popup === 'profile' && m.profileMenu]} contentContainerStyle={m.menuContent}
        keyboardShouldPersistTaps="handled">
        {popup === 'profile' ? <>
          <Text style={m.menuName} numberOfLines={2}>{session?.account.full_name || 'Welcome to Vyapaar'}</Text>
          {!session && <Pressable accessibilityRole="button" onPress={() => login(loginTarget)} style={m.menuAction}>
            <Icon name="login" size={18}/><Text style={s.label}>Sign in</Text>
          </Pressable>}
          <Pressable accessibilityRole="button" onPress={() => go('Account')} style={m.menuAction}>
            <Icon name="user" size={18}/><Text style={s.label}>My account</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={openShopkeeper} style={m.menuAction}>
            <Icon name="store" size={18}/><Text style={s.label}>Shopkeeper</Text>
          </Pressable>
          {session && <Pressable accessibilityRole="button" onPress={confirmSignOut} style={m.menuAction}>
            <Icon name="logout" color="#A23D26" size={18}/><Text style={m.signOutText}>Sign out</Text>
          </Pressable>}
        </> : <>
          <Text style={m.menuName}>Notifications</Text>
          {!session ? <>
            <Text style={s.muted}>Sign in to see your pickup updates.</Text>
            <Button label="Sign in" icon="login" onPress={() => login('History')}/>
          </> : <>
            {!unread && <Text style={s.muted}>No new pickup updates.</Text>}
            {pickupAlerts.notifications.map(item => <View key={item.id} style={m.notificationRow}>
              <Pressable accessibilityRole="button" style={s.fill} onPress={() => {
                pickupAlerts.dismissNotification(item.id);
                showOrders();
              }}>
                <Text style={s.label}>{item.body}</Text>
                <Text style={m.notificationLink}>View orders</Text>
              </Pressable>
              <IconButton name="close" label="Dismiss notification" onPress={() => pickupAlerts.dismissNotification(item.id)}/>
            </View>)}
            {!unread && <Button label="View orders" icon="box" secondary onPress={() => showOrders()}/>}
          </>}
        </>}
      </ScrollView>
    </View>}
    </View>
    {hasNav && <Animated.View pointerEvents={bar.visible ? 'box-none' : 'none'}
      importantForAccessibility={bar.visible ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={!bar.visible}
      style={[m.bottomBar, {opacity:bar.progress, transform:[{translateY}]}]}>
      {!popup && showCart && <Pressable style={m.cartBar} accessibilityRole="button" onPress={() => go('Basket')}>
        <Icon name="basket" color="#fff" />
        <Text style={[s.fill, m.cartLabel]}>View basket · {itemCount}</Text>
        <Text style={m.cartLabel}>{rupees(total)}</Text><Icon name="arrow" color="#fff" size={17} />
      </Pressable>}
      <View style={m.nav}>
        {nav.map(([tab, icon]) => {
          const current = tab === page;
          return <Pressable key={tab} accessibilityRole="tab" accessibilityLabel={tab} disabled={busy}
            accessibilityState={{selected:current}} style={m.tab}
            onPress={() => tab === 'History' && !session ? login(tab) : go(tab)}>
            <View style={[m.tabIcon, current && {backgroundColor:'#DAEFE2'}]}>
              <Icon name={icon} size={19} color={current ? green : '#66796E'}/>
              {tab === 'Basket' && itemCount > 0 && <Text style={m.counter}>{itemCount}</Text>}
            </View>
            <Text style={[m.tabLabel, current && {color:green}]}>{tab}</Text>
          </Pressable>;
        })}
      </View>
    </Animated.View>}
  </View>;
}

const m = StyleSheet.create({
  payment: {borderWidth:1, borderColor:'#D8E3DB', padding:12, borderRadius:14, minHeight:48},
  chosen: {backgroundColor:'#EAF6EB', borderColor:green},
  radio: {width:22, height:22, borderRadius:11, borderWidth:1, borderColor:green, alignItems:'center', justifyContent:'center'},
  headerIcon: {width:44, height:44, borderRadius:22, backgroundColor:'#E8F1EA', alignItems:'center',
    justifyContent:'center'},
  profileInitial: {color:green, fontWeight:'800', fontSize:17},
  notificationCount: {position:'absolute', right:-3, top:-3, color:'#fff', backgroundColor:'#A23D26',
    minWidth:18, height:18, textAlign:'center', textAlignVertical:'center', borderRadius:10, overflow:'hidden',
    fontSize:10, fontWeight:'800', paddingHorizontal:3},
  overlay: {...StyleSheet.absoluteFill, zIndex:12, elevation:12, alignItems:'flex-end', padding:12},
  scrim: {...StyleSheet.absoluteFill, backgroundColor:'rgba(15, 42, 33, 0.24)'},
  menu: {flexGrow:0, width:'100%', maxWidth:360, maxHeight:'90%', borderRadius:18,
    backgroundColor:'#fff', borderWidth:1, borderColor:'#DFE8E0', elevation:6},
  profileMenu: {maxWidth:245},
  menuContent: {padding:14, gap:6},
  menuName: {fontSize:17, color:ink, fontWeight:'800', paddingVertical:5},
  menuAction: {minHeight:46, flexDirection:'row', alignItems:'center', gap:12, paddingHorizontal:4,
    borderTopWidth:1, borderColor:'#EDF1ED'},
  signOutText: {color:'#A23D26', fontSize:14, fontWeight:'700'},
  notificationRow: {flexDirection:'row', alignItems:'center', gap:8, borderTopWidth:1,
    borderColor:'#EDF1ED', paddingVertical:8},
  notificationLink: {color:green, fontWeight:'700', fontSize:12, marginTop:4},
  shopHeader: {flexDirection:'row', alignItems:'center', gap:10, paddingVertical:3},
  bottomBar: {position:'absolute', left:0, right:0, bottom:0, zIndex:8},
  aiButton: {minHeight:44, minWidth:44, paddingHorizontal:12, borderRadius:22, backgroundColor:green,
    flexDirection:'row', alignItems:'center', justifyContent:'center', gap:6},
  aiLabel: {color:'#fff', fontWeight:'800', fontSize:14},
  cartBar: { marginHorizontal:15, marginVertical:7, backgroundColor:green, paddingHorizontal:18,
    minHeight:CART_HEIGHT - 14, flexDirection:'row', alignItems:'center', gap:10, borderRadius:17 },
  cartLabel: { color:'#fff', fontSize:16, fontWeight:'700' },
  nav: {height:NAV_HEIGHT, flexDirection:'row', borderTopWidth:1, borderColor:'#E3EAE3', backgroundColor:'white',
    paddingHorizontal:3, paddingVertical:3},
  tab: { flex:1, alignItems:'center', justifyContent:'center', gap:3 },
  tabIcon: { width:38, height:28, alignItems:'center', justifyContent:'center', borderRadius:16 },
  tabLabel: { fontSize:10, fontWeight:'700', color:'#62756B' },
  counter: { position:'absolute', paddingHorizontal:5, right:-3, top:-2, color:ink,
    backgroundColor:orange, fontWeight:'900', fontSize:11, borderRadius:10, minWidth:18, textAlign:'center' },
  warning: { marginHorizontal:16, marginVertical:4 },
  thumbnail: { width:46, height:46 },
  progress: { height:5, backgroundColor:'#DEE6E0', borderRadius:4 },
});
