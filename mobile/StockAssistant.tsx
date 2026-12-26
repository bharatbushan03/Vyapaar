import React, {useEffect, useRef, useState} from 'react';
import {Keyboard, PermissionsAndroid, Pressable, Share, Text, View} from 'react-native';
import {assistant} from './Assistant';
import {errorMessage, rupees, type Product} from './api';
import {Button, Field, Icon, Options, styles as s, green} from './ui';
import {h, type Page} from './SellerHome';
import {inventoryReport, localCommands, planChanges, type Command, type Proposal} from './sellerStock';

export function StockAssistant({products, autoListen, busy, save, create, go}:{
  products:Product[]; autoListen:boolean; busy:boolean; save:(batch:Proposal[])=>void;
  create:(command:Command)=>void; go:(page:Page)=>void;
}) {
  const [text,setText] = useState('');
  const [language,setLanguage] = useState('English');
  const [listening,setListening] = useState(false);
  const [error,setError] = useState('');
  const [draft,setDraft] = useState<ReturnType<typeof planChanges>>();
  const revision = useRef(0);

  function preview(input:string) {
    Keyboard.dismiss();
    setError('');
    setText(input);
    setDraft(planChanges(localCommands(input), products));
  }
  function stop() {
    revision.current++;
    assistant.stopStock?.();
    setListening(false);
  }
  async function listen() {
    Keyboard.dismiss();
    const id = ++revision.current;
    setListening(true); setError(''); setDraft(undefined);
    try {
      if (!assistant.listenStock) throw new Error('Type your request on this version of the app.');
      const mic = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
      if (!(await PermissionsAndroid.check(mic)) && (await PermissionsAndroid.request(mic))!=='granted') {
        throw new Error('Allow microphone access or type your changes.');
      }
      if (id!==revision.current) return;
      const input = await assistant.listenStock(language==='Hindi'?'hi-IN':'en-IN');
      if (id===revision.current) preview(input);
    } catch (failure) {
      if (id===revision.current && (failure as {code?:string})?.code!=='STOP') setError(errorMessage(failure));
    } finally { if (id===revision.current) setListening(false); }
  }
  useEffect(()=>{
    if (autoListen) void listen();
    return ()=>{ revision.current++; assistant.stopStock?.(); };
  },[]);
  const example = products.find(p=>p.quantity!==null && /^(kg|ltr|pieces)$/i.test(p.unit) && !/\d/.test(p.name));
  const samples = language==='Hindi'
    ? ['5 किलो चावल जोड़ो','दूध का दाम 55 करो','आलू का स्टॉक 8 किलो करो']
    : [example ? 'Add 5 '+example.unit+' '+example.name : 'Add 5 kg rice','Set milk price to 55','New 12 pieces bread at 40'];
  return <>
    <View style={h.assistant}>
      <View style={s.row}>
        <View style={s.fill}><Text style={s.subtitle}>{listening?'Listening…':'Update stock by voice'}</Text>
          <Text style={h.hint}>Dictation runs on supported phones.</Text></View>
        <Pressable accessibilityRole="button" disabled={busy} accessibilityLabel={listening?'Stop dictation':'Start dictation'}
          onPress={()=>listening?stop():void listen()} style={h.mic}><Icon name={listening?'close':'mic'} color="white" size={23}/></Pressable>
      </View>
      <Options options={['English','Hindi']} value={language} onChange={value=>{stop(); setLanguage(value);}}/>
    </View>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Field label="Stock and price changes" placeholder={samples[0]} editable={!busy} multiline maxLength={500}
      style={[s.input,{minHeight:88,textAlignVertical:'top'}]} onFocus={stop} value={text}
      onChangeText={value=>{setText(value); setDraft(undefined); setError('');}}/>
    {!draft && <Button icon="sparkles" label="Review changes" disabled={!text.trim()||listening||busy} onPress={()=>preview(text)}/>}
    {draft?.issues.map((issue,i)=><Text key={i} style={s.error}>{issue}</Text>)}
    {draft?.create && <Button label="Review new product" icon="plus" disabled={busy} onPress={()=>create(draft.create!)}/>}
    {!!draft?.proposals.length && <>
      <Text style={s.subtitle}>Review before saving</Text>
      <View style={h.group}>{draft.proposals.map(({product:p,changes:c})=>
        <View key={p.id} style={[h.action,{gap:4}]}>
          <Text style={s.label}>{p.name} · {p.unit}</Text>
          {c.quantity!==undefined && <Text style={s.muted}>Stock  {p.quantity ?? 'Unset'} → {c.quantity} {p.unit}</Text>}
          {c.price!==undefined && <Text style={s.muted}>Price  {p.price===null?'Unset':rupees(p.price)} → {rupees(c.price)}</Text>}
        </View>)}</View>
      <Button label={busy?'Saving…':'Save changes ('+draft.proposals.length+')'} disabled={busy} onPress={()=>save(draft.proposals)}/>
      <Button label="Discard" secondary disabled={busy} onPress={()=>{setText(''); setDraft(undefined);}}/>
    </>}
    {!draft?.proposals.length && !draft?.create && <>
      <Text style={s.muted}>Use the full product name. Add up to 10 updates, one per line. Tap an example to edit it.</Text>
      <View style={h.group}>{samples.map(sample=><Pressable key={sample} disabled={busy || listening}
        style={[s.row,{paddingVertical:14}]} accessibilityRole="button" onPress={()=>{setText(sample);setDraft(undefined);}}>
        <Text style={[s.label,{color:green}]}>{sample}</Text><Icon name="edit" size={17}/>
      </Pressable>)}</View>
      <Button secondary icon="checklist" label="Build restock list" onPress={()=>go('Restock list')}/>
    </>}
  </>;
}

