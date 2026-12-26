import React, {useEffect, useState} from 'react';
import {Alert, Clipboard, Linking, Pressable, Share, Switch, Text, View} from 'react-native';
import {api, errorMessage, rupees, type Order} from './api';
import {Button, Field, Icon, IconButton, Options, green, styles as s} from './ui';
import {RowsSkeleton} from './Skeleton';
import {endpoint, labels, originalAmounts, revision, when, type Channel, type Created, type Draft, type ShareMessage, type Summary} from './whatsappData';

async function openChat(data:ShareMessage) {
  if (!data.url.startsWith('https://wa.me/')) throw new Error('Invalid WhatsApp link.');
  await Linking.openURL(data.url);
}

export function WhatsAppSettings({token,shop}:{token:string;shop:number}) {
  const path='/whatsapp/shops/'+shop;
  const [channel,set]=useState<Channel>();
  const [busy,work]=useState(false);
  const [error,fail]=useState('');
  const [notice,notify]=useState('');
  const [version,retry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    fail('');
    api<Channel>(path,{signal:controller.signal},token).then(set).catch(e=>{
      if (!controller.signal.aborted) fail(errorMessage(e));
    });
    return ()=>controller.abort();
  },[path,token,version]);
  async function save() {
    if (!channel || busy) return;
    work(true); fail(''); notify('');
    try {
      set(await api<Channel>(path,{method:'PUT',body:JSON.stringify({number:channel.number,enabled:channel.enabled})},token));
      notify('Settings saved.');
    } catch(e) {fail(errorMessage(e));} finally {work(false);}
  }
  if (!channel && !error) return <RowsSkeleton label="Loading WhatsApp settings" count={1}/>;
  return <View style={s.panel}>
    <View style={s.row}><Text style={s.subtitle}>WhatsApp ordering</Text>
      {channel && <Switch accessibilityLabel="WhatsApp ordering" trackColor={{true:green}} disabled={busy} value={channel.enabled}
        onValueChange={enabled=>{notify('');set({...channel,enabled});}}/>}</View>
    {channel && <>
      <Text style={s.muted}>Use a registered business number. Customers see it when preparing a request.</Text>
      <Field label="Business number with country code" value={channel.number} keyboardType="phone-pad"
        maxLength={33} placeholder="+91 98765 43210" editable={!busy}
        onChangeText={number=>{notify('');set({...channel,number});}}/>
      <Button label={busy?'Saving…':'Save WhatsApp settings'} disabled={busy} onPress={()=>void save()}/>
      <Text style={s.label}>Storefront link · published shops only</Text>
      <Text selectable style={s.muted}>{channel.storefront_url}</Text>
      <View style={s.wrapRow}>
        <Button secondary label="Copy link" onPress={()=>{Clipboard.setString(channel.storefront_url);notify('Link copied.');}}/>
        <Button secondary label="Share store" icon="arrow" onPress={()=>void Share.share({message:channel.storefront_url}).catch(e=>fail(errorMessage(e)))}/>
      </View>
    </>}
    {!!notice && <Text style={s.notice}>{notice}</Text>}
    {!!error && <Text style={s.error}>{error}</Text>}
    {!channel && <Button secondary label="Retry" onPress={()=>retry(v=>v+1)}/>}
  </View>;
}

