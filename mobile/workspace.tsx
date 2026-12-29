import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, AppState, BackHandler, Image, Keyboard, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { launchCamera, launchImageLibrary, type Asset } from 'react-native-image-picker';
import { api, ApiError, errorMessage, Order, orderStatus, paymentLabel, Product, rupees, Session, Shop, ShopPaymentAccount } from './api';
import { Brand, Button, Field, Icon, IconButton, Options, StorePicker, green, styles as s } from './ui';
import {GalleryEditor, galleryBody} from './GalleryEditor';
import {ProductPhoto, OrderPhotos} from './ProductPhoto';
import {inventoryReport, quantityStep, stockFilters, suggestCategory, type Command, type Proposal, type StockFilter} from './sellerStock';
import {ActionRow, SellerHeader, SellerHome, SellerNav, h, navHeight, type Page, type Summary} from './SellerHome';
import {RestockList, StockAssistant} from './StockAssistant';
import {useBottomBar} from './motion';
import {WhatsAppSettings, WhatsAppInbox, OrderShare} from './WhatsApp';
import {when} from './whatsappData';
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
type PendingAnalysis = {id:number; status:string; draft:Analysis['draft']};
type Sale = {id:number; product_name:string; quantity:number; total_amount:number; status:string; payment_method:string; purchased_at:string};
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
  const [tab, setTab] = useState<Page>('Home');
  const [menu, setMenu] = useState<'Account'|'Notifications'>();
  const [summary,setSummary] = useState<Summary>();
  const [pending,setPending] = useState<PendingAnalysis[]>([]);
  const [sales,setSales] = useState<Sale[]>([]);
  const [autoListen,setAutoListen] = useState(false);
  const [message,setMessage] = useState('');
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const bar = useBottomBar(tab,active && !menu && ['Inventory','Pickup orders','Sales','Restock list'].includes(tab));
  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('All');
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
  const [detailsOpen,setDetailsOpen] = useState(false);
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
    if (['Pickup orders','Home','Inventory','Sales','Restock list'].includes(tab)) setRefresh(value => value + 1);
  }, () => handleError(new ApiError('Sign in again for pickup updates.', 401)), audio);

  useEffect(() => {
    if (!active) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy) return true;
      if (menu) setMenu(undefined);
      else if (orderToComplete) setOrderToComplete(undefined);
      else if (key && tab !== 'Home') go('Home');
      else onCustomer();
      return true;
    });
    return () => subscription.remove();
  }, [active, busy, key, menu, onCustomer, orderToComplete, tab]);

  useEffect(()=>{
    if (!active) { setMenu(undefined); setAutoListen(false); }
    const listener = AppState.addEventListener('change',state=>{
      if (state!=='active') setMenu(undefined);
      else if (active && !busy && tab==='Home') setRefresh(v=>v+1);
    });
    return ()=>listener.remove();
  },[active,tab,busy]);

  useEffect(()=>{ if (error) scroll.current?.scrollTo({y:0,animated:true}); },[error]);

  useLayoutEffect(() => {
    if (!active || !key || !shopId || tab === 'Add product' || tab === 'Shop' || tab==='WhatsApp requests') { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true); setError(''); setLoadFailed(false);
    const suffix = `?shop_id=${shopId}`;
    const options = { signal: controller.signal };
    async function load() {
      if (tab === 'Home' || tab === 'Restock list') {
        const [items,stats] = await Promise.all([
          api<Product[]>('/products'+suffix, options, key),
          api<Summary>('/dashboard/summary'+suffix, options, key),
        ]);
        if (!controller.signal.aborted) { setProducts(items); setSummary(stats); }
      } else if (tab === 'Inventory' || tab === 'Assistant') {
        const data = await api<Product[]>('/products'+suffix, options, key);
        if (!controller.signal.aborted) setProducts(data);
      } else if (tab === 'Label drafts') {
        const data = await api<PendingAnalysis[]>('/ai/analyses'+suffix+'&pending=true', options, key);
        if (!controller.signal.aborted) setPending(data.filter(row=>row.status==='pending_review'));
      } else if (tab === 'Sales') {
        const [stats,lines] = await Promise.all([
          api<Summary>('/dashboard/summary'+suffix, options, key),
          api<Sale[]>('/transactions'+suffix+'&limit=50', options, key),
        ]);
        if (!controller.signal.aborted) { setSummary(stats); setSales(lines); }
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
    setTab('Home'); setMenu(undefined); setMessage(''); setSummary(undefined); setPending([]); setSales([]);
    setStockFilter('All'); setShown(25); setQuery(''); setError('');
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
    setDetailsOpen(false);
    setImages([]); setDraft(initial); setAnalysis(undefined); setEditing(undefined);
  }

  function changeOrderPage(index: number) {
    setOrders([]); setOrderToComplete(undefined); setHasMoreOrders(false); setOrderPage(index);
  }

  function go(page:Page, listen=false) {
    if (busy) return;
    Keyboard.dismiss(); setMenu(undefined); setAutoListen(listen);
    setError(''); setMessage(''); setOrderToComplete(undefined); setLoadFailed(false);
    if (page==='Assistant') setLoading(true);
    if (page==='Inventory') { setStockFilter('All'); setQuery(''); setShown(25); }
    if (page==='Pickup orders') { changeOrderPage(0); setOrderFilter('Active'); }
    if (page===tab) {
      scroll.current?.scrollTo({y:0,animated:true});
      setRefresh(v=>v+1);
    }
    setTab(page);
  }

  function switchShop(id:number) {
    if (busy || id===shopId || !shops.some(shop=>shop.id===id)) return;
    setShopId(id); setProducts([]); setSummary(undefined); setAccount(undefined); setPending([]); setSales([]);
    changeOrderPage(0); setQuery(''); setStockFilter('All'); setShown(25); resetCapture();
    go('Home');
  }

  function viewOrders(status:'Ready'|'Placed',id=shopId) {
    if (busy || !shops.some(shop=>shop.id===id)) return;
    if (id && id!==shopId) switchShop(id);
    go('Pickup orders'); setOrderFilter(status);
  }

  function signOut() {
    if (busy) return;
    void api('/auth/logout',{method:'POST'},key).catch(()=>undefined);
    endSession();
  }

  function createFromCommand(command:Command) {
    resetCapture();
    setDraft({...initial,name:command.name.charAt(0).toUpperCase()+command.name.slice(1),
      quantity:String(command.amount),price:String(command.price ?? ''),unit:command.unit || 'pieces'});
    go('Add product');
  }

  async function applyChanges(batch:Proposal[]) {
    if (!shopId || busy || !batch.length) return;
    setBusy(true); setError('');
    const saved:Product[] = [];
    try {
      const changes = batch.map(({product,changes:values})=>({
        product_id:product.id,expected_quantity:product.quantity,expected_unit:product.unit,expected_price:product.price,...values,
      }));
      try {
        const updated = await api<Product[]>('/inventory/stock-changes',{
          method:'POST',body:JSON.stringify({shop_id:shopId,changes}),
        },key);
        saved.push(...updated);
      } catch (failure) {
        // Only an explicitly absent route is safe to fall back from. A timeout may have committed.
        if (!(failure instanceof ApiError && failure.status===404 && failure.message==='Not Found')) throw failure;
        for (const {product_id,...values} of changes) {
          saved.push(await api<Product>('/products/'+product_id,{method:'PATCH',
            body:JSON.stringify({shop_id:shopId,...values})},key));
        }
      }
      setMessage(saved.length===1 ? 'Updated '+saved[0].name+'.' : 'Updated '+saved.length+' products.');
    } catch (failure) {
      if (failure instanceof ApiError && failure.status===401) { handleError(failure); return; }
      setMessage('Confirmed '+saved.length+' of '+batch.length+'. '+errorMessage(failure)+' Check the latest stock before trying again.');
    } finally { setBusy(false); }
    setProducts(current=>current.map(p=>saved.find(item=>item.id===p.id) ?? p));
    setTab('Inventory'); setStockFilter('All'); setQuery(''); setShown(25);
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
    go('Add product');
  }

  async function capture(fromLibrary = false, fresh = false) {
    if ((!fresh && images.length >= 3) || busy) return;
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

  function fillAnalysis(result:Analysis) {
    setDetailsOpen(true);
    if (result.draft.provider_mode !== 'demo') {
      setDraft(current => {
        const next = {...current};
        for (const [field] of fields) {
          const value = result.draft[field];
          if (value != null && (!current[field].trim() || (field==='unit' && current.unit===initial.unit))) {
            next[field] = String(value);
          }
        }
        return next;
      });
    }
    setAnalysis(result);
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
      fillAnalysis(result);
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
    if (!draft.unit.trim() || (quantity!==null && quantity % quantityStep(draft.unit))) {
      setError('Enter a selling unit and stock in steps of '+quantityStep(draft.unit)+'.'); return;
    }
    setBusy(true); setError('');
    try {
      const fieldsJson = JSON.stringify({
        ...draft, category:draft.category.trim() || 'Uncategorised', shop_id:shopId, analysis_id:analysis?.analysis_id,
        quantity, price, expiry_date:draft.expiry_date.trim() || null,
        ...(editing ? { expected_quantity:editing.quantity,expected_unit:editing.unit,expected_price:editing.price } : {}),
      });
      const gallery = !editing && !analysis && images.length ? galleryBody(images.map(file=>({file})),shopId,[]) : null;
      if (gallery) gallery.append('fields',fieldsJson);
      const saved = await api<Product>(editing ? '/products/'+editing.id : gallery ? '/products/with-photos' : '/products/verify',
        {method:editing ? 'PATCH' : 'POST',body:gallery ?? fieldsJson},key);
      setProducts(items=>[saved,...items.filter(item=>item.id!==saved.id)]);
      setPending(items=>items.filter(item=>item.id!==analysis?.analysis_id));
      setStockFilter('All'); setQuery(''); setShown(25); setMessage(saved.name+' saved.');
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
      resetCapture(); setTab('Inventory'); setMessage(product.name+' archived.');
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
  const {inventory,counts,restock} = useMemo(()=>inventoryReport(products,summary?.weekly_units),[products,summary]);
  const category = useMemo(()=>tab==='Add product' && !draft.category.trim() ?
    suggestCategory(draft.name,products):undefined,[draft.category,draft.name,products,tab]);
  const notices = pickupAlerts.notifications;
  const hasDraft = !!(editing || analysis || images.length || draft!==initial);
  const filtered = inventory.filter(({ product, flags }) =>
    (stockFilter === 'All' || flags.includes(stockFilter)) &&
    `${product.name} ${product.brand} ${product.category} ${product.barcode}`.toLowerCase().includes(term));
  const needsReview = fields.filter(([field]) => !draft[field].trim() ||
    (analysis?.draft.field_confidence?.[field] ?? 1) < 0.8);
  const duplicate = draft.barcode.trim() && products.find(item => item.barcode === draft.barcode.trim() && item.id !== editing?.id);

  if (!key || !selected) return <>
    <View style={s.header}><Brand/><View style={s.fill}/>
      <Pressable accessibilityRole="button" style={[s.inline,{minHeight:44,flexShrink:1}]} onPress={onCustomer}>
        <Icon name="basket" size={18}/><Text style={s.label}>Shop as customer</Text>
      </Pressable>
    </View>
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    {busy || restoring ? <RowsSkeleton label="Loading your shops" photo/> : <MobileSignIn role="shopkeeper" onSignedIn={session => void unlock(session)} />}
    {!busy && !restoring && savedSession && <Button secondary label="Retry saved sign-in" onPress={() => void unlock(savedSession, false)} />}
    {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  </ScrollView></>;

  function replaceDraft(start:()=>void) {
    if (!hasDraft) { start(); return; }
    Alert.alert('Replace your product draft?', 'Unsaved edits will be lost.', [
      {text:'Keep draft',style:'cancel'}, {text:'Replace',onPress:start,style:'destructive'},
    ]);
  }

  const currentDay = summary?.sales_week?.slice(-1)[0];
  function productField(field:keyof Draft) {
    const label = fields.find(([name])=>name===field)![1];
    const confidence = analysis?.draft.field_confidence?.[field];
    return <View style={{gap:5}}>
      <Field label={label} editable={!busy} value={draft[field]}
        keyboardType={field==='quantity'||field==='price'?'decimal-pad':'default'}
        onChangeText={value=>setDraft(current=>({...current,[field]:value}))}/>
      {confidence!==undefined && <Text style={h.detail}>AI confidence {Math.round(confidence*100)}%</Text>}
    </View>;
  }
  return <>
    <SellerHeader shop={selected} unread={!!notices.length || !!summary?.pickup_waiting} disabled={busy}
      onMenu={choice=>{ Keyboard.dismiss(); setMenu(menu===choice ? undefined : choice); }}/>
    {pickupAlerts.render(id=>viewOrders('Placed',id))}
    <ScrollView ref={scroll} key={shopId+'-'+tab+(tab==='Pickup orders'?orderPage:'')}
      contentContainerStyle={[s.content,{paddingTop:8,paddingBottom:navHeight+28}]} keyboardShouldPersistTaps="handled"
      onScrollBeginDrag={bar.beginDrag} onScroll={bar.onScroll} scrollEventThrottle={16}
      refreshControl={tab!=='Add product' && tab!=='Shop' && tab!=='Assistant' && tab!=='WhatsApp requests' ?
        <RefreshControl refreshing={false} enabled={!busy && !loading} colors={[green]} onRefresh={()=>setRefresh(v=>v+1)}/> : undefined}>
      {tab!=='Home' && tab!=='WhatsApp requests' && <View style={s.row}>
        <View style={[s.inline,s.fill]}>
          <IconButton label="Back to overview" name="back" disabled={busy} onPress={()=>go('Home')}/>
          <Text style={[s.title,{fontSize:24}]}>{editing && tab==='Add product'?'Edit product':tab==='Assistant'?'Shop assistant':tab==='Shop'?'My shop':tab}</Text>
        </View>
        {tab==='Inventory' && <IconButton name="sparkles" label="Update stock with assistant" disabled={busy} onPress={()=>go('Assistant')}/>}
      </View>}
      {!!message && <Text accessibilityLiveRegion="polite" style={s.notice}>{message}</Text>}
    {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {loadFailed && tab !== 'Add product' && <Button secondary label="Retry" icon="refresh"
      disabled={busy || loading} onPress={() => setRefresh(value => value + 1)}/>}
    {tab==='Home' && <SellerHome summary={summary} loading={loading} counts={counts}
      missingPin={selected.latitude==null || selected.longitude==null} go={go}
      filter={status=>{go('Inventory'); setStockFilter(status);}} orders={viewOrders}
      mic={()=>go('Assistant',true)} scan={()=>replaceDraft(()=>{resetCapture(); go('Add product'); void capture(false,true);})}/>}
    {tab==='Assistant' && active && !loadFailed && (loading ? <RowsSkeleton label="Loading product names" count={1}/> :
      <StockAssistant key={selected.id} products={products} autoListen={autoListen} busy={busy}
        create={command=>replaceDraft(()=>createFromCommand(command))} save={rows=>void applyChanges(rows)} go={go}/>)}
    {tab==='Restock list' && !loadFailed && (loading ? <RowsSkeleton label="Checking stock and sales"/> :
      <RestockList rows={restock} edit={p=>replaceDraft(()=>editProduct(p))}/>)}
    {tab==='Sales' && <>
      {loading && !sales.length ? <RowsSkeleton label="Loading sales"/> : <>
        {summary && <View style={h.hero}>
          <View style={{padding:18,gap:5}}><Text style={h.soft}>All completed sales</Text>
            <Text style={h.amount}>{rupees(summary.sales_revenue)}</Text>
            <Text style={h.caption}>{summary.total_customers} {summary.total_customers===1?'customer':'customers'}</Text></View>
        </View>}
        {currentDay && <View style={h.group}>
          {summary?.sales_week?.slice().reverse().map(day=><View key={day.date} style={[s.row,h.action,{minHeight:44}]}>
            <Text style={s.muted}>{day===currentDay?'Today':day.date}</Text>
            <Text style={s.label}>{rupees(day.revenue)}</Text>
          </View>)}
        </View>}
        <Text style={s.subtitle}>Recent transactions</Text>
        {sales.length ? <View style={h.group}>{sales.map(sale=><View style={[s.row,h.action]} key={sale.id}>
          <View style={s.fill}><Text style={s.label}>{sale.quantity} × {sale.product_name}</Text>
            <Text style={h.detail}>{new Date(/(Z|[+-]\d\d:\d\d)$/.test(sale.purchased_at) ? sale.purchased_at : sale.purchased_at+'Z').toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})} · {sale.payment_method.toUpperCase()} · {sale.status}</Text></View>
          <Text style={s.label}>{rupees(sale.total_amount)}</Text>
        </View>)}</View> : !error && <Text style={s.notice}>No transactions yet.</Text>}
      </>}
    </>}
    {tab==='Label drafts' && <>
      <Text style={s.muted}>Resume a scanned product. Review stock, price and expiry before saving.</Text>
      {loading ? <RowsSkeleton label="Loading recent label drafts"/> : pending.length ?
        <View style={h.group}>{pending.map(row=><ActionRow key={row.id} title={row.draft.name || 'Unlabelled product'}
          detail={row.draft.provider_mode==='demo' ? 'Demo scan · Enter details manually' : row.draft.brand || 'Review details'} icon="image"
          onPress={()=>replaceDraft(()=>{resetCapture(); fillAnalysis({analysis_id:row.id,draft:row.draft}); go('Add product');})}/>)}</View>
        : !error && <Text style={s.notice}>No recent labels awaiting review.</Text>}
    </>}
    {tab==='Shop' && <>
      <View style={s.panel}>
        <View style={s.inline}><Icon name="store"/><Text style={s.subtitle}>{selected.name}</Text></View>
        {shops.length>1 && <StorePicker shops={shops} shopId={shopId} onChange={switchShop}/>}
        <View style={s.row}><Text style={s.label}>Read new pickups aloud</Text>
          <Switch accessibilityLabel="Read new pickups aloud" value={audio} onValueChange={setAudio} trackColor={{true:green}}/></View>
      </View>
      <View style={h.group}>
        <ActionRow icon="receipt" title="Sales & transactions" onPress={()=>go('Sales')}/>
        <ActionRow icon="check" title="Payments & payouts" onPress={()=>go('Payments')}/>
        <ActionRow icon="camera" title="Label drafts" onPress={()=>go('Label drafts')}/>
        {dashboardUrl && <ActionRow icon="arrow" title="Open web dashboard" onPress={()=>void Linking.openURL(dashboardUrl).catch(handleError)}/>}
      </View>
      <WhatsAppSettings key={'wa'+selected.id} token={key} shop={selected.id}/>
      <PickupPin key={selected.id} shop={selected} token={key}
        saved={point=>setShops(current=>current.map(shop=>shop.id===selected.id ? {...shop,...point} : shop))}/>
      <View style={h.group}>
        <ActionRow icon="basket" title="Shop as customer" onPress={onCustomer}/>
        <ActionRow icon="logout" title="Sign out" warning onPress={signOut}/>
      </View>
    </>}
    {tab==='Inventory' && <>
      {loading && !products.length ? <RowsSkeleton label="Loading inventory" photo/> : <>
        <Field label={'Search '+products.length+' products'} placeholder="Name, barcode, brand or category" value={query}
          onChangeText={value=>{setQuery(value); setShown(25);}}/>
        <Options options={[...stockFilters]} value={stockFilter} onChange={value=>{setStockFilter(value as StockFilter); setShown(25);}}/>
        <View style={h.group}>
          <ActionRow title="Update several products" detail="Speak or type stock and price changes" icon="sparkles" onPress={()=>go('Assistant')}/>
          <ActionRow title="Restock list" icon="checklist" onPress={()=>go('Restock list')}/>
        </View>
        {!!filtered.length && <View style={h.group}>{filtered.slice(0,shown).map(({product:p,flags})=>
          <Pressable key={p.id} disabled={busy || loading} accessibilityRole="button" accessibilityLabel={'Edit '+p.name}
            onPress={()=>replaceDraft(()=>editProduct(p))} style={({pressed})=>[s.row,h.action,pressed && s.pressed]}>
            <ProductPhoto product={p} size={46}/>
            <View style={[s.fill,{gap:3}]}><Text style={s.label}>{p.name}</Text>
              <Text style={h.detail}>{p.quantity ?? 'Unknown'} {p.unit} · {p.category}</Text>
              {!!flags.length && <Text style={[h.detail,{color:'#9E4713'}]}>{flags.join(' · ')}{p.expiry_date?' · '+p.expiry_date:''}</Text>}
            </View>
            <Text style={s.label}>{p.price===null?'Unset':rupees(p.price)}</Text><Icon name="edit" size={18}/>
          </Pressable>)}</View>}
        {!filtered.length && !loading && !error && <Text style={s.notice}>{products.length?'No products match.':'Tap Add to list your first product.'}</Text>}
      </>}
      {filtered.length > shown && <Button secondary label="Show more products" onPress={() => setShown(value => value + 25)} />}
      <Button secondary label="Refresh inventory" onPress={() => setRefresh(value => value + 1)} />
    </>}
    {tab === 'Add product' && <>
      {editing && shopId && <GalleryEditor product={editing} key={editing.id} token={key} shop={shopId}
        busy={busy} setBusy={setBusy} onSave={updated=>{
          setEditing(previous=>previous && {...previous,photos:updated.photos,image_url:updated.image_url});
          setProducts(list=>list.map(item=>item.id===updated.id?updated:item));
        }}/>}
      {!editing && (!analysis || !!images.length) && <View style={h.assistant}>
        <View style={s.inline}><Icon name="sparkles"/><Text style={s.subtitle}>Fill from a label</Text></View>
        <Text style={h.hint}>Add up to three photos you can publish. The first is primary. If you analyse a label, only the first photo is published.</Text>
        <View style={s.wrapRow}>
          <Button secondary icon="camera" label="Camera" disabled={busy || images.length >= 3} onPress={() => void capture()} />
          <Button secondary icon="image" label="Gallery" disabled={busy || images.length >= 3} onPress={() => void capture(true)} />
        </View>
        {images.length > 0 && <View style={s.wrapRow}>{images.map((image, index) => <View key={`${index}-${image.uri}`}>
          <Image source={{ uri:image.uri }} style={s.photo} resizeMode="contain" />
          {index===0 ? <Text style={s.label}>Primary</Text> : <Button secondary label="Make primary" disabled={busy}
            onPress={()=>{setImages([image,...images.filter(i=>i!==image)]);setAnalysis(undefined);}}/>}
          <Button secondary label="Remove" disabled={busy}
            onPress={()=>{setImages(images.filter(i=>i!==image));setAnalysis(undefined);}}/>
        </View>)}</View>}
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
        <Text style={h.detail}>This draft is linked to your saved scan.</Text>
      </View>}
      {productField('name')}
      <View style={s.row}>
        <View style={s.fill}>{productField('quantity')}</View>
        <View style={s.fill}>{productField('price')}</View>
      </View>
      <View style={{gap:6}}>
        {productField('unit')}
        <Options options={['pieces','kg','g','ltr','ml']} value={draft.unit}
          onChange={unit=>{if (!busy) setDraft(current=>({...current,unit}));}}/>
        <Text style={h.detail}>Price per selling unit. Use kg or ltr for quarter units, or type a pack size like 500 g pack.</Text>
      </View>
      {productField('category')}
      {!!category && <Button label={'Use suggested category · '+category} secondary icon="sparkles"
        disabled={busy} onPress={()=>setDraft(current=>({...current,category}))}/>}
      {productField('expiry_date')}
      <Pressable accessibilityRole="button" accessibilityState={{expanded:detailsOpen}} style={[s.row,h.action]}
        onPress={()=>setDetailsOpen(!detailsOpen)}>
        <Text style={s.label}>Brand, barcode, batch & notes</Text><Icon name={detailsOpen?'up':'down'}/>
      </Pressable>
      {detailsOpen && <>
        {productField('brand')}{productField('barcode')}{productField('batch_number')}{productField('quality_note')}
      </>}
      {!!duplicate && <Text style={s.notice}>This barcode is also on {duplicate.name}. Check for a duplicate before saving.</Text>}
      <Button label={busy ? 'Working…' : editing ? 'Save product changes' : 'Save verified product'} disabled={busy} onPress={() => void save()} />
      {hasDraft && <Button secondary disabled={busy} label={editing?'Cancel edit':'Clear draft'}
        onPress={()=>{resetCapture(); if (editing) go('Inventory');}}/>}
      {editing && <Button secondary icon="trash" disabled={busy} label="Archive product" onPress={()=>Alert.alert(
        'Archive product?',editing.name,[{text:'Keep product',style:'cancel'},
          {text:'Archive',style:'destructive',onPress:()=>void archiveProduct(editing)}])}/>}
    </>}
    {tab==='WhatsApp requests' && <WhatsAppInbox key={selected.id} shop={selected.id} token={key}
      back={()=>go('Pickup orders')} onExpired={handleError}/>}
    {tab === 'Pickup orders' && <>
      <Button secondary icon="store" label="WhatsApp requests" onPress={()=>go('WhatsApp requests')}/>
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
        {order.source==='whatsapp' && <>
          <Text style={s.muted}>WhatsApp · {order.pickup_at && when(order.pickup_at)}</Text>
          <OrderShare token={key} id={order.id}/>
        </>}
        <Text style={s.muted}>{paymentLabel(order)}</Text>
        <OrderPhotos items={order.items}/>
        {order.status === 'awaiting_payment' && <View style={s.wrapRow}>
          <Button secondary disabled={busy || loading} label="Check payment" onPress={() => void updateOrder(order, 'refresh')} />
          <Button secondary disabled={busy || loading} label="Cancel unpaid order" onPress={()=>Alert.alert('Cancel unpaid order?',order.code,[
            {text:'Keep order',style:'cancel'},{text:'Cancel order',style:'destructive',onPress:()=>void updateOrder(order,'cancelled')},
          ])} />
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
    </ScrollView>
    {menu && <View style={[StyleSheet.absoluteFill,{bottom:navHeight,zIndex:4}]}>
      <Pressable style={[StyleSheet.absoluteFill,{backgroundColor:'#102E2338'}]} accessibilityRole="button"
        accessibilityLabel="Close menu" onPress={()=>setMenu(undefined)}/>
      <View style={[s.panel,{margin:14,marginTop:60,maxHeight:'80%',elevation:7}]}>
        <View style={s.row}><Text style={s.subtitle}>{menu==='Account'?'Shopkeeper account':'Pickup notifications'}</Text>
          <IconButton name="close" label="Close" onPress={()=>setMenu(undefined)}/></View>
        <ScrollView keyboardShouldPersistTaps="handled">
          {menu==='Account'?<>
            <Text style={s.label}>{savedSession?.account.full_name}</Text>
            <StorePicker shops={shops} shopId={shopId} onChange={switchShop}/>
            <ActionRow icon="store" title="My shop" onPress={()=>go('Shop')}/>
            <ActionRow icon="basket" title="Shop as customer" onPress={()=>{setMenu(undefined); onCustomer();}}/>
            <ActionRow icon="logout" title="Sign out" warning onPress={signOut}/>
          </>:<>
            {!notices.length && <Text style={s.muted}>{summary?.pickup_waiting ? summary.pickup_waiting+' orders to pack':'No new alerts'}</Text>}
            {notices.map(n=><ActionRow key={n.id} icon="receipt" title={n.body}
              onPress={()=>{pickupAlerts.dismissNotification(n.id); viewOrders('Placed',n.shopId);}}/>)}
            <ActionRow title="View orders" icon="basket" onPress={()=>go('Pickup orders')}/>
          </>}
        </ScrollView>
      </View>
    </View>}
    <Animated.View pointerEvents={bar.visible?'auto':'none'} importantForAccessibility={bar.visible?'auto':'no-hide-descendants'}
      style={{position:'absolute',left:0,right:0,bottom:0,zIndex:5,opacity:bar.progress,
        transform:[{translateY:bar.progress.interpolate({inputRange:[0,1],outputRange:[navHeight,0]})}]}}>
      <SellerNav page={tab} go={go} disabled={busy}/>
    </Animated.View>
  </>;
}
