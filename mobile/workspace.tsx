import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Alert, BackHandler, Image, Linking, ScrollView, Text, View } from 'react-native';
import { launchCamera, launchImageLibrary, type Asset } from 'react-native-image-picker';
import { api, ApiError, errorMessage, Order, orderStatus, paymentLabel, Product, rupees, Session, Shop, ShopPaymentAccount } from './api';
import { Button, Field, Icon, Options, StorePicker, styles as s } from './ui';
import { productPicture } from './catalog';
import { quantityStep } from './Products';
import { MobileSignIn } from './auth';
import {clearStoredSession, loadStoredSession, saveStoredSession, usePickupAlerts} from './Assistant';
import {PickupPin, ShopAssistant} from './ShopAssistant';
import {RowsSkeleton} from './Skeleton';

type Draft = {
  name: string; brand: string; category: string; quantity: string; unit: string; quality_note: string;
  expiry_date: string; batch_number: string; barcode: string; price: string;
};
type Analysis = {
  analysis_id: number;
  draft: Partial<Omit<Draft, 'quantity' | 'price' | 'expiry_date'>> & {
    quantity?: number | null; price?: number | null; expiry_date?: string | null;
    field_confidence?: Record<string, number>; review_notes?: string[]; provider_mode?: 'demo' | 'gemini';
  };
};
const initial: Draft = { name:'', brand:'', category:'', quantity:'', unit:'pieces', quality_note:'',
  expiry_date:'', batch_number:'', barcode:'', price:'' };
const tabs = ['Inventory', 'Add product', 'Pickup orders', 'Payments'];
const ORDER_PAGE = 30;
const MAX_PHOTO_BYTES = 9 * 1024 * 1024;
const filters = {
  Active: 'active', 'Awaiting payment': 'awaiting_payment', Placed: 'placed', Ready: 'ready',
  Completed: 'completed', Cancelled: 'cancelled', 'All orders': '',
} as const;
const fields = [
  ['name','Product name'], ['brand','Brand'], ['category','Category'], ['quantity','Stock quantity'],
  ['unit','Selling unit'], ['price','Selling price (₹)'], ['expiry_date','Expiry date (YYYY-MM-DD)'],
  ['batch_number','Batch number'], ['barcode','Barcode'], ['quality_note','Visible packaging notes'],
] as const;

const stockFilters = ['All', 'Low stock', 'Sold out', 'Expiring', 'Expired', 'Incomplete'];
function stockFlags(product: Product, today: string, week: string) {
  const flags = [];
  if (product.quantity !== null && product.quantity < quantityStep(product.unit)) flags.push('Sold out');
  else if (product.quantity !== null && product.quantity <= 5) flags.push('Low stock');
  if (product.expiry_date && product.expiry_date < today) flags.push('Expired');
  else if (product.expiry_date && product.expiry_date <= week) flags.push('Expiring');
  if (product.quantity === null || product.price === null) flags.push('Incomplete');
  return flags;
}