export function RequestBasket({shop,token,items,disabled,login,view,onError,onBusy}:{
  shop:number;token?:string;items:{product_id:number;quantity:number}[];disabled:boolean;
  login:()=>void;view:()=>void;onError:(e:unknown)=>void;onBusy:(busy:boolean)=>void;
}) {
  const [time,setTime]=useState('1 hour');
  const [draft,show]=useState<Created>();
  const [sending,work]=useState(false);
  const times:Record<string,number>={'30 min':30,'1 hour':60,'2 hours':120,'3 hours':180,'6 hours':360,'Tomorrow':1440};

  async function request() {
    if (disabled || sending) return;
    if (!token) {login();return;}
    work(true);onBusy(true);
    try {
      const data=draft ?? await api<Created>('/whatsapp/drafts',{method:'POST',body:JSON.stringify({
        shop_id:shop,items,pickup_at:new Date(Date.now()+times[time]*60000).toISOString(),
      })},token);
      show(data);
      await openChat(data.share);
    } catch(e){onError(e);} finally {work(false);onBusy(false);}
  }
  return <View style={[s.panel,{backgroundColor:'#EDF7EF'}]}>
    <View style={s.inline}><Icon name="store"/><Text style={s.subtitle}>Request a pickup</Text></View>
    <Text style={s.muted}>Review the message and press Send in WhatsApp. Stock is held only when you confirm the shop’s offer.</Text>
    {!token && <Text style={s.label}>Sign in to choose a pickup time.</Text>}
    {token && !draft && <>
      <Text style={s.label}>Pickup in</Text>
      <Options options={Object.keys(times)} value={time} onChange={v=>{if(!sending)setTime(v);}}/>
    </>}
    {draft && <Text style={s.label}>Draft #{draft.reference} · {rupees(draft.total)} · {when(draft.pickup_at)}</Text>}
    <Button disabled={disabled || sending} label={sending?'Checking stock…':draft?'Reopen WhatsApp':'Order via WhatsApp'} onPress={()=>void request()}/>
    {draft && <Button secondary label="Review my requests" onPress={view}/>}
  </View>;
}

export function OrderShare({token,id}:{token:string;id:string}) {
  const [error,fail]=useState('');
  const [busy,work]=useState(false);
  async function send() {
    if (busy) return;
    work(true);fail('');
    try {
      const data=await api<ShareMessage>('/whatsapp/orders/'+id+'/message',{},token);
      await openChat(data);
    } catch(e){fail(errorMessage(e));} finally {work(false);}
  }
  return <>
    <Button secondary label="Share status via WhatsApp" onPress={()=>void send()} disabled={busy}/>
    {!!error && <Text style={s.error}>{error}</Text>}
  </>;
}

export function WhatsAppInbox({token,shop,back,onOrder,onExpired}:{
  token:string;shop?:number;back:()=>void;onOrder?:(order:Order,draft:Draft)=>void;onExpired:(e:unknown)=>void;
}) {
  const [rows,set]=useState<Summary[]>([]);
  const [draft,select]=useState<Draft>();
  const [edits,edit]=useState<Record<number,string>>({});
  const [loading,load]=useState(true);
  const [busy,work]=useState(false);
  const [error,fail]=useState('');
  const [closed,archive]=useState(false);
  const [offset,page]=useState(0);
  const [version,refresh]=useState(0);
  const [mode,pay]=useState('Pay on collection');
  const [phone,number]=useState('');
  const [share,prepared]=useState<ShareMessage>();
  const [id,open]=useState('');
  const seller=!!shop;
  function display(data:Draft) {
    select(data);edit(originalAmounts(data));prepared(undefined);
  }
  function problem(e:unknown) {
    if ((e as {status?:number})?.status===401) onExpired(e);
    else fail(errorMessage(e));
  }
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    load(true);fail('');set([]);select(undefined);
    const url='/whatsapp/drafts?offset='+offset+'&closed='+closed+'&limit=11'+(shop?'&shop_id='+shop:'');
    const task=id ? api<Draft>(endpoint(id),{signal},token).then(data=>{if(!signal.aborted)display(data);}) :
      api<Summary[]>(url,{signal},token).then(data=>{if(!signal.aborted)set(data);});
    task.catch(e=>{if (!signal.aborted) problem(e);}).finally(()=>{if (!signal.aborted)load(false);});
    return ()=>controller.abort();
  },[token,shop,id,closed,offset,version]);

  async function action(which:'share'|'reject'|'accept'|'revise'|'confirm') {
    if (!draft || busy) return;
    work(true); fail('');
    const base=endpoint(draft.id);
    try {
      if (which==='share') {
        const data=share ?? await api<ShareMessage>(base+'/share',{method:'POST'},token);
        prepared(data); await openChat(data);
      } else if (which==='confirm') {
        const online=mode==='Pay online';
        const order=await api<Order>(base+'/confirm',{method:'POST',body:JSON.stringify({
          version:draft.version,payment_mode:online?'online':'pickup',payment_phone:online?phone:undefined,
        })},token);
        display({...draft,status:'confirmed',order}); onOrder?.(order,draft);
      } else {
        const items=which==='revise'?revision(draft,edits):undefined;
        if (items && !items.length) throw new Error('Keep one item or decline the basket.');
        display(await api<Draft>(base+'/review',{method:'POST',body:JSON.stringify({
          action:which,version:draft.version,items,
        })},token));
      }
    } catch(e){problem(e);} finally {work(false);}
  }

  const active=!!draft && ['pending','accepted','revision_requested'].includes(draft.status);
  const offer=active && draft.status!=='pending';
  return <>
    <View style={s.row}>
      <IconButton name="back" label="Back" disabled={busy} onPress={()=>id?open(''):back()}/>
      <Text style={s.subtitle}>{id?'Basket review':'WhatsApp requests'}</Text>
      <IconButton name="refresh" label="Refresh requests" disabled={busy||loading} onPress={()=>refresh(v=>v+1)}/>
    </View>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {!id && <>
      <Text style={s.muted}>A draft does not mean a message was sent. Only confirmed orders reserve stock.</Text>
      <Options options={['Open','Past requests']} value={closed?'Past requests':'Open'} onChange={v=>{archive(v!=='Open');page(0);}}/>
    </>}
    {loading ? <RowsSkeleton label="Checking WhatsApp requests"/> : !id ? <>
      {rows.slice(0,10).map(row=><Pressable accessibilityRole="button" key={row.id} onPress={()=>{open(row.id);pay('Pay on collection');number('');}}
        style={({pressed})=>[s.panel,pressed&&s.pressed]}>
        <View style={s.row}><Text style={s.subtitle}>{row.customer_name||row.shop_name}</Text><Icon name="chevron"/></View>
        <Text style={s.label}>#{row.reference} · {rupees(row.total)} · {when(row.pickup_at)}</Text>
        <Text style={s.badge}>{labels[row.status]}</Text>
      </Pressable>)}
      {!error && !rows.length && <Text style={s.notice}>No matching requests.</Text>}
      {offset>0 && <Button label="Previous" secondary onPress={()=>page(offset-10)}/>}
      {rows.length>10 && <Button label="Next" secondary onPress={()=>page(offset+10)}/>}
    </> : draft && <>
      <View style={s.panel}>
        <Text style={s.badge}>{labels[draft.status]}</Text>
        <Text style={s.subtitle}>{draft.shop_name} · #{draft.reference}</Text>
        {draft.customer && <Text selectable style={s.label}>{draft.customer.name} {draft.customer.phone}</Text>}
        <Text style={s.muted}>Pickup · {when(draft.pickup_at)}</Text>
        {active && <Text style={s.muted}>Review by {when(draft.expires_at)}</Text>}
      </View>
      {draft.order ? <View style={s.panel}>
        <Text style={s.subtitle}>{draft.order.code} · {rupees(draft.order.total)}</Text>
        <Text style={s.muted}>{draft.order.status.replace(/_/g,' ')} · {draft.order.items.map(i=>i.quantity+' × '+i.name).join(', ')}</Text>
        {seller ? <OrderShare token={token} id={draft.order.id}/> :
          <Button label="View receipt" onPress={()=>onOrder?.(draft.order!,draft)}/>}
      </View> : <>
        {draft.current?.map((line,i)=><View key={line.product_id} style={s.panel}>
          <View style={s.row}><Text style={s.subtitle}>{line.name}</Text><Text style={s.label}>{rupees(line.subtotal)}</Text></View>
          <Text style={s.muted}>Requested {draft.requested[i].quantity} {draft.requested[i].unit} · {rupees(draft.requested[i].price!)} each</Text>
          <Text style={s.label}>{line.price===null?'Unavailable':line.quantity
            ? line.quantity+' '+(line.quantity===1 && line.unit==='pieces'?'piece':line.unit)+' × '+rupees(line.price):'Removed'}</Text>
          {seller && <Text style={s.muted}>Stock · {line.stock} {line.unit}{line.price!==null?' · '+rupees(line.price)+' per '+line.unit:''}</Text>}
          {seller && active && <Field label="Offer quantity · 0 to remove" keyboardType="decimal-pad" editable={!busy}
            value={edits[line.product_id]} onChangeText={v=>edit({...edits,[line.product_id]:v})}/>}
        </View>)}
        <Text style={s.subtitle}>Current total · {rupees(draft.current_total ?? 0)}</Text>
        {active && (draft.changed || !draft.enough) && <Text style={s.error}>Price or stock changed. The shop needs to review again.</Text>}
        {active && seller && <>
          <Button label="Accept original quantities" disabled={busy} onPress={()=>void action('accept')}/>
          <Button secondary label="Propose revised quantities" disabled={busy} onPress={()=>void action('revise')}/>
          <Button secondary label="Decline request" disabled={busy} onPress={()=>Alert.alert('Decline request?',draft.reference,[
            {text:'Keep',style:'cancel'},{text:'Decline',style:'destructive',onPress:()=>void action('reject')},
          ])}/>
        </>}
        {((seller && offer) || (!seller && draft.status==='pending')) && <>
          <Text style={s.muted}>Review the recipient and press Send in WhatsApp.</Text>
          <Button disabled={busy} label={seller?'Share confirmation link':'Open WhatsApp request'} onPress={()=>void action('share')}/>
          {share && <Button secondary label="Share another way" onPress={()=>void Share.share({message:share.message}).catch(problem)}/>}
        </>}
        {!seller && offer && !draft.changed && draft.enough && <>
          <Options options={draft.online_payments?['Pay on collection','Pay online']:['Pay on collection']} value={mode} onChange={pay}/>
          {mode==='Pay online' && <Field label="10-digit payment number" keyboardType="phone-pad" value={phone} maxLength={10} onChangeText={number}/>}
          <Button label={'Confirm and reserve · '+rupees(draft.total)} disabled={busy} onPress={()=>void action('confirm')}/>
        </>}
      </>}
    </>}
  </>;
}
