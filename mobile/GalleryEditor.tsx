import React, {useState} from 'react';
import {Image, Text, View} from 'react-native';
import {launchCamera, launchImageLibrary, type Asset} from 'react-native-image-picker';
import {api, errorMessage, Photo, Product} from './api';
import {Button, styles as s} from './ui';
import {ProductPhoto} from './ProductPhoto';

type Choice = {photo:Photo} | {file:Asset};

export function galleryBody(items:Choice[], shop:number, original:Photo[]) {
  const form=new FormData();
  form.append('shop_id',String(shop));
  form.append('expected',JSON.stringify(original.map(p=>p.id)));
  let n=0;
  const order=items.map(item=>{
    if ('photo' in item) return item.photo.id;
    const {uri,type,fileName}=item.file;
    form.append('files',{uri,type:type||'image/jpeg',name:fileName||'photo.jpg'} as unknown as Blob);
    return 'new:'+n++;
  });
  form.append('order',JSON.stringify(order));
  return form;
}

export function GalleryEditor({product,shop,token,busy,setBusy,onSave}:{
  product:Product; shop:number; token:string; busy:boolean; setBusy:(busy:boolean)=>void; onSave:(p:Product)=>void;
}) {
  const original=product.photos ?? [];
  const [selection,setSelection]=useState<Choice[]>();
  const [notice,setNotice]=useState('');
  const items:Choice[]=selection ?? original.map(photo=>({photo}));
  async function pick(camera:boolean, index?:number) {
    if (busy) return;
    setBusy(true); setNotice('');
    try {
      const options={mediaType:'photo',quality:0.9,maxHeight:2000,maxWidth:2000} as const;
      const response=camera ? await launchCamera(options)
        : await launchImageLibrary({...options,selectionLimit:index===undefined?6-items.length:1});
      if (response.errorCode) throw new Error(response.errorMessage || 'Could not open photos.');
      const files=response.assets?.filter(file=>file.uri).map(file=>({file}));
      if (!files?.length) return;
      const next=items.slice();
      next.splice(index ?? items.length,index===undefined?0:1,...files);
      setSelection(next);
    } catch(error) { setNotice(errorMessage(error)); }
    finally { setBusy(false); }
  }
  async function save() {
    if (busy || !selection) return;
    setBusy(true); setNotice('');
    try {
      const result=await api<Product>('/products/'+product.id+'/photos',{
        method:'PUT',body:galleryBody(selection,shop,original),
      },token);
      onSave(result); setSelection(undefined); setNotice('Photos saved.');
    } catch(error) { setNotice(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <View style={s.panel}>
    <Text style={s.subtitle}>Catalogue photos · {items.length}/6</Text>
    <Text style={s.muted}>Use photos you own or can publish. Save photos separately from stock changes.</Text>
    {items.map((item,i)=><View key={'photo' in item?item.photo.id:i} style={s.row}>
      {'photo' in item?<ProductPhoto product={{name:product.name,image_url:item.photo.url}} size={72}/>
        :<Image source={{uri:item.file.uri}} style={{width:72,height:72,borderRadius:10}} resizeMode="contain"/>}
      <View style={s.fill}>
        {i===0 ? <Text style={s.label}>Primary</Text> :
          <Button secondary label="Make primary" disabled={busy} onPress={()=>setSelection([item,...items.filter(x=>x!==item)])}/>}
        <View style={s.wrapRow}>
          <Button secondary label="Replace" disabled={busy} onPress={()=>void pick(false,i)}/>
          <Button secondary label="Remove" disabled={busy} onPress={()=>setSelection(items.filter(x=>x!==item))}/>
        </View>
      </View>
    </View>)}
    {items.length<6 && <View style={s.wrapRow}>
      <Button secondary icon="camera" label="Camera" disabled={busy} onPress={()=>void pick(true)}/>
      <Button secondary icon="image" label="Add photos" disabled={busy} onPress={()=>void pick(false)}/>
    </View>}
    {!!notice && <Text style={s.notice}>{notice}</Text>}
    {selection && <>
      <Button label="Save photos" disabled={busy} onPress={()=>void save()}/>
      <Button secondary label="Undo photo edits" disabled={busy} onPress={()=>{setSelection(undefined);setNotice('');}}/>
    </>}
  </View>;
}