export default function Shopkeeper({active, onCustomer}: {active: boolean; onCustomer: () => void}) {
  const [dashboardUrl, setDashboardUrl] = useState<string | null>(null);
  useEffect(() => {
    api<{url:string | null}>('/auth/dashboard-url').then(result => {
      if (result.url?.startsWith('https://')) setDashboardUrl(result.url);
    }).catch(() => undefined);
  }, []);
  const [shops, setShops] = useState<Shop[]>([]);
  const [shopId, setShopId] = useState<number>();
  const [key, setKey] = useState('');
  const [tab, setTab] = useState('Inventory');
  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState('All');
  const [shown, setShown] = useState(25);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderFilter, setOrderFilter] = useState<keyof typeof filters>('Active');
  const [orderPage, setOrderPage] = useState(0);
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [orderToComplete, setOrderToComplete] = useState<Order>();
  const [account, setAccount] = useState<ShopPaymentAccount>();
  const [editing, setEditing] = useState<Product>();
  const [images, setImages] = useState<Asset[]>([]);
  const [draft, setDraft] = useState<Draft>(initial);
  const [analysis, setAnalysis] = useState<Analysis>();
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [savedSession, setSavedSession] = useState<Session>();
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [audio, setAudio] = useState(true);
  const selected = shops.find(shop => shop.id === shopId);
  const pickupAlerts = usePickupAlerts('seller', key, () => {
    if (tab === 'Pickup orders') setRefresh(value => value + 1);
  }, () => handleError(new ApiError('Sign in again for pickup updates.', 401)), audio);

  useEffect(() => {
    if (!active) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy) return true;
      if (orderToComplete) setOrderToComplete(undefined);
      else if (key && tab !== 'Inventory') setTab('Inventory');
      else onCustomer();
      return true;
    });
    return () => subscription.remove();
  }, [active, busy, key, onCustomer, orderToComplete, tab]);

  useLayoutEffect(() => {
    if (!active || !key || !shopId || tab === 'Add product') return;
    const controller = new AbortController();
    setLoading(true); setError(''); setLoadFailed(false);
    const suffix = `?shop_id=${shopId}`;
    const options = { signal: controller.signal };
    async function load() {
      if (tab === 'Inventory') {
        const data = await api<Product[]>(`/products${suffix}`, options, key);
        if (!controller.signal.aborted) setProducts(data);
      } else if (tab === 'Payments') {
        const data = await api<ShopPaymentAccount>(`/shops/${shopId}/payment-account`, options, key);
        if (!controller.signal.aborted) setAccount(data);
      } else {
        const status = filters[orderFilter];
        const data = await api<Order[]>(`/orders${suffix}&offset=${orderPage * ORDER_PAGE}&limit=${ORDER_PAGE + 1}${status ? `&status=${status}` : ''}`, options, key);
        if (!controller.signal.aborted) {
          setOrders(data.slice(0, ORDER_PAGE));
          setHasMoreOrders(data.length > ORDER_PAGE);
        }
      }
    }
    load().catch(failure => {
      if (!controller.signal.aborted) { setLoadFailed(true); handleError(failure); }
    })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [active, key, shopId, tab, refresh, orderFilter, orderPage]);

  function endSession() {
    setSavedSession(undefined);
    void clearStoredSession('shopkeeper').catch(failure => setError(errorMessage(failure)));
    setKey(''); setShopId(undefined); setShops([]); setProducts([]); setOrders([]); setAccount(undefined);
    setOrderPage(0); setHasMoreOrders(false); setOrderFilter('Active'); setOrderToComplete(undefined);
    setTab('Inventory'); setStockFilter('All'); setShown(25); setQuery(''); setError('');
    setLoadFailed(false); setLoading(false); resetCapture();
  }

  function handleError(failure: unknown) {
    if (failure instanceof ApiError && failure.status === 401) endSession();
    setError(errorMessage(failure));
  }

  async function unlock(session: Session, persist = true) {
    setBusy(true); setError('');
    try {
      let storageWarning = '';
      setSavedSession(session);
      if (persist) {
        try { await saveStoredSession('shopkeeper', session); }
        catch (failure) { storageWarning = 'Signed in, but the session could not be saved securely: ' + errorMessage(failure); }
      }
      const available = await api<Shop[]>('/shops', {}, session.access_token);
      if (!available.length) throw new Error('Ask a platform admin to assign you to a shop.');
      setShops(available); setShopId(available[0].id); setKey(session.access_token);
      setError(storageWarning);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) {
        setSavedSession(undefined);
        void clearStoredSession('shopkeeper').catch(storageFailure => setError(errorMessage(storageFailure)));
      }
      setError(errorMessage(failure));
    } finally { setBusy(false); }
  }

  useEffect(() => {
    let disposed = false;
    async function restore() {
      try {
        const saved = await loadStoredSession('shopkeeper');
        if (disposed || !saved) return;
        setSavedSession(saved);
        await unlock(saved, false);
      } catch (failure) {
        if (!disposed) setError(errorMessage(failure));
      } finally {
        if (!disposed) setRestoring(false);
      }
    }
    void restore();
    return () => { disposed = true; };
  }, []);

  function resetCapture() {
    setImages([]); setDraft(initial); setAnalysis(undefined); setEditing(undefined);
  }

  function changeOrderPage(index: number) {
    setOrders([]); setOrderToComplete(undefined); setHasMoreOrders(false); setOrderPage(index);
  }

  function editProduct(product: Product) {
    resetCapture();
    setEditing(product);
    setDraft({
      name:product.name, brand:product.brand, category:product.category, unit:product.unit,
      quantity:String(product.quantity ?? ''), price:String(product.price ?? ''),
      expiry_date:product.expiry_date || '', barcode:product.barcode,
      batch_number:product.batch_number, quality_note:product.quality_note,
    });
    setTab('Add product');
  }

  async function capture(fromLibrary = false) {
    if (images.length >= 3 || busy) return;
    setBusy(true); setError('');
    try {
      const options = { mediaType: 'photo', quality: 0.8, maxWidth:1800, maxHeight:1800 } as const;
      const photo = fromLibrary
        ? await launchImageLibrary({ ...options, selectionLimit:3 - images.length })
        : await launchCamera(options);
      if (photo.errorCode) {
        throw new Error(photo.errorCode === 'permission'
          ? 'Allow camera access to capture a product photo.'
          : photo.errorMessage || 'Unable to open photos.');
      }
      const photos = photo.assets?.filter(image => image.uri);
      if (!photo.didCancel && photos?.length) {
        setImages(current => [...current, ...photos].slice(0, 3));
        setAnalysis(undefined);
      }
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }

  async function analyze() {
    if (!shopId || !images.length || busy) return;
    setBusy(true); setError('');
    try {
      const bytes = images.reduce((sum, image) => sum + (image.fileSize ?? 0), 0);
      if (bytes > MAX_PHOTO_BYTES) throw new Error('Use fewer photos. The upload must be under 9 MB.');
      const body = new FormData();
      body.append('shop_id', String(shopId));
      images.forEach((image, index) => {
        const type = image.type || 'image/jpeg';
        if (!['image/jpeg','image/png','image/webp'].includes(type)) throw new Error('Capture a JPEG, PNG or WebP image.');
        const name = image.fileName || `product-${index}.${type.split('/')[1]}`;
        body.append('images', { uri:image.uri, type, name } as unknown as Blob);
      });
      const result = await api<Analysis>('/ai/analyze-product', { method:'POST', body }, key);
      // Only fill empty fields. Retain seller corrections across repeated analyses.
      if (result.draft.provider_mode !== 'demo') {
        setDraft(current => {
          const next = { ...current };
          for (const [field] of fields) {
            const suggestion = result.draft[field];
            if (suggestion != null && (!current[field].trim() || (field === 'unit' && current.unit === initial.unit))) {
              next[field] = String(suggestion);
            }
          }
          return next;
        });
      }
      setAnalysis(result);
    } catch (failure) { handleError(failure); }
    finally { setBusy(false); }
  }

  async function save() {
    if (!shopId || busy) return;
    if (!draft.name.trim()) { setError('Enter a product name.'); return; }
    const quantity = draft.quantity.trim() ? Number(draft.quantity) : null;
    const price = draft.price.trim() ? Number(draft.price) : null;
    if ([quantity,price].some(value => value !== null && (!Number.isFinite(value) || value < 0))) {
      setError('Enter a non-negative quantity and price, or leave those fields blank.');
      return;
    }
    setBusy(true); setError('');
    try {
      await api(editing ? `/products/${editing.id}` : '/products/verify', { method:editing ? 'PATCH' : 'POST', body:JSON.stringify({
        ...draft, category:draft.category.trim() || 'Uncategorised', shop_id:shopId, analysis_id:analysis?.analysis_id,
        quantity, price, expiry_date:draft.expiry_date.trim() || null,
        ...(editing ? { expected_quantity:editing.quantity } : {}),
      }) }, key);
      resetCapture(); setTab('Inventory'); setRefresh(value => value + 1);
    } catch (failure) { handleError(failure); }
    finally { setBusy(false); }
  }

  async function archiveProduct(product: Product) {
    if (!shopId || busy) return;
    setBusy(true); setError('');
    try {
      await api(`/products/${product.id}?shop_id=${shopId}`, { method:'DELETE' }, key);
      setProducts(current => current.filter(item => item.id !== product.id));
    } catch (failure) { handleError(failure); }
    finally { setBusy(false); }
  }

  async function updateOrder(order: Order, status: string, payment_method?: 'cash' | 'upi' | 'card') {
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (status === 'refresh' || (status === 'cancelled' && order.payment_mode === 'online')) {
        await api(`/payments/orders/${order.id}/${status === 'cancelled' ? 'cancel' : 'refresh'}`, { method:'POST' }, key);
      } else {
        await api(`/orders/${order.id}/status?shop_id=${shopId}`, {
          method:'PATCH', body:JSON.stringify({ status, payment_method }),
        }, key);
      }
      setRefresh(value => value + 1);
    } catch (failure) { handleError(failure); }
    finally { setBusy(false); }
  }

  const term = query.trim().toLowerCase();
  const day = 86400000;
  const today = new Date().toISOString().slice(0, 10);
  const week = new Date(Date.now() + 7 * day).toISOString().slice(0, 10);
  const inventory = products.map(product => ({ product, flags:stockFlags(product, today, week) }));
  const filtered = inventory.filter(({ product, flags }) =>
    (stockFilter === 'All' || flags.includes(stockFilter)) &&
    `${product.name} ${product.brand} ${product.category} ${product.barcode}`.toLowerCase().includes(term));
  const needsReview = fields.filter(([field]) => !draft[field].trim() ||
    (analysis?.draft.field_confidence?.[field] ?? 1) < 0.8);
  const duplicate = draft.barcode.trim() && products.find(item => item.barcode === draft.barcode.trim() && item.id !== editing?.id);

  if (!key) return <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    {busy || restoring ? <RowsSkeleton label="Loading your shops" photo/> : <MobileSignIn role="shopkeeper" onSignedIn={session => void unlock(session)} />}
    {!busy && !restoring && savedSession && <Button secondary label="Retry saved sign-in" onPress={() => void unlock(savedSession, false)} />}
    {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  </ScrollView>;

  return <>
    {pickupAlerts.render(id => {
      if (busy) return;
      if (shopId !== id) {
        setShopId(id); setProducts([]); setAccount(undefined); resetCapture();
      }
      changeOrderPage(0); setOrderFilter('Placed');
      setTab('Pickup orders'); setRefresh(value => value + 1);
    })}
    <ScrollView key={tab === 'Pickup orders' ? tab + orderPage : tab} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    <View style={s.row}><Text style={s.title}>{editing && tab === 'Add product' ? 'Edit product' : tab}</Text><Button secondary label="Sign out" disabled={busy} onPress={() => {
      void api('/auth/logout', { method:'POST' }, key).catch(() => undefined);
      endSession();
    }} /></View>
    <StorePicker shops={shops} shopId={shopId} onChange={id => {
      if (busy) return;
      setShopId(id); setProducts([]); setAccount(undefined); changeOrderPage(0);
      setQuery(''); setStockFilter('All'); setShown(25); resetCapture();
    }} />
    <View style={s.wrapRow}>
      {tabs.map(choice => <Button key={choice} secondary={choice !== tab} disabled={busy} label={choice}
        onPress={() => {
          if (choice === tab) return;
          setOrderToComplete(undefined); setError(''); setTab(choice);
        }} />)}
    </View>
    {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {loadFailed && tab !== 'Add product' && <Button secondary label="Retry" icon="refresh"
      disabled={busy || loading} onPress={() => setRefresh(value => value + 1)}/>}
    {tab === 'Inventory' && <>
      {selected && <PickupPin key={selected.id} shop={selected} token={key}
        saved={point => setShops(current => current.map(shop => shop.id === selected.id ? {...shop,...point} : shop))} />}
      {dashboardUrl && <Button secondary label="Open web dashboard" onPress={() => void Linking.openURL(dashboardUrl)} />}
      {loading && !products.length ? <RowsSkeleton label="Loading inventory" photo/> : <>
      <View style={s.panel}>
        <View style={s.inline}><Icon name="box"/><Text style={s.subtitle}>Stock check</Text></View>
        <Text style={s.muted}>{inventory.filter(item => item.flags.length).length} of {products.length} products need attention</Text>
        <Options options={stockFilters} value={stockFilter} onChange={value => { setStockFilter(value); setShown(25); }} />
        {stockFilter === 'Expiring' && <Text style={s.muted}>Expiry dates within the next seven days</Text>}
        {stockFilter === 'Incomplete' && <Text style={s.muted}>Stock quantity or price is missing</Text>}
        <Button label="Add product with AI" icon="sparkles" disabled={busy} onPress={() => { resetCapture(); setTab('Add product'); }} />
      </View>
      <Field label="Search inventory" placeholder="Name, barcode, brand or category" value={query} onChangeText={value => { setQuery(value); setShown(25); }} />
      {filtered.slice(0, shown).map(({product, flags}) => <View key={product.id} style={s.panel}>
        <View style={s.row}>
          <Image style={{width:58, height:58}} source={productPicture(product)}/>
          <View style={s.fill}>
            <Text style={s.subtitle}>{product.name}</Text>
            <Text style={s.muted}>{product.category} · {product.unit}</Text>
          </View>
        </View>
        {!!flags.length && <Text style={s.notice}>{flags.join(' · ')}{product.expiry_date ? ' · ' + product.expiry_date : ''}</Text>}
        <View style={s.row}><Text style={s.label}>{product.quantity ?? 'Unknown'} {product.unit} in stock</Text>
          <Text style={s.label}>{product.price === null ? 'Price unset' : rupees(product.price)}</Text></View>
        <View style={s.wrapRow}>
          <Button secondary disabled={busy || loading} label="Edit product" onPress={() => editProduct(product)} />
          <Button secondary disabled={busy || loading} label="Archive product" onPress={() => Alert.alert(
            'Archive product?', product.name, [
              { text:'Keep product', style:'cancel' },
              { text:'Archive', style:'destructive', onPress:() => void archiveProduct(product) },
            ],
          )} />
        </View>
      </View>)}
      {!filtered.length && !loading && !error && <Text style={s.notice}>No products match.</Text>}
      </>}
      {filtered.length > shown && <Button secondary label="Show more products" onPress={() => setShown(value => value + 25)} />}
      <Button secondary label="Refresh inventory" onPress={() => setRefresh(value => value + 1)} />
    </>}
    {tab === 'Add product' && <>
      {!editing && <View style={s.panel}>
        <View style={s.inline}><Icon name="sparkles"/><Text style={s.subtitle}>Read a product label</Text></View>
        <Text style={s.muted}>Add up to three photos of one item. Include the front, barcode and expiry label. AI can fill blank fields for your review.</Text>
        <View style={s.wrapRow}>
          <Button secondary icon="camera" label="Camera" disabled={busy || images.length >= 3} onPress={() => void capture()} />
          <Button secondary icon="image" label="Gallery" disabled={busy || images.length >= 3} onPress={() => void capture(true)} />
        </View>
        {images.length > 0 && <View style={s.wrapRow}>{images.map((image, index) => <Image key={`${index}-${image.uri}`} source={{ uri:image.uri }} style={s.photo} />)}</View>}
        {images.length > 0 && <View style={s.wrapRow}><Button label={busy ? 'Working…' : 'Analyze photos'} disabled={busy} onPress={() => void analyze()} />
          <Button secondary label="Clear photos" disabled={busy} onPress={() => { setImages([]); setAnalysis(undefined); }} /></View>}
      </View>}
      {analysis && <View style={s.panel}>
        <Text style={s.subtitle}>{analysis.draft.provider_mode === 'demo' ? 'Demo mode · Enter details manually' : 'Review the AI draft'}</Text>
        {analysis.draft.provider_mode !== 'demo' && <>
          <Text style={s.muted}>Confirm physical stock, price and expiry before saving.</Text>
          {!!needsReview.length && <Text style={s.notice}>Blank or below 80% confidence · {needsReview.map(([,label]) => label).join(', ')}</Text>}
        </>}
        {analysis.draft.review_notes?.map((note, index) => <Text key={index} style={s.muted}>{note}</Text>)}
      </View>}
      <Text style={s.subtitle}>Product details</Text>
      <Text style={s.muted}>Choose kg or ltr for loose goods sold in 0.25 increments. Use g, ml or pieces for whole units. For packaged products, enter the pack size, such as 500 g pack. Stock and price use the same selling unit.</Text>
      {fields.map(([field,label]) => <View key={field}>
        {field === 'unit' && <Options options={['pieces','kg','g','ltr','ml']} value={draft.unit}
          onChange={unit => setDraft(current => ({...current, unit}))} />}
        <Field label={label} editable={!busy} value={draft[field]} keyboardType={field === 'quantity' || field === 'price' ? 'decimal-pad' : 'default'}
          onChangeText={value => setDraft(current => ({ ...current, [field]:value }))} />
        {analysis?.draft.field_confidence?.[field] !== undefined &&
          <Text style={s.muted}>AI confidence {Math.round(analysis.draft.field_confidence[field] * 100)}%</Text>}
      </View>)}
      {!!duplicate && <Text style={s.notice}>This barcode is also on {duplicate.name}. Check for a duplicate before saving.</Text>}
      <Button label={busy ? 'Working…' : editing ? 'Save product changes' : 'Save verified product'} disabled={busy} onPress={() => void save()} />
      {editing && <Button secondary disabled={busy} label="Cancel edit" onPress={() => { resetCapture(); setTab('Inventory'); }} />}
    </>}
    {tab === 'Pickup orders' && <>
      {active && shopId && <ShopAssistant key={shopId} token={key} shopId={shopId} audio={audio}
        setAudio={setAudio} onReady={() => { setRefresh(value => value + 1); setOrderToComplete(undefined); }} />}
      <Options options={Object.keys(filters)} value={orderFilter} onChange={choice => {
        if (!busy && choice !== orderFilter) {
          setOrderFilter(choice as keyof typeof filters); changeOrderPage(0);
        }
      }} />
      {loading && !orders.length && <RowsSkeleton label="Loading pickup orders"/>}
      {orders.map(order => <View style={s.panel} key={order.id}>
        <View style={s.row}><Text style={s.subtitle}>{order.customer_name}</Text><Text style={s.badge}>{orderStatus(order)}</Text></View>
        <Text style={s.label}>{order.code} · {rupees(order.total)}</Text>
        <Text style={s.muted}>{paymentLabel(order)}</Text>
        <Text style={s.muted}>{order.items.map(item => `${item.quantity} × ${item.name}`).join(' · ')}</Text>
        {order.status === 'awaiting_payment' && <View style={s.wrapRow}>
          <Button secondary disabled={busy || loading} label="Check payment" onPress={() => void updateOrder(order, 'refresh')} />
          <Button secondary disabled={busy || loading} label="Cancel unpaid order" onPress={() => void updateOrder(order, 'cancelled')} />
        </View>}
        {(order.status === 'placed' || order.status === 'ready') && <View style={s.wrapRow}>
          <Button disabled={busy || loading} label={order.status === 'placed' ? 'Mark ready' : 'Complete pickup'}
            onPress={() => {
              if (order.status === 'placed') void updateOrder(order, 'ready');
              else if (order.payment_mode === 'online') void updateOrder(order, 'completed');
              else {
                setOrderToComplete(order);
              }
            }} />
          {order.payment_mode !== 'online' && <Button secondary disabled={busy || loading} label="Cancel pickup" onPress={() => Alert.alert('Cancel pickup?', order.code, [
            { text:'Keep order', style:'cancel' }, { text:'Cancel pickup', style:'destructive', onPress:() => void updateOrder(order, 'cancelled') },
          ])} />}
        </View>}
        {orderToComplete?.id === order.id && <View style={s.wrapRow}>
          {(['cash','upi','card'] as const).map(method => <Button key={method} secondary disabled={busy || loading}
            label={method === 'upi' ? 'UPI' : method === 'cash' ? 'Cash' : 'Card'}
            onPress={() => { setOrderToComplete(undefined); void updateOrder(order, 'completed', method); }} />)}
          <Button secondary disabled={busy} label="Back" onPress={() => setOrderToComplete(undefined)} />
        </View>}
      </View>)}
      {!orders.length && !loading && !error && <Text style={s.notice}>No pickups match.</Text>}
      <View style={s.wrapRow}>
        {orderPage > 0 && <Button secondary disabled={loading || busy} label="Previous page" onPress={() => changeOrderPage(orderPage - 1)} />}
        {hasMoreOrders && <Button secondary disabled={loading || busy} label="Next page" onPress={() => changeOrderPage(orderPage + 1)} />}
        <Button secondary disabled={loading || busy} label="Refresh orders" onPress={() => setRefresh(value => value + 1)} />
      </View>
    </>}
    {tab === 'Payments' && loading && !account && <RowsSkeleton label="Loading payout setup" count={1}/>}
    {tab === 'Payments' && account && <>
      <View style={s.panel}>
        <Text style={s.subtitle}>{account.online_payments ? 'Online payments enabled' : 'Online payments unavailable'}</Text>
        <Text style={s.muted}>{account.online_payments
          ? 'Cashfree settles online payments to your linked vendor account. Check Pickup orders for customer payment status.'
          : 'Ask a platform admin to link your activated Cashfree vendor account. You can still collect payment at pickup.'}</Text>
        {account.vendor_id && <Text selectable style={s.label}>Vendor account · {account.vendor_id}</Text>}
      </View>
      <Button secondary label="Refresh payout setup" disabled={loading || busy} onPress={() => setRefresh(value => value + 1)} />
    </>}
  </ScrollView></>;
}
