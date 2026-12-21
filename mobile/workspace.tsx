import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api, ApiError, errorMessage, Order, orderStatus, paymentLabel, Product, rupees, Session, Shop, ShopPaymentAccount } from './api';
import { Button, Field, Options, StorePicker, styles as s } from './ui';
import { MobileSignIn } from './auth';

type Draft = {
  name: string; brand: string; category: string; quantity: string; unit: string; quality_note: string;
  expiry_date: string; batch_number: string; barcode: string; price: string;
};
type Analysis = {
  analysis_id: number;
  draft: Partial<Omit<Draft, 'quantity' | 'price' | 'expiry_date'>> & {
    quantity?: number | null; price?: number | null; expiry_date?: string | null;
    field_confidence?: Record<string, number>; review_notes?: string[];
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

export default function Shopkeeper() {
  const [shops, setShops] = useState<Shop[]>([]);
  const [shopId, setShopId] = useState<number>();
  const [key, setKey] = useState('');
  const [tab, setTab] = useState('Inventory');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(25);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderFilter, setOrderFilter] = useState<keyof typeof filters>('Active');
  const [orderPage, setOrderPage] = useState(0);
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [orderToComplete, setOrderToComplete] = useState<Order>();
  const [account, setAccount] = useState<ShopPaymentAccount>();
  const [editing, setEditing] = useState<Product>();
  const [images, setImages] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [draft, setDraft] = useState<Draft>(initial);
  const [analysis, setAnalysis] = useState<Analysis>();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!key || !shopId || tab === 'Add product') return;
    const controller = new AbortController();
    setLoading(true); setError('');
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
    load().catch(failure => { if (!controller.signal.aborted) handleError(failure); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [key, shopId, tab, refresh, orderFilter, orderPage]);

  function handleError(failure: unknown) {
    if (failure instanceof ApiError && failure.status === 401) {
      setKey(''); setShops([]); setOrders([]); setProducts([]); setAccount(undefined); setOrderToComplete(undefined);
      resetCapture();
    }
    setError(errorMessage(failure));
  }

  async function unlock(session: Session) {
    setBusy(true); setError('');
    try {
      const available = await api<Shop[]>('/shops', {}, session.access_token);
      if (!available.length) throw new Error('Ask a platform admin to assign you to a shop.');
      setShops(available); setShopId(available[0].id); setKey(session.access_token);
    } catch (failure) {
      void api('/auth/logout', { method:'POST' }, session.access_token).catch(() => undefined);
      setError(errorMessage(failure));
    } finally { setBusy(false); }
  }

  function resetCapture() {
    setImages([]); setDraft(initial); setAnalysis(undefined); setEditing(undefined);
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

  async function capture() {
    if (images.length >= 3 || busy) return;
    setBusy(true); setError('');
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) throw new Error('Allow camera access to capture a product photo.');
      const photo = await ImagePicker.launchCameraAsync({ mediaTypes:['images'], quality:.8 });
      if (!photo.canceled && photo.assets[0]) {
        setImages(current => [...current, photo.assets[0]].slice(0, 3));
        setAnalysis(undefined);
      }
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }

  async function analyze() {
    if (!shopId || !images.length || busy) return;
    setBusy(true); setError('');
    try {
      const bytes = images.reduce((sum, image) => sum + (image.fileSize ?? image.file?.size ?? 0), 0);
      if (bytes > MAX_PHOTO_BYTES) throw new Error('Use fewer photos. The upload must be under 9 MB.');
      const body = new FormData();
      body.append('shop_id', String(shopId));
      images.forEach((image, index) => {
        const type = image.mimeType || 'image/jpeg';
        if (!['image/jpeg','image/png','image/webp'].includes(type)) throw new Error('Capture a JPEG, PNG or WebP image.');
        const name = image.fileName || `product-${index}.${type.split('/')[1]}`;
        if (image.file) body.append('images', image.file, name);
        else body.append('images', { uri:image.uri, type, name } as unknown as Blob);
      });
      const result = await api<Analysis>('/ai/analyze-product', { method:'POST', body }, key);
      const { review_notes: _notes, field_confidence: _confidence, ...values } = result.draft;
      setDraft({ ...initial, ...values, quantity:String(values.quantity ?? ''), price:String(values.price ?? ''),
        expiry_date:values.expiry_date ?? '' });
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
  const filtered = products.filter(product => `${product.name} ${product.brand} ${product.category}`.toLowerCase().includes(term));

  if (!key) return <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    <View style={s.hero}><Text style={s.heroTitle}>Run your shop.</Text><Text style={s.heroText}>Manage inventory, capture products and prepare pickups.</Text></View>
    {busy ? <ActivityIndicator color="#224733" /> : <MobileSignIn role="shopkeeper" onSignedIn={session => void unlock(session)} />}
    {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  </ScrollView>;

  return <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    <View style={s.row}><Text style={s.title}>{editing && tab === 'Add product' ? 'Edit product' : tab}</Text><Button secondary label="Sign out" disabled={busy} onPress={() => {
      void api('/auth/logout', { method:'POST' }, key).catch(() => undefined);
      setKey(''); setShopId(undefined); setProducts([]); setOrders([]); setAccount(undefined); setError('');
      setOrderPage(0); setOrderToComplete(undefined); setTab('Inventory'); resetCapture();
    }} /></View>
    <StorePicker shops={shops} shopId={shopId} onChange={id => {
      if (busy) return;
      setShopId(id); setOrders([]); setProducts([]); setAccount(undefined); setOrderPage(0); setOrderToComplete(undefined);
      setQuery(''); setShown(25); resetCapture();
    }} />
    <Options options={tabs} value={tab} onChange={choice => { if (!busy) { setError(''); setTab(choice); } }} />
    {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {loading && tab !== 'Add product' && <ActivityIndicator color="#224733" />}
    {tab === 'Inventory' && <>
      <Field label="Search inventory" placeholder="Name, brand or category" value={query} onChangeText={value => { setQuery(value); setShown(25); }} />
      {filtered.slice(0, shown).map(product => <View key={product.id} style={s.panel}>
        <Text style={s.subtitle}>{product.name}</Text>
        <Text style={s.muted}>{product.category} · {product.unit}</Text>
        <View style={s.row}><Text style={s.label}>{product.quantity ?? 'Unknown'} in stock</Text>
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
      {filtered.length > shown && <Button secondary label="Show more products" onPress={() => setShown(value => value + 25)} />}
      <Button secondary label="Refresh inventory" onPress={() => setRefresh(value => value + 1)} />
    </>}
    {tab === 'Add product' && <>
      {!editing && <View style={s.panel}><Text style={s.subtitle}>Capture with AI</Text>
        <Text style={s.muted}>Photograph the product, barcode and expiry label. Verify the draft before saving.</Text>
        <Button secondary label={`Take photo (${images.length}/3)`} disabled={busy || images.length >= 3} onPress={() => void capture()} />
        {images.length > 0 && <View style={s.wrapRow}>{images.map((image, index) => <Image key={`${index}-${image.uri}`} source={{ uri:image.uri }} style={s.photo} />)}</View>}
        {images.length > 0 && <View style={s.wrapRow}><Button label="Analyze photos" disabled={busy} onPress={() => void analyze()} />
          <Button secondary label="Clear photos" disabled={busy} onPress={() => { setImages([]); setAnalysis(undefined); }} /></View>}
      </View>}
      <Text style={s.subtitle}>Product details</Text>
      {fields.map(([field,label]) => <View key={field}>
        <Field label={label} editable={!busy} value={draft[field]} keyboardType={field === 'quantity' || field === 'price' ? 'decimal-pad' : 'default'}
          onChangeText={value => setDraft(current => ({ ...current, [field]:value }))} />
        {analysis?.draft.field_confidence?.[field] !== undefined &&
          <Text style={s.muted}>AI confidence {Math.round(analysis.draft.field_confidence[field] * 100)}%</Text>}
      </View>)}
      {analysis?.draft.review_notes?.map((note, index) => <Text key={index} style={s.notice}>{note}</Text>)}
      <Button label={busy ? 'Working…' : editing ? 'Save product changes' : 'Save verified product'} disabled={busy} onPress={() => void save()} />
      {editing && <Button secondary disabled={busy} label="Cancel edit" onPress={() => { resetCapture(); setTab('Inventory'); }} />}
    </>}
    {tab === 'Pickup orders' && <>
      <Options options={Object.keys(filters)} value={orderFilter} onChange={choice => {
        if (!busy && choice !== orderFilter) {
          setOrderFilter(choice as keyof typeof filters); setOrderPage(0); setOrders([]); setOrderToComplete(undefined);
        }
      }} />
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
          {(['cash','upi','card'] as const).map(method => <Button key={method} secondary disabled={busy}
            label={method === 'upi' ? 'UPI' : method === 'cash' ? 'Cash' : 'Card'}
            onPress={() => { setOrderToComplete(undefined); void updateOrder(order, 'completed', method); }} />)}
          <Button secondary disabled={busy} label="Back" onPress={() => setOrderToComplete(undefined)} />
        </View>}
      </View>)}
      {!orders.length && !loading && !error && <Text style={s.notice}>No pickups match.</Text>}
      <View style={s.wrapRow}>
        {orderPage > 0 && <Button secondary disabled={loading || busy} label="Previous page" onPress={() => setOrderPage(value => value - 1)} />}
        {hasMoreOrders && <Button secondary disabled={loading || busy} label="Next page" onPress={() => setOrderPage(value => value + 1)} />}
        <Button secondary disabled={loading || busy} label="Refresh orders" onPress={() => setRefresh(value => value + 1)} />
      </View>
    </>}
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
  </ScrollView>;
}
