'use client';

import {useEffect, useState} from 'react';
import {api, message, rupees, type Order} from '../lib/api';
import {endpoint, labels, originalAmounts, revision, when, type Channel, type Draft, type ShareMessage, type Summary} from '../lib/whatsapp';

export function Prepared({value}:{value:ShareMessage}) {
  return <div className="wa-prepared">
    <p>Check the recipient and press Send in WhatsApp. Vyapaar cannot verify delivery.</p>
    <a className="wa-primary" href={value.url} rel="noreferrer" target="_blank">Open WhatsApp ↗</a>
    <details><summary>Preview or copy message</summary><pre>{value.message}</pre></details>
  </div>;
}

export function ChannelSettings({token,shop}:{token:string;shop:number}) {
  const path='/whatsapp/shops/'+shop;
  const [data,set]=useState<Channel>();
  const [error,fail]=useState('');
  const [notice,notify]=useState('');
  const [busy,working]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    api<Channel>(path,{signal:controller.signal},token).then(set).catch(e=>{if (!controller.signal.aborted) fail(message(e));});
    return ()=>controller.abort();
  },[path,token]);

  async function save() {
    if (!data || busy) return;
    working(true); fail(''); notify('');
    try {
      set(await api<Channel>(path,{method:'PUT',body:JSON.stringify({enabled:data.enabled,number:data.number})},token));
      notify('WhatsApp settings saved.');
    } catch(e) {fail(message(e));} finally {working(false);}
  }
  async function copy(link:string) {
    try {await navigator.clipboard.writeText(link); notify('Store link copied.');}
    catch {fail('Select and copy the store link below.');}
  }
  return <section className="surface wa wa-panel">
    <h2>WhatsApp ordering</h2>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {data && <>
      <label className="wa-inline"><input type="checkbox" checked={data.enabled} disabled={busy}
        onChange={e=>{notify('');set({...data,enabled:e.target.checked});}}/> Offer WhatsApp ordering</label>
      <label>Business number with country code<input type="tel" placeholder="+91 98765 43210" maxLength={33}
        disabled={busy} value={data.number} onChange={e=>{notify('');set({...data,number:e.target.value});}}/></label>
      <p>Use a number registered with WhatsApp. Customers see it when preparing a request.</p>
      <div><button className="wa-primary" disabled={busy} onClick={save}>Save WhatsApp settings</button></div>
      <label>Published storefront<input readOnly value={data.storefront_url} onFocus={e=>e.target.select()}/></label>
      <div className="wa-actions">
        <button onClick={()=>copy(data.storefront_url)}>Copy link</button>
        <a target="_blank" rel="noreferrer" href={'https://wa.me/?text='+encodeURIComponent(data.storefront_url)}>Share via WhatsApp ↗</a>
        <a href={data.storefront_url} target="_blank" rel="noreferrer">Visit store ↗</a>
      </div>
    </>}
  </section>;
}