export function RestockList({rows,edit}:{
  rows:ReturnType<typeof inventoryReport>['restock']; edit:(product:Product)=>void;
}) {
  const [error,setError] = useState('');
  const [skip,setSkip] = useState<number[]>([]);
  const selected = rows.filter(r=>!skip.includes(r.product.id));
  async function share() {
    const lines = selected.map(({product:p,suggested})=>
      [p.brand,p.name].filter(Boolean).join(' ')+(suggested?' — '+suggested+' '+p.unit:' — confirm quantity ('+p.unit+')'));
    try { await Share.share({message:['Restock list',...lines].join('\n')}); }
    catch (failure) { setError(errorMessage(failure)); }
  }
  return <>
    <Text style={s.muted}>Suggested amounts cover the last 7 days of completed sales after subtracting stock on hand. Check items without a suggested amount before ordering.</Text>
    {rows.length ? <>
      <Button label={'Share list ('+selected.length+')'} icon="checklist" disabled={!selected.length} onPress={()=>void share()}/>
      {!!error && <Text style={s.error}>{error}</Text>}
      <View style={h.group}>{rows.map(({product:p,suggested,sold})=>{
        const checked = !skip.includes(p.id);
        return <View key={p.id} style={[s.row,h.action]}>
          <Pressable style={[s.inline,s.fill,{gap:12}]} accessibilityRole="checkbox" accessibilityState={{checked}}
            onPress={()=>setSkip(prev=>checked?[...prev,p.id]:prev.filter(id=>id!==p.id))}>
            <View style={{borderWidth:1,borderColor:green,borderRadius:6,width:24,height:24,alignItems:'center',justifyContent:'center',
              backgroundColor:checked?green:'white'}}>{checked && <Icon name="check" color="white" size={16}/>}</View>
            <View style={[s.fill,{gap:4}]}>
              <Text style={s.label}>{p.name}</Text>
              <Text style={h.detail}>{p.quantity} {p.unit} left{sold?' · '+sold+' sold':''}</Text>
              <Text style={[s.label,{color:green}]}>{suggested?'Order '+suggested+' '+p.unit:'Confirm quantity'}</Text>
            </View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={'Edit '+p.name} onPress={()=>edit(p)} style={s.iconButton}><Icon name="edit" size={18}/></Pressable>
        </View>;
      })}</View>
    </> : <Text style={s.notice}>No products need restocking right now.</Text>}
  </>;
}
