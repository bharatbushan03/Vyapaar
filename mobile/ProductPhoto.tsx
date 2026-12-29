import React, {useState} from 'react';
import {Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import {CatalogProduct, Order, rupees} from './api';
import {BACKEND_URL} from './backend';
import {Button, styles as s} from './ui';

function photoUrl(value?:string|null) {
  if (value?.startsWith('/api/v1/product-images/')) return BACKEND_URL.replace(/\/+$/,'') + value;
  return value?.startsWith('https://') ? value : undefined;
}

export function ProductPhoto({product, size=48}:{
  product:{name:string; image_url?:string|null}; size?:number;
}) {
  const uri = photoUrl(product.image_url);
  const [failed, setFailed] = useState<string>();
  return <View style={[styles.frame,{width:size,height:size}]}>
    {uri && failed!==uri
      ? <Image accessibilityLabel={product.name} source={{uri}} resizeMode="contain"
          style={StyleSheet.absoluteFill} onError={()=>setFailed(uri)} />
      : <Text style={styles.empty} accessibilityLabel={'No photo for '+product.name}>No photo</Text>}
  </View>;
}

export function OrderPhotos({items}:{items:Order['items']}) {
  return <View style={{gap:6}}>{items.map(item=><View key={item.product_id} style={s.row}>
    <ProductPhoto product={item} size={40}/>
    <Text style={[s.muted,s.fill]}>{item.quantity} × {item.name}</Text>
  </View>)}</View>;
}

export function ProductDetails({product, close}:{product:CatalogProduct; close:()=>void}) {
  const {width,height} = useWindowDimensions();
  const [active, choose] = useState(0);
  const photos=product.photos ?? [];
  const photo=photos[active];
  const credit=photo?.credit;
  return <Modal visible transparent onRequestClose={close} animationType="fade">
    <View style={styles.shade}>
      <ScrollView style={styles.sheet} contentContainerStyle={{padding:18,gap:12}}>
        <Text style={s.title}>{product.name}</Text>
        <ProductPhoto size={Math.min(width-74,height*0.45,360)}
          product={{...product,image_url:photo?.url ?? product.image_url}}/>
        {photos.length>1 && <View style={s.wrapRow}>{photos.map((p,index)=>
          <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={'Photo '+(index+1)}
            accessibilityState={{selected:index===active}} onPress={()=>choose(index)}
            style={{borderRadius:12,padding:2,borderWidth:2,borderColor:index===active?'#1C6D50':'transparent'}}>
            <ProductPhoto product={{name:product.name,image_url:p.url}} size={54}/>
          </Pressable>)}</View>}
        <Text style={s.label}>{product.brand} · {rupees(product.price)} / {product.unit}</Text>
        {credit && <Text style={s.muted}>
          <Text style={styles.link} onPress={()=>void Linking.openURL(credit.source)}>{credit.title}</Text>
          {' by '}{credit.author} · <Text style={styles.link} onPress={()=>void Linking.openURL(credit.license_url)}>{credit.license}</Text>
          {' · Resized to WebP'}
        </Text>}
        <Button label="Close" onPress={close}/>
      </ScrollView>
    </View>
  </Modal>;
}

const styles=StyleSheet.create({
  frame:{alignItems:'center',justifyContent:'center',borderRadius:10,overflow:'hidden',backgroundColor:'#F6F6F4'},
  empty:{fontSize:11,color:'#646963',textAlign:'center'},
  shade:{flex:1,backgroundColor:'#0B221CAA',alignItems:'center',justifyContent:'center',padding:16},
  sheet:{backgroundColor:'white',borderRadius:18,maxHeight:'90%',width:'100%',maxWidth:400,flexGrow:0},
  link:{color:'#146043',textDecorationLine:'underline'},
});