export function OrderShare({id,token}:{id:string;token:string}) {
  const [share,set]=useState<ShareMessage>();
  const [error,fail]=useState('');
  return <div className="wa">
    <button className="wa-link" onClick={()=>{fail(''); api<ShareMessage>('/whatsapp/orders/'+id+'/message',{},token)
      .then(set).catch(e=>fail(message(e)));}}>Prepare status message</button>
    {share && <Prepared value={share}/>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function Inbox({token,shop,initial,onConfirmed}:{token:string;shop?:number;initial?:string;onConfirmed?:(draftId:string)=>void}) {
  const [selected,select]=useState(initial);
  const [rows,set]=useState<Summary[]>([]);
  const [offset,page]=useState(0);
  const [closed,archive]=useState(false);
  const [reload,refresh]=useState(0);
  const [error,fail]=useState('');
  const [busy,working]=useState(true);
  useEffect(()=>{
    if (selected) return;
    const controller=new AbortController();
    const query='?limit=11&offset='+offset+'&closed='+closed+(shop?'&shop_id='+shop:'');
    working(true); fail(''); set([]);
    api<Summary[]>('/whatsapp/drafts'+query,{signal:controller.signal},token)
      .then(data=>{if (!controller.signal.aborted) set(data);})
      .catch(e=>{if (!controller.signal.aborted) fail(message(e));})
      .finally(()=>{if (!controller.signal.aborted) working(false);});
    return ()=>controller.abort();
  },[token,shop,offset,closed,reload,selected]);
  if (selected) return <div className="wa wa-stack">
    <div><button className="wa-link" onClick={()=>select(undefined)}>← All requests</button></div>
    <Review token={token} id={selected} seller={!!shop} onConfirmed={onConfirmed}/>
  </div>;
  return <section className="wa wa-panel surface">
    <div className="wa-row"><h2>{closed?'Past requests':'Open requests'}</h2>
      <button className="wa-link" onClick={()=>refresh(v=>v+1)}>Refresh</button></div>
    <p>Requests appear when drafted. Check WhatsApp for the sent message. Only confirmed orders reserve stock.</p>
    <div><button className="wa-link" onClick={()=>{archive(!closed);page(0);}}>{closed?'Open requests':'View past requests'}</button></div>
    {error && <p role="alert">{error}</p>}
    {busy ? <p>Loading requests…</p> : !rows.length && !error && <p>No matching requests.</p>}
    {rows.slice(0,10).map(r=><button className="wa-row wa-ticket" key={r.id} onClick={()=>select(r.id)}>
      <span><strong>{r.customer_name || r.shop_name} · #{r.reference}</strong><small>{when(r.pickup_at)}</small></span>
      <span>{rupees(r.total)}<small>{labels[r.status]} →</small></span>
    </button>)}
    <div className="wa-actions">
      {!!offset && <button disabled={busy} onClick={()=>page(offset-10)}>Previous</button>}
      {rows.length>10 && <button disabled={busy} onClick={()=>page(offset+10)}>Next</button>}
    </div>
  </section>;
}

export function Review({token,id,fragment,seller,onConfirmed}:{
  token:string;id?:string;fragment?:string;seller:boolean;onConfirmed?:(draftId:string)=>void;
}) {
  const [draft,set]=useState<Draft>();
  const [edits,edit]=useState<Record<number,string>>({});
  const [share,setShare]=useState<ShareMessage>();
  const [error,fail]=useState('');
  const [loading,working]=useState(false);
  const [reload,refresh]=useState(0);
  const [mode,pay]=useState('pickup');
  const [phone,number]=useState('');
  function display(data:Draft) {
    set(data); edit(originalAmounts(data)); setShare(undefined);
  }
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    working(true); fail('');
    const request=fragment ? api<Draft>('/whatsapp/resolve',{method:'POST',signal,body:JSON.stringify({token:fragment})},token) :
      api<Draft>(endpoint(id!),{signal},token);
    request.then(d=>{if (!signal.aborted) display(d);}).catch(e=>{if(!signal.aborted) fail(message(e));})
      .finally(()=>{if (!signal.aborted) working(false);});
    return ()=>controller.abort();
  },[id,fragment,token,reload]);

  async function act(action:'accept'|'reject'|'revise'|'confirm'|'share'|'pay'|'refresh') {
    if (loading || !draft) return;
    if (action==='reject' && !window.confirm('Decline this request?')) return;
    const base=endpoint(draft.id), version=draft.version;
    working(true); fail('');
    try {
      if (action==='share') {
        setShare(await api<ShareMessage>(base+'/share',{method:'POST'},token));
      } else if (action==='confirm') {
        const order=await api<Order>(base+'/confirm',{method:'POST',body:JSON.stringify({
          version,payment_mode:mode,payment_phone:mode==='online'?phone:undefined,
        })},token);
        display({...draft,order,status:'confirmed'}); onConfirmed?.(draft.id);
      } else if (action==='refresh') {
        const order=await api<Order>('/payments/orders/'+draft.order!.id+'/refresh',{method:'POST'},token);
        display({...draft,order});
      } else if (action==='pay') {
        const result=await api<{checkout_url?:string;order:Order}>('/payments/orders/'+draft.order!.id+'/checkout',
          {method:'POST'},token);
        display({...draft,order:result.order});
        if (result.checkout_url?.startsWith('https://')) window.location.assign(result.checkout_url);
      } else {
        const items=action==='revise'?revision(draft,edits):undefined;
        if (items && !items.length) throw new Error('Keep at least one item or decline this basket.');
        display(await api<Draft>(base+'/review',{method:'POST',body:JSON.stringify({action,version,items})},token));
      }
    } catch(e) { fail(message(e)); } finally {working(false);}
  }

  const active=draft && ['pending','accepted','revision_requested'].includes(draft.status);
  const offer=active && draft.status!=='pending';
  return <section className="wa wa-panel surface">
    <div className="wa-row"><h2>{draft?'Basket #'+draft.reference:'Basket review'}</h2>
      <button className="wa-link" disabled={loading} onClick={()=>refresh(v=>v+1)}>Refresh</button></div>
    {loading && !draft && <p>Checking request…</p>}
    {draft && <>
      <div className="wa-row"><strong>{draft.shop_name}</strong><span className="wa-tag">{labels[draft.status]}</span></div>
      {draft.customer && <strong>{draft.customer.name} {draft.customer.phone}</strong>}
      <p>Pickup · {when(draft.pickup_at)}{active && <><br/>Review by {when(draft.expires_at)}</>}</p>
      {draft.order ? <>
        <h3>Order {draft.order.code} · {rupees(draft.order.total)}</h3>
        <p>{draft.order.status.replace(/_/g,' ')} · {draft.order.payment_status?.replace(/_/g,' ')}</p>
        {draft.order.items.map(line=><p key={line.product_id}>{line.quantity} × {line.name} · {rupees(line.unit_price)}</p>)}
        {seller ? <OrderShare key={draft.order.status} token={token} id={draft.order.id}/> : draft.order.payment_status==='pending' &&
          <div className="wa-actions"><button disabled={loading} onClick={()=>act('pay')}>Continue to payment</button>
            <button disabled={loading} onClick={()=>act('refresh')}>Check payment</button></div>}
      </> : <>
        {draft.current?.map((line,i)=>{
          const original=draft.requested[i];
          return <div className="wa-row wa-line" key={line.product_id}>
            <div><strong>{line.name}</strong><small>Requested {original.quantity} {original.unit} at {rupees(original.price!)}</small>
              <small>{line.price===null?'Unavailable':rupees(line.price)+' / '+line.unit}
                {seller?' · '+line.stock+' in stock':''}</small></div>
            <div><strong>{line.quantity ? line.quantity+' × '+(line.price===null?'—':rupees(line.price)) : 'Removed'}</strong>
              {seller && active && <label>Offer<input type="number" aria-label={'Offer '+line.name} min={0} max={original.quantity}
                step="any" value={edits[line.product_id]??''} onChange={e=>edit({...edits,[line.product_id]:e.target.value})}/></label>}</div>
          </div>;
        })}
        <div className="wa-row"><strong>Current total</strong><strong>{rupees(draft.current_total ?? 0)}</strong></div>
        {active && (draft.changed || !draft.enough) && <p role="alert">Price or availability changed. The shop needs to review this basket again.</p>}
        {seller && active && <>
          <p>Accept the original quantities or reduce the offer. Use zero to leave an item out. The customer confirms before stock is held.</p>
          <div className="wa-actions">
            <button className="wa-primary" disabled={loading || draft.current?.some((line,i)=>
              line.price===null || (line.stock??0)<draft.requested[i].quantity)} onClick={()=>act('accept')}>Accept original</button>
            <button disabled={loading} onClick={()=>act('revise')}>Propose quantities</button>
            <button disabled={loading} onClick={()=>act('reject')}>Decline</button>
          </div>
        </>}
        {((seller && offer) || (!seller && draft.status==='pending')) && !share &&
          <button className="wa-primary" disabled={loading} onClick={()=>act('share')}>
            {seller?'Prepare confirmation link':'Prepare WhatsApp request'}</button>}
        {share && <Prepared value={share}/>}
        {!seller && offer && !draft.changed && draft.enough && <>
          <label>Payment<select value={mode} onChange={e=>pay(e.target.value)}>
            <option value="pickup">Pay on collection</option>{draft.online_payments && <option value="online">Pay online</option>}
          </select></label>
          {mode==='online' && <label>10-digit mobile number<input type="tel" maxLength={10} value={phone} onChange={e=>number(e.target.value)}/></label>}
          <button className="wa-primary" disabled={loading} onClick={()=>act('confirm')}>Confirm and reserve · {rupees(draft.total)}</button>
        </>}
      </>}
    </>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
